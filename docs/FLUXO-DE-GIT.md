# Fluxo de Git para repositórios geridos pelo taskin

Este guia é para quem desenvolve num repositório que usa o taskin: como as branches se organizam, o que cada
pessoa faz em cada passo, o que o taskin faz sozinho e o que ainda é feito à mão. No fim há um
[bloco pronto](#bloco-para-o-readme-do-seu-repositório) para colar no README ou no guia de contribuição do seu
repositório.

O fluxo é combinado, não imposto pela hospedagem: vale no GitHub, no GitLab ou num remoto simples. Por isso ele
precisa estar escrito no repositório.

## Resumo

- Três branches: **`develop`** (integração), **`staging`** (o que vai ser lançado, um commit por task) e
  **`main`** (o que foi lançado).
- Três verbos: **integrar** na `develop`, **promover** para a `staging` e **lançar** na `main`.
- Uma branch por task (`feat/task-NNN`, `fix/task-NNN`), criada a partir da `develop`.
- As tasks vivem em `TASKS/`, e o **quadro de status** fica numa branch compartilhada, que o taskin mantém
  atualizada.

## As três branches

```mermaid
gitGraph
  commit id: "v1.4.0" tag: "v1.4.0"
  branch staging
  branch develop
  checkout develop
  commit id: "chore: integra feat/task-047"
  commit id: "chore: integra fix/task-052"
  checkout staging
  commit id: "feat(task-047): …" tag: "task-047"
  commit id: "fix(task-052): …" tag: "task-052"
  checkout develop
  commit id: "chore: integra feat/task-061"
  checkout staging
  commit id: "feat(task-061): …" tag: "task-061"
  checkout main
  merge staging id: "v1.5.0" tag: "v1.5.0"
```

| Branch | O que é | Como se escreve nela | Quem |
| --- | --- | --- | --- |
| `develop` | **Integração.** Histórico completo, com os commits do dia a dia. | A branch da task entra depois da revisão, com merge commit: `chore: integra feat/task-NNN no develop`. | quem integra |
| `staging` | **O que vai ser lançado.** Um commit por task. | Promoção: `git cherry-pick -m 1` do merge commit da task, com a mensagem final da task e a tag `task-NNN`. | quem integra |
| `main` | **Lançado.** É o que dispara versão e publicação. | Só no lançamento: recebe a `staging` por fast-forward. | quem integra |

Por que a `staging` existe: numa `develop` com muita gente, os commits chegam fracionados. A `staging` é onde
quem gerencia o repositório compacta e organiza: cada task vira um commit só, com a mensagem no formato final.
É esse histórico que a `main` recebe e que as ferramentas de versão leem.

A `develop` e a `staging` **nunca se mesclam uma na outra**. A `staging` é montada commit a commit, a partir dos
merges da `develop`. Os históricos das duas são diferentes de propósito, e não há o que trazer de volta depois de
um lançamento.

## O ciclo de uma task

```mermaid
sequenceDiagram
  autonumber
  participant D as quem desenvolve
  participant R as quem revisa
  participant I as quem integra
  D->>D: taskin start NNN · branch feat/task-NNN
  D->>D: commits pequenos · lint, typecheck, testes
  D->>I: taskin review NNN → in-review
  I->>R: pede a revisão
  alt achados que bloqueiam
    R-->>D: devolve os achados
    D->>D: taskin start NNN · corrige na mesma branch
    D->>I: taskin review NNN de novo
  else aprovada
    R-->>I: aprovada
    I->>I: integra na develop
    I->>I: promove para a staging · tag task-NNN
    I->>I: taskin finish NNN → done
  end
  Note over I: no lançamento: main ← staging, por fast-forward
```

Três papéis, que podem ser pessoas ou sessões de agente:

- **Quem desenvolve** pega a task, trabalha numa branch própria e pede revisão. Não integra, não promove e não
  roda `taskin finish`.
- **Quem revisa** não participou da task. Lê a task e o padrão do repositório, roda as verificações e devolve os
  achados. Não corrige: o achado volta para quem desenvolve.
- **Quem integra** leva o que foi aprovado à `develop`, promove para a `staging` e, no lançamento, leva a
  `staging` à `main`.

Num repositório de uma pessoa só, os três papéis são dela, mas os passos e a ordem continuam os mesmos.

| Estado | Quem põe | Comando | O que precisa ser verdade antes |
| --- | --- | --- | --- |
| `pending` | quem cria | `taskin new` | — |
| `in-progress` | quem desenvolve | `taskin start NNN` | a árvore de trabalho limpa; a task publicada na `develop` do remoto |
| `in-review` | quem desenvolve | `taskin review NNN` | branch da task; verificações do repositório passando |
| `done` | quem integra | `taskin finish NNN` | revisão aprovada; integrada na `develop`; promovida para a `staging` |

**`done` quer dizer "está na `staging`"**, não "o código ficou pronto".

## O que o taskin faz e o que é feito à mão

| Passo | O taskin faz | Você faz |
| --- | --- | --- |
| Criar a task | Sincroniza com o remoto antes de numerar, cria o arquivo em `TASKS/` e envia para a branch do quadro. | Rodar `taskin new`; até a versão 5.3.1, **com a branch do quadro em checkout** (ver [Limites conhecidos](#limites-conhecidos)). Nunca escrever o `.md` à mão. |
| Começar | Com a `develop` em checkout, busca o remoto, cria a branch da task (`feat/task-NNN`, `fix/task-NNN`, pelo tipo) a partir da `origin/develop` e muda para ela; se a branch já existe, só muda. Grava `in-progress` nela e publica no quadro. | Rodar `taskin start NNN` com a árvore limpa. Ver [A branch da task](#a-branch-da-task). |
| Pedir revisão | Roda os hooks de `review`, grava `in-review` e publica no quadro. Sem `hooks.review` na configuração, roda o padrão embutido: busca o remoto, pede a árvore limpa, roda os scripts `lint`, `typecheck` e `test` que o `package.json` tiver e envia a branch. Ver [As verificações da revisão](#as-verificações-da-revisão). | Avisar quem integra e parar. |
| Revisar | — | Ler, rodar as verificações e registrar o resultado. |
| Integrar | Busca o remoto, mescla a branch da task sobre a ponta da `origin/develop`, com merge commit, envia e avança a `develop` local. Se alguém integrou primeiro, refaz o merge sobre a ponta nova. | Rodar `taskin integrate NNN`, de qualquer branch ou worktree. Ver [Integrar](#integrar). |
| Promover | — | `cherry-pick` do merge da task na `staging`, com a mensagem final e a tag. Ver [Promover](#promover). |
| Concluir | Grava `done` e publica no quadro. | Rodar `taskin finish NNN` depois da promoção. |
| Lançar | — | Levar a `staging` à `main` por fast-forward e rodar a ferramenta de versão do repositório. |

A promoção e o lançamento ainda não são comandos do taskin. Enquanto não forem, cada repositório os faz à mão ou
com um script próprio.

## O quadro de status

O taskin publica cada task nova e cada mudança de estado numa branch compartilhada, a `defaultBranch` de
`.taskin.json`. É o quadro: quem roda `taskin list` em qualquer clone ou worktree vê em que pé cada task está, sem
esperar o merge de ninguém. É também o que impede duas pessoas de criarem a mesma `task-NNN`.

- Cada publicação é um commit só do arquivo da task, com a marca que pula o CI (`[skip ci]` por padrão).
- A mesma mudança fica na branch em que você está. Não edite o estado de uma task à mão numa branch de trabalho:
  um valor diferente lá entra em conflito com o quadro.
- Com o `autoSync` desligado, ou sem `defaultBranch`, nada é publicado: os estados ficam só nos commits locais, e
  a numeração só enxerga o que está na sua máquina.

A sincronização está descrita em detalhe no [README](../README.md#-git-flow-automatic-sync).

## Qual abordagem usar no seu repositório

### Repositório privado, equipe com escrita

Todo mundo que desenvolve pode enviar para a `develop`. É o caso mais simples.

- O quadro fica na `develop`.
- A branch da task entra na `develop` por merge direto de quem integra, ou por PR, se a equipe preferir revisar na
  hospedagem.
- A `main` só recebe a `staging`, no lançamento.

```json
{
  "automation": { "level": "assisted", "autoSync": true, "defaultBranch": "develop" }
}
```

Não é preciso declarar hooks: o `taskin review` já roda as verificações do repositório. Ver
[As verificações da revisão](#as-verificações-da-revisão).

### Repositório público, com pull requests

Quem é de fora não tem escrita, então não consegue publicar no quadro nem reservar número de task.

- **Só mantenedores criam tasks.** Quem é de fora abre uma issue ou um PR a partir do próprio fork. O mantenedor
  registra a task e a liga ao PR.
- **A `main` continua sendo a branch padrão na hospedagem**, e protegida: quem chega vê o README e o código do
  que foi lançado. O PR de quem contribui aponta para a `develop`; diga isso no guia de contribuição, porque a
  hospedagem sugere a `main`.
- **O quadro fica na `develop`**, enquanto os mantenedores puderem enviar direto para ela.
- O contribuidor de fora não roda `taskin start`, `review` nem `finish`: quem move o estado da task é o
  mantenedor que acompanha o PR.
- **O PR é de quem vem de fora.** Mantenedor não precisa de PR: integra a branch da task na `develop` por merge
  direto, como no repositório privado, e leva a `staging` à `main` no lançamento. A revisão do trabalho de um
  mantenedor é o `taskin review` e a leitura de quem integra.
- **Só quem lança escreve na `staging` e na `main`.** Promover e lançar são de uma pessoa, ou de um grupo
  pequeno: ela monta o commit de cada task na `staging`, testa ali com tudo o que já foi lançado e leva à `main`.
  Os outros mantenedores integram na `develop` e param aí. Ver [Proteção das branches](#proteção-das-branches).

A configuração é a mesma do caso anterior.

### A `develop` também é protegida

Se a `develop` só aceita PR, o taskin não consegue publicar nela. O README descreve uma saída, o quadro numa branch
própria (`defaultBranch: "tasks"`, `originBranch: "develop"`), mas **esse modo ainda não funciona de ponta a
ponta**: o `taskin start` não acha a task numa branch criada a partir da `develop`, porque o arquivo da task só
existe na `tasks`. Nesse modo, o `start` recusa criar a branch e diz que a `origin/develop` ainda não tem a task.

Até isso ser resolvido, a recomendação para repositório com a `develop` protegida é permitir o envio direto dos
mantenedores para ela (os commits do quadro mexem só em `TASKS/` e pulam o CI) e manter o quadro na `develop`.

### Quando a `staging` não compensa

Num repositório pequeno, de uma pessoa, em que cada task já é um commit limpo, a `staging` só repete a
`develop`. Nesse caso o fluxo pode ser `develop` → `main`, e a compactação por task é feita na própria
integração (merge em squash). Decida isso de propósito e escreva no bloco do README: quem chega precisa saber se a
`staging` existe.

## Proteção das branches

O que configurar na hospedagem. No GitHub, são _rulesets_, em **Settings → Rules → Rulesets**
(`https://github.com/<dono>/<repositório>/settings/rules`).

| Regra | `develop` | `staging` | `main` |
| --- | --- | --- | --- |
| Não pode ser apagada | sim | sim | sim |
| Não aceita push forçado | sim | sim | sim |
| Só quem lança envia ou faz merge | não | sim | sim |
| Exige PR | não | não | não |

- **Repositório público:** as quatro linhas valem como estão. A `develop` fica aberta aos mantenedores, porque o
  quadro do taskin é publicado nela; quem é de fora chega por PR do próprio fork, para a `develop`.
- **Repositório privado:** as duas primeiras linhas, sempre. A terceira vale assim que mais de uma pessoa tiver
  escrita e nem todas lançarem; numa equipe em que todos lançam, ela pode ficar de fora.
- **Aprovação de PR:** a hospedagem deixa qualquer pessoa com escrita aprovar um PR, mas a aprovação não faz o
  merge. Com a terceira linha, um PR para a `staging` ou para a `main` só é mesclado por quem lança.
- **Automação:** o que publica versão (changesets, lerna) deve abrir PR ou enviar tag, sem escrever direto na
  `main`. Se escrever, entra na lista de exceção da regra.

Duas regras bastam. Com a CLI do GitHub:

```bash
gh api -X POST repos/<dono>/<repositório>/rulesets --input - <<'JSON'
{
  "name": "branches principais",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/main", "refs/heads/staging", "refs/heads/develop"], "exclude": [] } },
  "rules": [{ "type": "deletion" }, { "type": "non_fast_forward" }]
}
JSON
```

```bash
gh api -X POST repos/<dono>/<repositório>/rulesets --input - <<'JSON'
{
  "name": "lançamento: main e staging só por quem lança",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/main", "refs/heads/staging"], "exclude": [] } },
  "bypass_actors": [{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }],
  "rules": [{ "type": "update" }, { "type": "creation" }]
}
JSON
```

O `actor_id` 5 é o papel de administrador do repositório. Num repositório de conta pessoal, só o dono é
administrador, então só ele lança. Numa organização, troque por um time
(`"actor_type": "Team"`, com o id do time) para que o grupo que lança não precise ser administrador.

Para conferir o que vale em cada branch:

```bash
gh api repos/<dono>/<repositório>/rules/branches/main --jq '[.[].type]'
```

## A branch da task

O `taskin start NNN` abre a branch da task. Você não cria a branch à mão.

| Onde você está | O que o `start` faz |
| --- | --- |
| Na branch de integração (`develop`) | Busca o remoto, cria `<tipo>/task-NNN` a partir da `origin/develop` e muda para ela. Se a branch já existe, só muda para ela. |
| Em qualquer outra branch | Fica onde está e grava `in-progress` nela. |
| Com o HEAD destacado | Fica onde está. Passe `--base develop` para abrir a branch. |

- **De onde parte.** Da `origin/develop`, e não da `develop` local: commits que só existem no seu clone não entram
  na branch. Por isso funciona também numa worktree, com a `develop` aberta em outro checkout.
- **Nome.** O tipo da task é o prefixo: `feat/task-047`, `fix/task-052`, `docs/task-060`. Para trocar o prefixo de
  um tipo, use `automation.branchPrefixes` no `.taskin.json`, por exemplo `{ "feat": "feature" }`.
- **Branch de integração.** É a `hookConfig.baseBranch`; sem ela, a `automation.originBranch`; sem ela, a
  `automation.defaultBranch`.
- **Quando recusa.** Com alteração não commitada na árvore, quando a base não existe no remoto, ou quando a
  `origin/develop` ainda não tem o arquivo da task. O `start` diz o motivo e não muda nada: a task continua
  `pending`.
- **Opções.** `--base <branch>` escolhe outra base e abre a branch de qualquer lugar; `--no-branch` mantém a
  branch atual; `--force` leva junto as alterações não commitadas; `--dry-run` mostra a branch e a base sem criar.
- **Sem upstream.** A branch nasce sem apontar para a `develop` do remoto. O primeiro envio é
  `git push -u origin HEAD`, que o `taskin review` faz.

## As verificações da revisão

O `taskin review NNN` roda as verificações antes de gravar `in-review`. Sem `hooks.review` no `.taskin.json`, ele
usa o padrão embutido:

| Ordem | O que faz | Quando pula |
| --- | --- | --- |
| 1 | Confere que a árvore de trabalho está limpa. Com alteração não commitada, recusa e lista os arquivos. | — |
| 2 | `git fetch origin` | sem o remoto `origin` |
| 3 | Os scripts `lint`, `typecheck` e `test` do `package.json` da raiz, nessa ordem | o script não existe, ou não há `package.json` |
| 4 | Grava `in-review` e publica no quadro | — |
| 5 | `git push -u origin HEAD` | sem o remoto `origin` |

- **Gerenciador de pacotes.** Vem do campo `packageManager` do `package.json`; sem ele, do lockfile
  (`pnpm-lock.yaml`, `yarn.lock`, `bun.lock`, `package-lock.json`); sem lockfile, npm.
- **O que foi pulado aparece na saída**, com o motivo. Um script que falha barra a revisão: a task continua
  `in-progress` e a branch não é enviada.
- **Sem rebase.** O padrão não reescreve a sua branch. Se o repositório quer a branch atualizada sobre a `develop`
  antes da revisão, declare isso em `hooks.review`.
- **Para trocar**, declare `hooks.review`: a partir daí só ele vale, e nada do padrão roda.

```json
{
  "hooks": {
    "review": {
      "pre": ["git fetch origin", "git pull --rebase origin {{baseBranch}}"],
      "during": ["make check"],
      "post": ["git push origin HEAD"]
    }
  },
  "hookConfig": { "baseBranch": "develop" }
}
```

- **Para desligar** sem declarar nada no lugar: `"hookConfig": { "defaultHooks": false }`.
- **Para ver sem rodar:** `taskin review NNN --dry-run`.

## Integrar

Integrar é mesclar na `develop` a branch de uma task já revisada, com merge commit.

```bash
taskin integrate 047
```

O comando acha a branch pelo tipo da task (`feat/task-047`), busca o remoto, monta o merge sobre a ponta da
`origin/develop`, envia e avança a `develop` local até ele. Roda de qualquer branch e de qualquer worktree, com ou
sem alterações não commitadas: o merge é montado a partir dos dois commits, sem usar a árvore de trabalho.

- **O primeiro pai do merge é sempre a ponta do remoto.** Uma `develop` local atrasada não entra na conta. É o que
  mantém o `cherry-pick -m 1` da promoção levando só uma task.
- **Se alguém integrou primeiro** e o envio é recusado, o comando refaz o merge sobre a ponta nova e envia de novo,
  até 3 vezes. A variável de ambiente `TASKIN_INTEGRATE_MAX_ATTEMPTS` muda esse número.
- **A `develop` local avança sozinha** depois do envio, na worktree em que ela estiver em checkout. Se uma alteração
  local impedir, o comando avisa e diz como trazê-la; o merge já está no remoto.
- **A branch de integração** é a mesma do `taskin start`: a `hookConfig.baseBranch`; sem ela, a
  `automation.originBranch`; sem ela, a `automation.defaultBranch`; sem nenhuma, `develop`. `--base` escolhe outra.
- **A mensagem** é `chore: integra feat/task-047 no develop` com `automation.commitLanguage` em `pt-BR`, e
  `chore: integrate feat/task-047 into develop` em inglês, que é o padrão. `--message` troca.
- `--branch` nomeia a branch quando ela não segue `<tipo>/task-NNN`. `--dry-run` monta o merge e diz se ele entra
  limpo, sem enviar nem mover nada.

O comando recusa, sem enviar e sem mudar branch nem árvore de trabalho, e diz por quê:

| Situação | O que fazer |
| --- | --- |
| A `develop` local tem commit que o remoto não tem | Envie esses commits ou leve-os para uma branch, e integre de novo. |
| A branch da task conflita com a `develop` | Traga a `develop` para a branch da task, resolva lá, revise de novo e integre. |
| A branch local da task difere da do remoto | Envie (ou atualize) a branch: o que se integra é o que foi revisado. |
| O remoto recusa o envio por outro motivo (permissão, branch protegida) | Resolva no remoto; o comando não insiste. |

Dois limites: os hooks do git (`pre-commit`, `commit-msg`) não rodam para esse merge, e o comando precisa do git
2.38 ou mais novo.

**À mão**, sem o comando, são quatro passos, e o segundo é o que mais se esquece:

```bash
git fetch origin
git switch develop && git merge --ff-only origin/develop
git merge --no-ff feat/task-047 -m "chore: integra feat/task-047 no develop"
git push origin develop
```

- O `git fetch` sozinho não move a `develop` local. Se outra task foi integrada nesse meio-tempo e você mescla a
  partir da `develop` atrasada, o merge sai com o primeiro pai errado.
- Se o envio for recusado porque alguém integrou primeiro, não mescle o remoto por cima do seu merge. Desfaça o
  merge local (`git reset --hard origin/develop`, depois de um novo `git fetch`) e integre de novo.

Se um merge já foi enviado com o primeiro pai errado, não reescreva a `develop`. Promova cada task pelo que é
dela: a que foi integrada antes, pelo próprio merge; a outra, pelo intervalo de commits da branch
(`git cherry-pick --no-commit <merge anterior>..<ponta da branch>`). Registre isso na task.

## Promover

Promover é levar uma task já integrada da `develop` para a `staging`, como um commit só.

```bash
git fetch origin
git switch staging && git merge --ff-only origin/staging
git cherry-pick -m 1 --no-commit <sha do merge da task na develop>
git commit -m "feat(task-047): o que a task entrega"
git tag -a task-047 -m "task-047"
git push --atomic origin staging task-047
```

- O merge da task se acha pelo primeiro pai da `develop`:
  `git log --first-parent --merges --grep "task-047" origin/develop`.
- A mensagem é a mensagem final da task, em _conventional commits_. Se o repositório calcula a versão pelas
  mensagens, é ela que decide o tamanho da versão: um commit por task, sem misturar correção e funcionalidade.
- O `--atomic` envia a `staging` e a tag juntas, ou nenhuma.
- Depois da promoção, rode `taskin finish 047` e apague a branch da task.

**Uma branch e uma integração por task.** Se a mesma task entrou na `develop` em mais de um merge, nenhum
`cherry-pick` isolado leva o trabalho inteiro. Aí a entrega se monta da ponta da branch:
`git merge --squash feat/task-047` na `staging`, com a mensagem da task e a tag à mão.

## Lançar

```bash
git fetch origin --tags
git switch main && git merge --ff-only origin/staging
# a ferramenta de versão do repositório (lerna version, changesets…) e o push das tags
```

O `--ff-only` é a conferência: se ele recusa, alguém escreveu na `main` fora do lançamento, e isso se resolve
antes de seguir. A base é a `origin/staging`, não a `staging` local.

## Limites conhecidos

O que o ensaio mostrou e ainda não está resolvido. Cada item tem uma task aberta no taskin.

- **Até a versão 5.3.1, `taskin new` só publica com a branch do quadro em checkout.** Rodado de uma branch de
  trabalho, ele faz o commit nessa branch, não publica a task e ainda assim diz que publicou; e a primeira task de
  uma pessoa nova falha na sincronização, com uma mensagem que fala em conflito. Nessas versões, crie tasks com a
  branch do quadro em checkout e atualizada. A correção (task-257) está na `develop` do taskin e sai na versão
  seguinte: a task nova passa a chegar ao quadro a partir de qualquer branch, sem rebase da branch em que você
  está.
- **O registro de uma pessoa nova fica fora do commit da task.** O `taskin new -u` grava a pessoa em
  `.taskin/.taskin-users.json` e não faz o commit desse arquivo. Faça o commit e o envio dele à mão.
- **Os arquivos de `TASKS/` não chegam à `staging` nem à `main`.** A promoção leva o que a branch da task mudou em
  relação à `develop`, e os commits do quadro já estavam nela. O mesmo vale para qualquer commit feito direto na
  `develop`, como a configuração do taskin: ele só chega à `staging` se for promovido também.
- **O quadro numa branch própria** não funciona de ponta a ponta (ver acima).
- **A promoção é manual.**

## O que foi ensaiado

Em 28/11/2026, num repositório de teste com um remoto e dois clones, com o taskin da `develop`:

| Passo | Resultado |
| --- | --- |
| `taskin new` de duas pessoas, a segunda sem atualizar antes | a segunda recebeu o número seguinte, e as duas tasks ficaram na `origin/develop` |
| `taskin start` numa branch da task | `in-progress` na branch e publicado na `origin/develop` |
| `taskin start` na `develop` (task-261, em 29/11/2026, nos testes de integração) | a branch da task criada a partir da `origin/develop`, com o `in-progress` nela; a `develop` local intacta |
| `taskin review` com hooks `pre`, `during` e `post` | os hooks rodaram na ordem, `in-review` publicado e a branch enviada |
| `taskin integrate` (task-263, em 30/11/2026, nos testes de integração) | com a `develop` local atrasada, o primeiro pai do merge é a ponta do remoto e a local avança; com a local divergente, recusa; com outra integração no meio do envio, refaz o merge sobre a ponta nova |
| `taskin review` sem `hooks.review` (task-265, em 29/11/2026, nos testes de integração) | rodou os scripts que existiam, disse quais pulou, gravou `in-review` e enviou a branch |
| integração com merge commit e promoção por `cherry-pick -m 1`, com tag e `push --atomic` | um commit na `staging`, com a tag, só com o trabalho da task |
| `taskin finish` na `develop` | `done` publicado na `origin/develop` |
| lançamento com `git merge --ff-only origin/staging` | a `main` avançou para a `staging` |

Não foi ensaiado: o envio recusado por corrida entre duas pessoas no mesmo instante, a promoção de uma task com
mais de um merge, e o uso por quem não tem escrita no repositório.

## Bloco para o README do seu repositório

Cole no README ou no guia de contribuição e ajuste o que estiver entre `<…>`. Ele diz, para quem chega, qual
abordagem o repositório usa.

````markdown
## Como contribuir

Este repositório usa o [taskin](https://github.com/sidartaveloso/taskin) e o fluxo de três branches. O guia
completo está em <link para o FLUXO-DE-GIT.md do taskin, ou para o documento do próprio repositório>.

```mermaid
gitGraph
  commit id: "lançado" tag: "v1.4.0"
  branch staging
  branch develop
  checkout develop
  commit id: "chore: integra feat/task-NNN"
  checkout staging
  commit id: "feat(task-NNN): …" tag: "task-NNN"
  checkout main
  merge staging id: "lançamento" tag: "v1.5.0"
```

| Branch | Para quê | Quem escreve |
| --- | --- | --- |
| `develop` | integração; é para ela que o seu PR aponta | <quem integra> |
| `staging` | o que vai ser lançado, um commit por task | <quem integra> |
| `main` | o que foi lançado | só no lançamento |

- **Tasks:** <"qualquer pessoa da equipe cria, com `taskin new`, a partir da `develop`" | "só mantenedores criam;
  quem é de fora abre uma issue">. O quadro de status fica na branch `develop`: crie a task com ela em checkout e atualizada.
- **Seu trabalho:** uma branch por task, `feat/task-NNN` ou `fix/task-NNN`, a partir da `develop`. Antes de pedir
  revisão: `<comandos de verificação do repositório>`.
- **Pedir revisão:** <`taskin review NNN` | abra o PR para a `develop`>.
- **Depois da revisão:** quem integra mescla na `develop`, promove para a `staging` e conclui a task. Você não
  mescla o próprio trabalho.
- **Commits:** <padrão de mensagens do repositório>.
````

Se o repositório não usa a `staging`, tire a linha dela da tabela e do diagrama e diga em uma frase como a
`develop` chega à `main`.
