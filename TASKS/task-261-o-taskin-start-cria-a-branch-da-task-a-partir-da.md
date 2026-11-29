# 🧩 Task 261 — O taskin start cria a branch da task a partir da branch de integração

- Status: in-progress
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 3

## Description
O `taskin start` grava `in-progress` na branch em que a pessoa está e só **sugere** o comando de criar a branch da task. O comando já declara a opção `--base` ("Base branch to create from"), e o `GitService` já tem `createBranch`, mas nada chama esse método: a criação da branch ficou pela metade.

No fluxo recomendado, toda task tem uma branch `feat/task-NNN` ou `fix/task-NNN`. Deixar a criação por conta de quem desenvolve tem dois custos: o estado `in-progress` é commitado na branch de integração local quando a pessoa esquece de criar a branch antes; e cada repositório precisa ensinar a ordem dos dois comandos.

Decisão (Sidarta Veloso delegou a escolha em 28/11/2026): **faz sentido o `start` criar a branch**, com estas regras:

- cria quando a pessoa está na branch de integração (a `baseBranch` dos hooks, ou a `originBranch`, ou a `defaultBranch`); o nome sai do tipo da task: `feat/task-NNN`, `fix/task-NNN`, e os demais tipos pelo próprio nome;
- parte da `origin/<base>`, depois de um `fetch`, e não da ref local;
- não cria, e segue como hoje, quando a pessoa já está numa branch que não é a de integração;
- se a branch da task já existe, muda para ela em vez de falhar;
- recusa com a árvore suja, dizendo o motivo;
- `--no-branch` desliga; `--base <branch>` escolhe a base; o prefixo por tipo é configurável;
- o commit de estado vai na branch nova, e a publicação no quadro continua como hoje.

## Acceptance criteria

- [ ] Contrato (tipos e casos) antes da implementação
- [ ] Um teste para cada regra acima, inclusive a base em checkout em outra worktree
- [ ] O `--dry-run` mostra a branch que seria criada e de onde
- [ ] O guia do fluxo de Git e o README deixam de pedir a criação manual da branch

Achado em 28/11/2026, ao ensaiar os comandos do guia do fluxo de Git (task-256) num repositório de teste, com um remoto e dois clones. Dados inventados.
