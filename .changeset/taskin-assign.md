---
'taskin': minor
'@opentask/taskin-task-manager': minor
'@opentask/taskin-git-utils': minor
'@opentask/taskin-file-system-provider': minor
'@opentask/taskin-task-server-mcp': minor
'@opentask/taskin-task-server-ws': patch
---

Trocar o responsável de uma task: `taskin assign <task-id> <user>` e a ferramenta
MCP `assign_task`. Aceitam o id, o nome ou uma grafia que o registro de usuários
resolva (`sidarta-veloso` para `Sidarta Veloso`) e gravam o id canônico na linha
`Assignee`. Quem não está em `.taskin/.taskin-users.json` é recusado, com o
`taskin user add --name "..."` que o registra. A mudança é commitada e, com
`autoSync` e `defaultBranch`, publicada no quadro como as mudanças de status — pela
CLI e pelo MCP, que são a mesma operação e deixam o mesmo histórico.

`taskin assign <task-id> --unassign` (no MCP, `assignee: null`) tira o responsável: a
linha volta ao marcador de uma task nova (`To be defined`, ou `A definir` num arquivo
em pt-BR). Uma palavra como `unassigned` no lugar da pessoa é recusada, com a
indicação do `--unassign`.

Para quem usa os pacotes: `ITaskManager.assignTask` é nova (implementações próprias
do contrato precisam dela), `IGitService.publishTaskChange` é nova (idem para mocks),
`buildTaskAssigneeCommitMessage` sai do `git-utils`, o `FileSystemTaskProvider`
expõe `userRegistry` e o seu `updateTask` passa a gravar o `Assignee` quando ele
muda para um usuário registrado. `assignTask` aceita `null`, e o provider que sabe
tirar o responsável expõe `clearAssignee` (o `FileSystemTaskProvider` expõe);
`buildTaskAssigneeCommitMessage` aceita `assignee: null`. `assignTask` devolve
`{ task, changed }`, e o servidor MCP ganha o gancho `onAssigneeChange`, chamado
quando a ferramenta grava.

Correção no `taskin lint`: uma linha `Assignee` só de pontuação (`???`) deixa de ser
"corrigível" para a pessoa cujo nome não tem letra sem acento nem número, e o
`lint --fix` não grava mais o id dela.
