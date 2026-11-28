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
- [ ] Teste vermelho primeiro: `lint` acusa `todo`; `fixTaskFile` troca `todo` por
      `pending` (inline e seção `## Status`); arquivo com status válido fica igual
- [ ] `task-validator.ts`: `ACCEPTED_STATUSES` passa a ser só `TASK_STATUSES`; a
      mensagem do erro de `todo` aponta o `--fix`
- [ ] `fixTaskFile`: normaliza `todo` → `pending` antes de reemitir o bloco
- [ ] As sugestões `Status: <todo|in-progress|done>` (linhas ~229 e ~239 do
      validador) passam a citar `pending`
- [ ] Ajustar as fixtures de `task-validator.test.ts` que usam `Status: todo` como
      status válido (linhas ~66, ~147, ~157)
- [ ] Decidir se a leitura do provider (`file-system-task-provider.ts`, ~419 e
      ~587) também normaliza `todo` → `pending`, para quem lê sem passar pelo lint.
      Recomendação: sim, com teste, porque o `Task` nunca deve sair fora do
      `TaskStatus`
- [ ] Changeset de patch para `@opentask/taskin-file-system-provider` (e o que vier
      em cascata)
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`

## Notes
- Nenhuma task do próprio taskin usa `todo` (0 em `TASKS/`). A mudança afeta só
  projetos consumidores com arquivos antigos, que o `--fix` migra.
- A recusa é uma quebra de comportamento do lint: arquivo antes aceito passa a
  dar erro. Por isso o `--fix` precisa resolver sozinho, e a mensagem precisa dizer
  como.
- O comentário do validador ("`todo` is kept as a legacy alias…") sai junto com o
  alias.
