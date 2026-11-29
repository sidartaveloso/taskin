/**
 * O `taskin start` abre a branch da task (task-261), num repositorio de
 * verdade, com um remoto e a branch de integracao `develop`.
 */

import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { startTask } from './start.js';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

function configure(dir: string): void {
  git(dir, 'config', 'user.email', 'test@taskin.dev');
  git(dir, 'config', 'user.name', 'Taskin Test');
}

const TASK_FILE = 'TASKS/task-001-exemplo.md';
const FIX_FILE = 'TASKS/task-002-conserto.md';

function task(id: string, type: string): string {
  return `# Task ${id} — Exemplo\n\n- Status: pending\n- Type: ${type}\n- Assignee: Taskin Test\n\n## Description\nExemplo.\n`;
}

describe('start command - abre a branch da task', () => {
  let root: string;
  let remote: string;
  let main: string;
  let cwdSpy: MockInstance;
  let exitSpy: MockInstance;
  let logSpy: MockInstance;
  let warnSpy: MockInstance;
  let errorSpy: MockInstance;

  function writeConfig(automation: Record<string, unknown> = {}): void {
    writeFileSync(
      join(main, '.taskin.json'),
      JSON.stringify({
        version: '1.0.0',
        automation: { level: 'autopilot', autoSync: false, defaultBranch: 'develop', ...automation },
        provider: { type: 'fs', config: {} },
      }),
    );
  }

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'taskin-start-branch-')));
    remote = join(root, 'remote.git');
    main = join(root, 'main');

    git(root, 'init', '--bare', '-b', 'develop', remote);
    git(root, 'clone', remote, main);
    configure(main);
    git(main, 'checkout', '-b', 'develop');
    mkdirSync(join(main, 'TASKS'), { recursive: true });
    mkdirSync(join(main, '.taskin'), { recursive: true });
    writeFileSync(join(main, TASK_FILE), task('001', 'feat'));
    writeFileSync(join(main, FIX_FILE), task('002', 'fix'));
    writeFileSync(
      join(main, '.taskin/.taskin-users.json'),
      JSON.stringify({ users: [{ id: 'taskin-test', name: 'Taskin Test', email: 'test@taskin.dev' }] }),
    );
    writeFileSync(join(main, 'README.md'), '# repo\n');
    writeConfig();
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'inicio');
    git(main, 'push', '-u', 'origin', 'develop');

    cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(main);
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit(${code})`);
    });
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cwdSpy.mockRestore();
    exitSpy.mockRestore();
    logSpy.mockRestore();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
    rmSync(root, { recursive: true, force: true });
  });

  const currentBranch = (): string => git(main, 'branch', '--show-current');
  const status = (file: string): string => /- Status: (.+)/.exec(readFileSync(join(main, file), 'utf8'))?.[1] ?? '';
  const said = (): string =>
    [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls].map((call) => call.join(' ')).join('\n');

  it('na branch de integracao, cria feat/task-NNN e o commit de status vai nela', async () => {
    const develop = git(main, 'rev-parse', 'develop');

    await startTask('001', { sound: false });

    expect(currentBranch()).toBe('feat/task-001');
    expect(status(TASK_FILE)).toBe('in-progress');
    expect(git(main, 'log', '-1', '--format=%s')).toContain('task-001');
    expect(git(main, 'rev-parse', 'develop')).toBe(develop);
    expect(git(main, 'rev-parse', 'HEAD~1')).toBe(develop);
  });

  it('o nome sai do tipo da task', async () => {
    await startTask('002', { sound: false });

    expect(currentBranch()).toBe('fix/task-002');
  });

  it('o prefixo por tipo e configuravel', async () => {
    writeConfig({ branchPrefixes: { feat: 'feature' } });
    git(main, 'commit', '-am', 'prefixo');
    git(main, 'push', 'origin', 'develop');

    await startTask('001', { sound: false });

    expect(currentBranch()).toBe('feature/task-001');
  });

  it('numa branch que nao e a de integracao, segue como hoje', async () => {
    git(main, 'checkout', '-b', 'minha/branch');

    await startTask('001', { sound: false });

    expect(currentBranch()).toBe('minha/branch');
    expect(status(TASK_FILE)).toBe('in-progress');
    expect(git(main, 'branch', '--list', 'feat/task-001')).toBe('');
  });

  it('se a branch da task ja existe, muda para ela', async () => {
    git(main, 'branch', 'feat/task-001');

    await startTask('001', { sound: false });

    expect(currentBranch()).toBe('feat/task-001');
    expect(said()).toContain('existing branch feat/task-001');
  });

  it('recusa com a arvore suja, diz o motivo e nao inicia a task', async () => {
    writeFileSync(join(main, 'README.md'), '# repo alterado\n');

    await expect(startTask('001', { sound: false })).rejects.toThrow('process.exit(1)');

    expect(said()).toContain('uncommitted changes');
    expect(said()).toContain('README.md');
    expect(currentBranch()).toBe('develop');
    expect(status(TASK_FILE)).toBe('pending');
  });

  it('--no-branch desliga: o status fica na branch de integracao', async () => {
    await startTask('001', { sound: false, branch: false });

    expect(currentBranch()).toBe('develop');
    expect(status(TASK_FILE)).toBe('in-progress');
  });

  it('--base escolhe de onde a branch parte', async () => {
    git(main, 'checkout', '-b', 'staging');
    writeFileSync(join(main, 'so-na-staging.txt'), 'staging\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'so na staging');
    git(main, 'push', 'origin', 'staging');
    git(main, 'checkout', 'develop');

    await startTask('001', { sound: false, base: 'staging' });

    expect(currentBranch()).toBe('feat/task-001');
    expect(git(main, 'ls-files', 'so-na-staging.txt')).toBe('so-na-staging.txt');
  });

  it('o --dry-run mostra a branch que seria criada e de onde, sem cria-la', async () => {
    await startTask('001', { sound: false, dryRun: true });

    expect(said()).toContain('feat/task-001');
    expect(said()).toContain('origin/develop');
    expect(currentBranch()).toBe('develop');
    expect(git(main, 'branch', '--list', 'feat/task-001')).toBe('');
    expect(status(TASK_FILE)).toBe('pending');
  });
});
