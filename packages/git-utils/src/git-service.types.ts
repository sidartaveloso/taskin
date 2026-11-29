import type { SensitiveFinding } from './sensitive-changes';

/**
 * Outcome of {@link IGitService.commitWork}.
 *
 * @public
 */
export type WorkCommitResult =
  | { status: 'committed'; files: string[] }
  | { status: 'nothing-to-commit' }
  | { status: 'blocked'; findings: SensitiveFinding[] }
  | { status: 'failed' };

/**
 * Outcome of {@link IGitService.publishTaskStatusChange}.
 *
 * A failure carries the reason, so the command can say why the remote did not
 * get the status while the local change stays. `noRemote` marks a repository
 * without an `origin`: there is nowhere to publish, which is not a failure.
 *
 * @public
 */
export type TaskStatusPublishResult =
  | { published: true; reason?: never; noRemote?: never }
  | { published: false; reason: string; noRemote?: true };

/**
 * What to open as the branch of a task.
 *
 * @public
 */
export type TaskBranchRequest = {
  /** Branch of the task, e.g. `feat/task-014`. */
  readonly branch: string;
  /** Integration branch the task branch starts from, e.g. `develop`. */
  readonly base: string;
  /**
   * Task the branch is for (e.g. `014`). Its file (`TASKS/task-<id>-*.md`) has
   * to exist at the starting point: a branch cut from a base that does not
   * hold the task yet would leave the caller with no task to change.
   */
  readonly taskId?: string;
  /** Open the branch even with uncommitted changes in the working tree. */
  readonly force?: boolean;
};

/**
 * Why the branch of a task was not opened.
 *
 * @public
 */
export type TaskBranchRefusal =
  /** The working tree has uncommitted changes. */
  | 'dirty-working-tree'
  /** Neither `origin/<base>` nor a local `<base>` exists. */
  | 'base-not-found'
  /** The starting point does not hold the file of `taskId`. */
  | 'task-not-in-base'
  /** Git refused the switch; `detail` carries what it said. */
  | 'git-refused';

/**
 * What happened to the branch of a task.
 *
 * @public
 */
export type TaskBranchResult =
  /** Created from `from` (`origin/<base>`, or `<base>` without a remote) and checked out. */
  | { readonly outcome: 'created'; readonly branch: string; readonly from: string }
  /** It already existed: checked out as it was. */
  | { readonly outcome: 'switched'; readonly branch: string }
  /** Nothing changed: HEAD, the index and the working tree are as they were. */
  | {
      readonly outcome: 'refused';
      readonly branch: string;
      readonly reason: TaskBranchRefusal;
      readonly detail: string;
    };

/**
 * Git service interface for dependency injection and testing.
 * Provides high-level Git operations for task management.
 *
 * @public
 */
export interface IGitService {
  /**
   * Add files to Git staging area.
   * @param pattern - File pattern to add (e.g., "TASKS/*.md", ".")
   * @returns True if files were added successfully
   */
  addFiles(pattern: string): Promise<boolean>;

  /**
   * Create a Git commit with a message.
   * @param message - Commit message
   * @param paths - When given, only these paths are committed; everything
   *   else in the index stays staged and out of the commit. Without them the
   *   whole index is committed, whatever the user had staged included.
   * @returns True if commit was created successfully
   */
  commit(message: string, paths?: string[]): Promise<boolean>;

  /**
   * Add files and commit exactly those files, never the rest of the index.
   * @param pattern - File pattern to add (several separated by spaces)
   * @param message - Commit message
   * @returns True if operation succeeded
   */
  addAndCommit(pattern: string, message: string): Promise<boolean>;

  /**
   * Commit every change in the working tree (`git add -A`), unless one of
   * them looks sensitive: an environment file, a private key, a credentials
   * file, or an added line carrying a token. Then nothing is staged or
   * committed, and the findings are returned for the user to decide.
   * The commit body lists the files, so the subject never hides what went in.
   * @param message - Commit subject
   */
  commitWork(message: string): Promise<WorkCommitResult>;

  /**
   * Commit task status change with standardized message format.
   * @param taskId - Task identifier (e.g., "014")
   * @param status - New status (e.g., "in-progress", "paused", "done")
   * @returns True if commit was created successfully
   */
  commitTaskStatusChange(taskId: string, status: string): Promise<boolean>;

  /**
   * Commit task status change to a specific branch.
   * If defaultBranch is provided and different from current branch,
   * will temporarily switch to it, commit, and return to original branch.
   * @deprecated Stashes and checks out the branch, which fails from a worktree
   *   while another checkout has it open, and the stash is shared by every
   *   worktree. Use {@link IGitService.commitTaskStatusChange} on the current
   *   branch and {@link IGitService.publishTaskStatusChange} to publish.
   * @param taskId - Task identifier (e.g., "014")
   * @param status - New status (e.g., "in-progress", "paused", "done")
   * @param defaultBranch - Optional target branch for the commit
   * @returns True if commit was created successfully
   */
  commitTaskStatusChangeOnBranch(taskId: string, status: string, defaultBranch?: string): Promise<boolean>;

  /**
   * Publish a task status change straight to `origin/<defaultBranch>`, the
   * status board every clone and worktree reads.
   *
   * Builds the commit with plumbing on top of a freshly fetched
   * `origin/<defaultBranch>`, carrying only the task file
   * (`TASKS/task-<id>-*.md`) and `TASKS/assets/task-<id>/`, and pushes the sha.
   * HEAD, the index, the working tree, the stash and the local
   * `<defaultBranch>` are left untouched, so it works from a worktree whose
   * main checkout has the default branch open. A non-fast-forward push is
   * rebuilt over the new remote tip, up to three attempts.
   * @param taskId - Task identifier (e.g., "014")
   * @param status - New status (e.g., "in-progress", "done")
   * @param defaultBranch - Remote branch that holds the status board
   */
  publishTaskStatusChange(taskId: string, status: string, defaultBranch: string): Promise<TaskStatusPublishResult>;

  /**
   * Publish a task that was just created to `origin/<defaultBranch>`, the
   * board every clone and worktree reads, from whatever branch is checked out.
   *
   * Works like {@link IGitService.publishTaskStatusChange}: the commit is
   * built over a freshly fetched `origin/<defaultBranch>` with only the task
   * files and pushed by sha. The current branch is not rebased, and the local
   * `<defaultBranch>` is never pushed, so commits it holds and nobody sent
   * stay where they are. When HEAD is already that commit (the remote tip plus
   * the task files), HEAD itself is pushed, and a checkout of the default
   * branch ends level with the remote.
   * @param taskId - Task identifier (e.g., "014")
   * @param message - Commit message
   * @param defaultBranch - Remote branch that holds the board
   */
  publishNewTask(taskId: string, message: string, defaultBranch: string): Promise<TaskStatusPublishResult>;

  /**
   * Publish any other change to an existing task — its assignee, for one — to
   * `origin/<defaultBranch>`, with the given message.
   *
   * The same plumbing as {@link IGitService.publishNewTask}: only the task
   * files travel, over a freshly fetched remote tip, pushed by sha.
   * @param taskId - Task identifier (e.g., "014")
   * @param message - Commit message
   * @param defaultBranch - Remote branch that holds the board
   */
  publishTaskChange(taskId: string, message: string, defaultBranch: string): Promise<TaskStatusPublishResult>;

  /**
   * Open the branch of a task: create it from the integration branch of the
   * remote, or switch to it when it already exists.
   *
   * A new branch starts from `origin/<base>` after a fetch, never from the
   * local `<base>`, so it does not carry commits nobody published, and it
   * works while another worktree has `<base>` checked out. Without a remote,
   * it starts from the local `<base>`. It is created without an upstream:
   * a bare `git push` must not aim at the integration branch.
   *
   * Refuses, changing nothing, with a dirty working tree (unless `force`),
   * when the base does not exist, or when the base does not hold the
   * file of `taskId`.
   */
  openTaskBranch(request: TaskBranchRequest): Promise<TaskBranchResult>;

  /**
   * Check if repository has uncommitted changes.
   * @returns True if there are uncommitted changes
   */
  hasUncommittedChanges(): Promise<boolean>;

  /**
   * Get current Git branch name.
   * @returns Branch name or empty string if not in a repo
   */
  getCurrentBranch(): Promise<string>;

  /**
   * Check if current directory is a Git repository.
   * @returns True if in a Git repository
   */
  isGitRepository(): Promise<boolean>;

  /**
   * Create a new branch and switch to it.
   * @param branchName - Name of the new branch
   * @param baseBranch - Optional base branch (defaults to current)
   * @returns True if branch was created successfully
   */
  createBranch(branchName: string, baseBranch?: string): Promise<boolean>;

  /**
   * Switch to an existing branch.
   * @param branchName - Name of the branch to switch to
   * @returns True if checkout succeeded
   */
  checkoutBranch(branchName: string): Promise<boolean>;

  /**
   * Fetch from a remote repository.
   * @param remote - Remote name (defaults to 'origin')
   * @returns True if fetch succeeded
   */
  fetch(remote?: string): Promise<boolean>;

  /**
   * Rebase current branch onto another branch.
   * @param branch - Branch to rebase onto (e.g., 'origin/tasks')
   * @returns True if rebase succeeded
   */
  rebase(branch: string): Promise<boolean>;

  /**
   * Push current branch to a remote repository.
   * @param branch - Branch to push
   * @param remote - Remote name (defaults to 'origin')
   * @returns True if push succeeded
   */
  push(branch: string, remote?: string): Promise<boolean>;

  /**
   * Abort current rebase operation.
   * @returns True if abort succeeded
   */
  abortRebase(): Promise<boolean>;

  /**
   * Checkout files from another branch into the working directory.
   * Equivalent to `git checkout <branch> -- <pattern>`.
   * @param branch - Source branch to checkout from
   * @param pattern - File pattern to checkout
   * @returns True if checkout succeeded
   */
  checkoutFile(branch: string, pattern: string): Promise<boolean>;
}
