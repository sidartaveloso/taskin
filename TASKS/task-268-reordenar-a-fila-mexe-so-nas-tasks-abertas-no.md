# 🧩 Task 268 — Reordenar a fila mexe só nas tasks abertas, no dashboard e no taskin priority

- Status: pending
- Type: fix
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 2

## Description
Reordenar a fila reescreve a prioridade de tasks que não estão na fila. Em 28/11/2026, num repositório com 50 tasks: o dashboard gravou `Priority` nas 50, inclusive nas `done`, que ficaram nas primeiras posições; e um `taskin priority NNN --after MMM` reescreveu 39 arquivos para abrir espaço entre os números.

A fila só olha as tasks abertas. Dar e renumerar prioridade de task concluída gera ruído no diff e no histórico, e deixa concluídas no topo da lista completa.

Proposta: o dashboard e o `taskin priority` só gravam prioridade em tasks abertas, e abrem espaço renumerando o menor trecho possível. A prioridade de uma task concluída fica como estava.

## Acceptance criteria

- [ ] Teste `it.fails` que comprova: reordenar pelo dashboard grava prioridade em task `done`
- [ ] Teste `it.fails` que comprova: `--after` reescreve arquivo de task concluída
- [ ] Depois da correção, só arquivos de tasks abertas mudam
- [ ] A renumeração para abrir espaço toca o menor número de arquivos

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.
