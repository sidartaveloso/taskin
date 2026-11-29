import { z } from 'zod';

/**
 * Task identifier schema.
 *
 * O id de uma task e a parte numerica do nome do arquivo: `task-020-foo.md`
 * produz `020`. Nao e UUID — a versao anterior deste schema exigia `.uuid()`,
 * o que rejeitava 100% das tasks reais e transformava a marca `TaskId` em
 * promessa vazia, ja que o unico jeito de obter uma era com `as`.
 *
 * @public
 */
export const TaskIdSchema = z
  .string()
  .regex(/^\d+$/, 'Task id must be the numeric part of the file name (e.g. "020")')
  .brand('TaskId');

/**
 * Group identifier schema.
 * Represents a unique identifier for a task group.
 *
 * Deliberately not `.uuid()`: os ids de grupo em uso sao opacos e curtos
 * (`g1`, `g-...`), nao UUIDs. Ver task-034 para a decisao de dominio sobre a
 * forma dos ids.
 *
 * @public
 */
export const GroupIdSchema = z.string().min(1).brand('GroupId');

/**
 * Builds a validated {@link TaskId}.
 *
 * This is the only supported way to produce one: the brand is meaningless if
 * callers can reach it with a cast.
 *
 * @throws ZodError when `value` is not a task id
 * @public
 * @example
 * ```ts
 * const id = parseTaskId('020');
 * ```
 */
export const parseTaskId = (value: string) => TaskIdSchema.parse(value);

/**
 * Builds a validated {@link GroupId}. Same contract as {@link parseTaskId}.
 *
 * @throws ZodError when `value` is empty
 * @public
 */
export const parseGroupId = (value: string) => GroupIdSchema.parse(value);

/**
 * Grupo de tarefas, como entidade.
 *
 * A identidade ja existia em {@link GroupIdSchema}; o que faltava era onde o
 * **nome** mora. Ate a task-079 ele era um campo repetido em cada tarefa do
 * grupo — quatro tarefas, quatro copias, e nada garantindo que concordassem.
 *
 * A duplicacao nao e hipotetica: o taskin ja tem uma igual no assignee, que
 * grava o nome de exibicao dentro da tarefa em vez do id. Num repositorio
 * consumidor isso produziu 52 avisos de lint, pessoas contadas duas vezes por
 * diferencas de grafia, e um comando de CLI inteiro so para limpar.
 *
 * Redmine (`issue_categories`), GitHub (milestones) e Jira (components) modelam
 * agrupamento assim — entidade com id, nome e operacoes proprias. Ver
 * `docs/RDT/identidade-de-grupo-de-tasks.md`.
 *
 * @public
 */
export const GroupSchema = z.object({
  id: GroupIdSchema,
  /** Vazio nao serve: um grupo sem nome nao se distingue dos outros na tela. */
  name: z.string().min(1),
  /**
   * O grupo em que este esta, quando aninhado (task-119). Ausente num grupo da
   * raiz. A tarefa continua guardando um grupo so — o mais interno —, e estar
   * num grupo passa a querer dizer estar nele ou num subgrupo dele. Ver
   * `docs/RDT/grupos-aninhados.md`.
   */
  parentId: GroupIdSchema.optional(),
});

/** @public */
export type Group = z.infer<typeof GroupSchema>;

/**
 * All possible task status values.
 * Use this for runtime operations like iteration, mapping, or validation.
 *
 * @public
 * @example
 * ```ts
 * // Check if a value is a valid status
 * const isValid = TASK_STATUSES.includes(userInput);
 *
 * // Iterate over all statuses
 * TASK_STATUSES.forEach(status => console.log(status));
 * ```
 */
export const TASK_STATUSES = ['pending', 'in-progress', 'paused', 'in-review', 'done', 'blocked', 'canceled'] as const;

/**
 * All possible task type values.
 * Use this for runtime operations like iteration, mapping, or validation.
 *
 * @public
 * @example
 * ```ts
 * // Generate a dropdown menu
 * const options = TASK_TYPES.map(type => ({ value: type, label: type }));
 * ```
 */
export const TASK_TYPES = ['feat', 'fix', 'refactor', 'docs', 'test', 'chore'] as const;

/**
 * Runtime validator for task status values.
 * Use this to validate user input or external data.
 *
 * @public
 */
export const TaskStatusSchema = z.enum(TASK_STATUSES);

/**
 * Runtime validator for task type values.
 * Use this to validate user input or external data.
 *
 * @public
 */
export const TaskTypeSchema = z.enum(TASK_TYPES);

/**
 * Runtime validator for user objects.
 * Use this to parse and validate user data from external sources.
 *
 * @public
 */
export const UserSchema = z.object({
  email: z.email(),
  id: z.string(),
  name: z.string(),
  /**
   * Identidade do avatar — o md5 (hex, minusculo) do email normalizado — e nao
   * a URL de um provedor.
   *
   * O dominio guarda quem a pessoa e, nao onde a imagem mora: gravar
   * `https://www.gravatar.com/avatar/<hash>` aqui acoplava o nucleo a um
   * provedor e fazia o navegador de quem abre o dashboard buscar a imagem em
   * terceiro. Cada superficie decide como renderizar esta identidade — o
   * dashboard pede `/avatar/<hash>` ao proprio servidor (ver task-067).
   */
  avatarHash: z.string().optional(),
  /**
   * Links de perfil que o registro de usuarios ja carregava sem tipo.
   *
   * O `.taskin/README.md` documentava campos assim ha tempos e o registro deste
   * repo os guardava, mas o schema nao os tinha: sobreviviam no arquivo e
   * nenhum codigo conseguia le-los. `github` interessa em especial ao provider
   * da task-041, que precisa casar assignee de issue com usuario.
   */
  website: z.url().optional(),
  github: z.url().optional(),
  linkedin: z.url().optional(),
});

/**
 * Closed list of capabilities a task may require of the machine that runs it.
 * @public
 */
export const CAPABILITIES = [
  'docker',
  'android-sdk',
  'jdk21',
  'gpu',
  'interactive',
  'microphone',
  'visual-review',
] as const;

/** A capability a task requires. @public */
export type Capability = (typeof CAPABILITIES)[number];

/**
 * How much a task shows the model, from least to most restricted. An account
 * only receives a task whose sensitivity its clearance covers.
 * @public
 */
export const SENSITIVITIES = ['public', 'internal', 'sensitive'] as const;

/** A task's sensitivity. @public */
export type Sensitivity = (typeof SENSITIVITIES)[number];

/** Runtime validator for a task's sensitivity. @public */
export const SensitivitySchema = z.enum(SENSITIVITIES);

/**
 * Reads a sensitivity written by hand. What cannot be understood counts as the
 * most restricted value: a typo must never open the data to more accounts.
 * @public
 */
export function parseSensitivity(raw: string): Sensitivity {
  const parsed = SensitivitySchema.safeParse(raw.trim().toLowerCase());
  return parsed.success ? parsed.data : 'sensitive';
}

/** Pattern of a point-of-view request: `review:<competence>` (e.g. `review:design`). @public */
export const REVIEW_REQUIREMENT_PATTERN = /^review:[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Whether a value is accepted in a task's `Requires` field: a closed capability
 * or a `review:<competence>` request.
 * @public
 */
export function isValidRequirement(value: string): boolean {
  return (CAPABILITIES as readonly string[]).includes(value) || REVIEW_REQUIREMENT_PATTERN.test(value);
}

/** One entry of a task's `requires`. @public */
export const RequirementSchema = z.string().refine(isValidRequirement, {
  message: `Invalid requirement. Valid: ${CAPABILITIES.join(', ')} or review:<competence>`,
});

/**
 * Runtime validator for task objects.
 * Use this to parse and validate task data from external sources (API, database, forms).
 *
 * @public
 * @example
 * ```ts
 * // Parse and validate task data
 * const task = TaskSchema.parse(userInput);
 *
 * // Safe parse with error handling
 * const result = TaskSchema.safeParse(untrustedData);
 * if (result.success) {
 *   console.log(result.data);
 * }
 * ```
 */
export const TaskSchema = z.object({
  createdAt: z.iso.datetime(),
  id: TaskIdSchema,
  status: TaskStatusSchema,
  title: z.string(),
  type: TaskTypeSchema,
  assignee: UserSchema.optional(),
  completed: z.boolean().optional(),
  description: z.string().optional(),
  userId: z.string().optional(),
  /** Manual priority rank (lower = higher priority); set via the prioritization board */
  order: z.number().optional(),
  /**
   * Id do grupo a que a tarefa pertence, se houver.
   *
   * So o id. O **nome** vive em {@link GroupSchema}, num registro proprio — ate
   * a task-079 ele era um `groupName` repetido aqui, uma copia por membro, sem
   * nada garantindo que as copias concordassem. Pior: o caminho de escrita
   * removia a linha quando o valor chegava vazio, e foi assim que um projeto
   * real ficou com quatro tarefas agrupadas e nenhum nome.
   */
  groupId: GroupIdSchema.optional(),
  /** Perceived difficulty from 1 (trivial) to 5 (very hard) */
  difficulty: z.number().int().min(1).max(5).optional(),
  /** What the task needs to run: closed capabilities or `review:<competence>` requests */
  requires: z.array(RequirementSchema).optional(),
  /** How much the task shows the model. Absent: the repository default applies, never `public` by itself */
  sensitivity: SensitivitySchema.optional(),
});

/**
 * The fields a client may change through a task update.
 *
 * Derived from {@link TaskSchema} so it cannot drift: everything NOT listed
 * here — `id`, `status`, `title`, and whatever provider-specific fields the
 * backing store carries (`filePath`, `content`) — belongs to the server and is
 * never taken from an incoming payload.
 *
 * Absent means cleared, not unchanged: the prioritization block is replaced as
 * a whole, because `JSON.stringify` drops `undefined` keys and "ungroup this
 * task" has to survive the trip.
 *
 * @public
 */
export const TaskPrioritizationUpdateSchema = TaskSchema.pick({
  order: true,
  groupId: true,
  difficulty: true,
});

// ============================================================================
// Stats & Track Record Schemas
// ============================================================================

/**
 * Time period for filtering stats
 * @public
 */
export const StatsPeriodSchema = z.enum(['day', 'week', 'month', 'quarter', 'year', 'all']);

/**
 * Time of day categories for productivity analysis
 * @public
 */
export const TimeOfDaySchema = z.enum(['morning', 'afternoon', 'evening', 'night']);

/**
 * Day of week (0 = Sunday, 6 = Saturday)
 * @public
 */
export const DayOfWeekSchema = z.number().min(0).max(6);

/**
 * Commit size classification
 * @public
 */
export const CommitSizeSchema = z.enum(['small', 'medium', 'large']);

/**
 * Git commit metadata
 * @public
 */
export const GitCommitSchema = z.object({
  hash: z.string(),
  author: z.string(),
  date: z.preprocess((val) => {
    if (val instanceof Date) return val.toISOString();
    return String(val);
  }, z.iso.datetime()),
  message: z.string(),
  filesChanged: z.number().int().nonnegative(),
  // Using z.coerce for git output (strings like "123") -> numbers
  // This is intentional for parsing external data sources
  linesAdded: z.coerce.number().int().nonnegative(),
  linesRemoved: z.coerce.number().int().nonnegative(),
  coAuthors: z.array(z.string()).optional(),
});

/**
 * Code metrics for a commit or period
 * Uses z.coerce to handle external data sources (Git output, API responses)
 * that may provide numbers as strings
 * @public
 */
export const CodeMetricsSchema = z.object({
  linesAdded: z.coerce.number().int().nonnegative(),
  linesRemoved: z.coerce.number().int().nonnegative(),
  netChange: z.coerce.number().int(),
  characters: z.coerce.number().int().nonnegative(),
  filesChanged: z.coerce.number().int().nonnegative(),
  commits: z.coerce.number().int().nonnegative(),
});

/**
 * Refactoring quality metrics
 * @public
 */
export const RefactoringMetricsSchema = z.object({
  // simplificationRatio must be > 0 for refactor simplification
  simplificationRatio: z.number().positive(),
  linesRemoved: z.coerce.number().int().nonnegative(),
  linesAdded: z.coerce.number().int().nonnegative(),
  netReduction: z.coerce.number().int(),
  reductionPercentage: z.coerce.number(),
  quality: z.enum(['excellent', 'good', 'neutral', 'expansion']),
});

/**
 * Temporal productivity metrics
 * @public
 */
export const TemporalMetricsSchema = z.object({
  // keys are string '0'-'6'
  byDayOfWeek: z.record(z.string(), z.coerce.number().int().nonnegative()),
  // keys are time of day string values: 'morning'|'afternoon'|'evening'|'night'
  byTimeOfDay: z.record(z.string(), z.coerce.number().int().nonnegative()),
  streak: z.coerce.number().int().nonnegative(),
  trend: z.enum(['increasing', 'stable', 'decreasing']),
});

/**
 * Contribution metrics for a user
 * @public
 */
export const ContributionMetricsSchema = z.object({
  totalCommits: z.coerce.number().int().nonnegative(),
  tasksCompleted: z.coerce.number().int().nonnegative(),
  averageCompletionTime: z.coerce.number().nonnegative(), // in days
  // keys are task type strings (e.g. 'feat', 'fix')
  taskTypeDistribution: z.record(z.string(), z.coerce.number().int().nonnegative()),
  activityFrequency: z.coerce.number().nonnegative(), // commits per day
});

/**
 * Engagement metrics
 * @public
 */
export const EngagementMetricsSchema = z.object({
  commitsPerDay: z.coerce.number().nonnegative(),
  consistency: z.coerce.number().min(0).max(1), // 0-1 score
  activeTasksCount: z.coerce.number().int().nonnegative(),
  completionRate: z.coerce.number().min(0).max(1), // percentage as decimal
});

/**
 * Task-specific statistics
 * @public
 */
export const TaskStatsSchema = z.object({
  taskId: TaskIdSchema,
  title: z.string(),
  type: TaskTypeSchema,
  status: TaskStatusSchema,
  assignee: z.string().optional(),
  duration: z.coerce.number().nonnegative(), // in days
  created: z.preprocess((v) => (v instanceof Date ? v.toISOString() : String(v)), z.iso.datetime()),
  firstCommit: z.preprocess((v) => (v instanceof Date ? v.toISOString() : String(v)), z.iso.datetime()).optional(),
  lastCommit: z.preprocess((v) => (v instanceof Date ? v.toISOString() : String(v)), z.iso.datetime()).optional(),
  statusChangedToDone: z
    .preprocess((v) => (v instanceof Date ? v.toISOString() : String(v)), z.iso.datetime())
    .optional(),
  contributors: z.array(
    z.object({
      name: z.string(),
      commits: z.coerce.number().int().nonnegative(),
      isCoAuthor: z.boolean().optional(),
    }),
  ),
  codeMetrics: CodeMetricsSchema,
  refactoringMetrics: RefactoringMetricsSchema.optional(),
  temporalMetrics: TemporalMetricsSchema,
  workPattern: z.object({
    mostActiveTimeOfDay: TimeOfDaySchema,
    daysWorked: z.number().int().nonnegative(),
    gaps: z.number().int().nonnegative(), // days without activity
  }),
  commitHistory: z.object({
    totalCommits: z.coerce.number().int().nonnegative(),
    averageCommitSize: z.coerce.number().nonnegative(),
    largestCommit: z.object({
      linesAdded: z.coerce.number().int().nonnegative(),
      linesRemoved: z.coerce.number().int().nonnegative(),
    }),
    smallestCommit: z.object({
      linesAdded: z.coerce.number().int().nonnegative(),
      linesRemoved: z.coerce.number().int().nonnegative(),
    }),
  }),
});

/**
 * User statistics report
 * @public
 */
export const UserStatsSchema = z.object({
  username: z.string(),
  period: StatsPeriodSchema,
  periodStart: z.preprocess((v) => (v instanceof Date ? v.toISOString() : String(v)), z.iso.datetime()),
  periodEnd: z.preprocess((v) => (v instanceof Date ? v.toISOString() : String(v)), z.iso.datetime()),
  codeMetrics: CodeMetricsSchema,
  temporalMetrics: TemporalMetricsSchema,
  contributionMetrics: ContributionMetricsSchema,
  engagementMetrics: EngagementMetricsSchema,
  refactoringMetrics: RefactoringMetricsSchema.optional(),
  topTasks: z
    .array(
      z.object({
        taskId: TaskIdSchema,
        title: z.string(),
        commits: z.coerce.number().int().nonnegative(),
      }),
    )
    .max(10),
});

/**
 * Team statistics report
 * @public
 */
export const TeamStatsSchema = z.object({
  period: StatsPeriodSchema,
  periodStart: z.preprocess((v) => (v instanceof Date ? v.toISOString() : String(v)), z.iso.datetime()),
  periodEnd: z.preprocess((v) => (v instanceof Date ? v.toISOString() : String(v)), z.iso.datetime()),
  totalContributors: z.number().int().nonnegative(),
  totalCommits: z.number().int().nonnegative(),
  totalTasksCompleted: z.number().int().nonnegative(),
  codeMetrics: CodeMetricsSchema,
  contributors: z.array(
    z.object({
      username: z.string(),
      commits: z.coerce.number().int().nonnegative(),
      tasksCompleted: z.coerce.number().int().nonnegative(),
      codeMetrics: CodeMetricsSchema,
    }),
  ),
  taskTypeDistribution: z.record(z.string(), z.coerce.number().int().nonnegative()),
});

/**
 * Statistics query parameters
 * @public
 */
export const StatsQuerySchema = z.object({
  period: StatsPeriodSchema.optional(),
  user: z.string().optional(),
  taskId: TaskIdSchema.optional(),
  detailed: z.boolean().optional(),
  format: z.enum(['text', 'json', 'html']).optional(),
});

/**
 * Automation level for Taskin operations.
 * Defines how much Taskin automates git operations.
 *
 * @public
 * @example
 * ```ts
 * // Manual: Full user control, only suggestions
 * level: 'manual'
 *
 * // Assisted: Auto-commit metadata, suggest work commits
 * level: 'assisted'
 *
 * // Autopilot: Auto-commit everything
 * level: 'autopilot'
 * ```
 */
export const AutomationLevelSchema = z.enum(['manual', 'assisted', 'autopilot']);

/**
 * Granular commit automation settings.
 * Allows fine-grained control over what gets auto-committed.
 *
 * @public
 */
export const CommitAutomationSchema = z.object({
  /** Auto-commit task status changes (e.g., pending → in-progress) */
  taskStatusChanges: z.boolean().default(true),
  /** Auto-commit work-in-progress saves (pause command) */
  workInProgress: z.boolean().default(true),
  /** Auto-commit completed work (finish command) */
  completedWork: z.boolean().default(false),
});

/**
 * Automation configuration schema.
 * Controls how Taskin automates git operations.
 *
 * @public
 */
export const AutomationConfigSchema = z.object({
  /** Preset automation level */
  level: AutomationLevelSchema.default('assisted'),
  /** Granular commit settings (overrides level if provided) */
  commits: CommitAutomationSchema.optional(),
  /** Branch on `origin` that holds the shared task status (e.g., 'develop', 'main'). With `autoSync`, every status change is published there; in autopilot an unset value is detected (develop, main, master). */
  defaultBranch: z.string().optional(),
  /** With `defaultBranch`: `taskin new` fetches, rebases and pushes, and every status change is published to `origin/<defaultBranch>` without checking it out. Default true. */
  autoSync: z.boolean().default(true),
  /** Target branch for squash commits when a task is marked as done (e.g., 'main', 'develop'). Optional. */
  originBranch: z.string().optional(),
  /**
   * Prefix of the branch `taskin start` creates, by task type: the branch is
   * `<prefix>/task-<id>`. A type left out uses its own name (`feat`, `fix`,
   * `docs`…), so `{ "feat": "feature" }` gives `feature/task-014` and leaves
   * the other types as they are.
   */
  branchPrefixes: z.record(z.string(), z.string()).optional(),
  /**
   * Tag appended to the commits Taskin writes on its own, so a status change
   * does not trigger the project's pipeline.
   *
   * Defaults to `[skip ci]` — the only spelling GitHub Actions, GitLab and
   * Bitbucket Pipelines all recognize. An empty string appends nothing, which
   * is how a project asks for CI to run on those commits.
   *
   * Deliberately an open `string` and not an enum of the documented tags:
   * Azure DevOps uses `***NO_CI***` and a self-hosted pipeline can match
   * anything. The CLI warns about an unrecognized value instead of refusing it.
   */
  ciSkipTag: z.string().default('[skip ci]'),
  /**
   * Language of the status commits Taskin writes on its own: `en` (the
   * default) or `pt-BR`.
   *
   * An open `string` rather than an enum, like `ciSkipTag`: an unknown value
   * would otherwise invalidate the whole file and silently drop every other
   * automation setting. The CLI falls back to `en` instead.
   */
  commitLanguage: z.string().optional(),
});

/**
 * Provider configuration schema.
 * Defines which task provider to use and its settings.
 *
 * @public
 */
export const ProviderConfigSchema = z.object({
  type: z.string(),
  config: z.record(z.string(), z.unknown()),
});

/**
 * Command names for lifecycle hooks.
 * Use this for runtime validation and type narrowing.
 *
 * @public
 * @example
 * ```ts
 * const isValidCommand = HOOK_COMMANDS.includes(userInput);
 * ```
 */
export const HOOK_COMMANDS = ['start', 'pause', 'finish', 'review'] as const;

/**
 * Hook phase (when the hook runs relative to command execution).
 *
 * @public
 */
export const HOOK_PHASES = ['pre', 'during', 'post'] as const;

/**
 * Command hooks schema - hooks for a single command.
 * Each phase is optional and contains shell commands to execute.
 *
 * @public
 * @example
 * ```ts
 * const reviewHooks: CommandHooks = {
 *   pre: ['git fetch', 'git merge origin/main'],
 *   during: ['pnpm lint', 'pnpm test'],
 *   post: ['git push']
 * };
 * ```
 */
export const CommandHooksSchema = z.object({
  /** Hooks executed before command logic */
  pre: z.array(z.string()).optional(),
  /** Hooks executed during command logic */
  during: z.array(z.string()).optional(),
  /** Hooks executed after command succeeds */
  post: z.array(z.string()).optional(),
});

/**
 * Global hook configuration for all commands.
 *
 * @public
 */
export const HookConfigSchema = z.object({
  /** Hooks for start command */
  start: CommandHooksSchema.optional(),
  /** Hooks for pause command */
  pause: CommandHooksSchema.optional(),
  /** Hooks for finish command */
  finish: CommandHooksSchema.optional(),
  /** Hooks for review command */
  review: CommandHooksSchema.optional(),
});

/**
 * Global hook execution settings.
 *
 * @public
 */
export const HookSettingsSchema = z.object({
  /** Base branch for git operations */
  baseBranch: z.string().default('main'),
  /** Continue on error */
  continueOnError: z.boolean().default(false),
  /** Timeout in milliseconds */
  timeout: z.number().int().positive().default(300000),
  /** Working directory */
  cwd: z.string().optional(),
  /**
   * Run the built-in hooks of a command when the project declares none for
   * it. Today that is `taskin review`: without `hooks.review`, it fetches,
   * requires a clean working tree, runs the `lint`, `typecheck` and `test`
   * scripts the root `package.json` has, and pushes the branch. `false` turns
   * the built-in hooks off; declaring `hooks.review` replaces them.
   */
  defaultHooks: z.boolean().default(true),
});

/**
 * Hook execution context with template variables.
 *
 * @public
 * @example
 * ```ts
 * const context: HookContext = {
 *   taskId: '014',
 *   taskTitle: 'Add review command',
 *   baseBranch: 'develop'
 * };
 * // Hook: "git checkout -b feat/task-{{taskId}}"
 * // Executes: "git checkout -b feat/task-014"
 * ```
 */
export const HookContextSchema = z
  .object({
    /** Task ID (normalized) */
    taskId: z.string(),
    /** Task title for commit messages */
    taskTitle: z.string(),
    /** Base branch for merge operations */
    baseBranch: z.string().optional(),
  })
  .catchall(z.string().optional());

/**
 * Options for hook execution.
 *
 * @public
 */
export const HookOptionsSchema = z.object({
  /** Timeout in milliseconds */
  timeout: z.number().int().positive(),
  /** Continue executing remaining hooks if one fails */
  continueOnError: z.boolean(),
  /** Working directory for command execution */
  cwd: z.string(),
});

/**
 * Result of a single hook execution.
 *
 * @public
 */
export const HookResultSchema = z.object({
  /** The hook command that was executed */
  hook: z.string(),
  /** Whether the hook succeeded */
  success: z.boolean(),
  /** Combined stdout/stderr output */
  output: z.string().optional(),
  /** Error message if failed */
  error: z.string().optional(),
  /** Execution duration in milliseconds */
  duration: z.number().int().nonnegative(),
});

// ============================================================================
// Notification System Schemas
// ============================================================================

/**
 * Supported notification event types.
 * Use this for runtime validation and type narrowing.
 *
 * @public
 * @example
 * ```ts
 * const isValidEvent = NOTIFICATION_EVENTS.includes(userInput);
 * ```
 */
export const NOTIFICATION_EVENTS = ['task:start', 'task:done', 'task:review'] as const;

/**
 * Runtime validator for notification event values.
 *
 * @public
 */
export const NotificationEventSchema = z.enum(NOTIFICATION_EVENTS);

/**
 * Every notification channel the CLI knows how to talk to.
 *
 * A closed set on purpose: the provider name is the key used to look up which
 * events a channel wants, and `Record<string, …>` let a typo like
 * `eventFilter.discrod` compile and silently filter nothing.
 *
 * @public
 */
export const NOTIFICATION_PROVIDERS = ['discord', 'telegram', 'console'] as const;

/**
 * Runtime validator for notification provider names.
 *
 * @public
 */
export const NotificationProviderNameSchema = z.enum(NOTIFICATION_PROVIDERS);

/**
 * Schema for a single field in a notification message.
 * Supports rich formatting with name, value, and inline display.
 *
 * @public
 */
export const NotificationFieldSchema = z.object({
  name: z.string(),
  value: z.string(),
  inline: z.boolean().optional(),
});

/**
 * Schema for a structured notification message.
 * Supports rich embeds with title, description, color, fields, mentions, and footer.
 *
 * @public
 */
export const NotificationMessageSchema = z.object({
  title: z.string(),
  description: z.string(),
  color: z.number().optional(),
  fields: z.array(NotificationFieldSchema).optional(),
  mentions: z.array(z.string()).optional(),
  footer: z.object({ text: z.string() }).optional(),
});

/**
 * Schema for the result of a notification send operation.
 *
 * @public
 */
export const NotificationResultSchema = z.object({
  success: z.boolean(),
  provider: z.string(),
  error: z.string().optional(),
  duration: z.number().int().nonnegative(),
});

/**
 * Schema for Discord notification provider configuration.
 *
 * @public
 */
export const NotificationDiscordConfigSchema = z.object({
  webhookUrl: z.string(),
  mentions: z.record(z.string(), z.string()).optional(),
  events: z.array(NotificationEventSchema),
});

/**
 * Schema for Telegram notification provider configuration.
 *
 * @public
 */
export const NotificationTelegramConfigSchema = z.object({
  botToken: z.string(),
  chatId: z.string(),
  events: z.array(NotificationEventSchema),
});

/**
 * Schema for the notification configuration block in .taskin.json.
 *
 * @public
 */
export const NotificationConfigSchema = z.object({
  discord: NotificationDiscordConfigSchema.optional(),
  telegram: NotificationTelegramConfigSchema.optional(),
});

/**
 * Ambient-noise reaction of the Taskin mascot.
 *
 * When enabled, the mascot performs a short "xiiu/shhh" reaction whenever the
 * measured microphone level (RMS amplitude, 0..1) reaches `threshold`.
 * `debounceMs` keeps a burst of noise from firing the reaction repeatedly, and
 * `sound` toggles the optional short audio cue layered on the visual reaction.
 *
 * @public
 */
export const MascotNoiseReactionConfigSchema = z.object({
  /** Turn the noise reaction on. Off by default so Taskin never asks for the microphone unprompted. */
  enabled: z.boolean().default(false),
  /** RMS amplitude (0..1) the ambient level must reach to trigger the reaction. Conservative by default to avoid false positives. */
  threshold: z.number().min(0).max(1).default(0.06),
  /** Minimum gap between two reactions, in milliseconds. */
  debounceMs: z.number().int().nonnegative().default(1500),
  /**
   * Janela em que o ruído é medido antes do primeiro disparo, em ms. Zero — o
   * padrão — dispara na primeira amostra alta, e então um estalo de porta vale
   * o mesmo que um minuto de conversa.
   */
  sustainMs: z.number().int().nonnegative().default(0),
  /**
   * Fração dessa janela que precisa estar acima do limiar, de 0 a 1. A fala tem
   * vales de 100 a 400ms entre palavras, então exigir barulho ininterrupto
   * (fração 1) nunca dispararia numa conversa.
   */
  sustainRatio: z.number().min(0).max(1).default(0.6),
  /** Play the optional short audio cue alongside the visual reaction. */
  sound: z.boolean().default(false),
  /**
   * What the mascot says, and shows in the bubble. Naming the person is the
   * point — "Bruno, Shhhhhhhhhhhh..." asks for silence far better than a
   * generic hiss, and it is the mascot doing the asking instead of you.
   */
  /**
   * Quem chamar. Fica separado da frase porque é a única parte que a síntese de
   * voz pronuncia antes da pausa — "Bruno," e só então o chiado.
   */
  name: z.string().trim().default(''),
  phrase: z.string().trim().min(1).default('Shhhhhh...'),
  /**
   * Loudness of the audio cue, 0..1. Defaults to the top of the range: the
   * reaction only works if the room hears it from where the phone is sitting.
   */
  volume: z.number().min(0).max(1).default(1),
});

/**
 * Reactions block of the mascot configuration.
 *
 * @public
 */
export const MascotReactionsConfigSchema = z.object({
  /** Reaction to ambient noise above a threshold. `prefault` so an omitted block still runs through the noise defaults. */
  noise: MascotNoiseReactionConfigSchema.prefault({}),
});

/**
 * Features in labs: experiments still in beta, available only to a project
 * that asked for them (`"labs": ["estimate"]` in `.taskin.json`), in the
 * spirit of Google Labs. Each one is switched on by itself.
 *
 * - `estimate` — Jev and Laya suggest task difficulty, and the rinha against
 *   the human scores tells which one to trust (task-141).
 *
 * @public
 */
export const LabsFeatureSchema = z.enum(['estimate']);

/**
 * Every feature currently in labs.
 *
 * @public
 */
export const LABS_FEATURES = LabsFeatureSchema.options;

/**
 * Mascot configuration block in .taskin.json.
 *
 * @public
 */
export const MascotConfigSchema = z.object({
  reactions: MascotReactionsConfigSchema.prefault({}),
});

/**
 * Flat, defaults-applied ambient-noise reaction settings, ready to hand to a
 * consumer (e.g. the `TaskinWithShhh` mascot component). This is the shape the
 * dashboard passes down after reading the `mascot` block from `.taskin.json`.
 *
 * @public
 */
export interface MascotNoiseSettings {
  /** Whether the ambient-noise reaction is active. */
  enabled: boolean;
  /** RMS amplitude (0..1) the ambient level must reach to trigger the reaction. */
  threshold: number;
  /** Minimum gap between two reactions, in milliseconds. */
  debounceMs: number;
  /** Whether to play the optional short audio cue alongside the visual reaction. */
  sound: boolean;
  /** Janela de medição antes do primeiro disparo, em ms. Zero dispara na primeira amostra. */
  sustainMs: number;
  /** Fração da janela que precisa estar acima do limiar, 0..1. */
  sustainRatio: number;
  /** Quem chamar, pronunciado antes da pausa. Vazio quando o pedido não tem destinatário. */
  name: string;
  /** What the mascot says and shows in the bubble. */
  phrase: string;
  /** Loudness of the audio cue, 0..1. */
  volume: number;
}

/**
 * Reads a (possibly partial or absent) `mascot` config block as written in
 * `.taskin.json` and resolves it into flat noise settings with every schema
 * default applied. Passing `undefined`/`null` yields the conservative defaults,
 * so a project with no `mascot` block behaves exactly like one that opted every
 * field into its default — the mascot stays silent until explicitly enabled.
 *
 * @throws ZodError when the provided block violates {@link MascotConfigSchema}
 * @public
 * @example
 * ```ts
 * resolveMascotNoiseSettings({ reactions: { noise: { enabled: true } } });
 * // → { enabled: true, threshold: 0.06, debounceMs: 1500, sound: false,
 * //     phrase: 'Shhhhhh...', volume: 1 }
 * ```
 */
export const resolveMascotNoiseSettings = (mascot?: z.input<typeof MascotConfigSchema> | null): MascotNoiseSettings => {
  const { enabled, threshold, debounceMs, sustainMs, sustainRatio, sound, name, phrase, volume } =
    MascotConfigSchema.parse(mascot ?? {}).reactions.noise;
  return { enabled, threshold, debounceMs, sustainMs, sustainRatio, sound, name, phrase, volume };
};

/**
 * The concrete steps of a single "xiiu/shhh" reaction, already reconciled with
 * the user's accessibility and sound preferences. A consumer (e.g. the
 * `TaskinWithShhh` mascot component) reads this instead of re-deriving the
 * branches inline, so the acceptance criteria live in one tested place.
 *
 * @public
 */
export interface ShhhReactionPlan {
  /** Play the full animated reaction (moving mouth/mood, timed thought bubble). */
  animate: boolean;
  /** Play the optional short audio cue layered on the reaction. */
  playSound: boolean;
  /** Show the static "shh" badge instead of the animation — the reduced-motion fallback. */
  showBadge: boolean;
}

/**
 * Resolves how a single shhh reaction should play, honouring two independent
 * user preferences:
 *
 * - `prefersReducedMotion` swaps the animation for a static badge, so the mascot
 *   still gives feedback without motion (matching `prefers-reduced-motion:
 *   reduce`).
 * - `sound` gates the optional audio cue; when it is `false` only the visual
 *   reaction runs. Sound is orthogonal to motion — a reduced-motion user who
 *   opted into sound still hears the cue.
 *
 * @public
 * @example
 * ```ts
 * resolveShhhReactionPlan({ sound: false });
 * // → { animate: true, playSound: false, showBadge: false }
 * resolveShhhReactionPlan({ sound: true, prefersReducedMotion: true });
 * // → { animate: false, playSound: true, showBadge: true }
 * ```
 */
export const resolveShhhReactionPlan = (opts: { sound: boolean; prefersReducedMotion?: boolean }): ShhhReactionPlan => {
  const prefersReducedMotion = opts.prefersReducedMotion ?? false;
  return {
    animate: !prefersReducedMotion,
    playSound: opts.sound,
    showBadge: prefersReducedMotion,
  };
};

/**
 * Taskin configuration file schema (.taskin.json).
 * Root configuration for a Taskin project.
 *
 * @public
 */
export const TaskinConfigSchema = z.object({
  version: z.string(),
  automation: AutomationConfigSchema.optional(),
  provider: ProviderConfigSchema,
  /** Unified hook system for all commands */
  hooks: HookConfigSchema.optional(),
  /** Global hook execution settings */
  hookConfig: HookSettingsSchema.optional(),
  /** Notification system configuration */
  notifications: NotificationConfigSchema.optional(),
  /** Mascot behavior, including its reaction to ambient noise */
  mascot: MascotConfigSchema.optional(),
  /**
   * Labs features switched on in this project. Plain strings, not
   * {@link LabsFeatureSchema}: a feature that leaves labs (or a newer taskin's
   * one) must not make an older config invalid. Unknown entries are kept and
   * ignored.
   */
  labs: z.array(z.string()).optional(),
});
