# 🧩 Task 264 — Comando de lançamento: leva a staging à main por fast-forward, com as conferências antes

- Status: pending
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 3

## Description
Lançar é levar a `staging` à `main` por fast-forward e rodar a ferramenta de versão do repositório. Hoje é feito à mão (seção "Lançar" do `docs/FLUXO-DE-GIT.md`).

Proposta: um comando (`taskin release`, nome a decidir) que busca o remoto e as tags, confere que a `main` é ancestral da `staging`, lista as tasks que vão ser lançadas (pelas tags `task-NNN`), faz o fast-forward e envia. A ferramenta de versão (changesets, lerna) continua sendo do repositório: o comando a chama por um hook configurável, e não escolhe uma.

Depende da task-260 (promoção), que é o que põe as tasks na `staging`.

## Acceptance criteria

- [ ] Teste: `main` que não é ancestral da `staging` faz o comando recusar e dizer qual commit está só na `main`
- [ ] Teste: o comando lista as tasks que serão lançadas antes de enviar
- [ ] Os nomes das branches vêm da configuração, com `staging` e `main` como padrão
- [ ] A ferramenta de versão é chamada por hook configurável
- [ ] O guia troca os comandos manuais pelo comando novo

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.
