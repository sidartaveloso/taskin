/**
 * A branch da task, decidida pelo `taskin start` (task-261).
 */

/** O que o `start` sabe na hora de decidir. */
export type TaskBranchSituation = {
  /** Branch em que a pessoa esta; vazio com o HEAD destacado. */
  readonly currentBranch: string;
  /**
   * Branches de integracao do projeto. Hoje e uma so: a `baseBranch` dos
   * hooks, ou a `originBranch`, ou a `defaultBranch`, a primeira configurada.
   */
  readonly integrationBranches: readonly string[];
  readonly taskId: string;
  readonly taskType: string;
  /** Prefixo por tipo de task (`automation.branchPrefixes`). */
  readonly prefixes?: Readonly<Record<string, string>>;
  /** `--base <branch>`: pede a branch e escolhe de onde ela parte. */
  readonly base?: string;
  /** `false` com `--no-branch`. */
  readonly enabled?: boolean;
};

/** Por que o `start` fica na branch em que a pessoa esta. */
export type TaskBranchKeepReason =
  /** `--no-branch`. */
  | 'disabled'
  /** A pessoa ja esta numa branch que nao e a de integracao. */
  | 'not-on-integration-branch';

export type TaskBranchPlan =
  | { readonly kind: 'open'; readonly branch: string; readonly base: string }
  | { readonly kind: 'keep'; readonly reason: TaskBranchKeepReason };
