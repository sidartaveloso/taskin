# 🧩 Task 269 — Comando taskin assign para trocar o responsável, validado contra o registro de usuários

- Status: in-review
- Type: feat
- Assignee: sidartaveloso
- Group: g-p6cfbltl
- Difficulty: 1

## Description
Não existe comando para trocar o responsável de uma task. Hoje se edita a linha `Assignee` no `.md`, sem conferência contra `.taskin/.taskin-users.json`, e o estado novo não é publicado no quadro.

Proposta: `taskin assign NNN <id>`, que aceita o id, o nome ou uma grafia que o registro resolva, recusa quem não está registrado (dizendo como registrar), grava o id canônico e publica como as mudanças de estado.

## Acceptance criteria

- [x] Teste: `assign` grava o id canônico a partir de uma grafia que o registro resolve
  — `packages/cli/src/commands/assign.test.ts` › "grava o id canonico a partir de uma grafia que o registro resolve"
  (`sidarta-veloso` → `- Assignee: sidartaveloso`); no domínio, `packages/task-manager/src/task-manager.assign.test.ts`
  › "grava o id canonico a partir de %s" (id, nome, slug, maiúsculas); no provider,
  `file-system-task-provider.assignee-by-id.test.ts` › "updateTask writes the id of a newly assigned registered user".
- [x] Teste: pessoa fora do registro é recusada, com a indicação do `taskin user add`
  — `assign.test.ts` › "recusa quem nao esta no registro, com a indicacao do taskin user add, sem gravar"
  (mensagem `taskin user add --name "Fulano de Tal"`, arquivo intacto, saída 1); `task-manager.assign.test.ts`
  › "recusa quem nao esta no registro..." e "recusa uma grafia que dobra sobre mais de uma pessoa".
- [x] A mudança é publicada no quadro, com o `autoSync`
  — `assign.test.ts` › "com autoSync, publica a mudanca no quadro" (`publishTaskChange('007', 'docs(TASKS): task-007 - assign to sidartaveloso [skip ci]', 'develop')`),
  "sem autoSync, commita e nao publica", "no nivel manual, nao commita nem publica". O encanamento real:
  `packages/git-utils/src/git-service.publish-status.integration.test.ts` › "publishTaskChange publica a mudanca de uma task existente...".
- [x] A mesma operação existe no MCP
  — ferramenta `assign_task` em `packages/task-server-mcp/src/task-server-mcp.ts`; testes em
  `packages/task-server-mcp/src/assign-task.test.ts`; declarada em `SUPERFICIES_DAS_OPERACOES`
  (`assignTask`: cli `assign`, mcp `assign_task`), conferida por `register.superficies.test.ts` e `superficies.test.ts`.

Rodar: `pnpm --filter taskin exec vitest run src/commands/assign.test.ts` e
`pnpm --filter @opentask/taskin-task-server-mcp exec vitest run src/assign-task.test.ts`.

Registrada em 28/11/2026, a partir do ensaio do guia do fluxo de Git (task-256) e do uso do próprio taskin no dia. Dados inventados.

## Notes

- Comando: `packages/cli/src/commands/assign.ts`. A conferência vive em `TaskManager.assignTask`
  (a mesma para CLI e MCP); a grafia aceita é a que `resolveUser` acha, ou a que dobra
  (caixa e separadores) sobre exatamente uma pessoa — a tolerância do `lint`.
- O `assign_task` do MCP grava o arquivo mas não commita/publica: o hook `onStatusChange`
  é tipado para status, e `set_difficulty` faz o mesmo. Publicar pelo MCP fica para quando
  o hook ganhar mudanças que não são de status.
- O WebSocket declara `assignTask` como ausente: o quadro ainda não tem o gesto.
- `packages/cli/src/commands/config.default-branch.test.ts` falha de forma intermitente neste
  container (diretório fixo `.test-config-default-branch`, "dubious ownership" do git), com
  ou sem esta mudança.
- A task não tinha `### Contexto da rodada`; li `user.ts`, `priority.ts`, `finish.ts`,
  `lib/status-commit`, `superficies-das-operacoes.ts`, `task-server-mcp.ts` e o `updateTask`
  do provider de arquivos.

### Revisão (29/11/2026)

O bloqueio da rodada deixou de valer. `packages/cli/src/commands/config.default-branch.test.ts`
só falhou dentro do container (task-271); fora dele, sozinho, passou em cinco execuções
seguidas, com o código desta task. Ele não foi alterado aqui.

A revisão leu o diff inteiro e rodou o comando compilado num repositório temporário com
remoto: grafia que o registro resolve, arquivo em pt-BR (`Responsável`), arquivo sem a linha
`Assignee`, metadados sem traço, task que já é da pessoa (nada gravado), task inexistente,
id inválido, responsável vazio, e árvore suja (outros arquivos alterados e no índice ficam
fora do commit e da publicação). Com `autoSync`, cada troca chegou à `origin/develop` num
commit só do arquivo da task.

Corrigido na revisão:

- `TaskManager.assignTask` aceitava uma grafia que dobra para o vazio (`"--"`) quando o
  registro tem uma pessoa cujo nome também dobra para o vazio (um nome noutro alfabeto), e
  entregava a tarefa a ela. Teste em `task-manager.assign.test.ts` › "recusa uma grafia que
  dobra para o vazio…". O `lint` tinha a mesma dobra em `assignee-identity.ts` (`Assignee: ???` virava
  "corrigível" para essa pessoa, e o `lint --fix` gravava o id dela), corrigida a pedido, com teste em
  `assignee-identity.test.ts`.
- `taskin assign` e `assign_task` faltavam no `README.md` da raiz e no `docs/QUICKSTART.md`;
  o changeset estava sem acentos e não dizia que o MCP não publica.

Acrescentado depois da revisão, a pedido: `taskin assign NNN --unassign` e `assignee: null`
no `assign_task` tiram o responsável (a linha volta a `A definir` / `To be defined`, pelo
`clearAssignee` do provider, sem passar pelo `updateTask`). `unassigned`, `"A definir"` e
`-` no lugar da pessoa eram recusados com a sugestão de registrar essa "pessoa"; agora a
recusa aponta o `--unassign`. Testes: `assign.test.ts` › "--unassign",
`task-manager.assign.test.ts` › "com null, tira o responsavel",
`file-system-task-provider.assignee-by-id.test.ts` › "clearAssignee…", `assign-task.test.ts`
› "com assignee null…". As mensagens dos commits da rodada perderam o prefixo `RALPH:`, e o
prompt do Sandcastle deixou de pedi-lo.

Fica para decidir, fora desta task:

- O `assign_task` do MCP grava o arquivo e não commita nem publica; a troca de estado pelo
  MCP publica. A descrição pede "publica como as mudanças de estado" sem separar as portas.
