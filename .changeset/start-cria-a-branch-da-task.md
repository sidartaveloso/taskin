---
'@opentask/taskin-git-utils': minor
'@opentask/taskin-types': minor
'taskin': minor
---

O `taskin start` abre a branch da task.

- `taskin`: na branch de integração (a `hookConfig.baseBranch`, ou a `automation.originBranch`, ou a `automation.defaultBranch`), o `start` busca o remoto, cria `<tipo>/task-<id>` a partir de `origin/<base>` e muda para ela; o commit de `in-progress` vai na branch nova. Se a branch já existe, muda para ela. Em qualquer outra branch, segue como antes. Recusa, sem mudar nada e dizendo o motivo, com a árvore suja, sem a base, ou quando a base do remoto ainda não tem a task. Opções: `--no-branch` desliga, `--base <branch>` escolhe a base, `--force` leva junto as alterações não commitadas, e o `--dry-run` mostra a branch e de onde ela parte. O registro da pessoa no arquivo de usuários passou para depois da abertura da branch.
- `@opentask/taskin-git-utils`: `GitService.openTaskBranch({ branch, base, taskId, force })`, com os tipos `TaskBranchRequest`, `TaskBranchResult` e `TaskBranchRefusal`. A branch nasce de `origin/<base>` depois de um fetch (da base local, sem remoto) e sem upstream. `IGitService` ganha o método.
- `@opentask/taskin-types`: `automation.branchPrefixes`, o prefixo da branch por tipo de task.
