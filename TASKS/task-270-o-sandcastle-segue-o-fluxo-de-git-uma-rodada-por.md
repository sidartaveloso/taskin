# 🧩 Task 270 — O Sandcastle segue o fluxo de Git: uma rodada por task, em branch própria, terminando em in-review

- Status: in-progress
- Type: chore
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 3

## Description
O Sandcastle do taskin (`.sandcastle/`) foi configurado antes do fluxo de Git que o guia descreve (`docs/FLUXO-DE-GIT.md`), e hoje o contraria em três pontos:

- a rodada usa `merge-to-head`: o trabalho do agente é mesclado direto na branch de quem lançou a rodada, sem revisão. Lançada da `develop`, a rodada integra sozinha;
- uma rodada fecha várias tasks na mesma branch, e a promoção para a `staging` é por task;
- o prompt manda o agente concluir a task (`finish_task`), e `done` quer dizer "está na `staging`", estado que é de quem integra.

Proposta: uma rodada trabalha **uma task**, na branch dela (`<tipo>/task-NNN`), criada a partir da `origin/develop`. O agente inicia a task, implementa, roda o `taskin review` e para em `in-review`. Quem lançou revisa, envia a branch e integra. A task da rodada é a primeira da fila, ou a que `SANDCASTLE_TASK` indicar.

Junto: os scripts `sandcastle` e `sandcastle:image` no `package.json`, a imagem com nome fixo (as worktrees têm nomes de pasta diferentes) e um README da pasta, com a credencial, as variáveis e o que fazer depois da rodada.

## Acceptance criteria

- [ ] A escolha da task e o nome da branch têm teste
- [ ] A rodada cria a branch da task a partir da `origin/develop` e não mescla em lugar nenhum
- [ ] O prompt termina no `taskin review`, sem `finish`
- [ ] `pnpm sandcastle` e `pnpm sandcastle:image` existem e estão documentados
- [ ] Uma rodada real foi ensaiada, e o resultado está registrado aqui

Registrada em 29/11/2026.
