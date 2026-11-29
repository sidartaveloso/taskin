import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectPackageManager, resolveReviewHooks } from './review-hooks.js';

describe('hooks do review', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'taskin-review-hooks-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function packageJson(content: Record<string, unknown>): void {
    writeFileSync(join(root, 'package.json'), JSON.stringify(content));
  }

  describe('detectPackageManager', () => {
    it('sem package.json, nao ha gerenciador', () => {
      expect(detectPackageManager(root)).toBeUndefined();
    });

    it('o campo packageManager do package.json decide', () => {
      packageJson({ packageManager: 'yarn@4.5.0' });
      writeFileSync(join(root, 'pnpm-lock.yaml'), '');

      expect(detectPackageManager(root)).toBe('yarn');
    });

    it.each([
      ['pnpm-lock.yaml', 'pnpm'],
      ['yarn.lock', 'yarn'],
      ['bun.lock', 'bun'],
      ['bun.lockb', 'bun'],
      ['package-lock.json', 'npm'],
    ])('o arquivo %s indica %s', (lockfile, expected) => {
      packageJson({});
      writeFileSync(join(root, lockfile), '');

      expect(detectPackageManager(root)).toBe(expected);
    });

    it('com package.json e sem lockfile, npm', () => {
      packageJson({});

      expect(detectPackageManager(root)).toBe('npm');
    });

    it('um packageManager desconhecido cai nos lockfiles', () => {
      packageJson({ packageManager: 'outro@1.0.0' });
      writeFileSync(join(root, 'pnpm-lock.yaml'), '');

      expect(detectPackageManager(root)).toBe('pnpm');
    });
  });

  describe('resolveReviewHooks', () => {
    const situation = { configured: undefined, defaultHooks: true, hasRemote: true };

    it('sem hooks.review, roda os scripts que existem e diz quais pulou', () => {
      packageJson({ scripts: { lint: 'biome check .', test: 'vitest run' } });
      writeFileSync(join(root, 'pnpm-lock.yaml'), '');

      const resolved = resolveReviewHooks({ ...situation, projectRoot: root });

      expect(resolved.source).toBe('built-in');
      expect(resolved.packageManager).toBe('pnpm');
      expect(resolved.hooks.during).toEqual(['pnpm run lint', 'pnpm run test']);
      expect(resolved.skipped).toEqual([{ step: 'typecheck', reason: 'no "typecheck" script in package.json' }]);
    });

    it('o padrao busca o remoto, pede a arvore limpa e envia a branch, sem rebase', () => {
      packageJson({ scripts: { lint: 'x', typecheck: 'x', test: 'x' } });

      const resolved = resolveReviewHooks({ ...situation, projectRoot: root });

      expect(resolved.hooks.pre).toEqual(['git fetch origin']);
      expect(resolved.requireCleanTree).toBe(true);
      expect(resolved.hooks.during).toEqual(['npm run lint', 'npm run typecheck', 'npm run test']);
      expect(resolved.hooks.post).toEqual(['git push -u origin HEAD']);
      expect(JSON.stringify(resolved.hooks)).not.toContain('rebase');
      expect(resolved.skipped).toEqual([]);
    });

    it('sem remoto, nao busca nem envia, e diz', () => {
      packageJson({ scripts: { lint: 'x', typecheck: 'x', test: 'x' } });

      const resolved = resolveReviewHooks({ ...situation, hasRemote: false, projectRoot: root });

      expect(resolved.hooks.pre).toEqual([]);
      expect(resolved.hooks.post).toEqual([]);
      expect(resolved.skipped.map(({ step }) => step)).toEqual(['git fetch origin', 'git push -u origin HEAD']);
    });

    it('sem package.json, pula as tres verificacoes e diz', () => {
      const resolved = resolveReviewHooks({ ...situation, projectRoot: root });

      expect(resolved.hooks.during).toEqual([]);
      expect(resolved.packageManager).toBeUndefined();
      expect(resolved.skipped).toEqual([
        { step: 'lint', reason: 'no package.json in the project root' },
        { step: 'typecheck', reason: 'no package.json in the project root' },
        { step: 'test', reason: 'no package.json in the project root' },
      ]);
    });

    it('com hooks.review declarado, so ele vale', () => {
      packageJson({ scripts: { lint: 'x', typecheck: 'x', test: 'x' } });
      const configured = { during: ['make check'] };

      const resolved = resolveReviewHooks({ ...situation, configured, projectRoot: root });

      expect(resolved).toEqual({ source: 'configured', hooks: configured, requireCleanTree: false, skipped: [] });
    });

    it('hooks.review vazio tambem e declarado: nada roda', () => {
      packageJson({ scripts: { lint: 'x' } });

      const resolved = resolveReviewHooks({ ...situation, configured: {}, projectRoot: root });

      expect(resolved.source).toBe('configured');
      expect(resolved.hooks).toEqual({});
    });

    it('hookConfig.defaultHooks: false desliga o padrao', () => {
      packageJson({ scripts: { lint: 'x', typecheck: 'x', test: 'x' } });

      const resolved = resolveReviewHooks({ ...situation, defaultHooks: false, projectRoot: root });

      expect(resolved).toEqual({ source: 'disabled', hooks: {}, requireCleanTree: false, skipped: [] });
    });

    it('um package.json ilegivel conta como ausente', () => {
      mkdirSync(join(root, 'package.json'));

      const resolved = resolveReviewHooks({ ...situation, projectRoot: root });

      expect(resolved.hooks.during).toEqual([]);
    });
  });
});
