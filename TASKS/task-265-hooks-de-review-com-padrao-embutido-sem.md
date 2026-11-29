# 🧩 Task 265 — Hooks de review com padrão embutido, sem configuração por projeto

- Status: in-progress
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 3

## Description
O `taskin review` só roda o que o `.taskin.json` do projeto declara em `hooks.review`. Um projeto que acabou de instalar o taskin não tem verificação nenhuma até alguém copiar o bloco do guia. Cada repositório repete a mesma configuração, com pequenas diferenças.

Proposta: sem `hooks.review` na configuração, o `review` roda um padrão embutido: busca o remoto, confere a árvore limpa, roda os scripts `lint`, `typecheck` e `test` que existirem no `package.json` da raiz (pelo gerenciador de pacotes detectado) e envia a branch. O `.taskin.json` continua valendo para quem quiser trocar ou desligar. O padrão não faz rebase da branch sem a pessoa pedir.

## Acceptance criteria

- [x] Teste: sem `hooks.review`, o `review` roda os scripts que existem e pula os que não existem, dizendo quais pulou
- [x] Teste: com `hooks.review` declarado, só ele vale
- [x] Um jeito explícito de desligar o padrão
- [x] O gerenciador de pacotes é detectado (pnpm, npm, yarn, bun)
- [x] O guia deixa de pedir o bloco de hooks para o caso comum

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.
