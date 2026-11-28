# 🧩 Task 267 — Aviso quando a task é concluída ou integrada sem ter passado por in-review

- Status: pending
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 2

## Description
Nada impede concluir uma task que não passou pela revisão. Em 28/11/2026 aconteceu duas vezes: a task-257 foi integrada antes do `start` e do `review`, e o `taskin finish` marcou a task-262 como `done` direto, sem `in-review` e sem rodar os hooks.

Proposta: o `finish` (e o comando de integração, quando existir) avisa quando a task não tem `in-review` no histórico, e a configuração permite transformar o aviso em recusa. `--force` passa por cima, e o motivo fica registrado na task.

## Acceptance criteria

- [ ] Teste: `finish` de uma task que nunca esteve `in-review` avisa
- [ ] Teste: com a recusa ligada na configuração, o `finish` recusa, e `--force` passa
- [ ] O aviso diz qual passo faltou e o comando para fazê-lo
- [ ] O guia descreve o aviso

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.
