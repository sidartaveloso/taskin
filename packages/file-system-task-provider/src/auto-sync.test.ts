import type { IGitService } from '@opentask/taskin-git-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncConfig } from './auto-sync';
import {
  createTaskWithSync,
  getNextTaskNumberAfterSync,
  pushAfterCreate,
  squashTaskFileOnDone,
  syncBeforeCreate,
} from './auto-sync';

// ============================================================================
// MockGitService — implements IGitService + new sync methods
// ============================================================================

const createMockGitService = (): IGitService => ({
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
  getCurrentBranch: vi.fn().mockResolvedValue('feature/test'),
  isGitRepository: vi.fn().mockResolvedValue(true),
  createBranch: vi.fn().mockResolvedValue(true),
  checkoutBranch: vi.fn().mockResolvedValue(true),
  fetch: vi.fn().mockResolvedValue(true),
  rebase: vi.fn().mockResolvedValue(true),
  push: vi.fn().mockResolvedValue(true),
  abortRebase: vi.fn().mockResolvedValue(true),
  checkoutFile: vi.fn().mockResolvedValue(true),
});

// ============================================================================
// Ciclo 3 — syncBeforeCreate
// ============================================================================

describe('syncBeforeCreate', () => {
  let mockGit: ReturnType<typeof createMockGitService>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGit = createMockGitService();
  });

  it('should fetch and leave the current branch alone when autoSync=true and defaultBranch is set', async () => {
    await syncBeforeCreate(mockGit, {
      autoSync: true,
      defaultBranch: 'tasks',
    });

    expect(mockGit.fetch).toHaveBeenCalledOnce();
    // task-257: a branch de quem chamou nao sofre rebase.
    expect(mockGit.rebase).not.toHaveBeenCalled();
  });

  it('should NOT call fetch or rebase when autoSync=false', async () => {
    await syncBeforeCreate(mockGit, {
      autoSync: false,
      defaultBranch: 'tasks',
    });

    expect(mockGit.fetch).not.toHaveBeenCalled();
    expect(mockGit.rebase).not.toHaveBeenCalled();
  });

  it('should NOT call fetch/rebase when defaultBranch is undefined and emit warning', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await syncBeforeCreate(mockGit, {
      autoSync: true,
      defaultBranch: undefined,
    });

    expect(mockGit.fetch).not.toHaveBeenCalled();
    expect(mockGit.rebase).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('should propagate fetch error without calling rebase', async () => {
    mockGit.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    await expect(syncBeforeCreate(mockGit, { autoSync: true, defaultBranch: 'tasks' })).rejects.toThrow();

    expect(mockGit.rebase).not.toHaveBeenCalled();
    expect(mockGit.abortRebase).not.toHaveBeenCalled();
  });
});

// ============================================================================
// Ciclo 4 — getNextTaskNumberAfterSync
// ============================================================================

describe('getNextTaskNumberAfterSync', () => {
  it('should return max(localCount, remoteCount) + 1 when autoSync=true', async () => {
    const number = await getNextTaskNumberAfterSync({
      autoSync: true,
      localCount: 5,
      remoteCount: 8,
    });
    expect(number).toBe(9);
  });

  it('should return localCount + 1 when autoSync=true and localCount > remoteCount', async () => {
    const number = await getNextTaskNumberAfterSync({
      autoSync: true,
      localCount: 10,
      remoteCount: 3,
    });
    expect(number).toBe(11);
  });

  it('should return localCount + 1 when autoSync=false (ignore remote)', async () => {
    const number = await getNextTaskNumberAfterSync({
      autoSync: false,
      localCount: 5,
      remoteCount: 8,
    });
    expect(number).toBe(6);
  });

  it('should return 1 when there are no tasks', async () => {
    const number = await getNextTaskNumberAfterSync({
      autoSync: true,
      localCount: 0,
      remoteCount: 0,
    });
    expect(number).toBe(1);
  });
});

// ============================================================================
// Ciclo 5 — pushAfterCreate + retry
// ============================================================================

describe('pushAfterCreate', () => {
  let mockGit: ReturnType<typeof createMockGitService>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGit = createMockGitService();
  });

  it('should commit only the task file here and publish it by sha, never pushing a local ref', async () => {
    const result = await pushAfterCreate(mockGit, {
      taskId: '042',
      title: 'Implement login',
      defaultBranch: 'tasks',
    });

    expect(result).toEqual({ committed: true, publication: { published: true } });
    expect(mockGit.addAndCommit).toHaveBeenCalledExactlyOnceWith(
      'TASKS/task-042-*.md',
      'docs(TASKS): task-042 - Implement login [skip ci]',
    );
    expect(mockGit.publishNewTask).toHaveBeenCalledExactlyOnceWith(
      '042',
      'docs(TASKS): task-042 - Implement login [skip ci]',
      'tasks',
    );
    // task-257: `git push origin <defaultBranch>` envia a ref local, com o que ela tiver.
    expect(mockGit.push).not.toHaveBeenCalled();
    expect(mockGit.rebase).not.toHaveBeenCalled();
  });

  it('should hand back why the task was not published, with the local commit kept', async () => {
    mockGit.publishNewTask = vi.fn().mockResolvedValue({ published: false, reason: 'authentication failed' });

    const result = await pushAfterCreate(mockGit, {
      taskId: '042',
      title: 'Implement login',
      defaultBranch: 'tasks',
    });

    expect(result).toEqual({ committed: true, publication: { published: false, reason: 'authentication failed' } });
  });

  it('should still publish when the local commit was not made', async () => {
    mockGit.addAndCommit = vi.fn().mockResolvedValue(false);

    const result = await pushAfterCreate(mockGit, {
      taskId: '042',
      title: 'Implement login',
      defaultBranch: 'tasks',
    });

    expect(result).toEqual({ committed: false, publication: { published: true } });
  });
});

// ============================================================================
// Ciclo 6 — createTaskWithSync (fluxo completo)
// ============================================================================

describe('createTaskWithSync', () => {
  let mockGit: ReturnType<typeof createMockGitService>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGit = createMockGitService();
  });

  it('should run full sync cycle when autoSync=true', async () => {
    const config: SyncConfig = {
      autoSync: true,
      defaultBranch: 'tasks',
    };

    const result = await createTaskWithSync(mockGit, config, {
      title: 'New feature',
      type: 'feat',
    });

    expect(result).toBeDefined();
    expect(result.taskId).toBeDefined();
    // Order: fetch → addAndCommit → publishNewTask
    expect(mockGit.fetch).toHaveBeenCalledOnce();
    expect(mockGit.addAndCommit).toHaveBeenCalledOnce();
    expect(mockGit.publishNewTask).toHaveBeenCalledOnce();
    expect(mockGit.rebase).not.toHaveBeenCalled();
    expect(mockGit.push).not.toHaveBeenCalled();
  });

  it('should skip sync when autoSync=false', async () => {
    const config: SyncConfig = {
      autoSync: false,
      defaultBranch: 'tasks',
    };

    const result = await createTaskWithSync(mockGit, config, {
      title: 'Local task',
      type: 'fix',
    });

    expect(result).toBeDefined();
    expect(mockGit.fetch).not.toHaveBeenCalled();
    expect(mockGit.rebase).not.toHaveBeenCalled();
    expect(mockGit.push).not.toHaveBeenCalled();
  });
});

// ============================================================================
// Ciclo 7 — squashTaskFileOnDone
// ============================================================================

describe('squashTaskFileOnDone', () => {
  let mockGit: ReturnType<typeof createMockGitService>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGit = createMockGitService();
  });

  it('should extract task file from defaultBranch and commit to originBranch', async () => {
    const result = await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: 'develop',
    });

    expect(result).toBe(true);
    expect(mockGit.addFiles).toHaveBeenCalled();
    expect(mockGit.commit).toHaveBeenCalled();
    expect(mockGit.push).toHaveBeenCalledWith('develop');
  });

  it('should commit only the task paths, never whatever else is staged', async () => {
    await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: 'develop',
    });

    // O checkout carrega o que esta staged; sem caminhos, o commit levaria junto.
    expect(mockGit.commit).toHaveBeenCalledWith(expect.any(String), ['TASKS/task-042-*.md', 'TASKS/assets/task-042/']);
  });

  it('should include only the task file TASKS/task-042-*.md (not other tasks)', async () => {
    await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: 'develop',
    });

    const addCall = mockGit.addFiles.mock.calls[0]?.[0] as string;
    expect(addCall).toContain('task-042');
    expect(addCall).not.toContain('task-043');
  });

  it('should also include TASKS/assets/task-042/ when it exists', async () => {
    await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: 'develop',
    });

    const addCall = mockGit.addFiles.mock.calls[0]?.[0] as string;
    expect(addCall).toContain('TASKS/assets/task-042');
  });

  it('should be no-op when originBranch is not configured', async () => {
    const result = await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: undefined,
    });

    expect(result).toBe(false);
    expect(mockGit.addFiles).not.toHaveBeenCalled();
    expect(mockGit.commit).not.toHaveBeenCalled();
    expect(mockGit.push).not.toHaveBeenCalled();
  });

  it('should reuse retry logic when push to originBranch fails', async () => {
    mockGit.push = vi.fn().mockRejectedValueOnce(new Error('non-fast-forward')).mockResolvedValueOnce(true);

    const result = await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: 'develop',
    });

    expect(result).toBe(true);
    expect(mockGit.push).toHaveBeenCalledTimes(2);
  });

  it('should use descriptive commit message referencing the task', async () => {
    await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: 'develop',
    });

    const commitMessage = mockGit.commit.mock.calls[0]?.[0] as string;
    expect(commitMessage).toContain('task-042');
    expect(commitMessage).toContain('done');
  });
});

// ============================================================================
// Tag de skip de CI — task-052
// ============================================================================

describe('ciSkipTag', () => {
  let mockGit: ReturnType<typeof createMockGitService>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGit = createMockGitService();
  });

  it('marks the pushAfterCreate commit with [skip ci] by default', async () => {
    await pushAfterCreate(mockGit, {
      taskId: '042',
      title: 'Implement login',
      defaultBranch: 'tasks',
    });

    const message = mockGit.addAndCommit.mock.calls[0]?.[1] as string;
    expect(message).toBe('docs(TASKS): task-042 - Implement login [skip ci]');
  });

  it('never emits the hyphenated tag on pushAfterCreate', async () => {
    await pushAfterCreate(mockGit, {
      taskId: '042',
      title: 'Implement login',
      defaultBranch: 'tasks',
    });

    const message = mockGit.addAndCommit.mock.calls[0]?.[1] as string;
    expect(message).not.toContain('[skip-ci]');
  });

  it('honours a configured tag on pushAfterCreate', async () => {
    await pushAfterCreate(mockGit, {
      taskId: '042',
      title: 'Implement login',
      defaultBranch: 'tasks',
      ciSkipTag: '[ci skip]',
    });

    const message = mockGit.addAndCommit.mock.calls[0]?.[1] as string;
    expect(message).toBe('docs(TASKS): task-042 - Implement login [ci skip]');
  });

  it('appends nothing on pushAfterCreate when the tag is empty', async () => {
    await pushAfterCreate(mockGit, {
      taskId: '042',
      title: 'Implement login',
      defaultBranch: 'tasks',
      ciSkipTag: '',
    });

    const message = mockGit.addAndCommit.mock.calls[0]?.[1] as string;
    expect(message).toBe('docs(TASKS): task-042 - Implement login');
  });

  it('marks the squash commit with [skip ci] by default', async () => {
    await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: 'develop',
    });

    const message = mockGit.commit.mock.calls[0]?.[0] as string;
    expect(message).toBe('docs(TASKS): task-042 - done [skip ci]');
  });

  it('honours a configured tag on the squash commit', async () => {
    await squashTaskFileOnDone(mockGit, {
      taskId: '042',
      defaultBranch: 'tasks',
      originBranch: 'develop',
      ciSkipTag: '[no ci]',
    });

    const message = mockGit.commit.mock.calls[0]?.[0] as string;
    expect(message).toBe('docs(TASKS): task-042 - done [no ci]');
  });

  it('carries the tag from SyncConfig through createTaskWithSync', async () => {
    await createTaskWithSync(
      mockGit,
      { autoSync: true, defaultBranch: 'tasks', ciSkipTag: '[ci skip]' },
      {
        title: 'Implement login',
        type: 'feat',
      },
    );

    const message = mockGit.addAndCommit.mock.calls[0]?.[1] as string;
    expect(message).toContain('[ci skip]');
  });
});
