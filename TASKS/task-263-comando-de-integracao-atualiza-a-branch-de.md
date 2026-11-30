# 🧩 Task 263 — Comando de integração: atualiza a branch de integração local e mescla a branch da task com merge commit

- Status: in-progress
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 3

## Description
Integrar a branch de uma task revisada na branch de integração ainda é feito à mão, com quatro comandos do `docs/FLUXO-DE-GIT.md` (seção "Integrar"). O passo que mais se esquece é atualizar a branch de integração local antes do merge: o `git fetch` sozinho não a move. Quando outra task foi integrada nesse meio-tempo, o merge sai com o primeiro pai errado, e o `cherry-pick -m 1` da promoção passa a levar duas tasks.

Aconteceu em 28/11/2026 com a task-256: o merge `96dae1be` saiu de uma `develop` local atrasada e contém o merge da task-262 (`02f56a7f`).

Proposta: um comando (`taskin integrate NNN`, nome a decidir) que busca o remoto, leva a branch de integração local à ponta do remoto por fast-forward, recusa se ela divergir, mescla a branch da task com `--no-ff` e a mensagem padrão, e envia. Se o envio for recusado porque alguém integrou primeiro, desfaz o merge local e refaz sobre a ponta nova.

## Acceptance criteria

- [x] Teste: com a branch de integração local atrasada, o comando a atualiza antes de mesclar, e o primeiro pai do merge é a ponta do remoto — `packages/git-utils/src/task-integration/task-integration.integration.test.ts` ("com a branch de integracao local atrasada…") e `packages/cli/src/commands/integrate.integration.test.ts`. O merge é montado direto sobre a ponta do remoto, e a local avança depois do envio (ver a nota)
- [x] Teste: com a branch de integração local divergente do remoto, o comando recusa e diz por quê — os mesmos dois arquivos ("…divergente do remoto, recusa e diz por que")
- [x] Teste: envio recusado por outra integração no meio refaz o merge sobre a ponta nova — `task-integration.integration.test.ts`: um `pre-push` integra outra coisa no remoto entre o merge e o envio; o resultado sai na segunda tentativa, com o primeiro pai na ponta nova
- [x] A branch de integração vem da configuração, com `develop` como padrão — `integrate.integration.test.ts` ("sem configuracao…", "a branch de integracao vem da configuracao", "--base passa na frente…")
- [x] O guia troca os quatro comandos pelo comando novo — `docs/FLUXO-DE-GIT.md`, seção "Integrar" e a tabela "O que o taskin faz"; os quatro comandos ficaram como alternativa à mão

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.

## Notes

### Como ficou (30/11/2026)

O comando é `taskin integrate NNN`. O trabalho mora em `integrateTaskBranch`, no `git-utils`.

- **O merge é montado sem árvore de trabalho** (`git merge-tree --write-tree` e `git commit-tree`), sobre a ponta de `origin/<base>`, e enviado como está. Por isso o comando roda de qualquer branch e de qualquer worktree, a local atrasada nunca vira o primeiro pai, e quando o envio é recusado não há merge local para desfazer: monta-se outro sobre a ponta nova.
- **A branch de integração local avança depois do envio**, e não antes como a descrição propunha: por fast-forward na worktree em que ela está em checkout, ou só a ref quando não está em nenhuma. O efeito pedido pelo critério é o mesmo. Se uma alteração local impede o avanço, o comando avisa; o merge já está no remoto.
- **Recusas**, todas sem enviar nem mudar nada: local divergente, conflito (lista os arquivos), branch local da task diferente da do remoto, branch ou base inexistente, remoto fora do ar e envio rejeitado por motivo que outro merge não resolve.
- **Tentativas:** 3 por padrão, pela variável de ambiente `TASKIN_INTEGRATE_MAX_ATTEMPTS`.

### Para decidir

- **Só na CLI.** Não há ferramenta `integrate_task` no MCP: a integração não é uma operação do `ITaskManager`, e a tabela de superfícies não a cobre, como já acontece com a abertura da branch e com os hooks do review. Se a integração deve ser a mesma operação nas duas portas, é uma task à parte.
- **O estado da task não é conferido.** O comando integra a branch mesmo que a task não esteja `in-review`; o aviso para esse caso é a task-267.
- **Hooks do git não rodam** para um commit montado assim (`pre-commit`, `commit-msg`), e o comando precisa do git 2.38 ou mais novo. `commit.gpgsign` é respeitado.
- **A branch da task não é apagada** depois da integração: a promoção ainda precisa dela para o caso do merge com o primeiro pai errado, e o guia manda apagar depois da promoção.
