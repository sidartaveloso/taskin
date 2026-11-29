import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type {
  PackageManager,
  ResolvedReviewHooks,
  ReviewHooksSituation,
  SkippedReviewStep,
} from './review-hooks.types.js';

/** Os scripts que o padrao embutido roda, nesta ordem, quando existem. */
const REVIEW_SCRIPTS = ['lint', 'typecheck', 'test'] as const;

const PACKAGE_MANAGERS: readonly PackageManager[] = ['pnpm', 'npm', 'yarn', 'bun'];

/** Lockfile de cada gerenciador, na ordem em que sao procurados. */
const LOCKFILES: readonly (readonly [string, PackageManager])[] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
];

type PackageJson = { readonly packageManager?: unknown; readonly scripts?: unknown };

function readPackageJson(projectRoot: string): PackageJson | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf-8'));
    return typeof parsed === 'object' && parsed !== null ? (parsed as PackageJson) : undefined;
  } catch {
    return undefined;
  }
}

function fromPackageManagerField(value: unknown): PackageManager | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.split('@')[0];
  return PACKAGE_MANAGERS.find((manager) => manager === name);
}

/**
 * O gerenciador de pacotes do projeto: o campo `packageManager` do
 * `package.json`; sem ele, o lockfile; sem lockfile, npm. Sem `package.json`,
 * nenhum.
 */
export function detectPackageManager(projectRoot: string): PackageManager | undefined {
  const packageJson = readPackageJson(projectRoot);
  if (!packageJson) return undefined;

  const declared = fromPackageManagerField(packageJson.packageManager);
  if (declared) return declared;

  const lockfile = LOCKFILES.find(([file]) => existsSync(join(projectRoot, file)));
  return lockfile ? lockfile[1] : 'npm';
}

function scriptsOf(packageJson: PackageJson | undefined): ReadonlySet<string> {
  const scripts = packageJson?.scripts;
  return new Set(typeof scripts === 'object' && scripts !== null ? Object.keys(scripts) : []);
}

/**
 * O padrao embutido: busca o remoto, pede a arvore limpa, roda os scripts
 * `lint`, `typecheck` e `test` que existirem e envia a branch. Sem rebase:
 * reescrever a branch e decisao de quem desenvolve.
 */
function builtInReviewHooks(projectRoot: string, hasRemote: boolean): ResolvedReviewHooks {
  const skipped: SkippedReviewStep[] = [];
  const fetch = 'git fetch origin';
  const push = 'git push -u origin HEAD';
  if (!hasRemote) skipped.push({ step: fetch, reason: 'no "origin" remote' });

  const packageJson = readPackageJson(projectRoot);
  const packageManager = detectPackageManager(projectRoot);
  const scripts = scriptsOf(packageJson);
  const during: string[] = [];
  for (const script of REVIEW_SCRIPTS) {
    if (!packageManager) skipped.push({ step: script, reason: 'no package.json in the project root' });
    else if (!scripts.has(script)) skipped.push({ step: script, reason: `no "${script}" script in package.json` });
    else during.push(`${packageManager} run ${script}`);
  }

  if (!hasRemote) skipped.push({ step: push, reason: 'no "origin" remote' });

  return {
    source: 'built-in',
    hooks: { pre: hasRemote ? [fetch] : [], during, post: hasRemote ? [push] : [] },
    requireCleanTree: true,
    ...(packageManager && { packageManager }),
    skipped,
  };
}

/**
 * Os hooks que o `review` roda: `hooks.review` quando o projeto declarou
 * (mesmo vazio), e so ele; senao o padrao embutido, a menos que
 * `hookConfig.defaultHooks` seja `false`.
 */
export function resolveReviewHooks(situation: ReviewHooksSituation): ResolvedReviewHooks {
  if (situation.configured) {
    return { source: 'configured', hooks: situation.configured, requireCleanTree: false, skipped: [] };
  }
  if (!situation.defaultHooks) return { source: 'disabled', hooks: {}, requireCleanTree: false, skipped: [] };
  return builtInReviewHooks(situation.projectRoot, situation.hasRemote);
}
