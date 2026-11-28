/**
 * O `taskin new` com `autoSync`, num repositorio de verdade (task-257).
 *
 * O quadro e a `defaultBranch` do remoto. A task nova tem de chegar la a
 * partir de qualquer branch, sem rebase da branch de quem chamou e sem levar
 * junto o que a `defaultBranch` local tem e ninguem mandou publicar.
 */

import { GitService } from '@opentask/taskin-git-utils';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { createTask } from './new.js';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

function configure(dir: string): void {
  git(dir, 'config', 'user.email', 'test@taskin.dev');
  git(dir, 'config', 'user.name', 'Taskin Test');
}

const NEW_TASK_FILE = 'TASKS/task-002-tarefa-nova.md';

describe('new command - publica a task na defaultBranch do remoto', () => {
  let root: string;
  let remote: string;
  let main: string;
  let worktree: string;
  let other: string;
  let cwdSpy: MockInstance;
  let logSpy: MockInstance;
  let warnSpy: MockInstance;
  let errorSpy: MockInstance;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'taskin-new-publish-')));
    remote = join(root, 'remote.git');
    main = join(root, 'main');
    worktree = join(root, 'trabalho');
    other = join(root, 'outra-pessoa');

    git(root, 'init', '--bare', '-b', 'develop', remote);
    git(root, 'clone', remote, main);
    configure(main);
    git(main, 'checkout', '-b', 'develop');
    mkdirSync(join(main, 'TASKS'), { recursive: true });
    writeFileSync(join(main, 'TASKS/task-001-exemplo.md'), '# Task 001 — Exemplo\n\n- Status: pending\n');
    writeFileSync(join(main, 'README.md'), '# repo\n');
    writeFileSync(
      join(main, '.taskin.json'),
      JSON.stringify({
        version: '1.0.0',
        automation: { level: 'assisted', autoSync: true, defaultBranch: 'develop' },
        provider: { type: 'fs', config: {} },
      }),
    );
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'inicio');
    git(main, 'push', '-u', 'origin', 'develop');

    // Branch de trabalho numa worktree, com `develop` aberta no checkout principal.
    git(main, 'worktree', 'add', '-b', 'feat/trabalho', worktree, 'develop');
    configure(worktree);
    writeFileSync(join(worktree, 'trabalho.txt'), 'em andamento\n');
    git(worktree, 'add', '.');
    git(worktree, 'commit', '-m', 'trabalho em andamento');

    git(root, 'clone', remote, other);
    configure(other);

    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cwdSpy?.mockRestore();
    logSpy.mockRestore();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
    rmSync(root, { recursive: true, force: true });
  });

  async function newTaskIn(dir: string): Promise<void> {
    cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(dir);
    await createTask({ type: 'feat', title: 'Tarefa nova' }, new GitService(dir));
  }

  const remoteFiles = (): string[] => git(remote, 'ls-tree', '-r', '--name-only', 'develop').split('\n');
  const remoteSubjects = (): string[] => git(remote, 'log', '--format=%s', 'develop').split('\n');
  const said = (): string => [...logSpy.mock.calls, ...warnSpy.mock.calls].map((call) => call.join(' ')).join('\n');

  it.fails('numa branch de trabalho, a task nova chega a origin/develop', async () => {
    await newTaskIn(worktree);

    expect(remoteFiles()).toContain(NEW_TASK_FILE);
    expect(remoteFiles()).not.toContain('trabalho.txt');
  });

  it.fails('so diz que publicou quando a task esta no remoto', async () => {
    await newTaskIn(worktree);

    const published = remoteFiles().includes(NEW_TASK_FILE);
    expect(/pushed|published/i.test(said())).toBe(published);
    expect(published).toBe(true);
  });

  it.fails('os commits locais da develop, nao enviados, ficam onde estao', async () => {
    writeFileSync(join(main, 'rascunho.txt'), 'ainda nao e para publicar\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'rascunho local da develop');

    await newTaskIn(worktree);

    expect(remoteSubjects()).not.toContain('rascunho local da develop');
    expect(remoteFiles()).toContain(NEW_TASK_FILE);
  });

  it.fails('a branch de trabalho nao sofre rebase quando a develop do remoto andou', async () => {
    writeFileSync(join(other, 'novidade.txt'), 'de outra pessoa\n');
    git(other, 'add', '.');
    git(other, 'commit', '-m', 'novidade de outra pessoa');
    git(other, 'push', 'origin', 'develop');
    const before = git(worktree, 'rev-parse', 'HEAD');

    await newTaskIn(worktree);

    // O commit de trabalho continua o mesmo; sobre ele, no maximo, o da task.
    expect(git(worktree, 'merge-base', '--is-ancestor', before, 'HEAD')).toBe('');
    expect(git(worktree, 'ls-files', 'novidade.txt')).toBe('');
    expect(remoteFiles()).toContain(NEW_TASK_FILE);
  });

  it('na propria develop, a task nova chega ao remoto e a develop local fica igual a ele', async () => {
    await newTaskIn(main);

    expect(remoteFiles()).toContain(NEW_TASK_FILE);
    expect(git(main, 'rev-parse', 'HEAD')).toBe(git(remote, 'rev-parse', 'develop'));
    expect(git(main, 'status', '--porcelain', '--', 'TASKS')).toBe('');
  });
});
