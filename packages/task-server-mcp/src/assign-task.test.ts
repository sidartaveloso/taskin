import { type ITaskProvider, type IUserRegistry, TaskManager } from '@opentask/taskin-task-manager';
import { parseTaskId, type Task, type User } from '@opentask/taskin-types';
import { describe, expect, it } from 'vitest';
import { TaskMCPServer } from './task-server-mcp.js';

const ana: User = { id: 'anasouza', name: 'Ana Souza', email: 'ana@example.com' };

/** Um manager de verdade sobre um provider em memoria, com registro de usuarios. */
function montar() {
  const porId = new Map<string, Task>([
    ['001', { id: parseTaskId('001'), title: 'Tarefa 001', status: 'pending', type: 'feat' } as Task],
  ]);
  const userRegistry: Pick<IUserRegistry, 'resolveUser' | 'getAllUsers'> = {
    resolveUser: (v) => (v === ana.id || v === ana.name ? ana : undefined),
    getAllUsers: () => [ana],
  };
  const provider: ITaskProvider & { userRegistry: typeof userRegistry } = {
    initialize: async () => {},
    findTask: async (id) => porId.get(String(id)),
    getAllTasks: async () => [...porId.values()],
    updateTask: async (t) => {
      porId.set(String(t.id), t);
    },
    createTask: async () => {
      throw new Error('nao usado');
    },
    lint: async () => ({ valid: true, issues: [], errorCount: 0, warningCount: 0, infoCount: 0 }),
    userRegistry,
  };
  return { servidor: new TaskMCPServer({ taskManager: new TaskManager(provider) }), porId };
}

const texto = (r: { content: Array<{ text?: string }> }) => r.content[0]?.text ?? '';

/** Trocar o responsavel pelo MCP (task-269), com a mesma conferencia da CLI. */
describe('assign_task', () => {
  it('grava o id canonico a partir de uma grafia que o registro resolve', async () => {
    const { servidor, porId } = montar();

    const r = await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: 'ana-souza' } });

    expect(r.isError).toBeFalsy();
    expect(porId.get('001')?.assignee?.id).toBe('anasouza');
    expect(JSON.parse(texto(r)).task.assignee).toBe('anasouza');
  });

  it('recusa quem nao esta no registro, com a indicacao do taskin user add', async () => {
    const { servidor, porId } = montar();

    const r = await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: 'Fulano' } });

    expect(r.isError).toBe(true);
    expect(texto(r)).toContain('taskin user add');
    expect(porId.get('001')?.assignee).toBeUndefined();
  });

  it('recusa um assignee que nao e texto', async () => {
    const { servidor } = montar();

    const r = await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: 7 } });

    expect(r.isError).toBe(true);
    expect(texto(r)).toMatch(/assignee/i);
  });
});
