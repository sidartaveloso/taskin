# 🧩 Task 262 — O lint recusa o status todo e o fix o troca por pending

- Status: in-progress
- Type: fix
- Assignee: sidartaveloso

## Description
O `taskin lint` aceita `Status: todo` como alias legado, mas `todo` não faz parte
do `TaskStatus`. O `TaskStatusSchema` do `@opentask/taskin-types` tem sete valores:
`pending`, `in-progress`, `paused`, `in-review`, `done`, `blocked` e `canceled`.

Por isso uma task com `todo` passa no lint e chega ao `Task` com um status fora do
tipo. O provider fs lê o status sem validar nem normalizar:

```ts
// packages/file-system-task-provider/src/file-system-task-provider.ts (2 lugares, ~419 e ~587)
status: (statusMatch ? statusMatch.trim().toLowerCase() : 'pending') as TaskStatus,
```

Quem consome a lib e traduz o status com um mapa exaustivo, como
`Record<TaskStatus, StatusDoConsumidor>`, recebe `undefined` para `todo`, e o
compilador não avisa. O alias foi mantido em
`packages/file-system-task-provider/src/task-validator.ts`:

```ts
const ACCEPTED_STATUSES: readonly string[] = [...TASK_STATUSES, 'todo'];
```

O comportamento pedido é este:

- **`lint`**: recusa `todo` como qualquer outro status fora do `TASK_STATUSES`. A
  mensagem diz que `todo` é o nome antigo de `pending` e que `lint --fix` faz a troca.
- **`lint --fix`**: reescreve `Status: todo` (sem diferenciar maiúsculas) como
  `Status: pending`. Vale para o metadado inline nos estilos suportados e também
  para a seção `## Status` migrada para inline. O resto do arquivo não muda.

Exemplo genérico:

```md
# Task 012 — Exemplo

Status: todo
```

O `lint` acusa erro na linha do status. O `lint --fix` grava `Status: pending`, e
um novo `lint` passa.

## Tasks
<!-- [x] feito · [ ] em aberto · [ ] ... — adiado: <razão> para o que se decidiu não fazer -->
- [x] Teste vermelho primeiro: `lint` acusa `todo` e `TODO`; `fixTaskFile` troca `todo`
      por `pending` (inline, maiúsculas, lista e seção `## Status`); o provider lê
      `TODO` como `pending` em `getAllTasks` e `findTask` — 8 testes, todos vermelhos
      antes da correção
- [x] `status-legado.ts`: `STATUS_LEGADOS` (`todo` → `pending`), `statusAtualDoLegado`
      e `normalizarStatus`, a única fonte do alias para o validador, o fix e a leitura
- [x] `task-validator.ts`: `ACCEPTED_STATUSES` passa a ser só `TASK_STATUSES`; o
      erro de `todo` diz que é o nome antigo de `pending` e sugere `taskin lint --fix`
- [x] `fixTaskFile`: troca `todo` por `pending` no estilo do próprio bloco, depois de
      migrar a seção `## Status`
- [x] Sugestões `Status: <todo|in-progress|done>` passam a `<pending|in-progress|done>`
- [x] Fixtures que usavam `todo` como válido: três em `task-validator.test.ts` e as do
      `git-service.default-branch.integration.test.ts` do git-utils
- [x] Leitura do provider (`findTask` e `parseTaskFile`) normaliza `todo` → `pending`
- [x] `docs/TASK_LINTER_USAGE.md` e changeset de patch do provider fs
- [x] `pnpm lint`, `pnpm typecheck` e `pnpm test` (48 de 48 tarefas do turbo; provider
      fs com 536 testes) e prova pelo CLI: `lint` acusa, `lint --fix` grava
      `- Status: pending`, novo `lint` passa

## Notes
- Nenhuma task do próprio taskin usa `todo` (0 em `TASKS/`). A mudança afeta só
  projetos consumidores com arquivos antigos, que o `--fix` migra.
- A recusa é uma quebra de comportamento do lint: arquivo antes aceito passa a
  dar erro. Por isso o `--fix` precisa resolver sozinho, e a mensagem precisa dizer
  como.
- O comentário do validador ("`todo` is kept as a legacy alias…") sai junto com o
  alias.
