---
'taskin': minor
'@opentask/taskin-task-manager': minor
'@opentask/taskin-git-utils': minor
'@opentask/taskin-file-system-provider': minor
'@opentask/taskin-task-server-mcp': minor
'@opentask/taskin-task-server-ws': patch
---

Trocar o responsavel de uma task: `taskin assign <task-id> <user>` e a ferramenta
MCP `assign_task`. Aceitam o id, o nome ou uma grafia que o registro de usuarios
resolva (`sidarta-veloso` para `Sidarta Veloso`) e gravam o id canonico na linha
`Assignee`. Quem nao esta em `.taskin/.taskin-users.json` e recusado, com o
`taskin user add --name "..."` que o registra. Na CLI a mudanca e commitada e, com
`autoSync` e `defaultBranch`, publicada no quadro como as mudancas de status.

Para quem usa os pacotes: `ITaskManager.assignTask` e nova (implementacoes proprias
do contrato precisam dela), `IGitService.publishTaskChange` e nova (idem para mocks),
`buildTaskAssigneeCommitMessage` sai do `git-utils`, o `FileSystemTaskProvider`
expoe `userRegistry` e o seu `updateTask` passa a gravar o `Assignee` quando ele
muda para um usuario registrado.
