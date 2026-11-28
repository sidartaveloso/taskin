# 🧩 Task 266 — O taskin new recalcula o número da task quando a publicação é refeita

- Status: pending
- Type: fix
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 2

## Description
Com o `autoSync`, o `taskin new` numera a task, faz o commit e publica em `origin/<defaultBranch>` (`publishNewTask`, task-257). Quando o envio é recusado porque alguém publicou antes, o commit é remontado sobre a ponta nova, mas o número não é recalculado. Duas pessoas que criam task no mesmo instante podem ficar com o mesmo número, em arquivos de nomes diferentes. Hoje só o `taskin list` avisa ("number used by two files").

Proposta: quando a publicação é refeita, conferir se o número já existe na ponta nova do remoto. Se existir, renumerar o arquivo e o título, refazer o commit local e publicar de novo.

## Acceptance criteria

- [ ] Teste `it.fails` que comprova: duas criações concorrentes terminam com o mesmo número no remoto
- [ ] Depois da correção, a segunda criação recebe o número seguinte, no arquivo, no título e no commit
- [ ] O `taskin lint` acusa número usado por dois arquivos
- [ ] O README descreve a renumeração

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.
