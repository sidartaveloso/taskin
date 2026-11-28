---
'@opentask/taskin-git-utils': minor
'@opentask/taskin-file-system-provider': minor
'taskin': patch
---

O `taskin new` com `autoSync` publica a task nova em `origin/<defaultBranch>` a partir de qualquer branch.

- `@opentask/taskin-git-utils`: `GitService.publishNewTask(taskId, message, defaultBranch)` monta o commit da task sobre a ponta do remoto e envia por sha, como o `publishTaskStatusChange`. A ref local da `defaultBranch` nunca é enviada. Quando o HEAD já é esse commit, é ele que sobe, e a `defaultBranch` local termina igual ao remoto. `IGitService` ganha o método.
- `@opentask/taskin-file-system-provider`: `syncBeforeCreate` só busca o remoto, sem rebase da branch atual. `pushAfterCreate` faz o commit da task na branch atual, publica por `publishNewTask` e devolve `{ committed, publication }` no lugar de `true`; a falha de publicação vem no resultado, com o motivo, e não mais como exceção.
- `taskin`: o `new` deixa de dizer "Task committed and pushed to remote" sem ter publicado. Diz o que ficou no commit local, o que chegou a `origin/<defaultBranch>` e, quando não chegou, o motivo. Commits que só existem na `defaultBranch` local deixam de sair junto, e a primeira task de uma pessoa nova deixa de falhar na sincronização.
