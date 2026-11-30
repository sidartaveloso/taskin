import { execFileSync } from 'child_process';
import { chmodSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildTaskIntegrationMessage, integrateTaskBranch } from './task-integration';

/**
 * Contrato do `integrateTaskBranch` (task-263): a branch da task entra na
 * branch de integracao por um merge commit cujo primeiro pai e a ponta do
 * **remoto**, mesmo com a branch local atrasada. Recusa, sem enviar nem mexer
 * em nada, quando a local divergiu ou quando ha conflito. Se alguem integra
 * primeiro e o envio e recusado, o merge e refeito sobre a ponta nova.
 */

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

function configure(dir: string): void {
  git(dir, 'config', 'user.email', 'test@taskin.dev');
  git(dir, 'config', 'user.name', 'Taskin Test');
}

const BRANCH = 'feat/task-001';
const MESSAGE = 'chore: integra feat/task-001 no develop';

describe('integrateTaskBranch - integration', () => {
  let root: string;
  let remote: string;
  let main: string;
  let other: string;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'taskin-integration-')));
    remote = join(root, 'remote.git');
    main = join(root, 'main');
    other = join(root, 'outra-pessoa');

    git(root, 'init', '--bare', '-b', 'develop', remote);
    git(root, 'clone', remote, main);
    configure(main);
    git(main, 'checkout', '-b', 'develop');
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

  const rev = (dir: string, ref: string): string => git(dir, 'rev-parse', ref);
  const parents = (dir: string, commit: string): string[] => git(dir, 'log', '-1', '--format=%P', commit).split(' ');
  const remoteDevelop = (): string => rev(remote, 'refs/heads/develop');
  const request = { branch: BRANCH, base: 'develop', message: MESSAGE };

  /** A branch da task, com um commit, enviada; `main` volta para a develop. */
  function taskBranch(file = 'entrega.txt', content = 'a entrega da task\n'): string {
    git(main, 'switch', '-c', BRANCH);
    writeFileSync(join(main, file), content);
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'feat: a entrega');
    git(main, 'push', '-u', 'origin', BRANCH);
    const tip = rev(main, 'HEAD');
    git(main, 'switch', 'develop');
    return tip;
  }

  /** Outra pessoa integra algo na develop do remoto. */
  function remoteAdvances(file = 'novidade.txt', content = 'de outra pessoa\n'): string {
    git(other, 'pull', '-q', 'origin', 'develop');
    writeFileSync(join(other, file), content);
    git(other, 'add', '.');
    git(other, 'commit', '-m', `outra pessoa: ${file}`);
    git(other, 'push', 'origin', 'HEAD:develop');
    return rev(other, 'HEAD');
  }

  it('mescla a branch da task com merge commit e envia', () => {
    const before = remoteDevelop();
    const tip = taskBranch();

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({ outcome: 'integrated', pushed: true, attempts: 1, onto: before, tip });
    if (result.outcome !== 'integrated') return;
    expect(remoteDevelop()).toBe(result.merge);
    expect(parents(main, result.merge)).toEqual([before, tip]);
    expect(git(main, 'log', '-1', '--format=%s', result.merge)).toBe(MESSAGE);
  });

  it('com a branch de integracao local atrasada, atualiza a local e o primeiro pai do merge e a ponta do remoto', () => {
    const tip = taskBranch();
    const stale = rev(main, 'develop');
    const remoteTip = remoteAdvances();
    expect(rev(main, 'develop')).toBe(stale);

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({
      outcome: 'integrated',
      onto: remoteTip,
      local: { kind: 'updated', worktree: main },
    });
    if (result.outcome !== 'integrated') return;
    expect(parents(main, result.merge)).toEqual([remoteTip, tip]);
    expect(rev(main, 'develop')).toBe(result.merge);
    expect(existsSync(join(main, 'novidade.txt'))).toBe(true);
    expect(existsSync(join(main, 'entrega.txt'))).toBe(true);
    expect(git(main, 'status', '--porcelain')).toBe('');
  });

  it('com a branch de integracao local divergente do remoto, recusa e diz por que', () => {
    taskBranch();
    writeFileSync(join(main, 'so-aqui.txt'), 'nunca enviado\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'commit que o remoto nao tem');
    const local = rev(main, 'develop');
    const before = remoteDevelop();

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({ outcome: 'refused', reason: 'base-diverged' });
    expect(result.outcome === 'refused' && result.detail).toBe(
      'the local develop has 1 commit(s) that origin/develop does not have',
    );
    expect(remoteDevelop()).toBe(before);
    expect(rev(main, 'develop')).toBe(local);
  });

  it('envio recusado por outra integracao no meio refaz o merge sobre a ponta nova', () => {
    const tip = taskBranch();
    const first = remoteDevelop();
    // Entre o merge montado e o envio, outra pessoa integra: o pre-push de
    // `main` faz isso, uma vez so, e deixa o envio seguir para a recusa.
    const marker = join(root, 'ja-integrou');
    const hook = join(main, '.git', 'hooks', 'pre-push');
    writeFileSync(
      hook,
      [
        '#!/bin/sh',
        `[ -e "${marker}" ] && exit 0`,
        `touch "${marker}"`,
        `cd "${other}" || exit 1`,
        'unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE',
        'echo "de outra pessoa" > no-meio.txt',
        'git add . && git commit -q -m "outra pessoa integra no meio" && git push -q origin HEAD:develop',
        '',
      ].join('\n'),
    );
    chmodSync(hook, 0o755);

    const result = integrateTaskBranch(request, main);

    const between = rev(other, 'HEAD');
    expect(between).not.toBe(first);
    expect(result).toMatchObject({ outcome: 'integrated', pushed: true, attempts: 2, onto: between });
    if (result.outcome !== 'integrated') return;
    expect(parents(main, result.merge)).toEqual([between, tip]);
    expect(remoteDevelop()).toBe(result.merge);
    expect(rev(main, 'develop')).toBe(result.merge);
    expect(existsSync(join(main, 'no-meio.txt'))).toBe(true);
  });

  it('desiste, sem integrar, quando o remoto se move em todas as tentativas', () => {
    taskBranch();
    const hook = join(main, '.git', 'hooks', 'pre-push');
    writeFileSync(
      hook,
      [
        '#!/bin/sh',
        `cd "${other}" || exit 1`,
        'unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE',
        'date +%s%N >> sempre.txt; echo x >> sempre.txt',
        'git add . && git commit -q -m "outra pessoa, de novo" && git push -q origin HEAD:develop',
        '',
      ].join('\n'),
    );
    chmodSync(hook, 0o755);

    const result = integrateTaskBranch({ ...request, maxAttempts: 2 }, main);

    expect(result).toMatchObject({ outcome: 'refused', reason: 'push-refused' });
    expect(remoteDevelop()).toBe(rev(other, 'HEAD'));
  });

  it('recusa quando o remoto rejeita o envio por outro motivo, sem tentar de novo', () => {
    taskBranch();
    const before = remoteDevelop();
    const hook = join(remote, 'hooks', 'pre-receive');
    writeFileSync(hook, '#!/bin/sh\necho "branch protegida" >&2\nexit 1\n');
    chmodSync(hook, 0o755);

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({ outcome: 'refused', reason: 'push-refused' });
    expect(result.outcome === 'refused' && result.detail).toContain('branch protegida');
    expect(remoteDevelop()).toBe(before);
    expect(rev(main, 'develop')).toBe(before);
  });

  it('recusa com conflito, lista os arquivos e nao muda nada', () => {
    taskBranch('README.md', '# repo, pela task\n');
    remoteAdvances('README.md', '# repo, por outra pessoa\n');
    const before = remoteDevelop();
    const local = rev(main, 'develop');

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({ outcome: 'refused', reason: 'conflict', detail: 'README.md' });
    expect(remoteDevelop()).toBe(before);
    expect(rev(main, 'develop')).toBe(local);
    expect(git(main, 'status', '--porcelain')).toBe('');
  });

  it('roda da worktree da task, sem sair da branch, e atualiza a develop onde ela esta', () => {
    taskBranch();
    const taskWorktree = join(root, 'worktree-da-task');
    git(main, 'worktree', 'add', taskWorktree, BRANCH);
    writeFileSync(join(taskWorktree, 'rascunho.txt'), 'sem commit\n');

    const result = integrateTaskBranch(request, taskWorktree);

    expect(result).toMatchObject({ outcome: 'integrated', local: { kind: 'updated', worktree: main } });
    expect(git(taskWorktree, 'branch', '--show-current')).toBe(BRANCH);
    expect(git(taskWorktree, 'status', '--porcelain')).toBe('?? rascunho.txt');
    expect(existsSync(join(main, 'entrega.txt'))).toBe(true);
  });

  it('move so a ref quando a branch de integracao nao esta em nenhuma worktree', () => {
    taskBranch();
    git(main, 'switch', BRANCH);

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({ outcome: 'integrated', local: { kind: 'updated' } });
    if (result.outcome !== 'integrated') return;
    expect(result.local).toEqual({ kind: 'updated' });
    expect(rev(main, 'develop')).toBe(result.merge);
    expect(git(main, 'status', '--porcelain')).toBe('');
  });

  it('diz que a develop local ficou para tras quando uma mudanca na worktree impede o avanco', () => {
    taskBranch();
    const local = rev(main, 'develop');
    writeFileSync(join(main, 'entrega.txt'), 'arquivo solto com o mesmo nome\n');

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({
      outcome: 'integrated',
      pushed: true,
      local: { kind: 'left-behind', worktree: main },
    });
    expect(rev(main, 'develop')).toBe(local);
  });

  it('integra a branch que so existe no remoto', () => {
    const tip = taskBranch();
    git(main, 'branch', '-D', BRANCH);

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({ outcome: 'integrated', tip });
  });

  it('recusa quando a branch local da task difere da do remoto', () => {
    taskBranch();
    git(main, 'switch', BRANCH);
    writeFileSync(join(main, 'depois.txt'), 'depois do envio\n');
    git(main, 'add', '.');
    git(main, 'commit', '-m', 'feat: depois do envio');
    git(main, 'switch', 'develop');
    const before = remoteDevelop();

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({ outcome: 'refused', reason: 'branch-differs-from-remote' });
    expect(remoteDevelop()).toBe(before);
  });

  it('recusa quando a branch da task nao existe', () => {
    expect(integrateTaskBranch(request, main)).toMatchObject({ outcome: 'refused', reason: 'branch-not-found' });
  });

  it('recusa quando a branch de integracao nao existe no remoto', () => {
    taskBranch();
    expect(integrateTaskBranch({ ...request, base: 'staging' }, main)).toMatchObject({
      outcome: 'refused',
      reason: 'fetch-failed',
    });
  });

  it('nao faz nada quando a branch ja esta integrada, e ainda assim atualiza a local', () => {
    taskBranch();
    const first = integrateTaskBranch(request, other);
    expect(first.outcome).toBe('integrated');
    const merged = remoteDevelop();

    const again = integrateTaskBranch(request, main);

    expect(again).toMatchObject({ outcome: 'already-integrated', local: { kind: 'updated', worktree: main } });
    expect(remoteDevelop()).toBe(merged);
    expect(rev(main, 'develop')).toBe(merged);
  });

  it('em dry-run monta o merge e nao envia nem move a local', () => {
    taskBranch();
    const before = remoteDevelop();

    const result = integrateTaskBranch({ ...request, dryRun: true }, main);

    expect(result).toMatchObject({ outcome: 'integrated', dryRun: true, pushed: false, local: { kind: 'untouched' } });
    expect(remoteDevelop()).toBe(before);
    expect(rev(main, 'develop')).toBe(before);
  });

  it('sem remoto, mescla na branch de integracao local e nao envia', () => {
    const tip = taskBranch();
    git(main, 'remote', 'remove', 'origin');
    const before = rev(main, 'develop');

    const result = integrateTaskBranch(request, main);

    expect(result).toMatchObject({ outcome: 'integrated', pushed: false, onto: before, tip });
    if (result.outcome !== 'integrated') return;
    expect(rev(main, 'develop')).toBe(result.merge);
    expect(existsSync(join(main, 'entrega.txt'))).toBe(true);
  });
});

describe('buildTaskIntegrationMessage', () => {
  it('escreve no idioma dos commits do projeto, em ingles por padrao', () => {
    const parts = { branch: 'feat/task-047', base: 'develop' };
    expect(buildTaskIntegrationMessage(parts)).toBe('chore: integrate feat/task-047 into develop');
    expect(buildTaskIntegrationMessage({ ...parts, language: 'pt-BR' })).toBe(
      'chore: integra feat/task-047 no develop',
    );
  });
});
