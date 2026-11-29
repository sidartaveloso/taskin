import { type ITaskProvider, type IUserRegistry, TaskManager } from '@opentask/taskin-task-manager';
import { parseTaskId, type Task, type User } from '@opentask/taskin-types';
import { describe, expect, it, vi } from 'vitest';
import { TaskMCPServer } from './task-server-mcp.js';
import type { TaskAssigneeChangeHook } from './task-server-mcp.types.js';

const ana: User = { id: 'anasouza', name: 'Ana Souza', email: 'ana@example.com' };

/** Um manager de verdade sobre um provider em memoria, com registro de usuarios. */
function montar(onAssigneeChange?: TaskAssigneeChangeHook) {
  const porId = new Map<string, Task>([
    ['001', { id: parseTaskId('001'), title: 'Tarefa 001', status: 'pending', type: 'feat' } as Task],
  ]);
  const userRegistry: Pick<IUserRegistry, 'resolveUser' | 'getAllUsers'> = {
    resolveUser: (v) => (v === ana.id || v === ana.name ? ana : undefined),
    getAllUsers: () => [ana],
  };
  const provider: ITaskProvider & {
    userRegistry: typeof userRegistry;
    clearAssignee: (task: Task) => Promise<boolean>;
  } = {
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
    clearAssignee: async (t) => {
      const tinha = porId.get(String(t.id))?.assignee !== undefined;
      porId.set(String(t.id), { ...t, assignee: undefined });
      return tinha;
    },
  };
  return { servidor: new TaskMCPServer({ taskManager: new TaskManager(provider), onAssigneeChange }), porId };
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

  it('com assignee null, tira o responsavel', async () => {
    const { servidor, porId } = montar();
    await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: 'anasouza' } });

    const r = await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: null } });

    expect(r.isError).toBeFalsy();
    expect(porId.get('001')?.assignee).toBeUndefined();
    expect(JSON.parse(texto(r)).task.assignee).toBeNull();
  });

  it('recusa "unassigned" como pessoa, apontando o assignee null', async () => {
    const { servidor } = montar();

    const r = await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: 'unassigned' } });

    expect(r.isError).toBe(true);
    expect(texto(r)).toContain('assignee null');
    expect(texto(r)).not.toContain('taskin user add');
  });

  it('declara no esquema que assignee aceita null', async () => {
    const { servidor } = montar();
    const ferramenta = (await servidor.listTools()).tools.find((t) => t.name === 'assign_task');

    expect(ferramenta?.inputSchema.properties?.assignee).toMatchObject({ type: ['string', 'null'] });
  });

  /*
   * A mesma operacao da CLI: quem liga o servidor recebe a troca gravada para
   * commitar e publicar como o `taskin assign` — e so quando algo foi gravado.
   */
  describe('gancho onAssigneeChange', () => {
    it('recebe a troca e a retirada que foram gravadas, com o id canonico', async () => {
      const gancho = vi.fn();
      const { servidor } = montar(gancho);

      const troca = await servidor.callTool({
        name: 'assign_task',
        arguments: { taskId: '001', assignee: 'ana-souza' },
      });
      await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: null } });

      expect(JSON.parse(texto(troca)).changed).toBe(true);
      expect(gancho.mock.calls).toEqual([
        [{ taskId: parseTaskId('001'), assignee: 'anasouza' }],
        [{ taskId: parseTaskId('001'), assignee: null }],
      ]);
    });

    it('nao e chamado quando nada mudou, e a resposta diz changed false', async () => {
      const gancho = vi.fn();
      const { servidor } = montar(gancho);
      await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: 'anasouza' } });
      gancho.mockClear();

      const repetida = await servidor.callTool({
        name: 'assign_task',
        arguments: { taskId: '001', assignee: 'Ana Souza' },
      });

      expect(JSON.parse(texto(repetida)).changed).toBe(false);
      expect(gancho).not.toHaveBeenCalled();
    });

    it('nao e chamado quando a troca e recusada', async () => {
      const gancho = vi.fn();
      const { servidor } = montar(gancho);

      await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: 'Fulano' } });

      expect(gancho).not.toHaveBeenCalled();
    });

    it('a ferramenta responde sucesso mesmo que o gancho falhe: a troca ja foi gravada', async () => {
      const { servidor, porId } = montar(() => {
        throw new Error('git exploded');
      });

      const r = await servidor.callTool({ name: 'assign_task', arguments: { taskId: '001', assignee: 'anasouza' } });

      expect(r.isError).toBeFalsy();
      expect(porId.get('001')?.assignee?.id).toBe('anasouza');
    });
  });
});
