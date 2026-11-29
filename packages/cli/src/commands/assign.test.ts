/**
 * `taskin assign` (task-269): o handler real sobre um projeto temporario, com
 * um GitService mock para ver o que seria commitado e publicado.
 */

import type { IGitService } from '@opentask/taskin-git-utils';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { assignTask } from './assign.js';

function createMockGitService(): IGitService {
  return {
    addFiles: vi.fn().mockResolvedValue(true),
    commit: vi.fn().mockResolvedValue(true),
    commitWork: vi.fn().mockResolvedValue({ status: 'nothing-to-commit' }),
    addAndCommit: vi.fn().mockResolvedValue(true),
    commitTaskStatusChange: vi.fn().mockResolvedValue(true),
    commitTaskStatusChangeOnBranch: vi.fn().mockResolvedValue(true),
    publishTaskStatusChange: vi.fn().mockResolvedValue({ published: true }),
    publishNewTask: vi.fn().mockResolvedValue({ published: true }),
    publishTaskChange: vi.fn().mockResolvedValue({ published: true }),
    openTaskBranch: vi.fn().mockResolvedValue({ outcome: 'created', branch: 'feat/task-001', from: 'origin/develop' }),
    hasUncommittedChanges: vi.fn().mockResolvedValue(false),
    getCurrentBranch: vi.fn().mockResolvedValue('main'),
    isGitRepository: vi.fn().mockResolvedValue(true),
    createBranch: vi.fn().mockResolvedValue(true),
    checkoutBranch: vi.fn().mockResolvedValue(true),
    fetch: vi.fn().mockResolvedValue(true),
    rebase: vi.fn().mockResolvedValue(true),
    push: vi.fn().mockResolvedValue(true),
    abortRebase: vi.fn().mockResolvedValue(true),
    checkoutFile: vi.fn().mockResolvedValue(true),
  };
}

const TASK_FILE = 'task-007-alvo.md';

describe('taskin assign', () => {
  let dir: string;
  let cwdSpy: MockInstance;
  let logSpy: MockInstance;
  let exitSpy: MockInstance;

  const escreverConfig = (automation: Record<string, unknown>) =>
    writeFileSync(
      join(dir, '.taskin.json'),
      JSON.stringify({
        version: '1.0.0',
        automation: { level: 'assisted', ...automation },
        provider: { type: 'fs', config: {} },
      }),
      'utf-8',
    );
  const lerTarefa = () => readFileSync(join(dir, 'TASKS', TASK_FILE), 'utf-8');
  const saida = () => logSpy.mock.calls.map((c) => c.join(' ')).join('\n');

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'taskin-assign-'));
    mkdirSync(join(dir, 'TASKS'), { recursive: true });
    mkdirSync(join(dir, '.taskin'), { recursive: true });
    writeFileSync(
      join(dir, '.taskin', '.taskin-users.json'),
      JSON.stringify({
        users: { sidartaveloso: { id: 'sidartaveloso', name: 'Sidarta Veloso', email: 'sidarta@example.com' } },
      }),
      'utf-8',
    );
    writeFileSync(
      join(dir, 'TASKS', TASK_FILE),
      '# Task 007 — Alvo\n\n- Status: pending\n- Type: feat\n- Assignee: A definir\n\n## Description\n\nx\n',
      'utf-8',
    );
    escreverConfig({});
    cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(dir);
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`exit ${code}`);
    }) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cwdSpy.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  });

  it('grava o id canonico a partir de uma grafia que o registro resolve', async () => {
    const git = createMockGitService();

    await assignTask('7', 'sidarta-veloso', git);

    expect(lerTarefa()).toMatch(/^- Assignee: sidartaveloso$/m);
    expect(git.addAndCommit).toHaveBeenCalledWith(
      'TASKS/task-007-*.md',
      'docs(TASKS): task-007 - assign to sidartaveloso [skip ci]',
    );
  });

  it('recusa quem nao esta no registro, com a indicacao do taskin user add, sem gravar', async () => {
    const git = createMockGitService();

    await expect(assignTask('007', 'Fulano de Tal', git)).rejects.toThrow('exit 1');

    const mensagens = vi.mocked(console.log).mock.calls.concat(vi.mocked(console.error).mock.calls).flat().join('\n');
    expect(mensagens).toContain('taskin user add --name "Fulano de Tal"');
    expect(lerTarefa()).toMatch(/^- Assignee: A definir$/m);
    expect(git.addAndCommit).not.toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('com autoSync, publica a mudanca no quadro', async () => {
    escreverConfig({ autoSync: true, defaultBranch: 'develop' });
    const git = createMockGitService();

    await assignTask('007', 'Sidarta Veloso', git);

    expect(git.publishTaskChange).toHaveBeenCalledWith(
      '007',
      'docs(TASKS): task-007 - assign to sidartaveloso [skip ci]',
      'develop',
    );
    expect(saida()).toContain('Assignee published to origin/develop');
  });

  it('sem autoSync, commita e nao publica', async () => {
    const git = createMockGitService();

    await assignTask('007', 'sidartaveloso', git);

    expect(git.addAndCommit).toHaveBeenCalled();
    expect(git.publishTaskChange).not.toHaveBeenCalled();
  });

  it('no nivel manual, nao commita nem publica', async () => {
    escreverConfig({ level: 'manual', autoSync: true, defaultBranch: 'develop' });
    const git = createMockGitService();

    await assignTask('007', 'sidartaveloso', git);

    expect(lerTarefa()).toMatch(/^- Assignee: sidartaveloso$/m);
    expect(git.addAndCommit).not.toHaveBeenCalled();
    expect(git.publishTaskChange).not.toHaveBeenCalled();
  });

  it('quando a tarefa ja e da pessoa, nao grava nem commita', async () => {
    writeFileSync(
      join(dir, 'TASKS', TASK_FILE),
      '# Task 007 — Alvo\n\n- Status: pending\n- Type: feat\n- Assignee: sidartaveloso\n',
      'utf-8',
    );
    const git = createMockGitService();

    await assignTask('007', 'Sidarta Veloso', git);

    expect(git.addAndCommit).not.toHaveBeenCalled();
    expect(saida()).toContain('already assigned to sidartaveloso');
  });

  describe('--unassign', () => {
    const escreverTarefa = (assignee: string) =>
      writeFileSync(
        join(dir, 'TASKS', TASK_FILE),
        `# Task 007 — Alvo\n\n- Status: pending\n- Type: feat\n- Assignee: ${assignee}\n`,
        'utf-8',
      );

    it('tira o responsavel, commita e, com autoSync, publica', async () => {
      escreverTarefa('sidartaveloso');
      escreverConfig({ autoSync: true, defaultBranch: 'develop' });
      const git = createMockGitService();

      await assignTask('007', undefined, git, { unassign: true });

      expect(lerTarefa()).toMatch(/^- Assignee: To be defined$/m);
      expect(git.addAndCommit).toHaveBeenCalledWith(
        'TASKS/task-007-*.md',
        'docs(TASKS): task-007 - unassign [skip ci]',
      );
      expect(git.publishTaskChange).toHaveBeenCalledWith(
        '007',
        'docs(TASKS): task-007 - unassign [skip ci]',
        'develop',
      );
      expect(saida()).toContain('Task 007 now has no assignee.');
    });

    it('quando a tarefa ja e de ninguem, nao grava nem commita', async () => {
      const git = createMockGitService();

      await assignTask('007', undefined, git, { unassign: true });

      expect(lerTarefa()).toMatch(/^- Assignee: A definir$/m);
      expect(git.addAndCommit).not.toHaveBeenCalled();
      expect(saida()).toContain('already has no assignee');
    });

    it('recusa --unassign junto com uma pessoa, e recusa nenhum dos dois', async () => {
      escreverTarefa('sidartaveloso');
      const git = createMockGitService();

      await expect(assignTask('007', 'sidartaveloso', git, { unassign: true })).rejects.toThrow('exit 1');
      await expect(assignTask('007', undefined, git)).rejects.toThrow('exit 1');

      expect(lerTarefa()).toMatch(/^- Assignee: sidartaveloso$/m);
      expect(git.addAndCommit).not.toHaveBeenCalled();
    });

    it('recusa "unassigned" como pessoa, apontando o --unassign', async () => {
      escreverTarefa('sidartaveloso');
      const git = createMockGitService();

      await expect(assignTask('007', 'unassigned', git)).rejects.toThrow('exit 1');

      const mensagens = vi.mocked(console.log).mock.calls.concat(vi.mocked(console.error).mock.calls).flat().join('\n');
      expect(mensagens).toContain('taskin assign 007 --unassign');
      expect(mensagens).not.toContain('taskin user add');
      expect(lerTarefa()).toMatch(/^- Assignee: sidartaveloso$/m);
    });
  });
});
