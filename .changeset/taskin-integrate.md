---
'@opentask/taskin-git-utils': minor
'taskin': minor
---

`taskin integrate NNN` mescla a branch de uma task revisada na branch de integração.

- `taskin`: o comando acha a branch pelo tipo da task (`<tipo>/task-<id>`, com os prefixos de `automation.branchPrefixes`), busca o remoto, monta o merge sobre a ponta de `origin/<base>`, envia e avança a branch de integração local, na worktree em que ela estiver. O primeiro pai do merge é sempre a ponta do remoto, mesmo com a local atrasada. Se alguém integra primeiro e o envio é recusado, o merge é refeito sobre a ponta nova, até 3 vezes (`TASKIN_INTEGRATE_MAX_ATTEMPTS`). Roda de qualquer branch ou worktree, sem tocar na árvore de trabalho. Recusa, sem enviar nem mudar nada e dizendo o motivo, quando a branch de integração local tem commit que o remoto não tem, quando há conflito, quando a branch local da task difere da do remoto, ou quando o remoto rejeita o envio por outro motivo. A branch de integração é a do `taskin start` (`hookConfig.baseBranch`, `automation.originBranch`, `automation.defaultBranch`), com `develop` como padrão. Opções: `--base`, `--branch`, `--message` e `--dry-run`. A mensagem segue `automation.commitLanguage`. Os hooks do git não rodam para esse merge, e o comando precisa do git 2.38 ou mais novo.
- `@opentask/taskin-git-utils`: `integrateTaskBranch({ branch, base, message, maxAttempts, dryRun }, cwd)`, `buildTaskIntegrationMessage` e os tipos `TaskIntegrationRequest`, `TaskIntegrationResult`, `TaskIntegrationRefusal` e `LocalBaseUpdate`. O merge é montado com `git merge-tree --write-tree` e `git commit-tree`, sem checkout.
