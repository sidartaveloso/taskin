import type {
  CreateTaskOptions,
  CriterioEmAberto,
  ITaskProvider,
  IUserRegistry,
  LintResult,
  TaskPublishHint,
  TaskPublishOptions,
  ValidationIssue,
} from '@opentask/taskin-task-manager';
import type { GroupId, Sensitivity, TaskId, TaskStatus, TaskType, User } from '@opentask/taskin-types';
import { parseGroupId, parseSensitivity, parseTaskId } from '@opentask/taskin-types';
import { promises as fs } from 'fs';
import path from 'path';
import { classifyAssignee, fixAssignees, validateAssignees, validateSeededUsers } from './assignee-identity.js';
import { AttachmentValidator } from './attachment-validator/index.js';
import { corrigirConclusao, criteriosEmAberto, validarConclusao } from './criterios-de-conclusao/index.js';
import { FileSystemGroupRegistry } from './group-registry.js';
import { detectLocale, getI18n, type Locale } from './i18n.js';
import {
  DEFAULT_METADATA_STYLE_ID,
  getMetadataStyle,
  type MetadataStyleId,
  readMetadataField,
  resolveMetadataStyle,
} from './metadata-style/index.js';
import {
  issuesDaRenumeracao,
  mensagemDoNumeroRepetido,
  renumerarRepetidos,
  SUGESTAO_DO_NUMERO_REPETIDO,
  validarNumerosRepetidos,
} from './numero-repetido/index.js';
import { corrigirPrioridadesTextuais } from './prioridade-textual/index.js';
import { renomearNomesLongos, validarNomeDoArquivo } from './renomear-nomes-longos.js';
import { normalizarStatus } from './status-legado.js';
import type { CreateTaskFileResult, TaskFile } from './task-file.types.js';
import { nomeDoArquivoDaTask } from './task-file-name.js';
import { createLintResult, fixTaskFile, validateTaskFile } from './task-validator.js';
import type { ILogger } from './user-registry.js';
import { NullLogger } from './user-registry.js';
import {
  fixUsersFileLocation,
  resolveUsersFilePaths,
  TASKIN_DIR_NAME,
  USERS_FILE_NAME,
  validateUsersFileLocation,
} from './users-file-location.js';
import {
  validarAninhamentoDosGrupos,
  validarPrioridadesDuplicadas,
  validarPriorizacao,
} from './validar-priorizacao/index.js';

/**
 * Matches the H1 heading `# [🧩] Task NNN — Title`. The separator is anchored
 * right after the task id so a "Task"/"task" inside the title doesn't get
 * matched greedily (e.g. `# Task 031 — revisar se task-manager deveria...`).
 */
const TITLE_PATTERN = /^#\s+(?:🧩\s+)?Task\s+\d+\s*[—-]\s*(.+)$/im;

/**
 * Extracts the numeric task id from a task file name.
 * Accepts both `task-004-my-task.md` and `task-004.md`. Returns `undefined`
 * for anything that is not a numeric task file (e.g. README.md, task-foo.md).
 */
function extractTaskIdFromFileName(fileName: string): string | undefined {
  const match = fileName.match(/^task-(\d+)(?:-.+)?\.md$/);
  return match ? match[1] : undefined;
}

/**
 * Parses the raw inline matches for the prioritization fields (Priority/Group/
 * GroupName/Difficulty) into the typed shape expected on TaskFile.
 */
function parsePrioritizationFields(
  priorityMatch: string | undefined,
  groupMatch: string | undefined,
  groupNameMatch: string | undefined,
  difficultyMatch: string | undefined,
  requiresMatch?: string,
  sensitivityMatch?: string,
): {
  order?: number;
  groupId?: GroupId;
  groupName?: string;
  difficulty?: number;
  requires?: string[];
  sensitivity?: Sensitivity;
} {
  const order = priorityMatch ? Number(priorityMatch.trim()) : undefined;
  const difficulty = difficultyMatch ? Number(difficultyMatch.trim()) : undefined;
  const requires = requiresMatch
    ?.split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return {
    ...(order !== undefined && !Number.isNaN(order) && { order }),
    ...(groupMatch && { groupId: parseGroupId(groupMatch.trim()) }),
    ...(groupNameMatch && { groupName: groupNameMatch.trim() }),
    ...(difficulty !== undefined && !Number.isNaN(difficulty) && { difficulty }),
    ...(requires && requires.length > 0 && { requires }),
    ...(sensitivityMatch !== undefined && { sensitivity: parseSensitivity(sensitivityMatch) }),
  };
}

/**
 * Upserts or removes a single `Field: value` line in the metadata block,
 * keeping whatever marking style the file is already written in.
 *
 * Passing `value === undefined` removes the line if present.
 */
function setInlineField(
  content: string,
  fieldName: string,
  value: string | undefined,
  fallbackStyle: MetadataStyleId,
): string {
  return resolveMetadataStyle(content, fallbackStyle).write(content, fieldName, value);
}

/**
 * Options that are not part of the provider contract but change how this
 * provider writes.
 *
 * @public
 */
export interface FileSystemTaskProviderOptions {
  /**
   * Marking style for files this provider creates.
   *
   * Only for creation: an edit follows the style of the file being edited, so
   * a project that switches the setting does not end up with files half in one
   * style and half in another.
   */
  readonly metadataStyle?: MetadataStyleId;

  /**
   * Onde o registro de grupos mora. Ausente, ao lado do diretorio de tarefas —
   * o mesmo `.taskin/` que ja guarda o registro de usuarios.
   */
  readonly taskinDir?: string;

  /**
   * When set, `lint(fix)` rewrites every file's metadata block into this
   * style. Left unset — the default — `lint(fix)` normalizes each file within
   * the style it already uses.
   */
  readonly convertMetadataStyleTo?: MetadataStyleId;

  /**
   * Size limit, in KB, for each non-markdown file under the tasks directory.
   * Files listed in `.taskin/.taskin-attachment-exceptions.json` are exempt.
   * Unset, there is no limit.
   */
  readonly maxAttachmentKb?: number;
}

export { TASK_FILE_SLUG_MAX_LENGTH } from './task-file-name.js';

export class FileSystemTaskProvider implements ITaskProvider<TaskFile> {
  private locale: Locale;
  private logger: ILogger;
  private metadataStyle: MetadataStyleId;
  private convertMetadataStyleTo: MetadataStyleId | undefined;
  private maxAttachmentKb: number | undefined;
  private taskinDir: string;

  /**
   * Os grupos deste projeto, como entidades.
   *
   * Exposto porque nem toda fonte tem o conceito: quem consome descobre pela
   * presenca desta propriedade, em vez de chamar uma operacao que falha.
   *
   * @public
   */
  readonly groupRegistry: FileSystemGroupRegistry;

  constructor(
    private tasksDirectory: string,
    /**
     * O registro de usuarios contra o qual o `Assignee` e resolvido — publico
     * para o `TaskManager.assignTask` conferir quem recebe a tarefa.
     */
    readonly userRegistry: IUserRegistry,
    locale: Locale = 'en-US',
    logger?: ILogger,
    options: FileSystemTaskProviderOptions = {},
  ) {
    this.locale = locale;
    this.logger = logger ?? NullLogger;
    this.metadataStyle = options.metadataStyle ?? DEFAULT_METADATA_STYLE_ID;
    this.convertMetadataStyleTo = options.convertMetadataStyleTo;
    this.maxAttachmentKb = options.maxAttachmentKb;
    this.taskinDir = options.taskinDir ?? path.join(tasksDirectory, '..', '.taskin');

    /*
     * O registro recebe daqui a unica coisa que ele nao sabe fazer: mexer nas
     * tarefas. Apagar um grupo tem que dizer para onde os membros vao, como
     * Redmine (`reassign_to_id`) e Jira (`moveIssuesTo`) ja fazem.
     */
    this.groupRegistry = new FileSystemGroupRegistry(this.taskinDir, (de, para) => this.reassignGroup(de, para));
  }

  /**
   * Reads the metadata a task file carries, whatever style it is written in
   * and whichever of the two locales named the fields.
   */
  private readInlineMetadata(content: string): {
    status?: string;
    type?: string;
    assignee?: string;
    priority?: string;
    group?: string;
    groupName?: string;
    difficulty?: string;
    requires?: string;
    sensitivity?: string;
  } {
    const i18n = getI18n(detectLocale(content));
    const read = (english: string, localized: string) => readMetadataField(content, localized, english);

    return {
      status: read('Status', i18n.status),
      type: read('Type', i18n.type),
      assignee: read('Assignee', i18n.assignee),
      priority: read('Priority', i18n.priority),
      group: read('Group', i18n.group),
      groupName: read('GroupName', i18n.groupName),
      difficulty: read('Difficulty', i18n.difficulty),
      requires: read('Requires', i18n.requires),
      sensitivity: read('Sensitivity', i18n.sensitivity),
    };
  }

  /**
   * The label to write a field under: the one the file already uses, or the
   * English name.
   *
   * Without this, writing `Prioridade` into a file that already says
   * `Priority` appends a second line instead of updating the first.
   */
  private labelFor(content: string, english: string, localized: string): string {
    if (readMetadataField(content, localized) !== undefined) return localized;
    return english;
  }

  /**
   * A raiz do projeto: o diretório que contém `TASKS/` e `.taskin/`.
   *
   * Derivada do diretório de tasks injetado, e não de `process.cwd()`: o
   * provider é construído com um caminho explícito e usar o cwd fazia o
   * `initialize()` semear arquivos em outro lugar quando os dois divergiam.
   */
  private get projectRoot(): string {
    return path.dirname(path.resolve(this.tasksDirectory));
  }

  async initialize(): Promise<void> {
    // Projeto vindo de uma versão que escrevia o registro na raiz: promove o
    // arquivo antes de decidir se falta semear um.
    const migration = await fixUsersFileLocation(this.projectRoot);
    if (migration.action === 'moved') {
      this.logger.info(`✓ Moved ${USERS_FILE_NAME} into ${TASKIN_DIR_NAME}/${migration.viaGit ? ' (git mv)' : ''}`);
    }

    if (!(await this.pathExists(this.tasksDirectory))) {
      await fs.mkdir(this.tasksDirectory, { recursive: true });
      this.logger.info(`✓ Created ${path.basename(this.tasksDirectory)}/ directory`);
    }

    const { canonical: usersFile } = resolveUsersFilePaths(this.projectRoot);
    if (!(await this.pathExists(usersFile))) {
      const username = process.env.USER || 'developer';
      const usersData = {
        users: {
          [username]: {
            id: username,
            name: username.charAt(0).toUpperCase() + username.slice(1),
            email: `${username}@example.com`,
          },
        },
      };
      await fs.mkdir(path.dirname(usersFile), { recursive: true });
      await fs.writeFile(usersFile, JSON.stringify(usersData, null, 2), 'utf-8');
      this.logger.info(`✓ Created ${TASKIN_DIR_NAME}/${USERS_FILE_NAME} with default user`);
    }
  }

  /**
   * Grava o id de um responsavel registrado que a linha `Assignee` ainda nao
   * aponta (task-269, `taskin assign`).
   *
   * So escreve quando muda de pessoa: uma linha que ja resolve para o mesmo
   * usuario — o nome de exibicao, por exemplo — fica como esta, porque
   * normalizar e trabalho do `lint --fix`, nao de uma troca de status. E um
   * responsavel fora do registro (o usuario temporario da leitura) nunca e
   * escrito: ele so existe porque a linha ja dizia aquilo.
   */
  private writeAssignee(content: string, assignee: User | undefined): string {
    if (!assignee || this.userRegistry.resolveUser(assignee.id)?.id !== assignee.id) return content;

    const raw = this.readAssigneeLine(content)?.trim();
    if (raw !== undefined && this.userRegistry.resolveUser(raw)?.id === assignee.id) return content;

    const i18n = getI18n(detectLocale(content));
    return setInlineField(content, this.labelFor(content, 'Assignee', i18n.assignee), assignee.id, this.metadataStyle);
  }

  /**
   * Tira o responsavel da tarefa: a linha `Assignee` volta ao marcador que o
   * `createTask` escreve quando ninguem e indicado (`A definir`, no idioma do
   * arquivo).
   *
   * Um metodo proprio, e nao `updateTask` com `assignee` ausente: la, ausente
   * significa "nao mexa", e quem grava um objeto parcial nao pode apagar o
   * responsavel sem querer. Uma linha que ja diz "ninguem" — vazia, ausente ou
   * outro marcador — fica como esta.
   *
   * @returns Se o arquivo foi escrito
   */
  async clearAssignee(task: TaskFile): Promise<boolean> {
    const content = await fs.readFile(task.filePath, 'utf-8');
    const raw = this.readAssigneeLine(content);
    if (raw === undefined || classifyAssignee(raw, this.userRegistry).kind === 'unassigned') return false;

    const i18n = getI18n(detectLocale(content));
    const updated = setInlineField(
      content,
      this.labelFor(content, 'Assignee', i18n.assignee),
      i18n.defaultAssignee,
      this.metadataStyle,
    );
    await fs.writeFile(task.filePath, updated, 'utf-8');
    return true;
  }

  /**
   * Reads the `Assignee:` line as written, before the registry gets a say.
   *
   * `getAllTasks` already replaces an unresolvable assignee with a fabricated
   * temporary user, which is exactly what the lint has to see through.
   */
  private readAssigneeLine(content: string): string | undefined {
    const i18n = getI18n(detectLocale(content));
    return readMetadataField(content, 'Assignee', i18n.assignee);
  }

  /**
   * Move as tarefas de um grupo para outro — ou para nenhum.
   *
   * `para` ausente significa "sem grupo": a linha `Group:` sai do arquivo. E o
   * unico lugar que mexe em tarefa quando um grupo e apagado, e devolve quantas
   * foram afetadas para a operacao nunca ser invisivel.
   */
  /**
   * Os itens do `## Tasks` que ainda bloqueiam, lidos pelo **mesmo** leitor que
   * o lint usa (task-073).
   *
   * Um segundo parser divergiria, e divergir aqui significa o lint recusar o que
   * o `finish` acabou de aceitar — pior que nao ter portao.
   */
  async getCompletionBlockers(task: TaskFile): Promise<CriterioEmAberto[]> {
    const conteudo = task.content || (await fs.readFile(task.filePath, 'utf-8'));

    return criteriosEmAberto(conteudo).map((c) => ({ texto: c.texto, linha: c.linha }));
  }

  /**
   * O arquivo da task e `assets/task-<id>/`, se houver, e o comando que publica
   * so eles: `git commit -- <caminhos>` deixa de fora o resto do index
   * (task-110), ao contrario de um `git add .`.
   */
  async describePublish(taskId: TaskId, options: TaskPublishOptions): Promise<TaskPublishHint | undefined> {
    const task = await this.findTask(taskId);
    if (!task) return undefined;

    const assets = path.join(this.tasksDirectory, 'assets', `task-${taskId}`);
    const paths = [
      this.relativeToProject(task.filePath),
      ...((await this.pathExists(assets)) ? [`${this.relativeToProject(assets)}/`] : []),
    ];
    const push = `git push origin HEAD${options.branch ? `:${options.branch}` : ''}`;
    if (options.committed) return { paths, command: push };

    const pathspec = paths.join(' ');
    const message = options.message.replace(/["$`\\]/g, '\\$&');
    return { paths, command: `git add -- ${pathspec} && git commit -m "${message}" -- ${pathspec} && ${push}` };
  }

  private relativeToProject(target: string): string {
    return path.relative(this.projectRoot, target).split(path.sep).join('/');
  }

  private async reassignGroup(de: GroupId, para: GroupId | undefined): Promise<number> {
    const tarefas = await this.getAllTasks();
    const membros = tarefas.filter((t) => t.groupId === de);

    for (const tarefa of membros) {
      await this.updateTask({ ...tarefa, groupId: para });
    }

    return membros.length;
  }

  private async pathExists(target: string): Promise<boolean> {
    try {
      await fs.access(target);
      return true;
    } catch {
      return false;
    }
  }

  async findTask(taskId: TaskId): Promise<TaskFile | undefined> {
    const files = await fs.readdir(this.tasksDirectory);
    const doNumero = files.filter((file) => extractTaskIdFromFileName(file) === taskId);

    // Numero repetido (task-209): escolher um dos arquivos era como o review
    // pegava a task errada. Recusa com a mesma mensagem do lint.
    if (doNumero.length > 1) {
      const arquivos = doNumero.sort().map((file) => path.join(this.tasksDirectory, file));
      throw new Error(
        `${mensagemDoNumeroRepetido(this.projectRoot, taskId, arquivos)}. ${SUGESTAO_DO_NUMERO_REPETIDO}`,
      );
    }

    const taskFile = doNumero[0];
    if (!taskFile) {
      return undefined;
    }

    const filePath = path.join(this.tasksDirectory, taskFile);
    const content = await fs.readFile(filePath, 'utf-8');

    // Extract title from first heading
    const title = content.match(TITLE_PATTERN)?.[1]?.trim() ?? 'Untitled';

    const {
      status: statusMatch,
      type: typeMatch,
      assignee: assigneeMatch,
      priority: priorityMatch,
      group: groupMatch,
      groupName: groupNameMatch,
      difficulty: difficultyMatch,
      requires: requiresMatch,
      sensitivity: sensitivityMatch,
    } = this.readInlineMetadata(content);

    // Resolve assignee from registry
    let assignee: User | undefined;
    if (assigneeMatch) {
      const assigneeValue = assigneeMatch.trim();
      assignee = this.userRegistry.resolveUser(assigneeValue);
      if (!assignee) {
        assignee = this.userRegistry.createTemporaryUser(assigneeValue);
      }
    }

    const task: TaskFile = {
      id: parseTaskId(taskId),
      title,
      content,
      // Projects the file body onto the provider-agnostic `description`, so
      // consumers that only speak `Task` (the dashboard, the WebSocket clients)
      // never have to reach for the file-specific `content` field.
      description: content,
      filePath,
      assignee,
      status: (statusMatch ? normalizarStatus(statusMatch) : 'pending') as TaskStatus,
      type: (typeMatch ? typeMatch.trim().toLowerCase() : 'feat') as TaskType,
      createdAt: new Date().toISOString(),
      ...parsePrioritizationFields(
        priorityMatch,
        groupMatch,
        groupNameMatch,
        difficultyMatch,
        requiresMatch,
        sensitivityMatch,
      ),
    };

    return task;
  }

  async updateTask(task: TaskFile): Promise<void> {
    // First, ensure file is migrated to inline format if needed
    const currentContent = await fs.readFile(task.filePath, 'utf-8');
    const hasSectionMetadata = /##\s*(Status|Type|Assignee)/i.test(currentContent);

    if (hasSectionMetadata) {
      const { fixTaskFile } = await import('./task-validator.js');
      await fixTaskFile(task.filePath, { metadataStyle: this.metadataStyle });
    }

    // Re-read after potential migration
    const content = await fs.readFile(task.filePath, 'utf-8');

    /*
     * Todas as escritas passam pelo estilo do arquivo, resolvido uma vez. O
     * `Status` usa o rotulo localizado que o arquivo ja tem: reescrever
     * `Responsável` como `Assignee` era o jeito rapido de transformar um
     * arquivo pt-BR num arquivo com dois campos de responsavel.
     */
    const i18n = getI18n(detectLocale(content));
    const style = resolveMetadataStyle(content, this.metadataStyle);

    let updatedContent = style.write(content, this.labelFor(content, 'Status', i18n.status), task.status);

    // Update prioritization fields (manual order, ad hoc group, difficulty)
    updatedContent = setInlineField(
      updatedContent,
      this.labelFor(updatedContent, 'Priority', i18n.priority),
      task.order !== undefined ? String(task.order) : undefined,
      this.metadataStyle,
    );
    updatedContent = setInlineField(
      updatedContent,
      this.labelFor(updatedContent, 'Group', i18n.group),
      task.groupId || undefined,
      this.metadataStyle,
    );
    /*
     * O nome do grupo nao mora mais na tarefa (task-079): ele vive no registro
     * de grupos, e aqui so o id viaja. Passar `undefined` remove a linha
     * `GroupName:` que arquivos antigos ainda tenham — a migracao acontece
     * sozinha, na primeira gravacao.
     */
    updatedContent = setInlineField(
      updatedContent,
      this.labelFor(updatedContent, 'GroupName', i18n.groupName),
      undefined,
      this.metadataStyle,
    );
    updatedContent = setInlineField(
      updatedContent,
      this.labelFor(updatedContent, 'Difficulty', i18n.difficulty),
      task.difficulty !== undefined ? String(task.difficulty) : undefined,
      this.metadataStyle,
    );
    /*
     * `requires` nao faz parte do bloco de priorizacao que o cliente reenvia:
     * ausente significa "nao mexa", nao "apague". So grava quando ha valor.
     */
    if (task.requires && task.requires.length > 0) {
      updatedContent = setInlineField(
        updatedContent,
        this.labelFor(updatedContent, 'Requires', i18n.requires),
        task.requires.join(', '),
        this.metadataStyle,
      );
    }

    // Como `requires`: ausente significa "nao mexa".
    if (task.sensitivity) {
      updatedContent = setInlineField(
        updatedContent,
        this.labelFor(updatedContent, 'Sensitivity', i18n.sensitivity),
        task.sensitivity,
        this.metadataStyle,
      );
    }

    updatedContent = this.writeAssignee(updatedContent, task.assignee);

    // Write the updated content back to the file
    await fs.writeFile(task.filePath, updatedContent, 'utf-8');
  }

  async getAllTasks(): Promise<TaskFile[]> {
    const files = await fs.readdir(this.tasksDirectory);
    const taskFiles = files.filter((file) => file.startsWith('task-') && file.endsWith('.md'));

    const tasks: TaskFile[] = [];

    for (const file of taskFiles) {
      const filePath = path.join(this.tasksDirectory, file);
      const content = await fs.readFile(filePath, 'utf-8');
      const task = this.parseTaskFile(file, content, filePath);
      if (task) tasks.push(task);
    }

    return tasks;
  }

  /** The tasks folder this provider reads, as an absolute path. */
  getTasksDirectory(): string {
    return path.resolve(this.tasksDirectory);
  }

  /**
   * Reads a task file's content with the same rules as `getAllTasks`.
   *
   * Exists for content that does not come from this folder: another worktree
   * or a git ref (task-251). `undefined` when the name carries no id.
   */
  parseTaskFile(
    file: string,
    content: string,
    filePath: string = path.join(this.tasksDirectory, file),
  ): TaskFile | undefined {
    // `task-foo.md` passa pelo filtro do getAllTasks mas nao tem id: nao e uma task.
    // Antes virava uma task fantasma de id 'unknown' — e duas delas colidiam.
    const taskId = extractTaskIdFromFileName(file);
    if (!taskId) return undefined;

    // Extract title from first heading
    const title = content.match(TITLE_PATTERN)?.[1]?.trim() ?? 'Untitled';

    const {
      status: statusMatch,
      type: typeMatch,
      assignee: assigneeMatch,
      priority: priorityMatch,
      group: groupMatch,
      groupName: groupNameMatch,
      difficulty: difficultyMatch,
      requires: requiresMatch,
      sensitivity: sensitivityMatch,
    } = this.readInlineMetadata(content);

    // Resolve assignee from registry
    let assignee: User | undefined;
    if (assigneeMatch) {
      const assigneeValue = assigneeMatch.trim();
      assignee = this.userRegistry.resolveUser(assigneeValue);
      if (!assignee) {
        assignee = this.userRegistry.createTemporaryUser(assigneeValue);
      }
    }

    const task: TaskFile = {
      id: parseTaskId(taskId),
      title,
      content,
      // See findTask: keeps `description` usable by Task-only consumers.
      description: content,
      filePath,
      assignee,
      status: (statusMatch ? normalizarStatus(statusMatch) : 'pending') as TaskStatus,
      type: (typeMatch ? typeMatch.trim().toLowerCase() : 'feat') as TaskType,
      createdAt: new Date().toISOString(),
      ...parsePrioritizationFields(
        priorityMatch,
        groupMatch,
        groupNameMatch,
        difficultyMatch,
        requiresMatch,
        sensitivityMatch,
      ),
    };

    return task;
  }

  private registryIdOrAsTyped(nameOrId: string): string {
    return this.userRegistry.resolveUser(nameOrId)?.id ?? nameOrId;
  }

  async createTask(options: CreateTaskOptions): Promise<CreateTaskFileResult> {
    // Get all existing tasks to determine next ID and detect locale
    const allTasks = await this.getAllTasks();

    // Detect locale from existing tasks, fallback to provider's locale
    let detectedLocale = this.locale;
    // Get the most recent task (last one in the list)
    const lastTask = allTasks.at(-1);
    if (lastTask) {
      detectedLocale = detectLocale(lastTask.content);
    }

    const i18n = getI18n(detectedLocale);

    // Os ids reservados vem de outras worktrees e da branch padrao (task-251).
    const taskNumbers = [...allTasks.map((task) => task.id), ...(options.reservedTaskIds ?? [])]
      .map((id) => {
        const digits = id.match(/^(\d+)$/)?.[1];
        return digits ? parseInt(digits, 10) : 0;
      })
      .filter((num) => !Number.isNaN(num));

    const nextNumber = taskNumbers.length > 0 ? Math.max(...taskNumbers) + 1 : 1;
    const taskId = parseTaskId(String(nextNumber).padStart(3, '0'));

    // O numero, que e unico, e so o comeco do titulo (tasks 139 e 140).
    const fileName = nomeDoArquivoDaTask(taskId, options.title);
    const filePath = path.join(this.tasksDirectory, fileName);

    // Check if file already exists
    const fileExists = await fs
      .access(filePath)
      .then(() => true)
      .catch(() => false);

    if (fileExists) {
      throw new Error(`Task file already exists: ${fileName}`);
    }

    const assignee = options.assignee && this.registryIdOrAsTyped(options.assignee);

    // Generate task content using i18n
    const taskContent = this.generateTaskMarkdown({
      id: taskId,
      title: options.title,
      type: options.type,
      description: options.description || '',
      assignee: assignee || i18n.defaultAssignee,
      i18n,
    });

    // Write task file
    await fs.writeFile(filePath, taskContent, 'utf-8');

    // Read back the created task
    const task = await this.findTask(taskId);
    if (!task) {
      throw new Error(`Failed to create task ${taskId}`);
    }

    return {
      task,
      filePath,
    };
  }

  private generateTaskMarkdown(data: {
    id: string;
    title: string;
    type: string;
    description: string;
    assignee: string;
    i18n: ReturnType<typeof getI18n>;
  }): string {
    const { id, title, type, description, assignee, i18n } = data;

    const metadata = getMetadataStyle(this.metadataStyle).format([
      { label: i18n.status, value: 'pending' },
      { label: i18n.type, value: type },
      { label: i18n.assignee, value: assignee },
    ]);

    return `# 🧩 Task ${id} — ${title}

${metadata}

## ${i18n.description}
${description || i18n.descriptionPlaceholder}

## ${i18n.tasks}
<!-- [x] feito · [ ] em aberto · [ ] ... — adiado: <razão> para o que se decidiu não fazer -->
- [ ] Task 1
- [ ] Task 2
- [ ] Task 3

## ${i18n.notes}
${i18n.notesPlaceholder}
`;
  }

  async lint(fix?: boolean): Promise<LintResult> {
    const listarArquivos = async () =>
      (await fs.readdir(this.tasksDirectory))
        .filter((file) => file.startsWith('task-') && file.endsWith('.md'))
        .map((file) => path.join(this.tasksDirectory, file));
    let taskFiles = await listarArquivos();

    const allIssues: ValidationIssue[] = [];

    // If fix is enabled, try to fix files first
    if (fix) {
      const migration = await fixUsersFileLocation(this.projectRoot);
      if (migration.action !== 'none') {
        const verb = migration.action === 'moved' ? 'Moved' : 'Parked stale';
        const staged =
          migration.action === 'moved'
            ? ' (git mv, rename kept in history)'
            : ` (root removal and ${path.join(TASKIN_DIR_NAME, USERS_FILE_NAME)} staged together)`;
        const via = migration.viaGit ? staged : '';
        allIssues.push({
          file: migration.from ?? this.projectRoot,
          message: `${verb} ${USERS_FILE_NAME} → ${path.relative(this.projectRoot, migration.to ?? '')}${via}`,
          severity: 'info',
        });
        this.logger.info(`✨ ${verb} ${USERS_FILE_NAME} into ${TASKIN_DIR_NAME}/`);
      }

      const tasksBeforeFix = await this.getAllTasks();
      const corrected = await fixAssignees(
        tasksBeforeFix.map((task) => ({ file: task.filePath, assignee: this.readAssigneeLine(task.content) })),
        this.userRegistry,
        {
          readFile: (target) => fs.readFile(target, 'utf-8'),
          writeFile: (target, content) => fs.writeFile(target, content, 'utf-8'),
        },
      );
      if (corrected.length > 0) {
        this.logger.info(`✨ Corrected the assignee of ${corrected.length} task file(s)`);
      }

      let fixedCount = 0;
      for (const filePath of taskFiles) {
        const wasFixed = await fixTaskFile(filePath, {
          metadataStyle: this.metadataStyle,
          ...(this.convertMetadataStyleTo !== undefined && { convertTo: this.convertMetadataStyleTo }),
        });
        if (wasFixed) {
          fixedCount++;
        }
      }
      if (fixedCount > 0) {
        this.logger.info(`✨ Fixed ${fixedCount} task file(s)`);
      }

      /*
       * Decisao ja escrita, so no formato errado (task-144): `Priority: medium`
       * vira numero, e item de `done` que se anota como fora vira `— adiado:`.
       * Cada conversao sai como info — o --fix nao muda prioridade calado.
       */
      const io = {
        readFile: (alvo: string) => fs.readFile(alvo, 'utf-8'),
        writeFile: (alvo: string, conteudo: string) => fs.writeFile(alvo, conteudo, 'utf-8'),
      };
      const convertidas = await corrigirPrioridadesTextuais(
        (await this.getAllTasks()).map((t) => ({
          file: t.filePath,
          prioridade: this.readInlineMetadata(t.content).priority,
        })),
        io,
      );
      for (const { file, de, para } of convertidas) {
        allIssues.push({
          file,
          severity: 'info',
          message: `Priority "${de}" → ${para} (by level, after the tasks that already had a number)`,
        });
      }

      for (const filePath of taskFiles) {
        const { conteudo, adiados } = corrigirConclusao(await io.readFile(filePath));
        if (adiados.length === 0) continue;

        await io.writeFile(filePath, conteudo);
        for (const { texto, razao } of adiados) {
          allIssues.push({
            file: filePath,
            severity: 'info',
            message: `Deferred "${texto}" — its own note said it was left out: "${razao}"`,
          });
        }
      }

      // Numero repetido: todas menos a mais antiga vao para o proximo numero
      // livre, com as referencias ao arquivo ajustadas (task-209).
      const renumeracao = await renumerarRepetidos(
        this.projectRoot,
        this.tasksDirectory,
        (await this.getAllTasks()).map((t) => ({ filePath: t.filePath, id: String(t.id), status: t.status })),
      );
      allIssues.push(...issuesDaRenumeracao(this.projectRoot, renumeracao));
      if (renumeracao.renumerados.length > 0) {
        this.logger.info(`✨ Renumbered ${renumeracao.renumerados.length} task file(s) with a repeated number`);
        taskFiles = await listarArquivos();
      }

      // Nome de arquivo longo: renomeia para o que o createTask daria, por
      // git mv quando versionado, e reescreve as referencias (task-140).
      const renome = await renomearNomesLongos(
        this.projectRoot,
        this.tasksDirectory,
        (await this.getAllTasks()).map((t) => ({ filePath: t.filePath, id: String(t.id), title: t.title })),
      );
      for (const { de, para, viaGit } of renome.renomeados) {
        allIssues.push({
          file: para,
          severity: 'info',
          message: `Renamed ${path.basename(de)} → ${path.basename(para)}${viaGit ? ' (git mv, rename kept in history)' : ''}`,
        });
      }
      for (const { arquivo, alvo } of renome.recusados) {
        allIssues.push({
          file: arquivo,
          severity: 'warning',
          message: `Not renamed: ${path.basename(alvo)} already exists`,
          suggestion: 'Rename one of the two by hand; the --fix never overwrites a task file.',
        });
      }
      const referencias = renome.referenciasReescritas.reduce((total, r) => total + r.quantas, 0);
      if (referencias > 0) {
        allIssues.push({
          file: this.tasksDirectory,
          severity: 'info',
          message: `Rewrote ${referencias} reference(s) to renamed task files in ${renome.referenciasReescritas.length} file(s)`,
        });
      }
      if (renome.renomeados.length > 0) {
        this.logger.info(`✨ Renamed ${renome.renomeados.length} task file(s) with a long name`);
        taskFiles = await listarArquivos();
      }
    }

    // Assignee que nao resolve nao quebra o arquivo, mas vira usuario temporario
    // fabricado — invisivel na tela e contado como pessoa nas metricas.
    const tasks = await this.getAllTasks();
    allIssues.push(
      ...tasks.flatMap((t) => validarNomeDoArquivo({ filePath: t.filePath, id: String(t.id), title: t.title })),
    );
    const assignees = tasks.map((task) => ({ file: task.filePath, assignee: this.readAssigneeLine(task.content) }));
    allIssues.push(...validateAssignees(assignees, this.userRegistry));
    allIssues.push(
      ...validateSeededUsers(
        assignees.map((entry) => entry.assignee),
        this.userRegistry,
      ),
    );

    // O registro de usuários fora de lugar não quebra nenhum arquivo de task,
    // mas deixa todo assignee sem resolver — é problema do provider, e é aqui
    // que o usuário tem chance de ver e corrigir.
    allIssues.push(...(await validateUsersFileLocation(this.projectRoot)));

    /*
     * Os ids que o registro conhece, para o lint poder apontar grupo orfao —
     * tarefa que diz pertencer a algo que nao existe. Sem o registro a
     * validacao nao opina, em vez de adivinhar.
     */
    const grupos = await this.groupRegistry.listGroups().catch(() => undefined);
    const gruposConhecidos = grupos?.map((g) => String(g.id));

    // Grupo dentro de grupo (task-119): pai que sumiu, ou ciclo, no proprio registro.
    if (grupos) allIssues.push(...validarAninhamentoDosGrupos(this.groupRegistry.caminho, grupos));

    // Then validate all files
    for (const filePath of taskFiles) {
      allIssues.push(...(await validateTaskFile(filePath)));

      const conteudoDoArquivo = await fs.readFile(filePath, 'utf-8');

      allIssues.push(...validarConclusao(filePath, conteudoDoArquivo));
      allIssues.push(
        ...validarPriorizacao(filePath, conteudoDoArquivo, {
          ...(gruposConhecidos !== undefined && { gruposConhecidos }),
        }),
      );
    }

    /*
     * Duplicidade so aparece olhando o conjunto: nenhum arquivo, sozinho, sabe
     * que outro carrega o mesmo numero. Por isso esta passada vem depois do
     * laco, e nao dentro dele.
     */
    const todas = await this.getAllTasks();
    allIssues.push(
      ...validarPrioridadesDuplicadas(
        todas.map((t) => ({ file: t.filePath, ...(t.order !== undefined && { priority: t.order }) })),
      ),
    );
    allIssues.push(...validarNumerosRepetidos(this.projectRoot, taskFiles));

    if (this.maxAttachmentKb !== undefined) {
      const attachments = new AttachmentValidator({
        maxAttachmentKb: this.maxAttachmentKb,
        taskinDir: this.taskinDir,
        tasksDir: this.tasksDirectory,
      });
      allIssues.push(...(await attachments.validate()));
    }

    return createLintResult(allIssues);
  }
}
