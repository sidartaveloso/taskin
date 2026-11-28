# 🧩 Task 259 — Quadro numa branch própria de ponta a ponta: o start não acha a task numa branch criada a partir da develop

- Status: pending
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 4

## Description
O README descreve o quadro numa branch própria (`defaultBranch: "tasks"`, `originBranch: "develop"`), para quando a `develop` é protegida. No ensaio, o caminho normal não fecha:

- a task é criada na `tasks` (só funciona com a `tasks` em checkout, ver a task do `new` fora da `defaultBranch`);
- a branch de trabalho nasce da `develop`, que não tem o arquivo da task;
- `taskin start NNN` nessa branch responde "Task NNN not found in TASKS/ directory".

Para o `start` achar a task, a branch de trabalho teria de trazer a `tasks` inteira, o que leva todos os commits do quadro para a `develop` no merge e desfaz o motivo da branch separada.

Decidir e implementar como esse modo funciona de ponta a ponta: o `start`, o `review` e o `finish` leem a task da `origin/<defaultBranch>` quando ela não está na branch atual; ou o arquivo da task vai para a branch de trabalho no `start`. Inclui o caso em que a `originBranch` também é protegida, que a task-206 já aponta.

## Acceptance criteria

- [ ] Um ensaio de ponta a ponta com o quadro em `tasks`: new, start numa branch a partir da `develop`, review, finish e o commit único na `originBranch`
- [ ] O guia do fluxo de Git (task-256) volta a recomendar esse modo só depois disso

Achado em 28/11/2026, ao ensaiar os comandos do guia do fluxo de Git (task-256) num repositório de teste, com um remoto e dois clones. Dados inventados.
