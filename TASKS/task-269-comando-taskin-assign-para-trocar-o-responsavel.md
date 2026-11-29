# 🧩 Task 269 — Comando taskin assign para trocar o responsável, validado contra o registro de usuários

- Status: in-progress
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 1

## Description
Não existe comando para trocar o responsável de uma task. Hoje se edita a linha `Assignee` no `.md`, sem conferência contra `.taskin/.taskin-users.json`, e o estado novo não é publicado no quadro.

Proposta: `taskin assign NNN <id>`, que aceita o id, o nome ou uma grafia que o registro resolva, recusa quem não está registrado (dizendo como registrar), grava o id canônico e publica como as mudanças de estado.

## Acceptance criteria

- [ ] Teste: `assign` grava o id canônico a partir de uma grafia que o registro resolve
- [ ] Teste: pessoa fora do registro é recusada, com a indicação do `taskin user add`
- [ ] A mudança é publicada no quadro, com o `autoSync`
- [ ] A mesma operação existe no MCP

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.
