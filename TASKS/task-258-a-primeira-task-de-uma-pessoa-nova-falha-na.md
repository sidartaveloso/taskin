# 🧩 Task 258 — A primeira task de uma pessoa nova falha na sincronização, porque o taskin suja a árvore antes do rebase, e a mensagem fala em conflito

- Status: pending
- Type: fix
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 2

## Description
O `taskin new -u "<nome>"` com uma pessoa que ainda não está em `.taskin/.taskin-users.json` grava a pessoa nesse arquivo **antes** de sincronizar. A árvore fica suja, o `git rebase` da sincronização recusa, e o comando termina com "Sync failed: Rebase failed due to conflict. Aborted." Não houve conflito: houve um arquivo alterado pelo próprio taskin.

Dois efeitos:

- a primeira task de cada pessoa nova falha, com uma mensagem que aponta para o lugar errado;
- duas pessoas novas ao mesmo tempo editam a mesma região do arquivo de usuários e entram em conflito de verdade no primeiro `pull`.

Proposta: registrar a pessoa depois da sincronização e no mesmo commit da task (ou num commit próprio, publicado junto); a mensagem de erro dizer o motivo real que o git deu; e o arquivo de usuários ter um formato que não conflite quando duas pessoas entram ao mesmo tempo (uma entrada por linha, ou `merge=union`).

## Acceptance criteria

- [ ] Teste `it.fails` que comprova: a primeira task de uma pessoa nova falha com a árvore limpa antes do comando
- [ ] Depois da correção, a primeira task de uma pessoa nova é criada e publicada
- [ ] A mensagem de falha da sincronização traz o motivo dado pelo git
- [ ] Duas pessoas novas ao mesmo tempo não geram conflito no arquivo de usuários

Achado em 28/11/2026, ao ensaiar os comandos do guia do fluxo de Git (task-256) num repositório de teste, com um remoto e dois clones. Dados inventados.
