import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GitService } from './git-service';

/**
 * Contrato do `openTaskBranch` (task-261): a branch da task nasce da branch de
 * integracao do remoto, depois de um fetch, e nao da ref local. Quando ja
 * existe, o comando muda para ela. Recusa sem mudar nada com a arvore suja,
 * sem a base, ou quando a base ainda nao tem a task.
 */

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

function configure(dir: string): void {
  git(dir, 'config', 'user.email', 'test@taskin.dev');
  git(dir, 'config', 'user.name', 'Taskin Test');
}

const TASK_FILE = 'TASKS/task-001-exemplo.md';
const BRANCH = 'feat/task-001';

describe('GitService.openTaskBranch - integration', () => {
  let root: string;
  let remote: string;
  let main: string;
  let other: string;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'taskin-task-branch-')));
    remote = join(root, 'remote.git');
    main = join(root, 'main');
    other = join(root, 'outra-pessoa');

    git(root, 'init', '--bare', '-b', 'develop', remote);
    git(root, 'clone', remote, main);
    configure(main);
    git(main, 'checkout', '-b', 'develop');
    mkdirSync(join(main, 'TASKS'), { recursive: true });
    writeFileSync(join(main, TASK_FILE), '# Task 001\n\n- Status: pending\n');
    writeFileSync(join(main, 'README.md'), '# repo\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'inicio');
    git(main, 'push', '-u', 'origin', 'develop');

    git(root, 'clone', remote, other);
    configure(other);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const currentBranch = (dir: string): string => git(dir, 'branch', '--show-current');
  const head = (dir: string): string => git(dir, 'rev-parse', 'HEAD');
  const request = { branch: BRANCH, base: 'develop', taskId: '001' };

  function remoteAdvances(): string {
    writeFileSync(join(other, 'novidade.txt'), 'de outra pessoa\n');
    git(other, 'add', '.');
    git(other, 'commit', '-m', 'novidade de outra pessoa');
    git(other, 'push', 'origin', 'develop');
    return head(other);
  }

  it('cria a branch da task e muda para ela', async () => {
    const result = await new GitService(main).openTaskBranch(request);

    expect(result).toEqual({ outcome: 'created', branch: BRANCH, from: 'origin/develop' });
    expect(currentBranch(main)).toBe(BRANCH);
  });

  it('parte da origin/<base> depois de um fetch, e nao da ref local', async () => {
    writeFileSync(join(main, 'rascunho.txt'), 'ainda nao e para publicar\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'rascunho local da develop');
    const remoteTip = remoteAdvances();

    await new GitService(main).openTaskBranch(request);

    expect(head(main)).toBe(remoteTip);
    expect(git(main, 'ls-files', 'rascunho.txt')).toBe('');
  });

  it('a branch nova nao aponta para a branch de integracao como upstream', async () => {
    await new GitService(main).openTaskBranch(request);

    expect(() => git(main, 'rev-parse', '--abbrev-ref', `${BRANCH}@{upstream}`)).toThrow();
  });

  it('cria a partir da base aberta em outra worktree', async () => {
    const worktree = join(root, 'trabalho');
    git(main, 'worktree', 'add', '--detach', worktree, 'develop');
    configure(worktree);

    const result = await new GitService(worktree).openTaskBranch(request);

    expect(result.outcome).toBe('created');
    expect(currentBranch(worktree)).toBe(BRANCH);
    expect(currentBranch(main)).toBe('develop');
  });

  it('se a branch da task ja existe, muda para ela sem recria-la', async () => {
    git(main, 'checkout', '-b', BRANCH);
    writeFileSync(join(main, 'trabalho.txt'), 'ja comecado\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'trabalho ja comecado');
    const tip = head(main);
    git(main, 'checkout', 'develop');
    remoteAdvances();

    const result = await new GitService(main).openTaskBranch(request);

    expect(result).toEqual({ outcome: 'switched', branch: BRANCH });
    expect(currentBranch(main)).toBe(BRANCH);
    expect(head(main)).toBe(tip);
  });

  it('recusa com a arvore suja e diz o motivo, sem mudar nada', async () => {
    writeFileSync(join(main, 'README.md'), '# repo alterado\n');

    const result = await new GitService(main).openTaskBranch(request);

    expect(result).toMatchObject({ outcome: 'refused', reason: 'dirty-working-tree' });
    expect(result.outcome === 'refused' && result.detail).toContain('README.md');
    expect(currentBranch(main)).toBe('develop');
    expect(git(main, 'branch', '--list', BRANCH)).toBe('');
  });

  it('com force, cria a branch e leva as alteracoes junto', async () => {
    writeFileSync(join(main, 'README.md'), '# repo alterado\n');

    const result = await new GitService(main).openTaskBranch({ ...request, force: true });

    expect(result.outcome).toBe('created');
    expect(git(main, 'status', '--porcelain')).toContain('README.md');
  });

  it('recusa quando a base nao existe', async () => {
    const result = await new GitService(main).openTaskBranch({ ...request, base: 'staging' });

    expect(result).toMatchObject({ outcome: 'refused', reason: 'base-not-found' });
    expect(currentBranch(main)).toBe('develop');
  });

  it('recusa quando a base do remoto ainda nao tem a task', async () => {
    const unpublished = 'TASKS/task-002-so-local.md';
    writeFileSync(join(main, unpublished), '# Task 002\n\n- Status: pending\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'task so local');

    const result = await new GitService(main).openTaskBranch({
      branch: 'feat/task-002',
      base: 'develop',
      taskId: '002',
    });

    expect(result).toMatchObject({ outcome: 'refused', reason: 'task-not-in-base' });
    expect(currentBranch(main)).toBe('develop');
    expect(git(main, 'branch', '--list', 'feat/task-002')).toBe('');
  });

  it('recusa, com o que o git disse, quando a branch da task esta aberta em outra worktree', async () => {
    const worktree = join(root, 'trabalho');
    git(main, 'worktree', 'add', '-b', BRANCH, worktree, 'develop');

    const result = await new GitService(main).openTaskBranch(request);

    expect(result).toMatchObject({ outcome: 'refused', reason: 'git-refused' });
    expect(result.outcome === 'refused' && result.detail).toContain(BRANCH);
    expect(currentBranch(main)).toBe('develop');
  });

  it('sem remoto, parte da base local', async () => {
    const solo = join(root, 'solo');
    mkdirSync(solo);
    git(solo, 'init', '-b', 'main');
    configure(solo);
    mkdirSync(join(solo, 'TASKS'));
    writeFileSync(join(solo, TASK_FILE), '# Task 001\n');
    git(solo, 'add', '.');
    git(solo, 'commit', '-m', 'inicio');

    const result = await new GitService(solo).openTaskBranch({ ...request, base: 'main' });

    expect(result).toEqual({ outcome: 'created', branch: BRANCH, from: 'main' });
    expect(currentBranch(solo)).toBe(BRANCH);
  });
});
