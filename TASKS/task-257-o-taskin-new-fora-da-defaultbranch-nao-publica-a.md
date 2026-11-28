# 🧩 Task 257 — O taskin new fora da defaultBranch não publica a task, diz que publicou e pode enviar commits locais da defaultBranch

- Status: in-progress
- Type: fix
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 3

## Description
Com o `autoSync` ligado, o `taskin new` faz o commit da task na branch em que a pessoa está e depois roda `git push origin <defaultBranch>`, que envia a ref **local** da `defaultBranch`, e não o commit que acabou de fazer.

Fora da `defaultBranch`, o resultado é este:

- a task nova não é publicada em lugar nenhum, e o comando diz "Task committed and pushed to remote";
- a branch atual sofre rebase sobre a `origin/<defaultBranch>` antes da numeração;
- se a `defaultBranch` local tiver commits ainda não enviados (de outra worktree, por exemplo), eles são publicados sem ninguém pedir.

O README diz que a task nova cai no quadro "regardless of which local branch the user is on". Isso vale para as mudanças de estado (`publishTaskStatusChange`, que monta o commit sobre a `origin` e envia por sha), mas não para o `new`.

Proposta: o `new` publica como as mudanças de estado, com o commit montado sobre a `origin/<defaultBranch>` e enviado por sha, sem tocar na branch atual nem na ref local.

## Acceptance criteria

- [x] Teste `it.fails` que comprova: `new` numa branch de trabalho não publica a task e diz que publicou
- [x] Teste `it.fails` que comprova: commits locais da `defaultBranch`, não enviados, saem junto
- [x] Depois da correção, a task nova aparece na `origin/<defaultBranch>` a partir de qualquer branch, e a branch atual não sofre rebase
- [x] O README descreve o que o `new` faz de fato

Achado em 28/11/2026, ao ensaiar os comandos do guia do fluxo de Git (task-256) num repositório de teste, com um remoto e dois clones. Dados inventados.
