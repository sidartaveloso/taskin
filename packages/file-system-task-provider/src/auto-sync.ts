import { appendCiSkipTag, type IGitService, type TaskStatusPublishResult } from '@opentask/taskin-git-utils';

// ============================================================================
// Types
// ============================================================================

export interface SyncConfig {
  autoSync: boolean;
  defaultBranch?: string;
  /** Tag appended to the commits this module writes. Defaults to `[skip ci]`; empty means none. */
  ciSkipTag?: string;
}

export interface PushAfterCreateOptions {
  taskId: string;
  title: string;
  defaultBranch: string;
  /** Tag appended to the commit. Defaults to `[skip ci]`; empty means none. */
  ciSkipTag?: string;
}

/** O que o `pushAfterCreate` fez com a task nova. */
export interface PushAfterCreateResult {
  /** A task ficou num commit da branch corrente. */
  committed: boolean;
  /** Se chegou a `origin/<defaultBranch>`, e por que nao, quando nao chegou. */
  publication: TaskStatusPublishResult;
}

export interface GetNextTaskNumberOptions {
  autoSync: boolean;
  localCount: number;
  remoteCount: number;
}

export interface SquashTaskFileOnDoneOptions {
  taskId: string;
  defaultBranch: string;
  originBranch?: string;
  /** Tag appended to the squash commit. Defaults to `[skip ci]`; empty means none. */
  ciSkipTag?: string;
}

export interface CreateTaskWithSyncResult {
  taskId: string;
}

// ============================================================================
// Constants
// ============================================================================

const MAX_RETRY_ATTEMPTS = 3;

function isNonFastForwardError(error: unknown): boolean {
  if (error instanceof Error) {
    return error.message.toLowerCase().includes('non-fast-forward');
  }
  return false;
}

// ============================================================================
// syncBeforeCreate — Ciclo 3
// ============================================================================

/**
 * Busca o remoto antes de numerar, para a numeracao enxergar as tasks de
 * `origin/<defaultBranch>`.
 *
 * So busca. A branch de quem chamou nao sofre rebase (task-257): a task nova
 * vai para o quadro por `publishNewTask`, que nao depende de a branch corrente
 * estar em dia com a `defaultBranch`.
 */
export async function syncBeforeCreate(git: IGitService, config: SyncConfig): Promise<void> {
  if (!config.autoSync || !config.defaultBranch) {
    if (config.autoSync && !config.defaultBranch) {
      console.warn('autoSync is enabled but no defaultBranch is configured. Nothing will be synced.');
    }
    return;
  }

  const fetchOk = await safeCall(() => git.fetch());
  if (!fetchOk) {
    throw new Error('Fetch failed. Check your network connection.');
  }
}

async function safeCall<T>(fn: () => Promise<T>): Promise<T | false> {
  try {
    return await fn();
  } catch {
    return false;
  }
}

// ============================================================================
// pushAfterCreate — Ciclo 5
// ============================================================================

/**
 * Registra a task nova: um commit na branch corrente, restrito ao arquivo da
 * task, e a publicacao em `origin/<defaultBranch>`.
 *
 * A publicacao monta o commit sobre a ponta do remoto e envia por sha
 * (`publishNewTask`). A ref local da `defaultBranch` nunca e enviada, entao a
 * task chega ao quadro a partir de qualquer branch e nada que estava so na
 * maquina sai junto (task-257). O commit local espelha o publicado: a branch
 * continua recebendo a `defaultBranch` por merge ou rebase sem conflito.
 */
export async function pushAfterCreate(
  git: IGitService,
  options: PushAfterCreateOptions,
): Promise<PushAfterCreateResult> {
  const pattern = `TASKS/task-${options.taskId}-*.md`;
  const message = appendCiSkipTag(`docs(TASKS): task-${options.taskId} - ${options.title}`, options.ciSkipTag);

  const committed = await git.addAndCommit(pattern, message);
  const publication = await git.publishNewTask(options.taskId, message, options.defaultBranch);

  return { committed, publication };
}

// ============================================================================
// getNextTaskNumberAfterSync — Ciclo 4
// ============================================================================

export async function getNextTaskNumberAfterSync(options: GetNextTaskNumberOptions): Promise<number> {
  const maxLocal = options.localCount;
  const maxRemote = options.remoteCount;

  if (options.autoSync) {
    const maxNumber = Math.max(maxLocal, maxRemote);
    return maxNumber + 1;
  }

  return maxLocal + 1;
}

// ============================================================================
// createTaskWithSync — Ciclo 6
// ============================================================================

export async function createTaskWithSync(
  git: IGitService,
  config: SyncConfig,
  taskOptions: { title: string; type: string },
): Promise<CreateTaskWithSyncResult> {
  await syncBeforeCreate(git, config);

  const nextNumber = await getNextTaskNumberAfterSync({
    autoSync: config.autoSync,
    localCount: 0,
    remoteCount: 0,
  });

  const taskId = String(nextNumber).padStart(3, '0');

  if (config.autoSync && config.defaultBranch) {
    await pushAfterCreate(git, {
      taskId,
      title: taskOptions.title,
      defaultBranch: config.defaultBranch,
      ciSkipTag: config.ciSkipTag,
    });
  }

  return { taskId };
}

// ============================================================================
// squashTaskFileOnDone — Ciclo 7
// ============================================================================

export async function squashTaskFileOnDone(git: IGitService, options: SquashTaskFileOnDoneOptions): Promise<boolean> {
  if (!options.originBranch) {
    return false;
  }

  const currentBranch = await git.getCurrentBranch();
  const originBranch: string = options.originBranch;
  const pattern = `TASKS/task-${options.taskId}-*.md`;
  const assetsPattern = `TASKS/assets/task-${options.taskId}/`;

  const coResult = await git.checkoutBranch(originBranch);
  if (!coResult) {
    await git.checkoutBranch(currentBranch);
    return false;
  }

  try {
    const patternsToAdd: string[] = [];

    const fileOk = await git.checkoutFile(options.defaultBranch, pattern);
    if (fileOk) {
      patternsToAdd.push(pattern);
    }

    const assetsOk = await git.checkoutFile(options.defaultBranch, assetsPattern);
    if (assetsOk) {
      patternsToAdd.push(assetsPattern);
    }

    if (patternsToAdd.length === 0) {
      await git.checkoutBranch(currentBranch);
      return false;
    }

    const combinedPattern = patternsToAdd.join(' ');
    const addOk = await git.addFiles(combinedPattern);
    if (!addOk) {
      await git.checkoutBranch(currentBranch);
      return false;
    }

    const message = appendCiSkipTag(`docs(TASKS): task-${options.taskId} - done`, options.ciSkipTag);
    // So os caminhos da task: o checkout trouxe junto o que estava staged.
    const commitOk = await git.commit(message, patternsToAdd);
    if (!commitOk) {
      await git.checkoutBranch(currentBranch);
      return false;
    }

    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
      if (attempt > 1) {
        await safeCall(() => git.fetch());
        await safeCall(() => git.rebase(`origin/${originBranch}`));
      }

      const pushOk = await safeCall(() => git.push(originBranch));
      if (pushOk === true) {
        await git.checkoutBranch(currentBranch);
        return true;
      }

      if (attempt >= MAX_RETRY_ATTEMPTS) {
        await git.checkoutBranch(currentBranch);
        throw new Error(`Squash push rejected after ${MAX_RETRY_ATTEMPTS} retries.`);
      }
    }

    await git.checkoutBranch(currentBranch);
    throw new Error(`Squash push rejected after ${MAX_RETRY_ATTEMPTS} retries.`);
  } catch (error: unknown) {
    await git.checkoutBranch(currentBranch);
    if (error instanceof Error) {
      throw error;
    }
    return false;
  }
}
