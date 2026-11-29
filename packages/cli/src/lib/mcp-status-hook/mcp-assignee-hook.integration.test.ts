/**
 * O `assign_task` do MCP deixa no git o mesmo que o `taskin assign` (task-269):
 * o teste confere o efeito — o commit na branch e o arquivo no remoto — com git
 * de verdade, `.taskin.json` de verdade e `GitService` de verdade.
 */

import { parseTaskId } from '@opentask/taskin-types';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMcpAssigneeCommitHook } from './index.js';

const TASK = 'TASKS/task-052-test.md';

describe('createMcpAssigneeCommitHook — efeito no git', () => {
  let root: string;
  let remote: string;
  let worktree: string;

  const run = (cwd: string, ...args: string[]): string =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();

  const escreverConfig = (automation: Record<string, unknown>) =>
    writeFileSync(
      join(worktree, '.taskin.json'),
      JSON.stringify({ version: '1.0.0', automation, provider: { type: 'fs', config: {} } }, null, 2),
    );

  /** O que o provider deixa: o arquivo da task alterado, sem commit. */
  const gravarResponsavel = (assignee: string) =>
    writeFileSync(join(worktree, TASK), `# Task 052\n\n- Status: pending\n- Assignee: ${assignee}\n`);

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'taskin-mcp-assignee-hook-')));
    remote = join(root, 'remote.git');
    const main = join(root, 'main');
    worktree = join(root, 'rodada');

    run(root, 'init', '--bare', '-b', 'develop', remote);
    run(root, 'clone', remote, main);
    run(main, 'config', 'user.email', 'test@taskin.dev');
    run(main, 'config', 'user.name', 'Taskin Test');
    run(main, 'checkout', '-b', 'develop');
    mkdirSync(join(main, 'TASKS'), { recursive: true });
    writeFileSync(join(main, TASK), '# Task 052\n\n- Status: pending\n- Assignee: A definir\n');
    run(main, 'add', '.');
    run(main, 'commit', '-m', 'seed');
    run(main, 'push', '-u', 'origin', 'develop');
    run(main, 'worktree', 'add', '-b', 'feat/task-052', worktree, 'develop');
    run(worktree, 'config', 'user.email', 'test@taskin.dev');
    run(worktree, 'config', 'user.name', 'Taskin Test');
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('com autoSync, commita na branch corrente e publica na develop do remoto', async () => {
    escreverConfig({ level: 'autopilot', autoSync: true, defaultBranch: 'develop' });
    gravarResponsavel('anasouza');
    writeFileSync(join(worktree, 'trabalho.txt'), 'em andamento\n');

    const hook = createMcpAssigneeCommitHook({ monorepoRoot: worktree, cwd: worktree });
    await hook?.({ taskId: parseTaskId('052'), assignee: 'anasouza' });

    const mensagem = 'docs(TASKS): task-052 - assign to anasouza [skip ci]';
    expect(run(worktree, 'log', '-1', '--format=%s')).toBe(mensagem);
    expect(run(worktree, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feat/task-052');
    expect(run(remote, 'log', '-1', '--format=%s', 'develop')).toBe(mensagem);
    expect(run(remote, 'show', `develop:${TASK}`)).toContain('Assignee: anasouza');
    // So o arquivo da task viaja: o trabalho em andamento fica onde esta.
    expect(run(remote, 'ls-tree', '-r', '--name-only', 'develop')).not.toContain('trabalho.txt');
    expect(run(worktree, 'status', '--porcelain')).toContain('trabalho.txt');
  });

  it('a retirada do responsavel tem a mensagem propria', async () => {
    escreverConfig({ level: 'autopilot', autoSync: true, defaultBranch: 'develop' });
    gravarResponsavel('To be defined');

    const hook = createMcpAssigneeCommitHook({ monorepoRoot: worktree, cwd: worktree });
    await hook?.({ taskId: parseTaskId('052'), assignee: null });

    expect(run(remote, 'log', '-1', '--format=%s', 'develop')).toBe('docs(TASKS): task-052 - unassign [skip ci]');
  });

  it('sem autoSync, commita e nao publica', async () => {
    escreverConfig({ level: 'autopilot', autoSync: false });
    gravarResponsavel('anasouza');

    const hook = createMcpAssigneeCommitHook({ monorepoRoot: worktree, cwd: worktree });
    await hook?.({ taskId: parseTaskId('052'), assignee: 'anasouza' });

    expect(run(worktree, 'log', '-1', '--format=%s')).toContain('assign to anasouza');
    expect(run(remote, 'log', '-1', '--format=%s', 'develop')).toBe('seed');
  });

  it('no nivel manual, nenhum gancho e ligado', () => {
    escreverConfig({ level: 'manual', autoSync: true, defaultBranch: 'develop' });

    expect(createMcpAssigneeCommitHook({ monorepoRoot: worktree, cwd: worktree })).toBeUndefined();
  });

  it('falha de publicacao rejeita com o motivo, e o commit local fica', async () => {
    escreverConfig({ level: 'autopilot', autoSync: true, defaultBranch: 'develop' });
    gravarResponsavel('anasouza');
    run(worktree, 'remote', 'set-url', 'origin', join(root, 'nao-existe.git'));

    const hook = createMcpAssigneeCommitHook({ monorepoRoot: worktree, cwd: worktree });

    await expect(hook?.({ taskId: parseTaskId('052'), assignee: 'anasouza' })).rejects.toThrow(
      /Assignee not published to origin\/develop: could not fetch/,
    );
    expect(run(worktree, 'log', '-1', '--format=%s')).toContain('assign to anasouza');
  });
});
