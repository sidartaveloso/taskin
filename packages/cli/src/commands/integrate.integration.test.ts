/**
 * O `taskin integrate` (task-263), num repositorio de verdade, com um remoto e
 * a branch de integracao `develop`. O contrato do merge esta coberto no
 * git-utils; aqui, o que e do comando: de onde vem a branch da task e a de
 * integracao, a mensagem, e o que ele diz.
 */

import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { INTEGRATE_MAX_ATTEMPTS_ENV, integrateTask, integrationAttempts } from './integrate.js';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

function configure(dir: string): void {
  git(dir, 'config', 'user.email', 'test@taskin.dev');
  git(dir, 'config', 'user.name', 'Taskin Test');
}

function task(id: string, type: string): string {
  return `# Task ${id} — Exemplo\n\n- Status: in-review\n- Type: ${type}\n- Assignee: Taskin Test\n\n## Description\nExemplo.\n`;
}

describe('integrate command', () => {
  let root: string;
  let remote: string;
  let main: string;
  let other: string;
  let cwdSpy: MockInstance;
  let exitSpy: MockInstance;
  let logSpy: MockInstance;
  let warnSpy: MockInstance;
  let errorSpy: MockInstance;

  function writeConfig(extra: Record<string, unknown> = {}, automation: Record<string, unknown> = {}): void {
    writeFileSync(
      join(main, '.taskin.json'),
      JSON.stringify({
        version: '1.0.0',
        automation: { level: 'autopilot', autoSync: false, ...automation },
        provider: { type: 'fs', config: {} },
        ...extra,
      }),
    );
  }

  /** Repositorio com a branch de integracao `base` e as tasks 001 (feat) e 002 (fix). */
  function repository(base = 'develop', config: () => void = () => writeConfig()): void {
    git(root, 'init', '--bare', '-b', base, remote);
    git(root, 'clone', remote, main);
    configure(main);
    git(main, 'checkout', '-b', base);
    mkdirSync(join(main, 'TASKS'), { recursive: true });
    mkdirSync(join(main, '.taskin'), { recursive: true });
    writeFileSync(join(main, 'TASKS/task-001-exemplo.md'), task('001', 'feat'));
    writeFileSync(join(main, 'TASKS/task-002-conserto.md'), task('002', 'fix'));
    writeFileSync(
      join(main, '.taskin/.taskin-users.json'),
      JSON.stringify({ users: [{ id: 'taskin-test', name: 'Taskin Test', email: 'test@taskin.dev' }] }),
    );
    config();
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'inicio');
    git(main, 'push', '-u', 'origin', base);
    git(root, 'clone', remote, other);
    configure(other);
  }

  /** A branch de uma task, com um commit, enviada; `main` volta para `base`. */
  function taskBranch(branch: string, base = 'develop'): string {
    git(main, 'switch', '-c', branch);
    writeFileSync(join(main, `${branch.replace(/\W/g, '-')}.txt`), 'a entrega\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'feat: a entrega');
    git(main, 'push', '-u', 'origin', branch);
    const tip = git(main, 'rev-parse', 'HEAD');
    git(main, 'switch', base);
    return tip;
  }

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'taskin-integrate-')));
    remote = join(root, 'remote.git');
    main = join(root, 'main');
    other = join(root, 'outra-pessoa');

    cwdSpy = vi.spyOn(process, 'cwd').mockImplementation(() => main);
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

  const remoteTip = (branch: string): string => git(remote, 'rev-parse', `refs/heads/${branch}`);
  const subject = (commit: string): string => git(remote, 'log', '-1', '--format=%s', commit);
  const parents = (commit: string): string[] => git(remote, 'log', '-1', '--format=%P', commit).split(' ');
  const said = (): string =>
    [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls].map((call) => call.join(' ')).join('\n');

  it('sem configuracao, integra <tipo>/task-NNN na develop e envia', async () => {
    repository();
    const before = remoteTip('develop');
    const tip = taskBranch('feat/task-001');

    await integrateTask('001');

    const merge = remoteTip('develop');
    expect(parents(merge)).toEqual([before, tip]);
    expect(subject(merge)).toBe('chore: integrate feat/task-001 into develop');
    expect(git(main, 'rev-parse', 'develop')).toBe(merge);
    expect(said()).toContain('Pushed to origin/develop');
  });

  it('com a develop local atrasada, o primeiro pai do merge e a ponta do remoto', async () => {
    repository();
    const tip = taskBranch('fix/task-002');
    writeFileSync(join(other, 'novidade.txt'), 'de outra pessoa\n');
    git(other, 'add', '.');
    git(other, 'commit', '-m', 'outra pessoa integra antes');
    git(other, 'push', 'origin', 'HEAD:develop');
    const ahead = git(other, 'rev-parse', 'HEAD');

    await integrateTask('task-002');

    const merge = remoteTip('develop');
    expect(parents(merge)).toEqual([ahead, tip]);
    expect(git(main, 'rev-parse', 'develop')).toBe(merge);
  });

  it('a branch de integracao vem da configuracao', async () => {
    repository('trunk', () => writeConfig({ hookConfig: { baseBranch: 'trunk' } }));
    const before = remoteTip('trunk');
    const tip = taskBranch('feat/task-001', 'trunk');

    await integrateTask('001');

    const merge = remoteTip('trunk');
    expect(parents(merge)).toEqual([before, tip]);
    expect(subject(merge)).toBe('chore: integrate feat/task-001 into trunk');
  });

  it('--base passa na frente da configuracao', async () => {
    repository('develop', () => writeConfig({ hookConfig: { baseBranch: 'trunk' } }));
    const tip = taskBranch('feat/task-001');

    await integrateTask('001', { base: 'develop' });

    expect(parents(remoteTip('develop'))[1]).toBe(tip);
  });

  it('o prefixo da branch e o idioma da mensagem vem da configuracao', async () => {
    repository('develop', () => writeConfig({}, { branchPrefixes: { feat: 'feature' }, commitLanguage: 'pt-BR' }));
    const tip = taskBranch('feature/task-001');

    await integrateTask('001');

    const merge = remoteTip('develop');
    expect(parents(merge)[1]).toBe(tip);
    expect(subject(merge)).toBe('chore: integra feature/task-001 no develop');
  });

  it('--branch e --message trocam a branch e a mensagem', async () => {
    repository();
    const tip = taskBranch('minha/branch');

    await integrateTask('001', { branch: 'minha/branch', message: 'chore: integra a minha branch' });

    const merge = remoteTip('develop');
    expect(parents(merge)[1]).toBe(tip);
    expect(subject(merge)).toBe('chore: integra a minha branch');
  });

  it('com a develop local divergente, recusa, diz por que e nao envia', async () => {
    repository();
    taskBranch('feat/task-001');
    writeFileSync(join(main, 'so-aqui.txt'), 'nunca enviado\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'commit que o remoto nao tem');
    const before = remoteTip('develop');

    await expect(integrateTask('001')).rejects.toThrow('process.exit(1)');

    expect(said()).toContain('the local develop has 1 commit(s) that origin/develop does not have');
    expect(said()).toContain('Nothing was pushed');
    expect(remoteTip('develop')).toBe(before);
  });

  it('--dry-run diz o que seria mesclado e nao envia', async () => {
    repository();
    taskBranch('feat/task-001');
    const before = remoteTip('develop');

    await integrateTask('001', { dryRun: true });

    expect(said()).toContain('merges cleanly into develop');
    expect(remoteTip('develop')).toBe(before);
    expect(git(main, 'rev-parse', 'develop')).toBe(before);
  });

  it('recusa a task que nao existe, apontando o --branch', async () => {
    repository();

    await expect(integrateTask('099')).rejects.toThrow('process.exit(1)');

    expect(said()).toContain('Task 099 not found');
  });
});

describe('integrationAttempts', () => {
  it('le o numero de tentativas do ambiente, com 3 por padrao', () => {
    expect(integrationAttempts({})).toBe(3);
    expect(integrationAttempts({ [INTEGRATE_MAX_ATTEMPTS_ENV]: '5' })).toBe(5);
    expect(integrationAttempts({ [INTEGRATE_MAX_ATTEMPTS_ENV]: '0' })).toBe(3);
    expect(integrationAttempts({ [INTEGRATE_MAX_ATTEMPTS_ENV]: 'muitas' })).toBe(3);
  });
});
