import { execFileSync } from 'child_process';
import { resolveCommitLanguage } from '../commit-message';
import type {
  LocalBaseUpdate,
  TaskIntegrationMessageParts,
  TaskIntegrationRefusal,
  TaskIntegrationRequest,
  TaskIntegrationResult,
} from './task-integration.types';

/**
 * How many times the merge is built and sent when the remote keeps moving.
 *
 * @public
 */
export const DEFAULT_INTEGRATION_ATTEMPTS = 3;

const REMOTE = 'origin';

const SUBJECTS = {
  en: (branch: string, base: string) => `chore: integrate ${branch} into ${base}`,
  'pt-BR': (branch: string, base: string) => `chore: integra ${branch} no ${base}`,
} as const;

/**
 * Message of the merge commit that integrates a task branch.
 *
 * It carries no CI-skip tag: the merge is the change reaching the integration
 * branch, and that is what CI is there to check.
 *
 * @public
 */
export function buildTaskIntegrationMessage(parts: TaskIntegrationMessageParts): string {
  return SUBJECTS[resolveCommitLanguage(parts.language)](parts.branch, parts.base);
}

/**
 * Integrates the branch of a task into the integration branch, with a merge
 * commit whose first parent is the tip of the integration branch **on the
 * remote**.
 *
 * The merge is built from the two commits, without a working tree
 * (`git merge-tree` and `git commit-tree`), and sent as it is. So:
 *
 * - it runs from any worktree, on any branch, with or without local changes;
 * - a stale local integration branch cannot become the first parent;
 * - when someone integrates first and the push is refused, there is nothing to
 *   undo: the merge is built again on the new tip.
 *
 * After the push, the local integration branch is fast-forwarded to the merge,
 * wherever it is checked out. Without a remote the merge is built on the local
 * branch and nothing is sent.
 *
 * Git hooks do not run for a commit built this way. Needs git 2.38 or newer.
 *
 * @public
 */
export function integrateTaskBranch(
  request: TaskIntegrationRequest,
  cwd: string = process.cwd(),
): TaskIntegrationResult {
  const { branch, base, message, dryRun = false } = request;
  const maxAttempts = Math.max(1, Math.floor(request.maxAttempts ?? DEFAULT_INTEGRATION_ATTEMPTS));
  const git = (...args: string[]): string => run(cwd, args);
  const refused = (reason: TaskIntegrationRefusal, detail: string): TaskIntegrationResult => ({
    outcome: 'refused',
    branch,
    base,
    reason,
    detail,
  });

  const remote = hasRemote(cwd);
  const localBase = `refs/heads/${base}`;
  const remoteBase = `refs/remotes/${REMOTE}/${base}`;

  if (remote) {
    const fetched = fetchBase(cwd, base);
    if (fetched !== undefined) return refused('fetch-failed', fetched);
    try {
      git('fetch', REMOTE, `+refs/heads/${branch}:refs/remotes/${REMOTE}/${branch}`);
    } catch {
      // The task branch may exist only here: the refs below decide.
    }
  }

  const localTip = resolve(cwd, `refs/heads/${branch}`);
  const remoteTip = remote ? resolve(cwd, `refs/remotes/${REMOTE}/${branch}`) : undefined;
  if (localTip && remoteTip && localTip !== remoteTip) {
    return refused(
      'branch-differs-from-remote',
      `${branch} is at ${short(localTip)} here and at ${short(remoteTip)} on ${REMOTE}`,
    );
  }
  const tip = localTip ?? remoteTip;
  if (!tip) return refused('branch-not-found', `neither ${branch} nor ${REMOTE}/${branch} exists`);

  const baseRef = remote ? remoteBase : localBase;
  let onto = resolve(cwd, baseRef);
  if (!onto) {
    return refused(
      'base-not-found',
      remote ? `${REMOTE}/${base} does not exist` : `there is no remote and no local ${base}`,
    );
  }

  const localBaseTip = resolve(cwd, localBase);
  if (remote && localBaseTip && !isAncestor(cwd, localBaseTip, onto)) {
    const ahead = git('rev-list', '--count', `${onto}..${localBaseTip}`).trim();
    return refused('base-diverged', `the local ${base} has ${ahead} commit(s) that ${REMOTE}/${base} does not have`);
  }

  if (isAncestor(cwd, tip, onto)) {
    return {
      outcome: 'already-integrated',
      branch,
      base,
      local: dryRun ? { kind: 'untouched' } : moveLocalBase(cwd, base, onto),
    };
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const merged = mergeCommit(cwd, onto, tip, message);
    if (merged.kind === 'conflict') return refused('conflict', merged.files.join(', '));
    if (merged.kind === 'failed') return refused('git-refused', merged.detail);

    const integrated = (pushed: boolean, local: LocalBaseUpdate): TaskIntegrationResult => ({
      outcome: 'integrated',
      branch,
      base,
      merge: merged.commit,
      onto: onto as string,
      tip,
      attempts: attempt,
      pushed,
      dryRun,
      local,
    });

    if (dryRun) return integrated(false, { kind: 'untouched' });
    if (!remote) return integrated(false, moveLocalBase(cwd, base, merged.commit));

    try {
      git('push', REMOTE, `${merged.commit}:refs/heads/${base}`);
      return integrated(true, moveLocalBase(cwd, base, merged.commit));
    } catch (error) {
      // Refused. If the remote moved, someone integrated first: build the
      // merge again on the new tip. Otherwise the refusal is about something
      // a new merge would not change (permission, a protected branch).
      const refusal = errorText(error);
      const fetched = fetchBase(cwd, base);
      if (fetched !== undefined) return refused('fetch-failed', fetched);
      const newer = resolve(cwd, remoteBase);
      if (!newer || newer === onto) return refused('push-refused', refusal);
      if (isAncestor(cwd, tip, newer)) {
        return { outcome: 'already-integrated', branch, base, local: moveLocalBase(cwd, base, newer) };
      }
      onto = newer;
    }
  }

  return refused(
    'push-refused',
    `${REMOTE}/${base} moved during each of the ${maxAttempts} attempts; nothing was integrated`,
  );
}

type MergeCommit =
  | { readonly kind: 'merged'; readonly commit: string }
  | { readonly kind: 'conflict'; readonly files: string[] }
  | { readonly kind: 'failed'; readonly detail: string };

/** The merge of `tip` into `onto`, as a commit with those two parents, in that order. */
function mergeCommit(cwd: string, onto: string, tip: string, message: string): MergeCommit {
  let tree: string;
  try {
    tree = run(cwd, ['merge-tree', '--write-tree', '--name-only', '--no-messages', onto, tip]).trim();
  } catch (error) {
    // Exit code 1 is a conflict: the tree comes first, then the files in conflict.
    const failure = error as { status?: number; stdout?: unknown };
    if (failure.status === 1 && typeof failure.stdout === 'string') {
      const files = failure.stdout
        .split('\n')
        .slice(1)
        .filter((line) => line.length > 0);
      return { kind: 'conflict', files: [...new Set(files)] };
    }
    return { kind: 'failed', detail: errorText(error) };
  }

  try {
    const sign = signsCommits(cwd) ? ['-S'] : [];
    const commit = run(cwd, ['commit-tree', tree, '-p', onto, '-p', tip, ...sign, '-m', message]).trim();
    return { kind: 'merged', commit };
  } catch (error) {
    return { kind: 'failed', detail: errorText(error) };
  }
}

/** `commit-tree` does not read `commit.gpgsign` by itself. */
function signsCommits(cwd: string): boolean {
  try {
    return run(cwd, ['config', '--type=bool', '--get', 'commit.gpgsign']).trim() === 'true';
  } catch {
    return false;
  }
}

/**
 * Fast-forwards the local `<base>` to `target`. Where the branch is checked
 * out, the working tree goes with it; where it is not, only the ref moves.
 */
function moveLocalBase(cwd: string, base: string, target: string): LocalBaseUpdate {
  const ref = `refs/heads/${base}`;
  const current = resolve(cwd, ref);
  if (!current) return { kind: 'absent' };
  if (current === target) return { kind: 'up-to-date' };

  const worktree = worktreeOf(cwd, ref);
  if (!worktree) {
    try {
      run(cwd, ['update-ref', ref, target, current]);
      return { kind: 'updated' };
    } catch (error) {
      return { kind: 'left-behind', worktree: cwd, detail: errorText(error) };
    }
  }
  try {
    run(worktree, ['merge', '--ff-only', target]);
    return { kind: 'updated', worktree };
  } catch (error) {
    return { kind: 'left-behind', worktree, detail: errorText(error) };
  }
}

/** The worktree that has `ref` checked out, if any. */
function worktreeOf(cwd: string, ref: string): string | undefined {
  let path: string | undefined;
  for (const line of run(cwd, ['worktree', 'list', '--porcelain']).split('\n')) {
    if (line.startsWith('worktree ')) path = line.slice('worktree '.length);
    else if (line === `branch ${ref}`) return path;
  }
  return undefined;
}

/** Fetches `origin/<base>`. Returns what git said when it could not. */
function fetchBase(cwd: string, base: string): string | undefined {
  try {
    run(cwd, ['fetch', REMOTE, `+refs/heads/${base}:refs/remotes/${REMOTE}/${base}`]);
    return undefined;
  } catch (error) {
    return errorText(error);
  }
}

function hasRemote(cwd: string): boolean {
  try {
    return run(cwd, ['remote']).split('\n').includes(REMOTE);
  } catch {
    return false;
  }
}

function resolve(cwd: string, ref: string): string | undefined {
  try {
    return run(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).trim() || undefined;
  } catch {
    return undefined;
  }
}

function isAncestor(cwd: string, ancestor: string, descendant: string): boolean {
  try {
    run(cwd, ['merge-base', '--is-ancestor', ancestor, descendant]);
    return true;
  } catch {
    return false;
  }
}

const short = (commit: string): string => commit.slice(0, 8);

/** Runs git without a shell: nothing in a message or a branch name is interpreted. */
function run(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
}

function errorText(error: unknown): string {
  const stderr = (error as { stderr?: unknown }).stderr;
  const text = typeof stderr === 'string' && stderr.trim().length > 0 ? stderr : String(error);
  return text.trim().split('\n').slice(-6).join(' ').trim();
}
