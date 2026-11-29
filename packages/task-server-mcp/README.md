# @opentask/taskin-mcp

Model Context Protocol (MCP) server for task management integration with LLMs like Claude, GPT-4, and GitHub Copilot.

## Features

- ✅ Full MCP protocol implementation
- ✅ Exposes task operations as MCP tools
- ✅ Task context via MCP resources
- ✅ Task templates via MCP prompts
- ✅ Real-time task updates
- ✅ TypeScript support
- ✅ Auto-discovery in VS Code and Claude Desktop

## Quick Start

### VS Code (GitHub Copilot)

The server will appear automatically in VS Code's MCP server list after installation:

```bash
npm install -g @opentask/taskin-mcp
```

Then in VS Code:

1. Open Command Palette (`Cmd+Shift+P`)
2. Search for "Configure Tools"
3. Find "taskin" in the MCP servers list
4. Enable it

Or add manually to your `settings.json`:

```json
{
  "github.copilot.chat.mcpServers": {
    "taskin": {
      "command": "taskin-mcp-server"
    }
  }
}
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "taskin": {
      "args": ["-y", "@opentask/taskin-task-server-mcp"],
      "command": "npx"
    }
  }
}
```

## Installation

### Global (Recommended)

```bash
npm install -g @opentask/taskin-mcp
```

### Project-specific

```bash
pnpm add @opentask/taskin-mcp
```

## Programmatic Usage

```typescript
import { createTaskManager } from '@opentask/taskin-task-manager';
import { createTaskMCPServer } from '@opentask/taskin-task-server-mcp';

// Create task manager with your provider
const taskManager = createTaskManager({
  provider: 'fs',
  config: { tasksDirectory: './TASKS' },
});

// Start MCP server
const server = createTaskMCPServer(taskManager, {
  name: 'taskin-server',
  version: '1.0.0',
});

await server.connect({
  transport: 'stdio', // or 'sse'
});

console.log('MCP server running');
```

## MCP Tools

- `list_tasks` - List tasks as JSON, without the markdown body. Only the open tasks unless a status criterion (`status`, `closed`, `active`) or `all: true` is given; `all` is refused together with `open`, `closed` or `active`
- `prioritize_tasks` - Give every task a priority number, once and on purpose
- `list_groups` - List the task groups, each with its id and name — and its `parentId` when it is nested inside another group
- `join_group` - Put a task in an existing group. Only offered when the provider has groups
- `leave_group` - Take a task out of its group. Only offered when the provider has groups
- `create_group` - Create a group: a `name`, an optional `id` (generated `g-...` when absent) and an optional `parentId` to create it inside an existing group. Groups nest at most four levels deep. Only offered when the provider has groups; a provider with groups but without nesting refuses `parentId` with `NESTING_NOT_SUPPORTED`
- `nest_group` - Put a group inside another: `groupId` and `parentId`. Its subgroups go along and no task file is written. A missing parent, the group itself, a cycle and more than four levels are refused. Only offered when the provider supports groups inside groups (`IGroupRegistry.setParent`)
- `unnest_group` - Take a group out of its parent, back to the root: `groupId`. Offered together with `nest_group`
- `move_group` - Move a whole group, its members together: exactly one of `before` / `after` (a task not in a group, or another group id), `top: true` or `bottom: true`. Only the members are written, and the result carries `changed`. Only offered when the provider has groups
- `assign_task` - Change who a task is assigned to: `assignee` is a registered id, a display name or a spelling the user registry resolves, and the canonical id is stored. Someone outside the registry is refused, pointing at `taskin user add`. `assignee: null` takes the assignee off the task. The result carries `changed`; when the host wires `onAssigneeChange` (the `taskin mcp-server` command does), a written change is committed and published like `taskin assign` does
- `set_difficulty` - Score how hard one task is: a whole `difficulty` from 1 (trivial) to 5 (very hard). Anything else is refused without writing; there is no way to clear a score, a wrong one is corrected by scoring again
- `set_priority` - Place one task: exactly one of `priority` (absolute, lower comes first), `before` or `after` another task id, `top: true` or `bottom: true` (a grouped task goes to the top or bottom of its own group). The result carries `changed`, the number of task files written
  `status`, `type`, `assignee`, `open`, `closed`, `text`
- `start_task` - Start working on a task
- `finish_task` - Mark task as complete

`get_task`, `pause_task` and `lint_tasks` appeared in this list before they
existed, and still do not.

### Parity with the CLI

`start_task` and `finish_task` are the same operation as `taskin start` and
`taskin finish` — including the side effects the project's `automation.level`
asks for. When the level auto-commits status changes (`assisted`, `autopilot`,
or a `commits.taskStatusChanges` override), both doors write the same
`docs(TASKS): task-… - update status to …` commit (in the project's
`automation.commitLanguage`); under `manual`, neither
does. This used to differ: the MCP path changed the status and committed
nothing, so the project history depended on which door you used (task-066).

This package stays git-agnostic — it only calls an optional `onStatusChange`
hook after a status-changing tool succeeds. The CLI wires that hook (see
`createMcpStatusCommitHook`); a plain programmatic embed can wire its own or
none. `list_tasks` is read-only and never triggers the hook, matching `taskin
list`, which also commits nothing.

## MCP Resources

- `task://{taskId}` - Get full task context
- `tasks://status/{status}` - Get tasks by status

## MCP Prompts

- `start-task` - Template for starting a task
- `review-task` - Template for reviewing a task

## License

MIT © [OpenTask](https://opentask.com.br)
