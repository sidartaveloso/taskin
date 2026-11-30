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

- [ ] Teste: com a branch de integração local atrasada, o comando a atualiza antes de mesclar, e o primeiro pai do merge é a ponta do remoto
- [ ] Teste: com a branch de integração local divergente do remoto, o comando recusa e diz por quê
- [ ] Teste: envio recusado por outra integração no meio refaz o merge sobre a ponta nova
- [ ] A branch de integração vem da configuração, com `develop` como padrão
- [ ] O guia troca os quatro comandos pelo comando novo

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.
