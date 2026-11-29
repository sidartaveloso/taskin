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
- [x] O prompt termina no `taskin review`, sem `finish` — `.sandcastle/prompt.md`; na rodada 3 o agente rodou o `taskin review 269 --skip-merge` três vezes e não chamou `finish`
- [x] `pnpm sandcastle` e `pnpm sandcastle:image` existem e estão documentados — `package.json` e `.sandcastle/README.md`
- [x] Uma rodada real foi ensaiada, e o resultado está registrado aqui — rodada 3 do ensaio, abaixo

Registrada em 29/11/2026.

## Ensaio de 29/11/2026

Três rodadas com `SANDCASTLE_TASK=269`, num Mac com Apple Silicon. Nas duas, o host fez a parte dele: escolheu a task, buscou o remoto e criou `feat/task-269` na ponta da `origin/develop`. As duas primeiras não chegaram ao agente; a terceira, sim.

| Rodada | Docker | Resultado |
| --- | --- | --- |
| 1 | Colima `x86_64`, montagem `sshfs` (emulado) | O `pnpm install && pnpm build` do setup não terminou em 30 minutos. |
| 2 | Colima `aarch64`, montagem `virtiofs` | O `pnpm install` falhou com `ERR_PNPM_ENOSPC`: o disco da máquina estava com 35 MB livres. |
| 3 | Colima `aarch64`, montagem `virtiofs`, 8 GB livres | Uma iteração, 10 commits na `feat/task-269`. O agente iniciou a task, implementou, rodou o review três vezes e parou com a task em `in-progress`, com o bloqueio registrado nela. |

O que saiu do ensaio e já está na configuração: o aviso de Docker emulado antes do setup, e a seção "Docker no macOS" do README.

O que a rodada 3 mostrou:

- **O ciclo funciona.** A branch nasceu da `origin/develop`, o agente trabalhou só nela, commitou por pacote, escreveu o changeset e nada foi mesclado nem enviado. A instalação e o build do setup couberam em cerca de 4 GB de disco.
- **A revisão não passou, e o agente parou certo.** O `pnpm lint` e o `pnpm typecheck` passaram; o `pnpm test` falhou nas três tentativas, sempre em `packages/cli/src/commands/config.default-branch.test.ts`, que no container falha em cerca de metade das execuções ("not in a git directory" ou "dubious ownership" no `git init`). O teste cria o repositório dele dentro da pasta do pacote, que no container é a montagem `virtiofs`. O agente não mexeu no teste, deixou a task em `in-progress` e escreveu o motivo nela, como o prompt pede. Enquanto esse teste não for estabilizado, uma rodada no macOS pode parar aí.
- **A primeira tentativa de review estourou os 300 s**, com o cache do turbo frio; as seguintes levaram cerca de 16 s.
- **Os commits saíram com `Co-Authored-By` do agente.** Corrigido: a imagem grava `~/.claude/settings.json` com a atribuição desligada, o prompt repete a regra e o `main.ts` avisa, ao fim da rodada, de commit que ainda traga a linha. Conferido com um commit feito pelo Claude Code dentro da imagem nova: mensagem sem a linha. As mensagens da `feat/task-269` local foram reescritas sem ela (árvore idêntica).

O Sandcastle não registra a saída do comando de setup que falha; o erro da rodada 2 só apareceu rodando o mesmo comando à mão no container.
