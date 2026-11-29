# A versao do Node acompanha o `.tool-versions` da raiz, que e o que o
# repositorio usa no host. Manter as duas iguais evita a classe de erro em que o
# agente conserta no container algo que so quebra fora dele — ou o contrario.
# Ao mexer no `.tool-versions`, mexa aqui junto.
FROM node:24.9.0-bookworm

# Install system dependencies
RUN apt-get update && apt-get install -y \
  git \
  curl \
  jq \
  && rm -rf /var/lib/apt/lists/*

# O rastreador de tarefas e o proprio taskin, que ja vive neste repositorio —
# nao ha CLI externa para instalar. O que falta sao as duas ferramentas que
# `pnpm install` exige aqui:
#
#   * pnpm, que a imagem base traz via corepack, na versao fixada pelo campo
#     `packageManager` do package.json;
#   * uv, porque o pacote `types-py` roda `uv sync` no seu script de install —
#     sem ele o `pnpm install` falha antes de instalar qualquer coisa.
#
# O `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` nao e zelo: sem ele o corepack **pergunta**
# antes de baixar o pnpm fixado em `packageManager`, e num container sem terminal
# a pergunta fica esperando uma resposta que nunca vem. O sintoma e cruel — o
# `pnpm install` nao imprime nada e o hook morre no timeout, sem nenhuma pista de
# que o processo estava parado num prompt.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

# Os testes do design-vue — todos os do mascote — rodam no Chromium, pelo Vitest
# em modo navegador com Playwright. Sem o navegador na imagem, o agente nao
# consegue verificar o proprio trabalho numa task do mascote.
#
# A versao acompanha o `playwright` de `packages/design-vue/package.json` (e do
# lockfile): cada versao do Playwright procura um build exato do Chromium, e um
# build de outra versao nao serve. Quem mexer em um mexe no outro, como o Node e
# o `.tool-versions`.
#
# Em dois passos, porque sao dois donos: as bibliotecas de sistema entram pelo
# apt, como root; o navegador vai para o `~/.cache/ms-playwright` do `agent`,
# que e quem roda os testes.
ARG PLAYWRIGHT_VERSION=1.57.0
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install-deps chromium \
  && rm -rf /var/lib/apt/lists/*

# Build-args for UID/GID alignment: sandcastle docker build-image
# defaults these to the host user's UID/GID so image-built files
# and bind-mounted files share an owner without runtime chown.
ARG AGENT_UID=1000
ARG AGENT_GID=1000

# Rename the base image's "node" user to "agent" and align UID/GID.
RUN groupmod -o -g $AGENT_GID node && usermod -o -u $AGENT_UID -g $AGENT_GID -d /home/agent -m -l agent node
USER ${AGENT_UID}:${AGENT_GID}

# Install Claude Code CLI
RUN curl -fsSL https://claude.ai/install.sh | bash

# Add Claude to PATH
ENV PATH="/home/agent/.local/bin:$PATH"

# Os commits da rodada sao de quem a lancou: o Claude Code nao acrescenta
# `Co-Authored-By` nem a linha de atribuicao. As duas chaves dizem o mesmo; a
# segunda e a que versoes anteriores do Claude Code leem.
RUN mkdir -p /home/agent/.claude && \
    printf '%s\n' '{ "attribution": { "commit": "", "pr": "" }, "includeCoAuthoredBy": false }' \
      > /home/agent/.claude/settings.json

# O Chromium do Playwright, ja como `agent` (ver as bibliotecas de sistema,
# acima; o `PLAYWRIGHT_VERSION` declarado la vale ate o fim deste estagio).
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install chromium

WORKDIR /home/agent

# In worktree sandbox mode, Sandcastle bind-mounts the git worktree at /home/agent/workspace
# and overrides the working directory to /home/agent/workspace at container start.
# Structure your Dockerfile so that /home/agent/workspace can serve as the project root.
ENTRYPOINT ["sleep", "infinity"]
