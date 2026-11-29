/**
 * start command - Start a task
 */

import {
  buildTaskStatusCommitMessage,
  GitService,
  type IGitService,
  type TaskBranchResult,
} from '@opentask/taskin-git-utils';
import { TaskManager } from '@opentask/taskin-task-manager';
import path from 'path';
import { resolveCiSkipTag } from '../lib/ci-skip-tag/index.js';
import { colors, error, info, printHeader, success } from '../lib/colors.js';
import { ConfigManager } from '../lib/config-manager.js';
import { sendTaskNotification } from '../lib/notification/notify-helper.js';
import { requireTaskinProject } from '../lib/project-check.js';
import { resolveTaskProvider } from '../lib/provider-factory/index.js';
import { playSound } from '../lib/sound-player.js';
import { isStatusCommitted, recordTaskStatusChange, reportStatusChangeRecord } from '../lib/status-commit/index.js';
import { statusPublishHint } from '../lib/status-publish-hint/index.js';
import { planTaskBranch, type TaskBranchPlan } from '../lib/task-branch/index.js';
import { normalizeTaskId } from '../lib/task-id.js';
import { defineCommand } from './define-command/index.js';

interface StartTaskOptions {
  force?: boolean;
  base?: string;
  /** `false` com --no-branch: o start fica na branch em que a pessoa esta. */
  branch?: boolean;
  sound?: boolean;
  dryRun?: boolean;
  /** `false` com --no-skip-ci: nao marca o commit de status. */
  skipCi?: boolean;
}

export const startCommand = defineCommand({
  name: 'start <task-id>',
  description: '🚀 Start working on a task',
  alias: 'begin',
  options: [
    {
      flags: '-f, --force',
      description: 'Open the task branch even with uncommitted changes',
    },
    {
      flags: '-b, --base <branch>',
      description: 'Branch the task branch starts from (default: the integration branch you are on)',
    },
    {
      flags: '--no-branch',
      description: 'Stay on the current branch instead of opening the task branch',
    },
    {
      flags: '--no-sound',
      description: 'Disable start sound',
    },
    {
      flags: '--dry-run',
      description: 'Show what would be executed without running',
    },
    {
      flags: '--no-skip-ci',
      description: 'Write the status commit without the CI-skip tag',
    },
  ],
  handler: async (taskId: string, options: StartTaskOptions) => {
    await startTask(taskId, options);
  },
});

export async function startTask(taskId: string, options: StartTaskOptions, gitService?: IGitService): Promise<void> {
  // Check if project is initialized
  requireTaskinProject();

  printHeader(`Starting Task ${taskId}`, '🚀');

  // Normalize task ID
  const normalizedId = normalizeTaskId(taskId);
  if (!normalizedId) {
    error(`'${taskId}' is not a task id. Expected something like 020 or task-020.`);
    process.exit(1);
  }

  const { provider: taskProvider, userRegistry, projectRoot: monorepoRoot } = await resolveTaskProvider();

  const taskManager = new TaskManager(taskProvider);

  // Find task
  const task = await taskProvider.findTask(normalizedId);

  if (!task) {
    error(`Task ${normalizedId} not found in TASKS/ directory`);
    process.exit(1);
  }

  info(`Found task: ${task.title}`);
  info(`Current status: ${task.status}`);

  // Load automation config. Read before the dry run so the preview shows the
  // commit this project would actually make, tag included.
  const configManager = new ConfigManager(monorepoRoot);
  const behavior = configManager.getAutomationBehavior();
  const ciSkipTag = resolveCiSkipTag(behavior.ciSkipTag, options.skipCi);
  const statusCommitMessage = buildTaskStatusCommitMessage({
    taskId: normalizedId,
    status: 'in-progress',
    ciSkipTag,
    language: behavior.commitLanguage,
  });

  // The task branch: opened from the integration branch, or left as it is.
  const git = gitService ?? new GitService(process.cwd(), { ciSkipTag, commitLanguage: behavior.commitLanguage });
  const currentBranch = await git.getCurrentBranch();
  const integrationBranch = configManager.getIntegrationBranch();
  const branchPlan = planTaskBranch({
    currentBranch,
    integrationBranches: integrationBranch ? [integrationBranch] : [],
    taskId: normalizedId,
    taskType: task.type,
    prefixes: behavior.branchPrefixes,
    base: options.base,
    enabled: options.branch,
  });

  // Dry run mode - show what would be executed
  if (options.dryRun) {
    console.log();
    info('🔍 Dry run mode - showing what would be executed:');
    console.log();

    info('Status change:');
    console.log(colors.secondary(`  - Task status: ${task.status} → in-progress`));
    console.log();

    info('Git operations:');
    console.log(colors.secondary(`  - ${describeBranchPlan(branchPlan, currentBranch)}`));
    console.log(
      colors.secondary(
        `  - Commit status: git add TASKS/task-${normalizedId}-*.md && git commit -m "${statusCommitMessage}"`,
      ),
    );
    console.log();

    info('Dry run complete');
    return;
  }

  // Check if task is already in progress
  if (task.status === 'in-progress') {
    error('Task is already in progress');
    process.exit(1);
  }

  // Check if task is done
  if (task.status === 'done') {
    error('Task is already done');
    process.exit(1);
  }

  // Open the task branch before anything is written, so the status commit
  // lands on it and a refusal leaves the task as it was.
  let openedBranch: TaskBranchResult | undefined;
  if (branchPlan.kind === 'open') {
    openedBranch = await git.openTaskBranch({
      branch: branchPlan.branch,
      base: branchPlan.base,
      taskId: normalizedId,
      force: options.force,
    });
    if (openedBranch.outcome === 'refused') {
      error(`Task branch ${openedBranch.branch} was not opened: ${describeBranchRefusal(openedBranch)}`);
      info('The task was not started. Nothing changed.');
      process.exit(1);
    }
    success(
      openedBranch.outcome === 'created'
        ? `Created branch ${openedBranch.branch} from ${openedBranch.from}`
        : `Switched to the existing branch ${openedBranch.branch}`,
    );
  }

  // Ensure the current user exists in the registry. After the branch, because
  // registering a new person writes a file, and the branch needs a clean tree.
  await userRegistry.ensureCurrentUser();

  // Start the task
  info('Starting task...');
  const updatedTask = await taskManager.startTask(task.id);

  success(`Task ${updatedTask.id} started successfully!`);
  success(`Status changed to: ${updatedTask.status}`);

  const record = await recordTaskStatusChange(git, normalizedId, 'in-progress', behavior);
  reportStatusChangeRecord(record, behavior.defaultBranch);

  const publishHint =
    record.outcome === 'published'
      ? undefined
      : await statusPublishHint({
          provider: taskProvider,
          git,
          level: configManager.getAutomationLevel(),
          taskId: normalizedId,
          message: statusCommitMessage,
          committed: isStatusCommitted(record),
        });

  console.log();

  const steps = [
    ...(publishHint ? [`Publish the task status: ${publishHint}`] : []),
    ...(branchPlan.kind === 'keep' && branchPlan.reason === 'not-on-integration-branch' && !currentBranch
      ? ['Create a branch for the task: the HEAD is detached']
      : []),
    'Start coding! 💻',
    'Use "taskin pause" to save progress',
  ];
  info(behavior.autoCommitStatusChange ? 'Next steps:' : 'Next steps (suggestions):');
  steps.forEach((step, index) => {
    console.log(colors.secondary(`  ${index + 1}. ${step}`));
  });
  console.log();

  // Send notification
  await sendTaskNotification(configManager, 'task:start', normalizedId, task.title);

  // Play start sound if not disabled
  if (options.sound !== false) {
    playSound('start');
  }
}

function describeBranchPlan(plan: TaskBranchPlan, currentBranch: string): string {
  if (plan.kind === 'open') {
    return `Task branch: git fetch origin ${plan.base} && git switch --no-track -c ${plan.branch} origin/${plan.base} (or switch to ${plan.branch}, if it exists)`;
  }
  const where = currentBranch || 'the detached HEAD';
  return plan.reason === 'disabled'
    ? `Task branch: none (--no-branch), stays on ${where}`
    : `Task branch: none, stays on ${where}, which is not an integration branch`;
}

function describeBranchRefusal(refusal: Extract<TaskBranchResult, { outcome: 'refused' }>): string {
  switch (refusal.reason) {
    case 'dirty-working-tree':
      return `the working tree has uncommitted changes (${refusal.detail}). Commit them, or use --force to carry them along, or --no-branch to stay here.`;
    case 'base-not-found':
      return `${refusal.detail}. Choose another base with --base <branch>.`;
    case 'task-not-in-base':
      return `${refusal.detail}. Publish the task there first, or use --no-branch to stay here.`;
    case 'git-refused':
      return refusal.detail;
  }
}
