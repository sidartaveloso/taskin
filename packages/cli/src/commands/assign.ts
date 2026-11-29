/**
 * `taskin assign` — trocar o responsavel de uma tarefa (task-269).
 *
 * Ate aqui se editava a linha `Assignee` a mao: sem conferencia contra
 * `.taskin/.taskin-users.json`, e sem o estado novo chegar ao quadro. A
 * conferencia mora no `TaskManager.assignTask`, a mesma do MCP; este comando
 * acrescenta o que e da CLI — o commit e, com `autoSync`, a publicacao, como
 * nas mudancas de status.
 *
 * `--unassign` tira o responsavel. E uma opcao, e nao uma palavra no lugar da
 * pessoa (`unassigned`, `A definir`): o argumento seria ora uma pessoa, ora um
 * comando, e a lista de palavras mudaria com o idioma.
 */

import { buildTaskAssigneeCommitMessage, GitService, type IGitService } from '@opentask/taskin-git-utils';
import { TaskManager } from '@opentask/taskin-task-manager';
import { error, info, success, warning } from '../lib/colors.js';
import { ConfigManager } from '../lib/config-manager.js';
import { requireTaskinProject } from '../lib/project-check.js';
import { resolveTaskProvider } from '../lib/provider-factory/index.js';
import { defineCommand } from './define-command/index.js';
import { exigirTaskId } from './priority.js';

interface AssignOptions {
  unassign?: boolean;
}

export const assignCommand = defineCommand({
  name: 'assign <task-id> [user]',
  description:
    '👤 Change who a task is assigned to — a registered id, name, or a spelling the user registry resolves — or take the assignee off with --unassign',
  options: [{ flags: '--unassign', description: 'Leave the task with no assignee' }],
  handler: async (taskId: string, user: string | undefined, options: AssignOptions) => {
    await assignTask(taskId, user, undefined, options);
  },
});

export async function assignTask(
  taskIdTexto: string,
  user: string | undefined,
  gitService?: IGitService,
  options: AssignOptions = {},
): Promise<void> {
  requireTaskinProject();

  if ((user === undefined) === !options.unassign) {
    error('Give exactly one: a user (`taskin assign 020 ana-souza`) or --unassign.');
    process.exit(1);
  }

  const taskId = exigirTaskId(taskIdTexto);
  const { provider, projectRoot } = await resolveTaskProvider();
  const manager = new TaskManager(provider);

  /*
   * O que a linha `Assignee` resolve, antes e depois: e assim que se sabe se
   * algo mudou, tanto na troca (o nome de exibicao ja e a mesma pessoa) quanto
   * na retirada (um marcador de "ninguem" ja e ninguem).
   */
  const antes = (await provider.findTask(taskId))?.assignee?.id;

  let assignee: string | null;
  try {
    const task = await manager.assignTask(taskId, user ?? null);
    assignee = task.assignee?.id ?? null;
  } catch (falha) {
    error(falha instanceof Error ? falha.message : String(falha));
    process.exit(1);
  }

  const depois = (await provider.findTask(taskId))?.assignee?.id;
  if (antes === depois) {
    info(
      assignee === null
        ? `Task ${taskId} already has no assignee — nothing written.`
        : `Task ${taskId} is already assigned to ${assignee} — nothing written.`,
    );
    return;
  }
  success(assignee === null ? `Task ${taskId} now has no assignee.` : `Task ${taskId} is now assigned to ${assignee}.`);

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
