import { describe, expect, it } from 'vitest';
import { planTaskBranch, taskBranchName } from './task-branch.js';
import type { TaskBranchSituation } from './task-branch.types.js';

function situation(overrides: Partial<TaskBranchSituation>): TaskBranchSituation {
  return {
    currentBranch: 'develop',
    integrationBranches: ['develop'],
    taskId: '014',
    taskType: 'feat',
    ...overrides,
  };
}

describe('taskBranchName', () => {
  it('feat e fix dao feat/task-NNN e fix/task-NNN', () => {
    expect(taskBranchName('feat', '014')).toBe('feat/task-014');
    expect(taskBranchName('fix', '014')).toBe('fix/task-014');
  });

  it('os demais tipos entram pelo proprio nome', () => {
    expect(taskBranchName('docs', '014')).toBe('docs/task-014');
    expect(taskBranchName('chore', '014')).toBe('chore/task-014');
  });

  it('o prefixo configurado vale so para o tipo dele', () => {
    const prefixes = { feat: 'feature/' };

    expect(taskBranchName('feat', '014', prefixes)).toBe('feature/task-014');
    expect(taskBranchName('fix', '014', prefixes)).toBe('fix/task-014');
  });

  it('prefixo vazio da a branch sem pasta', () => {
    expect(taskBranchName('feat', '014', { feat: '' })).toBe('task-014');
  });
});

describe('planTaskBranch', () => {
  it('na branch de integracao, abre a branch da task a partir dela', () => {
    expect(planTaskBranch(situation({}))).toEqual({ kind: 'open', branch: 'feat/task-014', base: 'develop' });
  });

  it('qualquer uma das branches de integracao configuradas vale', () => {
    const plan = planTaskBranch(situation({ currentBranch: 'main', integrationBranches: ['develop', 'main'] }));

    expect(plan).toEqual({ kind: 'open', branch: 'feat/task-014', base: 'main' });
  });

  it('numa branch que nao e a de integracao, segue onde esta', () => {
    const plan = planTaskBranch(situation({ currentBranch: 'feat/outra-coisa' }));

    expect(plan).toEqual({ kind: 'keep', reason: 'not-on-integration-branch' });
  });

  it('com o HEAD destacado, segue onde esta', () => {
    expect(planTaskBranch(situation({ currentBranch: '' }))).toEqual({
      kind: 'keep',
      reason: 'not-on-integration-branch',
    });
  });

  it('--no-branch desliga, mesmo na branch de integracao', () => {
    expect(planTaskBranch(situation({ enabled: false }))).toEqual({ kind: 'keep', reason: 'disabled' });
  });

  it('--base escolhe a base, de qualquer branch', () => {
    const plan = planTaskBranch(situation({ currentBranch: 'feat/outra-coisa', base: 'staging' }));

    expect(plan).toEqual({ kind: 'open', branch: 'feat/task-014', base: 'staging' });
  });

  it('o prefixo por tipo entra no nome', () => {
    const plan = planTaskBranch(situation({ taskType: 'fix', prefixes: { fix: 'bugfix' } }));

    expect(plan).toEqual({ kind: 'open', branch: 'bugfix/task-014', base: 'develop' });
  });
});
