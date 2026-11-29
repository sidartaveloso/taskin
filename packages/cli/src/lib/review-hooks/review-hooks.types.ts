/**
 * Os hooks do `taskin review` (task-265): o que o projeto declarou em
 * `hooks.review`, ou o padrao embutido quando nao declarou nada.
 */

import type { CommandHooks } from '@opentask/taskin-types';

export type PackageManager = 'pnpm' | 'npm' | 'yarn' | 'bun';

/** De onde vieram os hooks que o `review` vai rodar. */
export type ReviewHooksSource =
  /** `hooks.review` do `.taskin.json`: so ele vale. */
  | 'configured'
  /** O padrao embutido, porque o projeto nao declarou `hooks.review`. */
  | 'built-in'
  /** Nada declarado e o padrao desligado (`hookConfig.defaultHooks: false`). */
  | 'disabled';

/** Um passo do padrao embutido que nao vai rodar, e por que. */
export type SkippedReviewStep = {
  readonly step: string;
  readonly reason: string;
};

export type ReviewHooksSituation = {
  /** `hooks.review` como esta no `.taskin.json`; `undefined` quando ausente. */
  readonly configured: CommandHooks | undefined;
  /** `hookConfig.defaultHooks`; `false` desliga o padrao embutido. */
  readonly defaultHooks: boolean;
  /** Raiz do projeto, onde fica o `package.json`. */
  readonly projectRoot: string;
  /** O repositorio tem o remoto `origin`. */
  readonly hasRemote: boolean;
};

export type ResolvedReviewHooks = {
  readonly source: ReviewHooksSource;
  readonly hooks: CommandHooks;
  /** O `review` confere a arvore limpa antes dos hooks `pre`. So no padrao embutido. */
  readonly requireCleanTree: boolean;
  /** Gerenciador de pacotes detectado. So no padrao embutido, com `package.json`. */
  readonly packageManager?: PackageManager;
  readonly skipped: readonly SkippedReviewStep[];
};
