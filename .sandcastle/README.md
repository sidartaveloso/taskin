# Sandcastle no taskin

O [Sandcastle](https://github.com/ai-hero-dev/sandcastle) roda um agente dentro de um container, sobre uma
worktree deste repositório. Esta pasta é toda a configuração.

Uma rodada trabalha **uma task**, na branch dela, e para em `in-review`. É o fluxo de
[`docs/FLUXO-DE-GIT.md`](../docs/FLUXO-DE-GIT.md), com o agente no papel de quem desenvolve.

```bash
pnpm sandcastle:image
```

```bash
pnpm sandcastle
```

O primeiro comando constrói a imagem `sandcastle:taskin`: rode uma vez, e de novo quando o `Dockerfile` mudar. O
segundo lança a rodada.

## O que a rodada faz

| Onde | O que acontece |
| --- | --- |
| No host | Escolhe a task: a primeira da fila (menor número de prioridade), ou a de `SANDCASTLE_TASK`. |
| No host | Busca o remoto e cria `<tipo>/task-NNN` a partir da `origin/develop`. Se a branch já existe, continua nela. |
| No container | Instala e compila o monorepo. |
| No container | O agente inicia a task, implementa, faz os commits e deixa a evidência no arquivo da task. |
| No container | O agente roda `taskin review`: `pnpm lint`, `pnpm typecheck` e `pnpm test`. Passando, a task vai para `in-review`. |
| No host | A branch fica no repositório, com os commits. Nada é mesclado e nada é enviado. |

No fim, a rodada imprime o que falta, que é de quem a lançou: revisar, enviar a branch e integrar na `develop`.
O agente nunca conclui a task: `done` quer dizer "está na `staging`".

## Antes da primeira rodada

1. **O build.** A fila é lida pela CLI compilada deste checkout: rode `pnpm install && pnpm build`.
2. **A task publicada.** A branch parte da `origin/develop`, então a task tem de estar lá. Uma task que só existe
   no seu clone é recusada antes de o container subir.
3. **A credencial.** O arquivo é `.sandcastle/.env`, que o git ignora. Copie o `.env.example` e preencha uma das
   duas chaves:

   ```
   CLAUDE_CODE_OAUTH_TOKEN=
   ```

   O token sai de `claude setup-token`, usa a sua assinatura e é da conta, não do repositório. Deixar a chave
   vazia no arquivo também funciona, se a variável estiver exportada no seu shell. Sem credencial, a rodada só
   falha depois do setup, com `Not logged in`.

   Cada worktree tem a sua pasta `.sandcastle/`, e o `.env` não é versionado: uma worktree nova precisa do
   arquivo de novo.

## Docker no macOS

O Docker que responde ao `docker info` decide quanto custa o setup. Num Mac com Apple Silicon, um Docker `x86_64`
é emulado: no ensaio de 29/11/2026, com Colima `x86_64` e montagem `sshfs`, o `pnpm install && pnpm build` não
terminou em 30 minutos. A rodada avisa quando vê essa combinação.

O que funciona é uma VM `aarch64` com montagem `virtiofs`. No Colima, isso se escolhe na criação do perfil, e um
perfil existente não muda de arquitetura:

```bash
colima start sandcastle --arch aarch64 --vm-type vz --mount-type virtiofs --cpu 6 --memory 8
```

O `colima start` troca o contexto ativo do Docker para o perfil que subiu. Para rodar sem mexer no contexto dos
outros terminais, aponte só a rodada para ele:

```bash
DOCKER_HOST=unix://$HOME/.colima/sandcastle/docker.sock pnpm sandcastle
```

A imagem é por daemon: construa-a também nesse perfil, com o mesmo `DOCKER_HOST` no `pnpm sandcastle:image`.

## Variáveis

| Variável | Padrão | Para quê |
| --- | --- | --- |
| `SANDCASTLE_TASK` | a primeira da fila | A task da rodada, com ou sem o prefixo `task-`. |
| `SANDCASTLE_GROUP` | sem recorte | Só tasks deste grupo entram na fila. |
| `SANDCASTLE_MODEL` | `claude-opus-5-5` | O modelo do agente. |
| `SANDCASTLE_MAX_ITERATIONS` | `2` | Quantas vezes o agente é chamado para a mesma task. |
| `SANDCASTLE_BASE_BRANCH` | a branch de integração do `.taskin.json` | De onde a branch da task parte. |
| `SANDCASTLE_SETUP_TIMEOUT_MIN` | 15 no Linux, 30 no macOS | Teto do `pnpm install && pnpm build`. |
| `SANDCASTLE_IDLE_TIMEOUT_MIN` | 15 no Linux, 30 no macOS | Silêncio tolerado do agente. |

```bash
SANDCASTLE_TASK=263 SANDCASTLE_MODEL=claude-sonnet-5-5 pnpm sandcastle
```

## O que o agente não faz

- **Não envia nada.** O container não tem credencial do remoto. O `taskin review` roda com `--skip-merge`, que
  pula a busca e o rebase, e termina com um aviso do `git push`, que é esperado.
- **Não troca de branch, não mescla e não faz rebase.**
- **Não conclui a task.**

## Depois da rodada

```bash
git log --stat origin/develop..feat/task-263
```

```bash
git push -u origin feat/task-263
```

Depois disso, a integração é a do guia: atualizar a `develop` local por fast-forward e mesclar a branch da task
com merge commit. Se a revisão pedir ajuste, rode a rodada de novo com `SANDCASTLE_TASK`: como a task está
`in-review`, volte-a antes para `in-progress` com `taskin start`.

## Quando algo dá errado

| Sintoma | Causa |
| --- | --- |
| `packages/cli/dist/index.js nao existe` | Falta o `pnpm build` no host. |
| `a task NNN ainda nao esta em origin/develop` | A task só existe no seu clone. Publique-a. |
| `Not logged in · Please run /login`, depois do setup | Falta o `.sandcastle/.env`, ou a chave está vazia e a variável não está no ambiente. |
| O setup morre no prazo sem imprimir nada | Suba `SANDCASTLE_SETUP_TIMEOUT_MIN`. O `main.ts` explica os dois perfis de máquina. |
| A imagem não existe | Rode `pnpm sandcastle:image`. |
| A rodada termina com a worktree preservada | O agente deixou mudança sem commit. O caminho sai impresso; a branch e os commits estão a salvo. |

As razões de cada escolha do setup (o store do pnpm fora da montagem, o cache do turbo, o Chromium na imagem)
estão nos comentários do `main.ts` e do `Dockerfile`.
