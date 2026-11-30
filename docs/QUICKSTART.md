# Guia de Início Rápido - Taskin

## Instalação

### Pré-requisitos

- Node.js >= 18
- pnpm >= 8

### Setup do Monorepo

```bash
# Clone o repositório
git clone https://github.com/opentask/taskin.git
cd taskin

# Instale as dependências
pnpm install

# Build todos os pacotes
pnpm -r build
```

## Uso Básico

### 1. Gerenciar Tarefas via CLI

```bash
# Inicializar estrutura de tasks
taskin init

# Listar as tarefas abertas (o padrão)
taskin list

# Listar todas, fechadas inclusive
taskin list --all

# Criar nova tarefa
taskin new "Implementar autenticação"

# Iniciar uma tarefa
taskin start task-01

# Pausar uma tarefa
taskin pause task-01

# Finalizar uma tarefa
taskin finish task-01

# Validar arquivos de tasks
taskin lint

# Agrupar e priorizar, sem editar o arquivo a mão
taskin group create "Login" --parent g-cli  # Um grupo dentro de outro (até 4 níveis)
taskin group nest g-auth g-cli     # Ou põe um grupo que já existe dentro de outro
taskin group unnest g-auth         # E volta para a raiz
taskin group join 042 g-cli        # Põe a task num grupo que já existe
taskin group leave 042             # Tira do grupo
taskin priority 042 150            # Número absoluto; menor vem antes
taskin priority 042 --before 017   # Ou relativo: logo antes (ou --after) de outra
taskin priority 042 --top          # Ou ao topo (ou --bottom) — do próprio grupo, se agrupada
taskin group move g-cli --top      # O grupo inteiro: --top, --bottom, --before/--after de task ou grupo
taskin difficulty 042 3            # Pontua de 1 (trivial) a 5 (muito difícil) — a fila do --unscored
taskin integrate 042               # Mescla a branch da task revisada na branch de integração, e envia
taskin assign 042 ana-souza        # Troca o responsável: id, nome ou grafia que o registro de usuários resolve
taskin assign 042 --unassign       # Ou deixa a task sem responsável
taskin config --labs estimate      # O estimate é labs: só roda no projeto que liga
taskin estimate --rinha            # (beta) Jev x Laya contra as notas que você já deu; salva o placar
taskin estimate                    # Sugere a nota das tasks abertas sem nota, sem gravar
taskin estimate --apply            # Grava a sugestão do vencedor, se ele bater os pisos
```

O `estimate` é uma funcionalidade de **labs**, como no Google Labs: fica
desligado até o projeto pedir (`"labs": ["estimate"]` no `.taskin.json`).
A rinha é **beta**: o placar sai das notas que o projeto já tem e muda a cada
nota nova. É uma pista para quem prioriza, não a verdade — revise as sugestões
antes do `--apply`.

O Jev pede `TYPESAFE_API_KEY` no `.env` do projeto; sem ela, ele não roda e o
Laya ganha por W.O. O Laya roda local:

```bash
uvx --from "laya[serve]" laya-serve   # http://localhost:8000
```

### 2. Dashboard Web com Sincronização Real-Time

```bash
# Iniciar WebSocket server + Vite dev server
taskin dashboard

# Ou com portas customizadas
taskin dashboard --port 8080 --ws-port 3002 --host 0.0.0.0 --open
```

O dashboard estará disponível em:

- **Dashboard**: http://localhost:5173
- **WebSocket**: ws://localhost:3001

#### O que você verá:

- 📊 Grade responsiva com todas as tarefas
- 🔄 Atualizações em tempo real via WebSocket
- ⚡ Status de conexão (conectado/desconectado/reconectando)
- 📱 Interface responsiva

### 3. Integração com LLMs (Claude, GPT-4)

#### Configurar Claude Desktop

1. Edite `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "taskin": {
      "args": ["mcp-server"],
      "command": "taskin",
      "env": {
        "TASKIN_TASKS_DIR": "/Users/seu-usuario/projetos/TASKS"
      }
    }
  }
}
```

2. Reinicie Claude Desktop

3. Use os comandos do Taskin:

```
Você: "Start task task-01"
Claude: [Usa o tool start_task]
Claude: "✓ Task started successfully: task-01-implementar-autenticacao"

Você: "What tasks are in progress?"
Claude: [Usa o resource taskin://tasks]
Claude: "You have 2 tasks in progress: ..."
```

#### Iniciar servidor MCP diretamente

```bash
# O transporte é stdio: o cliente sobe o processo e conversa por stdin/stdout.
taskin mcp-server

# Com debug habilitado
taskin mcp-server --debug
```

> Não há porta envolvida. Cada cliente sobe o seu próprio processo, então dois
> clientes ao mesmo tempo não disputam nada — e não existe `--transport` para
> escolher, porque só existe um.

#### Tools Disponíveis

- `list_tasks`: Lista as tarefas, com filtros opcionais
- `list_groups`: Lista os grupos, com o `parentId` dos que estão dentro de outro
- `create_group`: Cria um grupo, opcionalmente dentro de outro (`parentId`) (só quando o provider tem grupos)
- `nest_group` / `unnest_group`: Põe um grupo dentro de outro, ou devolve à raiz (só quando o provider tem grupos dentro de grupos)
- `join_group` / `leave_group`: Põe uma tarefa num grupo, ou tira (só quando o provider tem grupos)
- `move_group`: Move um grupo inteiro — `before`, `after`, `top` ou `bottom` (só quando o provider tem grupos)
- `set_priority`: Dá o lugar da tarefa na fila — `priority`, `before`, `after`, `top` ou `bottom`
- `set_difficulty`: Pontua a tarefa, de 1 (trivial) a 5 (muito difícil)
- `assign_task`: Troca o responsável, conferido contra o registro de usuários; `assignee: null` tira
- `prioritize_tasks`: Numera todas de uma vez
- `start_task`: Inicia uma tarefa (muda status para in-progress)
- `finish_task`: Finaliza uma tarefa (muda status para done)

#### Prompts Disponíveis

- `start-task-workflow`: Workflow para iniciar tarefa
- `finish-task-workflow`: Workflow para finalizar tarefa
- `task-summary`: Resumo de tarefas

#### Resources Disponíveis

- `taskin://tasks`: Lista de todas as tarefas

## Estrutura de Arquivos

### Diretório de Tarefas

Por padrão, as tarefas ficam em `./TASKS/`:

```
TASKS/
├── task-01-implementar-autenticacao.md
├── task-02-criar-dashboard.md
└── task-03-integrar-mcp.md
```

### Formato de Tarefa

Cada tarefa é um arquivo Markdown com frontmatter YAML:

```markdown
---
id: task-01
title: Implementar autenticação
status: in-progress
priority: high
tags:
  - backend
  - security
assignee: sidarta
created: 2024-01-15T10:00:00Z
updated: 2024-01-15T15:30:00Z
---

## Descrição

Implementar sistema de autenticação JWT com refresh tokens.

## Checklist

- [x] Criar schema de usuários
- [x] Implementar login endpoint
- [ ] Implementar refresh token
- [ ] Adicionar middleware de autenticação
```

## Desenvolvimento

### Criar Novo Package

```bash
# Criar estrutura
mkdir -p packages/novo-package/src
cd packages/novo-package

# Criar package.json
cat > package.json << EOF
{
  "name": "@opentask/taskin-novo-package",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "types": "./dist/index.d.ts"
    }
  },
  "scripts": {
    "build": "tsup src/index.ts --format esm --dts",
    "dev": "tsup src/index.ts --format esm --dts --watch",
    "typecheck": "tsc --noEmit"
  }
}
EOF

# Criar tsconfig.json
cat > tsconfig.json << EOF
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "composite": true,
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src/**/*"]
}
EOF

# Voltar para root e instalar
cd ../..
pnpm install
```

### Adicionar Dependência entre Packages

```json
// packages/novo-package/package.json
{
  "dependencies": {
    "@opentask/taskin-task-manager": "workspace:*",
    "@opentask/taskin-types-ts": "workspace:*"
  }
}
```

```bash
# Reinstalar
pnpm install
```

### Build e Watch

```bash
# Build todos os packages
pnpm -r build

# Watch mode em um package específico
cd packages/dashboard
pnpm dev

# Build apenas CLI
pnpm --filter @opentask/taskin-cli build
```

### Testes

```bash
# Rodar todos os testes
pnpm test

# Testes de um package específico
cd packages/core
pnpm test

# Coverage
pnpm test:coverage
```

## Integração Programática

### Usar PiniaTaskProvider em Vue 3

```typescript
// src/main.ts
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';

const app = createApp(App);
app.use(createPinia());
app.mount('#app');
```

```vue
<!-- src/App.vue -->
<script setup lang="ts">
import { usePiniaTaskProvider } from '@opentask/taskin-task-provider-pinia';

const taskStore = usePiniaTaskProvider({
  websocketUrl: 'ws://localhost:3001',
  autoConnect: true,
  reconnectDelay: 5000,
});

// Conectar ao servidor
taskStore.connect();

// Buscar todas as tarefas
const tasks = computed(() => taskStore.tasks);

// Buscar tarefas por status
const inProgress = computed(() => taskStore.tasksByStatus('in-progress'));

// Iniciar uma tarefa: o servidor aceita operacoes nomeadas, nao uma tarefa
// inteira para gravar (ver o protocolo em @opentask/taskin-task-server-ws)
const startTask = (taskId: string) => {
  taskStore.send({ type: 'start', payload: { taskId } });
};

// Priorizar, agrupar e pontuar vao pelo operar(), que ja atualiza o cache
const priorizar = (taskId: string, priority: number) => {
  taskStore.operar({ type: 'set-priority', payload: { taskId, priority } });
};
</script>

<template>
  <div>
    <h1>Tasks</h1>
    <div v-if="taskStore.loading">Loading...</div>
    <div v-else-if="taskStore.error">Error: {{ taskStore.error }}</div>
    <ul v-else>
      <li v-for="task in tasks" :key="task.id">
        {{ task.title }} - {{ task.status }}
        <button @click="startTask(task.id)">Start</button>
      </li>
    </ul>
  </div>
</template>
```

### Usar TaskWebSocketServer em Node.js

```typescript
// server.ts
import { TaskWebSocketServer } from '@opentask/taskin-task-server-ws';
import { TaskManager } from '@opentask/taskin-task-manager';
import { FileSystemTaskProvider } from '@opentask/taskin-file-system-provider';

const tasksDir = './TASKS';
const taskProvider = new FileSystemTaskProvider(tasksDir);
const taskManager = new TaskManager(taskProvider);

const server = new TaskWebSocketServer({
  taskManager,
  taskProvider,
  options: {
    port: 3001,
    host: 'localhost',
    heartbeatInterval: 30000,
  },
});

// Iniciar servidor
await server.start();
console.log('WebSocket server running on ws://localhost:3001');

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await server.stop();
  process.exit(0);
});
```

### Usar TaskMCPServer Programaticamente

```typescript
// mcp-server.ts
import { TaskMCPServer } from '@opentask/taskin-task-server-mcp';
import { TaskManager } from '@opentask/taskin-task-manager';
import { FileSystemTaskProvider } from '@opentask/taskin-file-system-provider';

const tasksDir = './TASKS';
const taskProvider = new FileSystemTaskProvider(tasksDir);
const taskManager = new TaskManager(taskProvider);

const mcpServer = new TaskMCPServer({
  taskManager,
  taskProvider,
  name: 'taskin',
  version: '0.1.0',
});

// Iniciar servidor (stdio)
await mcpServer.start({ transport: 'stdio' });

// Servidor fecha automaticamente quando processo termina
```

## Troubleshooting

### Build Errors

```bash
# Limpar tudo e reconstruir
pnpm clean
rm -rf node_modules pnpm-lock.yaml
pnpm install
pnpm -r build
```

### TypeScript Errors

```bash
# Verificar tipos em todos os packages
pnpm -r typecheck

# Package específico
cd packages/dashboard
pnpm typecheck
```

### WebSocket Não Conecta

1. Verifique se o servidor está rodando:

   ```bash
   taskin dashboard
   ```

2. Verifique a variável de ambiente:

   ```bash
   # packages/dashboard/.env
   VITE_WS_URL=ws://localhost:3001
   ```

3. Verifique o console do navegador (F12 → Console)

### MCP Server Não Aparece no Claude

1. Verifique o caminho do comando `taskin` em `claude_desktop_config.json`

2. Verifique se o CLI está instalado globalmente:

   ```bash
   npm link packages/cli
   ```

3. Reinicie Claude Desktop completamente

4. Verifique logs do Claude:
   ```bash
   tail -f ~/Library/Logs/Claude/mcp*.log
   ```

## Recursos Adicionais

- 📚 [Documentação de Arquitetura](./ARCHITECTURE.md)
- 🎨 [Design Specifications](../packages/dashboard/docs/design-specifications.md)
- 🔌 [WebSocket Examples](../packages/task-server-ws/EXAMPLES.md)
- 🤖 [MCP Server README](../packages/task-server-mcp/README.md)
- 📦 [Pinia Provider README](../packages/task-provider-pinia/README.md)

## Próximos Passos

1. **Explorar o Dashboard**

   ```bash
   taskin dashboard --open
   ```

2. **Integrar com Claude**
   - Configure o MCP server
   - Teste os comandos de task management

3. **Criar Custom Provider**
   - Implemente `ITaskProvider`
   - Use em lugar do `FileSystemTaskProvider`

4. **Contribuir**
   - Fork o repositório
   - Crie um branch para sua feature
   - Envie um Pull Request

---

**Dúvidas?** Abra uma issue no GitHub!
