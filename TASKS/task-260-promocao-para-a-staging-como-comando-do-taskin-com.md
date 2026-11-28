# 🧩 Task 260 — Promoção para a staging como comando do taskin, com um commit por task e a tag, e a decisão sobre o arquivo da task

- Status: pending
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 4

## Description
A promoção para a `staging` (um commit por task, com a tag `task-NNN`) é hoje feita à mão ou por script de cada repositório. O guia do fluxo de Git (task-256) traz os comandos; esta task os transforma num comando do taskin.

`taskin promote NNN` (nome a decidir):

- acha o merge da task na branch de integração, pelo primeiro pai;
- faz o `cherry-pick -m 1` sem commitar, e o commit único com a mensagem final da task, tirada do tipo e do título;
- cria a tag `task-NNN` e envia a branch e a tag juntas (`--atomic`);
- recusa antes de começar o que não daria certo: árvore suja, tag que já existe, merge que não está na branch de integração, mais de um merge da mesma task, branch de destino atrás da remota;
- tem `--dry-run`, que só mostra o plano.

**O que o ensaio mostrou e a task precisa decidir:** com o quadro publicado direto na `develop`, os arquivos de `TASKS/` nunca chegam à `staging` nem à `main`. O `cherry-pick` do merge leva só o que a branch da task mudou em relação à `develop`, e os commits de estado já estavam nela. O mesmo vale para qualquer commit feito direto na `develop`, como o `.taskin.json`. Decidir se a promoção leva o arquivo da task junto, e em que estado, já que `done` só vem depois da promoção.

Os nomes das branches, os remotos de entrega e o formato da tag vêm da configuração, com padrão.

## Acceptance criteria

- [ ] Contrato do comando aprovado por Sidarta Veloso antes da implementação
- [ ] Cada recusa tem um teste
- [ ] Decisão registrada sobre o arquivo da task na `staging` e na `main`
- [ ] O guia do fluxo de Git troca os comandos manuais pelo comando

Achado em 28/11/2026, ao ensaiar os comandos do guia do fluxo de Git (task-256) num repositório de teste, com um remoto e dois clones. Dados inventados.
