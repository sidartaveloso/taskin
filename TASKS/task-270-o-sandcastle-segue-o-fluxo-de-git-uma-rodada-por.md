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

- [x] A escolha da task e o nome da branch têm teste — `dev/scripts/rodada-do-sandcastle/rodada-do-sandcastle.test.ts`, 14 testes (`pnpm test:dev-scripts`)
- [x] A rodada cria a branch da task a partir da `origin/develop` e não mescla em lugar nenhum — visto nos dois ensaios: `feat/task-269` criada na ponta da `origin/develop`, e a branch de quem lançou intacta
- [x] O prompt termina no `taskin review`, sem `finish` — `.sandcastle/prompt.md`; ainda não exercitado por um agente (ver o ensaio)
- [x] `pnpm sandcastle` e `pnpm sandcastle:image` existem e estão documentados — `package.json` e `.sandcastle/README.md`
- [ ] Uma rodada real foi ensaiada, e o resultado está registrado aqui — **incompleto**: o agente não chegou a rodar (ver abaixo)

Registrada em 29/11/2026.

## Ensaio de 29/11/2026

Duas rodadas com `SANDCASTLE_TASK=269`, num Mac com Apple Silicon. Nas duas, o host fez a parte dele: escolheu a task, buscou o remoto e criou `feat/task-269` na ponta da `origin/develop`. Nenhuma chegou ao agente.

| Rodada | Docker | Resultado |
| --- | --- | --- |
| 1 | Colima `x86_64`, montagem `sshfs` (emulado) | O `pnpm install && pnpm build` do setup não terminou em 30 minutos. |
| 2 | Colima `aarch64`, montagem `virtiofs` | O `pnpm install` falhou com `ERR_PNPM_ENOSPC`: o disco da máquina estava com 35 MB livres. |

O que saiu do ensaio e já está na configuração: o aviso de Docker emulado antes do setup, e a seção "Docker no macOS" do README.

O que falta: repetir a rodada 2 com espaço em disco, para ver o agente iniciar a task, rodar o `taskin review` com `--skip-merge` e parar em `in-review`. O Sandcastle não registra a saída do comando de setup que falha; o erro só apareceu rodando o mesmo comando à mão no container.
