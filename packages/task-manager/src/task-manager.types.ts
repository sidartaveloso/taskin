import type { Group, GroupId, Task, TaskId, TaskType } from '@opentask/taskin-types';
import type { IGroupRegistry } from './group-registry.types.js';

/**
 * Options for creating a new task
 * @public
 */
export interface CreateTaskOptions {
  /** Task title */
  title: string;
  /** Task type (feat, fix, chore, etc.) */
  type: TaskType;
  /** Optional task description */
  description?: string;
  /** Optional assignee user ID or name */
  assignee?: string;
  /**
   * Ids already taken outside what the provider reads, such as tasks in other
   * local worktrees or in the default branch. A provider that numbers by
   * `max + 1` numbers past them; one whose store assigns the id ignores them.
   */
  reservedTaskIds?: readonly string[];
}

/**
 * Result of creating a new task.
 *
 * Providers are free to return a wider object (e.g. the file system provider
 * adds `filePath`); returning extra fields is allowed because the result is
 * only ever consumed through this contract.
 *
 * @typeParam TTask - The task shape produced by the provider
 * @public
 */
export interface CreateTaskResult<TTask extends Task = Task> {
  /** The created task */
  task: TTask;
}

/**
 * Severity level for validation issues
 * @public
 */
export type ValidationSeverity = 'error' | 'warning' | 'info';

/**
 * A validation error or warning found during linting
 * @public
 */
/** Um criterio que ainda impede a conclusao. */
export interface CriterioEmAberto {
  /** O texto do item, como escrito. */
  readonly texto: string;
  /** Onde ele esta, quando a fonte sabe dizer. */
  readonly linha?: number;
}

export interface ValidationIssue {
  /** The file or task that has the issue */
  file: string;
  /** Optional line number where the issue occurs */
  line?: number;
  /** Human-readable description of the issue */
  message: string;
  /** Severity level of the issue */
  severity: ValidationSeverity;
  /** Optional suggestion for fixing the issue */
  suggestion?: string;
  /**
   * `false` when `lint --fix` cannot resolve the issue (a file too large, a
   * missing reason). Absent means it may be fixable.
   */
  fixable?: boolean;
}

/**
 * Result of a lint operation
 * @public
 */
export interface LintResult {
  /** Whether the lint passed without errors */
  valid: boolean;
  /** List of validation issues found */
  issues: ValidationIssue[];
  /** Number of errors found */
  errorCount: number;
  /** Number of warnings found */
  warningCount: number;
  /** Number of info messages */
  infoCount: number;
}

/**
 * Interface for task storage providers.
 * Implementations handle reading and writing tasks from different sources
 * (e.g., file system, GitHub issues, Redmine).
 *
 * The task shape is a type parameter so that a provider can enrich `Task` with
 * whatever its backing store requires — the file system provider carries
 * `content`/`filePath`, a Redmine provider would carry its own fields — without
 * that shape leaking into this package. Consumers that do not care about the
 * extra fields can simply use the default and work with plain `Task`.
 *
 * @typeParam TTask - The task shape this provider reads and writes
 * @public
 */
/*
 * Os membros sao propriedades de funcao, nao metodos, de proposito: TypeScript
 * trata metodos como bivariantes mesmo com `strictFunctionTypes`, e isso
 * deixava `ITaskProvider<TaskFile>` ser atribuido a `ITaskProvider<Task>` — o
 * que compila e depois quebra em `updateTask`, que le `task.filePath`.
 */
export interface ITaskProvider<TTask extends Task = Task> {
  /**
   * Initialize the provider, performing any necessary setup or loading.
   * This may involve reading existing tasks, setting up connections, etc.
   */
  initialize: () => Promise<void>;

  /**
   * Find a specific task by its ID.
   * @param taskId - The unique identifier of the task
   * @returns The task if found, undefined otherwise
   */
  findTask: (taskId: TaskId) => Promise<TTask | undefined>;

  /**
   * Retrieve all tasks from the provider.
   * @returns Array of all tasks
   */
  getAllTasks: () => Promise<TTask[]>;

  /**
   * Update an existing task.
   * @param task - The task with updated information
   */
  updateTask: (task: TTask) => Promise<void>;

  /**
   * Create a new task.
   * @param options - Options for creating the task
   * @returns The created task information
   */
  createTask: (options: CreateTaskOptions) => Promise<CreateTaskResult<TTask>>;

  /**
   * Validate all tasks managed by this provider.
   * Each provider knows its own format and validation rules.
   * @param fix - If true, attempt to automatically fix validation issues
   * @returns The lint result with any validation issues found
   */
  lint: (fix?: boolean) => Promise<LintResult>;

  /**
   * Os criterios de conclusao que ainda bloqueiam esta tarefa, se a fonte tiver
   * o conceito.
   *
   * **Opcional de proposito.** Checklist e uma forma do provider de arquivos: o
   * Jira tem subtarefas, o GitHub tem itens de lista na descricao. Um provider
   * sem nada equivalente simplesmente nao implementa, e o `finishTask` conclui
   * sem portao — em vez de chamar algo que falha.
   *
   * O conceito e de dominio ("o que falta para isto estar pronto?"); a
   * representacao e de provider.
   */
  getCompletionBlockers?: (task: TTask) => Promise<CriterioEmAberto[]>;

  /**
   * Como publicar so esta tarefa depois de uma mudanca de status, para quem
   * nao esta em autopilot.
   *
   * **Opcional de proposito**, como `getCompletionBlockers`: so um provider
   * de arquivos sabe quais caminhos a tarefa ocupa. Um provider remoto ja
   * publica ao gravar e nao implementa.
   *
   * @returns A dica, ou `undefined` quando a tarefa nao existe
   */
  describePublish?: (taskId: TaskId, options: TaskPublishOptions) => Promise<TaskPublishHint | undefined>;
}

/**
 * What {@link ITaskProvider.describePublish} needs to spell the command.
 *
 * @public
 */
export interface TaskPublishOptions {
  /** Commit message for the status change */
  message: string;
  /** Branch on `origin` that receives the push; without it, the branch named like HEAD */
  branch?: string;
  /** The status change is already committed, so only the push is left */
  committed?: boolean;
}

/**
 * How to publish one task and nothing else.
 *
 * @public
 */
export interface TaskPublishHint {
  /** What the task occupies, relative to the project root */
  paths: string[];
  /** A command ready to paste, restricted to {@link TaskPublishHint.paths} */
  command: string;
}

/**
 * Interface for task management operations.
 * Provides high-level methods for managing task workflow and state transitions.
 *
 * Mirrors the provider's task shape: a manager built on top of the file system
 * provider hands back the provider's richer task, while a manager built on any
 * other provider hands back that provider's shape. This package never needs to
 * know which one it is.
 *
 * @typeParam TTask - The task shape produced by the underlying provider
 * @public
 */
export interface ITaskManager<TTask extends Task = Task> {
  /**
   * Mark a task as finished.
   * Transitions the task to 'done' status.
   * @param taskId - The unique identifier of the task
   * @returns The updated task
   * @throws Error if task is not found
   */
  finishTask: (taskId: TaskId) => Promise<TTask>;

  /**
   * Every task the configured provider knows about.
   *
   * Delegates to the provider, like {@link ITaskManager.lint} does. Listing is
   * a domain question — "what work exists?" — and a consumer that only holds a
   * manager should not need the provider to answer it. The MCP server did, and
   * shipped a `taskin://tasks` resource that answered with a placeholder.
   *
   * @returns The tasks, in whatever order the provider returns them
   */
  getAllTasks: () => Promise<TTask[]>;

  /**
   * Da a cada tarefa um numero de prioridade, de uma vez.
   *
   * E operacao de dominio, e nao um `updateTask` generico, por dois motivos.
   *
   * O primeiro e de desenho: a regra da numeracao — preservar a ordem, manter o
   * numero de quem ja tem, abrir espaco quando faltar — passa a viver num lugar
   * so, em vez de ser reescrita pela CLI e pelo servidor MCP.
   *
   * O segundo e de tipo: um metodo que **consome** `TTask` torna a interface
   * contravariante nele, e um `ITaskManager<TarefaEspecifica>` deixa de poder
   * ser usado onde se espera `ITaskManager<Task>`. Uma operacao que so devolve
   * numeros nao tem esse problema.
   *
   * Existe porque um projeto **meio numerado** cobra caro: mover uma tarefa do
   * meio da regiao sem numero reescreve todos os antecessores — 124 arquivos num
   * projeto de 500, medido. Depois desta operacao, todo movimento custa um.
   *
   * @param options - `dryRun` apenas conta, sem gravar
   * @returns Quantas existem, quantas estavam sem numero, e quantas mudaram
   */
  /**
   * Os grupos, quando a fonte tem o conceito — `undefined` quando nao tem.
   *
   * Opcional de proposito: o GitHub mapeia para milestone, o Redmine para
   * categoria, e uma fonte sem nada equivalente simplesmente nao oferece. Quem
   * consome descobre pela ausencia, em vez de chamar algo que falha.
   */
  readonly groupRegistry?: IGroupRegistry;

  /**
   * Conclui a tarefa e relata os criterios que ficaram em aberto.
   *
   * Avisa, e nao recusa: fechar e um gesto unico, muitas vezes com pressa, e
   * recusar ali torna o comando fragil. O portao duro vive no `lint`.
   *
   * O relato vem vazio quando o provider nao tem o conceito de checklist.
   */
  finishTaskComRelato: (taskId: TaskId) => Promise<{ task: TTask; blockers: CriterioEmAberto[] }>;

  prioritizeAll: (options?: { dryRun?: boolean }) => Promise<{
    total: number;
    withoutPriority: number;
    changed: number;
  }>;

  /**
   * Poe a tarefa num grupo que ja existe.
   *
   * Operacao nomeada, e nao um `updateTask` com outro `groupId`, pelo motivo
   * registrado em `docs/RDT/superficies-derivam-do-mesmo-contrato.md`: o que so
   * existe como escrita generica chega a uma superficie e nao as outras.
   *
   * @throws Error quando o provider nao tem grupos, ou a tarefa ou o grupo nao existem
   */
  assignToGroup: (taskId: TaskId, groupId: GroupId) => Promise<TTask>;

  /**
   * Tira a tarefa do grupo em que estiver. Sem grupo, nao muda nada.
   *
   * @throws Error quando o provider nao tem grupos, ou a tarefa nao existe
   */
  removeFromGroup: (taskId: TaskId) => Promise<TTask>;

  /**
   * Da a tarefa um numero de prioridade absoluto — menor vem antes.
   *
   * @throws Error quando o numero nao e inteiro entre 1 e o maior inteiro seguro
   */
  setPriority: (taskId: TaskId, priority: number) => Promise<TTask>;

  /**
   * Poe a tarefa imediatamente antes da referencia na fila.
   *
   * Grava so o que muda: normalmente um arquivo, a vizinhanca quando nao ha
   * espaco entre os numeros, e nunca as tarefas sem numero depois do ponto.
   *
   * @returns A tarefa movida, e quantas tarefas foram gravadas
   */
  moveBefore: (taskId: TaskId, targetId: TaskId) => Promise<{ task: TTask; changed: number }>;

  /** Como {@link ITaskManager.moveBefore}, do outro lado da referencia. */
  moveAfter: (taskId: TaskId, targetId: TaskId) => Promise<{ task: TTask; changed: number }>;

  /**
   * Leva a tarefa ao topo da fila — ou do proprio grupo, quando agrupada, como
   * o botao do dashboard (task-101).
   *
   * Um {@link ITaskManager.moveBefore} cuja referencia a operacao descobre: sem
   * ela, levar ao topo exigia saber antes qual era a primeira. Grava um arquivo,
   * e nenhum quando a tarefa ja esta la.
   *
   * @returns A tarefa, e quantas tarefas foram gravadas
   * @throws Error quando a tarefa nao existe
   */
  moveToTop: (taskId: TaskId) => Promise<{ task: TTask; changed: number }>;

  /**
   * Leva a tarefa ao fim da fila, ou do proprio grupo.
   *
   * Tarefa sem numero ordena depois de todas as numeradas; por isso, quando a
   * fila termina numa cauda sem `Priority`, ir ao fim numera a cauda — uma vez
   * so, e o `changed` diz quantas foram.
   *
   * @returns A tarefa, e quantas tarefas foram gravadas
   * @throws Error quando a tarefa nao existe
   */
  moveToBottom: (taskId: TaskId) => Promise<{ task: TTask; changed: number }>;

  /**
   * Poe um grupo inteiro imediatamente antes do alvo: uma tarefa solta, ou
   * outro grupo.
   *
   * O bloco de membros se move junto e na ordem em que estava, e so ele e
   * gravado — um grupo de tres grava tres, a vizinhanca so quando falta
   * espaco. E o gesto que antes so o dashboard tinha (task-101); como operacao
   * nomeada ele chega as tres superficies (task-117).
   *
   * O alvo e procurado primeiro entre os grupos, e depois entre as tarefas.
   *
   * @returns Os membros, na ordem nova, e quantas tarefas foram gravadas
   * @throws Error quando o provider nao tem grupos, o grupo ou o alvo nao
   *   existem, ou o alvo e o proprio grupo, um membro dele ou uma tarefa de
   *   outro grupo
   */
  moveGroupBefore: (groupId: GroupId, target: TaskId | GroupId) => Promise<{ members: TTask[]; changed: number }>;

  /**
   * Como {@link ITaskManager.moveGroupBefore}, do outro lado do alvo. Depois
   * de um grupo quer dizer depois do grupo inteiro, como o quadro o mostra.
   */
  moveGroupAfter: (groupId: GroupId, target: TaskId | GroupId) => Promise<{ members: TTask[]; changed: number }>;

  /**
   * Leva um grupo inteiro ao topo da fila. Nenhuma gravacao quando ele ja
   * esta la.
   *
   * @throws Error quando o provider nao tem grupos, ou o grupo nao existe
   */
  moveGroupToTop: (groupId: GroupId) => Promise<{ members: TTask[]; changed: number }>;

  /**
   * Leva um grupo inteiro ao fim da fila. Como em
   * {@link ITaskManager.moveToBottom}, uma cauda sem `Priority` e numerada uma
   * vez so.
   *
   * @throws Error quando o provider nao tem grupos, ou o grupo nao existe
   */
  moveGroupToBottom: (groupId: GroupId) => Promise<{ members: TTask[]; changed: number }>;

  /**
   * Cria um grupo, na raiz ou ja dentro de outro.
   *
   * Ate a task-119 criar grupo era so uma consulta do servidor WebSocket e um
   * `group add` da CLI chamando o registro direto — fora do contrato, e por
   * isso fora do portao das tres superficies.
   *
   * @param options - `id` para escolher o id (gerado, com `g-`, quando ausente);
   *   `parentId` para criar ja aninhado
   * @returns O grupo como ficou gravado
   * @throws Error quando o provider nao tem grupos, o id ja existe, ou o pai
   *   nao existe, fecharia um ciclo ou passaria do teto de niveis — ou quando
   *   ha `parentId` e o provider nao tem aninhamento
   */
  createGroup: (name: string, options?: { id?: GroupId; parentId?: GroupId }) => Promise<Group>;

  /**
   * Poe um grupo dentro de outro (task-119). Os membros continuam onde estao:
   * a tarefa guarda o grupo mais interno, e estar no pai passa a incluir estar
   * num subgrupo dele.
   *
   * @returns O grupo, com o pai novo
   * @throws Error quando o provider nao tem aninhamento, algum dos grupos nao
   *   existe, ou o pai e o proprio grupo, um descendente dele (o ciclo), ou
   *   passaria do teto de niveis
   */
  nestGroup: (groupId: GroupId, parentId: GroupId) => Promise<Group>;

  /**
   * Leva um grupo de volta a raiz. Sem pai, nao muda nada.
   *
   * @returns O grupo, sem pai
   * @throws Error quando o provider nao tem aninhamento, ou o grupo nao existe
   */
  unnestGroup: (groupId: GroupId) => Promise<Group>;

  /**
   * Da a tarefa uma dificuldade percebida, de 1 (trivial) a 5 (muito dificil).
   *
   * Nomeada pelo mesmo motivo das de agrupar e priorizar: ate a task-106 so o
   * dashboard pontuava, e pontuava pelo `update` generico do servidor WebSocket.
   *
   * @throws Error quando a dificuldade nao e inteira entre 1 e 5, ou a tarefa nao existe
   */
  setDifficulty: (taskId: TaskId, difficulty: number) => Promise<TTask>;

  /**
   * Troca o responsavel da tarefa, conferido contra o registro de usuarios.
   *
   * Aceita o id, o nome, ou uma grafia que dobra sobre exatamente uma pessoa
   * registrada (caixa e separadores nao contam), e grava o usuario canonico.
   * Ate a task-269 trocar o responsavel era editar a linha `Assignee` a mao,
   * sem conferencia nenhuma.
   *
   * `null` tira o responsavel: a tarefa volta a ser de ninguem. E um valor
   * proprio, e nao uma palavra como `unassigned`, para que o mesmo argumento
   * nao seja ora uma pessoa, ora um comando.
   *
   * `changed` diz se a tarefa foi escrita: atribuir a quem ja e o responsavel,
   * ou tirar de quem ja nao tem, nao escreve nada. E o contrato que responde,
   * para que a CLI e o MCP decidam o commit e a publicacao pela mesma resposta.
   *
   * @throws Error quando a pessoa nao esta no registro (dizendo como registrar),
   *   a tarefa nao existe, ou o provider nao tem registro de usuarios (ou, com
   *   `null`, nao sabe tirar o responsavel)
   */
  assignTask: (taskId: TaskId, assignee: string | null) => Promise<{ task: TTask; changed: boolean }>;

  /**
   * Mark a task as ready for review.
   * Transitions the task from 'in-progress' to 'in-review' status.
   * @param taskId - The unique identifier of the task
   * @returns The updated task
   * @throws Error if task is not found or not in 'in-progress' status
   */
  reviewTask: (taskId: TaskId) => Promise<TTask>;

  /**
   * Start working on a task.
   * Transitions the task to 'in-progress' status.
   * Also used to resume a paused task.
   * @param taskId - The unique identifier of the task
   * @returns The updated task
   * @throws Error if task is not found, already in progress, or already done
   */
  startTask: (taskId: TaskId) => Promise<TTask>;

  /**
   * Pause work on a task.
   * Transitions the task from 'in-progress' to 'paused' status.
   * Resume with {@link ITaskManager.startTask}.
   * @param taskId - The unique identifier of the task
   * @returns The updated task
   * @throws Error if task is not found or not in 'in-progress' status
   */
  pauseTask: (taskId: TaskId) => Promise<TTask>;

  /**
   * Create a new task.
   * @param options - Options for creating the task
   * @returns The created task information
   */
  createTask: (options: CreateTaskOptions) => Promise<CreateTaskResult<TTask>>;

  /**
   * Validate all tasks in the system.
   * Delegates to the underlying provider's lint implementation.
   * @param fix - If true, attempt to automatically fix validation issues
   * @returns The lint result with any validation issues found
   */
  lint: (fix?: boolean) => Promise<LintResult>;

  /**
   * Os criterios de conclusao que ainda bloqueiam esta tarefa, se a fonte tiver
   * o conceito.
   *
   * **Opcional de proposito.** Checklist e uma forma do provider de arquivos: o
   * Jira tem subtarefas, o GitHub tem itens de lista na descricao. Um provider
   * sem nada equivalente simplesmente nao implementa, e o `finishTask` conclui
   * sem portao — em vez de chamar algo que falha.
   *
   * O conceito e de dominio ("o que falta para isto estar pronto?"); a
   * representacao e de provider.
   */
  getCompletionBlockers?: (task: TTask) => Promise<CriterioEmAberto[]>;
}
