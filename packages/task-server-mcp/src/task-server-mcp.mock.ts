import type { CreateTaskOptions, CreateTaskResult, ITaskManager, LintResult } from '@opentask/taskin-task-manager';
import { type Group, type GroupId, parseTaskId, type Task, type TaskId } from '@opentask/taskin-types';
import type { MCPServerConfig } from './task-server-mcp.types.js';

/**
 * Mock TaskManager for MCP testing.
 *
 * The MCP server only ever exposes id/title/status/type, so the mock stores
 * plain `Task` — there is nothing file-shaped for it to model.
 */
export class MockMCPTaskManager implements ITaskManager {
  private tasks: Map<TaskId, Task> = new Map();

  constructor() {
    // Add some mock tasks
    this.tasks.set(parseTaskId('001'), {
      id: parseTaskId('001'),
      title: 'Implement user authentication',
      description: 'Add JWT-based authentication',
      status: 'pending',
      type: 'feat',
      createdAt: new Date().toISOString(),
    });

    this.tasks.set(parseTaskId('002'), {
      id: parseTaskId('002'),
      title: 'Fix login bug',
      description: 'Users cannot login with special characters',
      status: 'in-progress',
      type: 'fix',
      createdAt: new Date().toISOString(),
    });
  }

  async startTask(taskId: TaskId): Promise<Task> {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error(`Task ${taskId} not found`);
    }

    if (task.status === 'in-progress') {
      throw new Error(`Task ${taskId} is already in progress`);
    }

    if (task.status === 'done') {
      throw new Error(`Task ${taskId} is already done`);
    }

    task.status = 'in-progress';
    this.tasks.set(taskId, task);
    return task;
  }

  async pauseTask(taskId: TaskId): Promise<Task> {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error(`Task ${taskId} not found`);
    }

    if (task.status !== 'in-progress') {
      throw new Error(`Task must be in 'in-progress' status to be paused`);
    }

    task.status = 'paused';
    this.tasks.set(taskId, task);
    return task;
  }

  async finishTask(taskId: TaskId): Promise<Task> {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error(`Task ${taskId} not found`);
    }

    task.status = 'done';
    this.tasks.set(taskId, task);
    return task;
  }

  async reviewTask(taskId: TaskId): Promise<Task> {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error(`Task ${taskId} not found`);
    }

    if (task.status !== 'in-progress') {
      throw new Error(`Task must be in 'in-progress' status to be reviewed`);
    }

    task.status = 'in-review';
    this.tasks.set(taskId, task);
    return task;
  }

  async createTask(options: CreateTaskOptions): Promise<CreateTaskResult> {
    const taskId = parseTaskId(String(this.tasks.size + 1).padStart(3, '0'));
    const task: Task = {
      id: taskId,
      title: options.title,
      status: 'pending',
      type: options.type,
      createdAt: new Date().toISOString(),
    };
    this.tasks.set(taskId, task);
    return { task };
  }

  async lint(): Promise<LintResult> {
    return {
      valid: true,
      issues: [],
      errorCount: 0,
      warningCount: 0,
      infoCount: 0,
    };
  }

  /**
   * Every task this fake knows about.
   *
   * Era sincrono e so para teste; virou parte do `ITaskManager` quando o
   * servidor MCP passou a listar tarefas, entao acompanha a assinatura real.
   */
  async getAllTasks(): Promise<Task[]> {
    return Array.from(this.tasks.values());
  }

  async finishTaskComRelato(taskId: TaskId): Promise<{ task: Task; blockers: [] }> {
    return { task: await this.finishTask(taskId), blockers: [] };
  }

  async prioritizeAll(): Promise<{ total: number; withoutPriority: number; changed: number }> {
    return { total: this.tasks.size, withoutPriority: 0, changed: 0 };
  }

  async assignToGroup(taskId: TaskId, groupId: GroupId): Promise<Task> {
    return this.gravar(taskId, { groupId });
  }

  async removeFromGroup(taskId: TaskId): Promise<Task> {
    return this.gravar(taskId, { groupId: undefined });
  }

  async setPriority(taskId: TaskId, priority: number): Promise<Task> {
    return this.gravar(taskId, { order: priority });
  }

  async moveBefore(taskId: TaskId): Promise<{ task: Task; changed: number }> {
    return { task: this.gravar(taskId, {}), changed: 1 };
  }

  async moveAfter(taskId: TaskId): Promise<{ task: Task; changed: number }> {
    return { task: this.gravar(taskId, {}), changed: 1 };
  }

  async moveToTop(taskId: TaskId): Promise<{ task: Task; changed: number }> {
    return { task: this.gravar(taskId, {}), changed: 1 };
  }

  async moveToBottom(taskId: TaskId): Promise<{ task: Task; changed: number }> {
    return { task: this.gravar(taskId, {}), changed: 1 };
  }

  async moveGroupBefore(): Promise<{ members: Task[]; changed: number }> {
    return { members: [], changed: 0 };
  }

  async moveGroupAfter(): Promise<{ members: Task[]; changed: number }> {
    return { members: [], changed: 0 };
  }

  async moveGroupToTop(): Promise<{ members: Task[]; changed: number }> {
    return { members: [], changed: 0 };
  }

  async moveGroupToBottom(): Promise<{ members: Task[]; changed: number }> {
    return { members: [], changed: 0 };
  }

  async createGroup(name: string, options: { id?: GroupId; parentId?: GroupId } = {}): Promise<Group> {
    return { id: options.id ?? ('g-mock' as GroupId), name, ...(options.parentId && { parentId: options.parentId }) };
  }

  async nestGroup(groupId: GroupId, parentId: GroupId): Promise<Group> {
    return { id: groupId, name: String(groupId), parentId };
  }

  async unnestGroup(groupId: GroupId): Promise<Group> {
    return { id: groupId, name: String(groupId) };
  }

  async setDifficulty(taskId: TaskId, difficulty: number): Promise<Task> {
    return this.gravar(taskId, { difficulty });
  }

  async assignTask(taskId: TaskId, assignee: string | null): Promise<{ task: Task; changed: boolean }> {
    const task = this.gravar(taskId, {
      assignee: assignee === null ? undefined : { id: assignee, name: assignee, email: `${assignee}@example.com` },
    });
    return { task, changed: true };
  }

  private gravar(taskId: TaskId, campos: Partial<Task>): Task {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    const atualizada = { ...task, ...campos };
    this.tasks.set(taskId, atualizada);
    return atualizada;
  }

  /**
   * Get task by ID (for testing)
   */
  getTask(taskId: TaskId): Task | undefined {
    return this.tasks.get(taskId);
  }
}

/**
 * Create mock MCP server configuration
 */
export function createMockMCPServerConfig(overrides?: Partial<MCPServerConfig>): MCPServerConfig {
  return {
    taskManager: new MockMCPTaskManager(),
    name: 'test-mcp-server',
    version: '0.0.1',
    debug: true,
    ...overrides,
  };
}

/**
 * Mock tool call scenarios
 */
export const mockToolCalls = {
  startTask: (taskId: string) => ({
    name: 'start_task',
    arguments: { taskId },
  }),

  finishTask: (taskId: string) => ({
    name: 'finish_task',
    arguments: { taskId },
  }),
};

/**
 * Mock prompt scenarios
 */
export const mockPromptRequests = {
  startWorkflow: (taskId: string) => ({
    name: 'start-task-workflow',
    arguments: { taskId },
  }),

  finishWorkflow: (taskId: string) => ({
    name: 'finish-task-workflow',
    arguments: { taskId },
  }),

  taskSummary: (taskId: string) => ({
    name: 'task-summary',
    arguments: { taskId },
  }),
};
