import type { CommitLanguage } from '../commit-message';

/**
 * What to integrate, and where.
 *
 * @public
 */
export type TaskIntegrationRequest = {
  /** Branch of the task, e.g. `feat/task-014`. */
  readonly branch: string;
  /** Integration branch that receives it, e.g. `develop`. */
  readonly base: string;
  /** Message of the merge commit. */
  readonly message: string;
  /**
   * How many times the merge is built and sent before giving up, when the
   * remote keeps moving. Defaults to {@link DEFAULT_INTEGRATION_ATTEMPTS}.
   */
  readonly maxAttempts?: number;
  /** Build the merge and say what would happen; send and move nothing. */
  readonly dryRun?: boolean;
};

/**
 * Why a task branch was not integrated.
 *
 * @public
 */
export type TaskIntegrationRefusal =
  /** Neither a local `<branch>` nor `origin/<branch>` exists. */
  | 'branch-not-found'
  /** The local `<branch>` and `origin/<branch>` point at different commits. */
  | 'branch-differs-from-remote'
  /** Neither `origin/<base>` nor (without a remote) a local `<base>` exists. */
  | 'base-not-found'
  /** The remote could not be fetched: the merge would be built on a stale tip. */
  | 'fetch-failed'
  /** The local `<base>` has commits that `origin/<base>` does not have. */
  | 'base-diverged'
  /** The branch does not merge cleanly into the base; `detail` lists the files. */
  | 'conflict'
  /** The remote refused the merge for a reason other than a newer tip, or kept moving. */
  | 'push-refused'
  /** Git refused a step; `detail` carries what it said. */
  | 'git-refused';

/**
 * What happened to the local integration branch after the merge reached the
 * remote (or, without a remote, was created).
 *
 * @public
 */
export type LocalBaseUpdate =
  /** Fast-forwarded. `worktree` is where it is checked out, when it is. */
  | { readonly kind: 'updated'; readonly worktree?: string }
  /** It already pointed at the right commit. */
  | { readonly kind: 'up-to-date' }
  /** There is no local `<base>`: nothing to move. */
  | { readonly kind: 'absent' }
  /** Checked out somewhere with changes in the way; `detail` says what git said. */
  | { readonly kind: 'left-behind'; readonly worktree: string; readonly detail: string }
  /** Dry run: nothing was moved. */
  | { readonly kind: 'untouched' };

/**
 * What happened to the branch of a task.
 *
 * @public
 */
export type TaskIntegrationResult =
  | {
      readonly outcome: 'integrated';
      readonly branch: string;
      readonly base: string;
      /** The merge commit. */
      readonly merge: string;
      /** First parent of the merge: the tip of the integration branch it was built on. */
      readonly onto: string;
      /** Second parent of the merge: the tip of the task branch. */
      readonly tip: string;
      /** How many times the merge was built; more than one means the remote moved meanwhile. */
      readonly attempts: number;
      /** False without a remote, and on a dry run. */
      readonly pushed: boolean;
      readonly dryRun: boolean;
      readonly local: LocalBaseUpdate;
    }
  /** The tip of the task branch is already in the integration branch. */
  | {
      readonly outcome: 'already-integrated';
      readonly branch: string;
      readonly base: string;
      readonly local: LocalBaseUpdate;
    }
  /** Nothing was sent, and no branch or working tree was changed. */
  | {
      readonly outcome: 'refused';
      readonly branch: string;
      readonly base: string;
      readonly reason: TaskIntegrationRefusal;
      readonly detail: string;
    };

/**
 * Parts of the message of the merge commit.
 *
 * @public
 */
export type TaskIntegrationMessageParts = {
  readonly branch: string;
  readonly base: string;
  readonly language?: CommitLanguage;
};
