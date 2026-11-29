/**
 * `taskin assign` — trocar o responsavel de uma tarefa (task-269).
 *
 * Ate aqui se editava a linha `Assignee` a mao: sem conferencia contra
 * `.taskin/.taskin-users.json`, e sem o estado novo chegar ao quadro. A
 * conferencia mora no `TaskManager.assignTask`, a mesma do MCP; este comando
 * acrescenta o que e da CLI — o commit e, com `autoSync`, a publicacao, como
 * nas mudancas de status.
 */

import { buildTaskAssigneeCommitMessage, GitService, type IGitService } from '@opentask/taskin-git-utils';
import { TaskManager } from '@opentask/taskin-task-manager';
import { error, info, success, warning } from '../lib/colors.js';
import { ConfigManager } from '../lib/config-manager.js';
import { requireTaskinProject } from '../lib/project-check.js';
import { resolveTaskProvider } from '../lib/provider-factory/index.js';
import { defineCommand } from './define-command/index.js';
import { exigirTaskId } from './priority.js';

export const assignCommand = defineCommand({
  name: 'assign <task-id> <user>',
  description: '👤 Change who a task is assigned to — a registered id, name, or a spelling the user registry resolves',
  handler: async (taskId: string, user: string) => {
    await assignTask(taskId, user);
  },
});

export async function assignTask(taskIdTexto: string, user: string, gitService?: IGitService): Promise<void> {
  requireTaskinProject();

  const taskId = exigirTaskId(taskIdTexto);
  const { provider, projectRoot } = await resolveTaskProvider();
  const manager = new TaskManager(provider);

  const antes = (await provider.findTask(taskId))?.assignee?.id;

  let assignee: string;
  try {
    const task = await manager.assignTask(taskId, user);
    assignee = task.assignee?.id ?? user;
  } catch (falha) {
    error(falha instanceof Error ? falha.message : String(falha));
    process.exit(1);
  }

  if (antes === assignee) {
    info(`Task ${taskId} is already assigned to ${assignee} — nothing written.`);
    return;
  }
  success(`Task ${taskId} is now assigned to ${assignee}.`);

  const behavior = new ConfigManager(projectRoot).getAutomationBehavior();
  if (!behavior.autoCommitStatusChange) return;

  const { ciSkipTag } = behavior;
  const message = buildTaskAssigneeCommitMessage({ taskId, assignee, ciSkipTag, language: behavior.commitLanguage });
  const git = gitService ?? new GitService(process.cwd(), { ciSkipTag, commitLanguage: behavior.commitLanguage });

  const committed = await git.addAndCommit(`TASKS/task-${taskId}-*.md`, message);
  if (committed) success('Auto-committed assignee change');

  if (behavior.autoSync && !behavior.defaultBranch) {
    warning(
      'autoSync is enabled but no defaultBranch is configured. Nothing will be synced. Set it with: taskin config --default-branch <branch>',
    );
  }
  if (!behavior.autoSync || !behavior.defaultBranch) return;

  const publication = await git.publishTaskChange(taskId, message, behavior.defaultBranch);
  if (publication.published) {
    success(`Assignee published to origin/${behavior.defaultBranch}`);
  } else if (!publication.noRemote) {
    warning(`Assignee not published to origin/${behavior.defaultBranch}: ${publication.reason}`);
  }
}
