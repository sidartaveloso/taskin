---
'@opentask/taskin-types': minor
'taskin': minor
---

O `taskin review` roda um padrão embutido quando o projeto não declara `hooks.review`.

- `taskin`: sem `hooks.review` no `.taskin.json`, o `review` confere a árvore limpa (e lista o que não foi commitado), roda `git fetch origin`, os scripts `lint`, `typecheck` e `test` que existirem no `package.json` da raiz, grava `in-review` e envia a branch com `git push -u origin HEAD`. O gerenciador de pacotes vem do campo `packageManager`, ou do lockfile (pnpm, yarn, bun, npm). O que foi pulado aparece na saída, com o motivo. O padrão não faz rebase. Com `hooks.review` declarado, mesmo vazio, só ele vale. O `--dry-run` mostra o padrão.
- `@opentask/taskin-types`: `hookConfig.defaultHooks` (padrão `true`); `false` desliga os hooks embutidos.

Quem não tinha `hooks.review` e rodava o `review` com alterações não commitadas passa a ser barrado, e a branch passa a ser enviada ao remoto.
