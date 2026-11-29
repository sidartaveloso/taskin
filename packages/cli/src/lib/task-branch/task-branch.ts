import type { TaskBranchPlan, TaskBranchSituation } from './task-branch.types.js';

/**
 * Nome da branch da task: `<prefixo>/task-<id>`. O prefixo e o do tipo em
 * `automation.branchPrefixes`; sem ele, o proprio tipo.
 */
export function taskBranchName(
  taskType: string,
  taskId: string,
  prefixes: Readonly<Record<string, string>> = {},
): string {
  const prefix = (prefixes[taskType] ?? taskType).replace(/^\/+|\/+$/g, '');
  return prefix ? `${prefix}/task-${taskId}` : `task-${taskId}`;
}

/**
 * Decide se o `start` abre a branch da task.
 *
 * Abre quando a pessoa esta na branch de integracao, e a branch parte dela;
 * ou quando `--base` pede. Numa branch que nao e a de integracao, o `start`
 * segue onde esta: a pessoa ja escolheu onde trabalhar.
 */
export function planTaskBranch(situation: TaskBranchSituation): TaskBranchPlan {
  if (situation.enabled === false) return { kind: 'keep', reason: 'disabled' };

  const branch = taskBranchName(situation.taskType, situation.taskId, situation.prefixes);
  if (situation.base) return { kind: 'open', branch, base: situation.base };

  if (situation.currentBranch && situation.integrationBranches.includes(situation.currentBranch)) {
    return { kind: 'open', branch, base: situation.currentBranch };
  }
  return { kind: 'keep', reason: 'not-on-integration-branch' };
}
