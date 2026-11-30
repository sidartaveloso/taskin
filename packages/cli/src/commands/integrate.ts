/**
 * `taskin integrate` — mesclar a branch de uma task revisada na branch de
 * integracao (task-263).
 *
 * Eram quatro comandos do guia, e o que mais se esquecia era atualizar a
 * branch de integracao local antes do merge: o merge saia com o primeiro pai
 * errado, e a promocao daquele merge levava duas tasks. Aqui o merge e montado
 * sobre a ponta do remoto, sem depender de onde a local esta nem de em que
 * branch a pessoa esta; o trabalho mora no `integrateTaskBranch`, do git-utils.
 */

import {
  buildTaskIntegrationMessage,
  DEFAULT_INTEGRATION_ATTEMPTS,
  integrateTaskBranch,
  type LocalBaseUpdate,
  type TaskIntegrationResult,
} from '@opentask/taskin-git-utils';
import { error, info, printHeader, success, warning } from '../lib/colors.js';
import { ConfigManager } from '../lib/config-manager.js';
import { requireTaskinProject } from '../lib/project-check.js';
import { resolveTaskProvider } from '../lib/provider-factory/index.js';
import { taskBranchName } from '../lib/task-branch/index.js';
import { defineCommand } from './define-command/index.js';
import { exigirTaskId } from './priority.js';

/** Integration branch of a project that configured none. */
export const DEFAULT_INTEGRATION_BRANCH = 'develop';

/** Environment variable with how many times the merge is rebuilt when the remote keeps moving. */
export const INTEGRATE_MAX_ATTEMPTS_ENV = 'TASKIN_INTEGRATE_MAX_ATTEMPTS';

interface IntegrateOptions {
  base?: string;
  branch?: string;
  message?: string;
  dryRun?: boolean;
}

export const integrateCommand = defineCommand({
  name: 'integrate <task-id>',
  description:
    '🔀 Merge the branch of a reviewed task into the integration branch, with a merge commit on top of the remote tip, and push',
  options: [
    { flags: '--base <branch>', description: 'Integration branch (default: the configured one, or develop)' },
    { flags: '--branch <branch>', description: 'Task branch (default: <type>/task-<id>)' },
    { flags: '-m, --message <message>', description: 'Message of the merge commit' },
    { flags: '--dry-run', description: 'Show what would be merged without pushing or moving any branch' },
  ],
  handler: async (taskId: string, options: IntegrateOptions) => {
    await integrateTask(taskId, options);
  },
});

/** How many attempts the environment asks for; the default when it asks for none, or for nonsense. */
export function integrationAttempts(env: NodeJS.ProcessEnv = process.env): number {
  const asked = Number(env[INTEGRATE_MAX_ATTEMPTS_ENV]);
  return Number.isInteger(asked) && asked > 0 ? asked : DEFAULT_INTEGRATION_ATTEMPTS;
}

export async function integrateTask(taskIdTexto: string, options: IntegrateOptions = {}): Promise<void> {
  requireTaskinProject();

  const taskId = exigirTaskId(taskIdTexto);
  printHeader(`Integrating Task ${taskId}`, '🔀');

  const { provider, projectRoot } = await resolveTaskProvider();
  const config = new ConfigManager(projectRoot);
  const behavior = config.getAutomationBehavior();
  const base = options.base ?? config.getIntegrationBranch() ?? DEFAULT_INTEGRATION_BRANCH;

  let branch = options.branch;
  if (!branch) {
    const task = await provider.findTask(taskId);
    if (!task) {
      error(`Task ${taskId} not found in TASKS/ directory. Name its branch with --branch to integrate it anyway.`);
      process.exit(1);
    }
    branch = taskBranchName(task.type, taskId, behavior.branchPrefixes);
  }

  const message = options.message ?? buildTaskIntegrationMessage({ branch, base, language: behavior.commitLanguage });

  const result = integrateTaskBranch(
    { branch, base, message, maxAttempts: integrationAttempts(), dryRun: options.dryRun },
    process.cwd(),
  );

  if (result.outcome === 'refused') {
    error(`${branch} was not integrated into ${base}: ${describeIntegrationRefusal(result)}`);
    info('Nothing was pushed, and no branch or working tree changed.');
    process.exit(1);
  }

  if (result.outcome === 'already-integrated') {
    info(`${branch} is already in ${base} — nothing to integrate.`);
    reportLocalBase(result.local, base);
    return;
  }

  const short = (commit: string): string => commit.slice(0, 8);
  if (result.dryRun) {
    info(`Dry run: ${branch} (${short(result.tip)}) merges cleanly into ${base} (${short(result.onto)}).`);
    info(`Merge commit message: ${message}`);
    info('Nothing was pushed, and no branch moved.');
    return;
  }

  success(`Merged ${branch} into ${base}: ${short(result.merge)} "${message}"`);
  info(
    `First parent: ${short(result.onto)} (${result.pushed ? `origin/${base}` : base}). Second parent: ${short(result.tip)}.`,
  );
  if (result.attempts > 1) {
    info(`origin/${base} moved meanwhile: the merge was rebuilt on the new tip (${result.attempts} attempts).`);
  }
  if (result.pushed) success(`Pushed to origin/${base}`);
  else warning(`There is no origin remote: the merge is only in the local ${base}.`);
  reportLocalBase(result.local, base);
}

function reportLocalBase(local: LocalBaseUpdate, base: string): void {
  switch (local.kind) {
    case 'updated':
      success(local.worktree ? `Local ${base} fast-forwarded, in ${local.worktree}` : `Local ${base} fast-forwarded`);
      return;
    case 'left-behind':
      warning(
        `The local ${base} was left where it was, in ${local.worktree}: ${local.detail}. ` +
          `Bring it up there with: git merge --ff-only origin/${base}`,
      );
      return;
    case 'absent':
    case 'up-to-date':
    case 'untouched':
      return;
  }
}

/** Why the branch was not integrated, with what to do about it. */
export function describeIntegrationRefusal(result: Extract<TaskIntegrationResult, { outcome: 'refused' }>): string {
  const { branch, base, detail } = result;
  switch (result.reason) {
    case 'branch-not-found':
      return `${detail}. Push the task branch, or name it with --branch.`;
    case 'branch-differs-from-remote':
      return `${detail}. Push it (or pull it) so that what is integrated is what was reviewed.`;
    case 'base-not-found':
      return `${detail}. Choose the integration branch with --base.`;
    case 'fetch-failed':
      return `origin/${base} could not be fetched (${detail}). Check the connection and that ${base} exists on the remote, or choose another with --base.`;
    case 'base-diverged':
      return `${detail}. Push them, or move them to a branch, before integrating.`;
    case 'conflict':
      return `it conflicts with ${base} in: ${detail}. Bring ${base} into ${branch}, resolve there, review again, and integrate.`;
    case 'push-refused':
      return `the push was refused (${detail}).`;
    case 'git-refused':
      return `git refused (${detail}). The merge is built with "git merge-tree --write-tree", which needs git 2.38 or newer.`;
  }
}
