/**
 * O que acontece com uma troca de responsavel, nas duas portas que a fazem:
 * `taskin assign` e o `assign_task` do MCP (task-269).
 *
 * O mesmo desenho do `status-commit`: o commit vai para a branch corrente,
 * restrito ao arquivo da task, e, com `autoSync` e `defaultBranch`, a mesma
 * mudanca e publicada em `origin/<defaultBranch>`, o quadro que todo clone e
 * worktree le. Um lugar so, para que as duas portas deixem o mesmo historico.
 */

import { buildTaskAssigneeCommitMessage, type IGitService } from '@opentask/taskin-git-utils';
import type { TaskId } from '@opentask/taskin-types';
import { success, warning } from '../colors.js';
import type { AutomationBehavior } from '../config-manager.js';
import { isStatusCommitted, type StatusChangeRecord } from '../status-commit/index.js';

/** O que foi feito com a troca de responsavel: os mesmos desfechos de uma mudanca de status. */
export type AssigneeChangeRecord = StatusChangeRecord;

/**
 * @param assignee - O id de registro do novo responsavel, ou `null` quando a task ficou sem ninguem
 */
export async function recordTaskAssigneeChange(
  git: IGitService,
  taskId: TaskId,
  assignee: string | null,
  behavior: AutomationBehavior,
): Promise<AssigneeChangeRecord> {
  if (!behavior.autoCommitStatusChange) return { outcome: 'not-recorded' };

  const message = buildTaskAssigneeCommitMessage({
    taskId,
    assignee,
    ciSkipTag: behavior.ciSkipTag,
    language: behavior.commitLanguage,
  });
  const committed = await git.addAndCommit(`TASKS/task-${taskId}-*.md`, message);

  if (!behavior.autoSync || !behavior.defaultBranch) {
    return committed ? { outcome: 'committed' } : { outcome: 'commit-failed' };
  }

  const publication = await git.publishTaskChange(taskId, message, behavior.defaultBranch);
  if (publication.noRemote) {
    return committed ? { outcome: 'committed' } : { outcome: 'commit-failed' };
  }
  return publication.published
    ? { outcome: 'published', committed }
    : { outcome: 'not-published', committed, reason: publication.reason };
}

export function reportAssigneeChangeRecord(record: AssigneeChangeRecord, defaultBranch?: string): void {
  if (isStatusCommitted(record)) success('Auto-committed assignee change');

  if (record.outcome === 'published') {
    success(`Assignee published to origin/${defaultBranch}`);
  } else if (record.outcome === 'not-published') {
    warning(`Assignee not published to origin/${defaultBranch}: ${record.reason}`);
    warning(
      record.committed
        ? 'The assignee stays committed on this branch.'
        : 'The assignee stays changed in the working tree, uncommitted.',
    );
  }
}
