/**
 * O `taskin review` sem `hooks.review` roda o padrao embutido (task-265), num
 * repositorio de verdade, com um remoto. Cada script do `package.json` deixa
 * um arquivo em `ran/`, fora da arvore versionada, para o teste saber o que rodou.
 */

import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { reviewTask } from './review.js';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

const TASK_FILE = 'TASKS/task-001-exemplo.md';
const TASK =
  '# Task 001 — Exemplo\n\n- Status: in-progress\n- Type: feat\n- Assignee: Taskin Test\n\n## Description\nExemplo.\n';

describe('review command - hooks embutidos', () => {
  let root: string;
  let remote: string;
  let main: string;
  let ran: string;
  let cwdSpy: MockInstance;
  let exitSpy: MockInstance;
  let logSpy: MockInstance;
  let warnSpy: MockInstance;
  let errorSpy: MockInstance;

  const mark = (name: string): string => `node -e "require('fs').writeFileSync('${join(ran, name)}','')"`;

  function commitProject(config: Record<string, unknown>, scripts: Record<string, string>): void {
    writeFileSync(
      join(main, '.taskin.json'),
      JSON.stringify({
        version: '1.0.0',
        automation: { level: 'autopilot', autoSync: false, defaultBranch: 'develop' },
        provider: { type: 'fs', config: {} },
        ...config,
      }),
    );
    writeFileSync(join(main, 'package.json'), JSON.stringify({ name: 'exemplo', scripts }));
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'projeto');
  }

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'taskin-review-built-in-')));
    remote = join(root, 'remote.git');
    main = join(root, 'main');
    ran = join(root, 'ran');
    mkdirSync(ran);

    git(root, 'init', '--bare', '-b', 'develop', remote);
    git(root, 'clone', remote, main);
    git(main, 'config', 'user.email', 'test@taskin.dev');
    git(main, 'config', 'user.name', 'Taskin Test');
    git(main, 'checkout', '-b', 'develop');
    mkdirSync(join(main, 'TASKS'), { recursive: true });
    mkdirSync(join(main, '.taskin'), { recursive: true });
    writeFileSync(join(main, TASK_FILE), TASK);
    writeFileSync(
      join(main, '.taskin/.taskin-users.json'),
      JSON.stringify({ users: [{ id: 'taskin-test', name: 'Taskin Test', email: 'test@taskin.dev' }] }),
    );
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'inicio');
    git(main, 'push', '-u', 'origin', 'develop');
    git(main, 'checkout', '-b', 'feat/task-001');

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

  const didRun = (name: string): boolean => existsSync(join(ran, name));
  const status = (): string => /- Status: (.+)/.exec(readFileSync(join(main, TASK_FILE), 'utf8'))?.[1] ?? '';
  const said = (): string =>
    [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls].map((call) => call.join(' ')).join('\n');
  const remoteBranches = (): string => git(remote, 'branch', '--list');

  it('sem hooks.review, roda os scripts que existem, diz quais pulou e envia a branch', async () => {
    commitProject({}, { lint: mark('lint'), test: mark('test') });

    await reviewTask('001', { sound: false });

    expect(didRun('lint')).toBe(true);
    expect(didRun('test')).toBe(true);
    expect(said()).toContain('built-in review hooks (npm)');
    expect(said()).toContain('Skipped typecheck: no "typecheck" script in package.json');
    expect(status()).toBe('in-review');
    expect(remoteBranches()).toContain('feat/task-001');
    expect(git(remote, 'show', `feat/task-001:${TASK_FILE}`)).toContain('Status: in-review');
  });

  it('um script que falha barra a revisao: a task continua in-progress e nada e enviado', async () => {
    commitProject({}, { lint: mark('lint'), test: 'node -e "process.exit(1)"' });

    await expect(reviewTask('001', { sound: false })).rejects.toThrow('process.exit(1)');

    expect(didRun('lint')).toBe(true);
    expect(status()).toBe('in-progress');
    expect(remoteBranches()).not.toContain('feat/task-001');
  });

  it('com a arvore suja, o padrao recusa antes de rodar qualquer coisa', async () => {
    commitProject({}, { lint: mark('lint') });
    writeFileSync(join(main, 'rascunho.txt'), 'nao commitado\n');

    await expect(reviewTask('001', { sound: false })).rejects.toThrow('process.exit(1)');

    expect(said()).toContain('uncommitted changes');
    expect(said()).toContain('rascunho.txt');
    expect(didRun('lint')).toBe(false);
    expect(status()).toBe('in-progress');
  });

  it('com hooks.review declarado, so ele vale', async () => {
    commitProject({ hooks: { review: { during: [mark('declarado')] } } }, { lint: mark('lint'), test: mark('test') });

    await reviewTask('001', { sound: false });

    expect(didRun('declarado')).toBe(true);
    expect(didRun('lint')).toBe(false);
    expect(didRun('test')).toBe(false);
    expect(said()).not.toContain('built-in review hooks');
    expect(status()).toBe('in-review');
    expect(remoteBranches()).not.toContain('feat/task-001');
  });

  it('hookConfig.defaultHooks: false desliga o padrao', async () => {
    commitProject({ hookConfig: { defaultHooks: false } }, { lint: mark('lint') });

    await reviewTask('001', { sound: false });

    expect(didRun('lint')).toBe(false);
    expect(said()).toContain('built-in hooks are off');
    expect(status()).toBe('in-review');
    expect(remoteBranches()).not.toContain('feat/task-001');
  });

  it('o --dry-run mostra o padrao e o que ele pula, sem rodar', async () => {
    commitProject({}, { lint: mark('lint') });

    await reviewTask('001', { sound: false, dryRun: true });

    expect(said()).toContain('npm run lint');
    expect(said()).toContain('git push -u origin HEAD');
    expect(said()).toContain('Skipped test');
    expect(didRun('lint')).toBe(false);
    expect(status()).toBe('in-progress');
  });
});
