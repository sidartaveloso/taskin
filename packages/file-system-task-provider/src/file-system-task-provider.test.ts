import type { TaskFile } from '@opentask/taskin-task-manager';
import type { TaskId } from '@opentask/taskin-types';
import { promises as fs } from 'fs';
import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileSystemTaskProvider } from './file-system-task-provider';
import type { UserRegistry } from './user-registry';

vi.mock('fs', () => ({
  promises: {
    readFile: vi.fn(),
    readdir: vi.fn(),
    access: vi.fn(),
    writeFile: vi.fn(),
    mkdir: vi.fn(),
  },
}));

const mockUserRegistryInstance = {
  load: vi.fn().mockResolvedValue(undefined),
  resolveUser: vi.fn().mockReturnValue(undefined),
  createTemporaryUser: vi.fn((name: string) => ({
    id: name.toLowerCase().replace(/\s+/g, '-'),
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`,
  })),
};

vi.mock('./user-registry', () => ({
  UserRegistry: vi.fn().mockImplementation(() => mockUserRegistryInstance),
  NullLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('FileSystemTaskProvider', () => {
  let provider: FileSystemTaskProvider;
  const TASKS_DIR = '/fake/tasks';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    provider = new FileSystemTaskProvider(TASKS_DIR, mockUserRegistryInstance as unknown as UserRegistry);
  });

  describe('findTask', () => {
    it('should find and parse a task file', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-001-do-stuff.md']);
      (fs.readFile as Mock).mockResolvedValue('# Task 001 - Do Stuff');

      const task = await provider.findTask('001');

      expect(task).toBeDefined();
      expect(task?.id).toBe('001');
      expect(task?.title).toBe('Do Stuff');
      expect(fs.readdir).toHaveBeenCalledWith(TASKS_DIR);
      expect(fs.readFile).toHaveBeenCalledWith('/fake/tasks/task-001-do-stuff.md', 'utf-8');
    });

    it('should return undefined if task file is not found', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-002-other-stuff.md']);
      const task = await provider.findTask('001');
      expect(task).toBeUndefined();
    });

    it('should extract the full title even when it contains the word "task"', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-031-revisar-se-task-manager-deveria.md']);
      (fs.readFile as Mock).mockResolvedValue(
        '# Task 031 — revisar se task-manager deveria lidar com taskfile ou task',
      );

      const task = await provider.findTask('031');

      expect(task?.title).toBe('revisar se task-manager deveria lidar com taskfile ou task');
    });

    it('should find a task file named without a title slug (task-004.md)', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-004.md']);
      (fs.readFile as Mock).mockResolvedValue(
        '# Task 004 — Sem titulo\n\nStatus: pending\nType: feat\nAssignee: A definir',
      );

      const task = await provider.findTask('004');

      expect(task).toBeDefined();
      expect(task?.id).toBe('004');
      expect(task?.filePath).toBe('/fake/tasks/task-004.md');
      expect(fs.readFile).toHaveBeenCalledWith('/fake/tasks/task-004.md', 'utf-8');
    });
  });

  describe('updateTask', () => {
    it('should update the Status inline metadata', async () => {
      const originalContent = `# Task 001 — Test Task
Status: pending
Type: feat
Assignee: Test User

## Description
Test description`;

      const expectedContent = `# Task 001 — Test Task
Status: in-progress
Type: feat
Assignee: Test User

## Description
Test description`;

      (fs.readFile as Mock).mockResolvedValue(originalContent);

      const mockTask: TaskFile = {
        content: 'not used in updateTask',
        createdAt: new Date().toISOString(),
        filePath: '/fake/tasks/task-001.md',
        id: '001' satisfies string as TaskId,
        status: 'in-progress',
        title: 'Test Task',
        type: 'feat',
      };

      await provider.updateTask(mockTask);

      expect(fs.readFile).toHaveBeenCalledWith(mockTask.filePath, 'utf-8');
      expect(fs.writeFile).toHaveBeenCalledWith(mockTask.filePath, expectedContent, 'utf-8');
    });
  });
  describe('createTask', () => {
    it('should create a task file using en-US i18n', async () => {
      const title = 'Test Title';
      const fileName = 'task-001-test-title.md';
      const filePath = `${TASKS_DIR}/${fileName}`;

      // First readdir (getAllTasks) -> no files, second readdir (findTask) -> newly created file
      (fs.readdir as Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([fileName]);
      (fs.access as Mock).mockRejectedValue(new Error('not found'));
      (fs.writeFile as Mock).mockResolvedValue(undefined);

      // After creation, findTask will read the file
      const createdContent = `# 🧩 Task 001 — ${title}\nStatus: pending`;
      (fs.readFile as Mock).mockResolvedValue(createdContent);

      (mockUserRegistryInstance.resolveUser as Mock).mockReturnValue(undefined);
      (mockUserRegistryInstance.createTemporaryUser as Mock).mockImplementation((name: string) => ({
        id: 'temp',
        name,
        email: `${name}@example.com`,
      }));

      const result = await provider.createTask({ title, type: 'feat' });

      expect(result.task.id).toBe('001');
      expect(result.filePath).toBe(filePath);
      expect(fs.writeFile).toHaveBeenCalledWith(expect.stringContaining(fileName), expect.any(String), 'utf-8');
      // Ensure the generated content uses English inline metadata
      const written = (fs.writeFile as Mock).mock.calls[0][1] as string;
      expect(written).toContain('Status:');
      expect(written).toContain('Type:');
      expect(written).toContain('Assignee:');
    });

    it('should create a task file using pt-BR i18n', async () => {
      const title = 'Título Teste';
      const titleSlug = 'titulo-teste'; // slugified version
      const fileName = `task-001-${titleSlug}.md`;
      const filePath = `${TASKS_DIR}/${fileName}`;

      const providerPT = new FileSystemTaskProvider(
        TASKS_DIR,
        mockUserRegistryInstance as unknown as UserRegistry,
        'pt-BR',
      );

      (fs.readdir as Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([fileName]);
      (fs.access as Mock).mockRejectedValue(new Error('not found'));
      (fs.writeFile as Mock).mockResolvedValue(undefined);

      const createdContent = `# 🧩 Task 001 — ${title}\nStatus: pending`;
      (fs.readFile as Mock).mockResolvedValue(createdContent);

      (mockUserRegistryInstance.resolveUser as Mock).mockReturnValue(undefined);
      (mockUserRegistryInstance.createTemporaryUser as Mock).mockImplementation((name: string) => ({
        id: 'temp',
        name,
        email: `${name}@example.com`,
      }));

      const result = await providerPT.createTask({ title, type: 'feat' });

      expect(result.task.id).toBe('001');
      expect(result.filePath).toBe(filePath);
      expect(fs.writeFile).toHaveBeenCalledWith(expect.stringContaining(fileName), expect.any(String), 'utf-8');
      const written = (fs.writeFile as Mock).mock.calls[0][1] as string;
      // Inline metadata keys use the locale-specific names
      expect(written).toContain('Status:');
      expect(written).toContain('Tipo:');
      expect(written).toContain('Responsável:');
      // Section headers are also in Portuguese
      expect(written).toContain('## Descrição');
      expect(written).toContain('## Tarefas');
      expect(written).toContain('## Notas');
    });

    it('should normalize accented characters in file name', async () => {
      const title = 'Exclusão de propagação';
      const expectedSlug = 'exclusao-de-propagacao';
      const fileName = `task-001-${expectedSlug}.md`;
      const filePath = `${TASKS_DIR}/${fileName}`;

      (fs.readdir as Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([fileName]);
      (fs.access as Mock).mockRejectedValue(new Error('not found'));
      (fs.writeFile as Mock).mockResolvedValue(undefined);

      const createdContent = `# 🧩 Task 001 — ${title}\nStatus: pending`;
      (fs.readFile as Mock).mockResolvedValue(createdContent);

      (mockUserRegistryInstance.resolveUser as Mock).mockReturnValue(undefined);
      (mockUserRegistryInstance.createTemporaryUser as Mock).mockImplementation((name: string) => ({
        id: 'temp',
        name,
        email: `${name}@example.com`,
      }));

      const result = await provider.createTask({ title, type: 'feat' });

      expect(result.task.id).toBe('001');
      expect(result.filePath).toBe(filePath);
      expect(result.filePath).toContain(expectedSlug);
      expect(result.filePath).not.toContain('ã');
      expect(result.filePath).not.toContain('ç');

      // Verify the file was written with normalized name
      expect(fs.writeFile).toHaveBeenCalledWith(expect.stringContaining(expectedSlug), expect.any(String), 'utf-8');
    });

    it('should normalize various accented characters from different languages', async () => {
      const testCases = [
        {
          title: 'Configuração Avançada',
          expectedSlug: 'configuracao-avancada',
        },
        { title: 'Ação de Integração', expectedSlug: 'acao-de-integracao' },
        { title: 'São Paulo café', expectedSlug: 'sao-paulo-cafe' },
        { title: 'naïve Zürich', expectedSlug: 'naive-zurich' },
      ];

      for (const [index, testCase] of testCases.entries()) {
        const taskId = String(index + 1).padStart(3, '0');
        const fileName = `task-${taskId}-${testCase.expectedSlug}.md`;

        (fs.readdir as Mock).mockResolvedValueOnce(
          index === 0 ? [] : testCases.slice(0, index).map((_, i) => `task-${String(i + 1).padStart(3, '0')}-test.md`),
        );
        (fs.readdir as Mock).mockResolvedValueOnce([fileName]);
        (fs.access as Mock).mockRejectedValue(new Error('not found'));
        (fs.writeFile as Mock).mockResolvedValue(undefined);
        (fs.readFile as Mock).mockResolvedValue(`# Task ${taskId}\nStatus: pending`);

        const result = await provider.createTask({
          title: testCase.title,
          type: 'feat',
        });

        expect(result.filePath).toContain(testCase.expectedSlug);
        expect(result.filePath).not.toMatch(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/i);
      }
    });
  });

  describe('sensitivity field', () => {
    it('reads Sensitivity in English and Sensibilidade in Portuguese', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-001-test.md']);
      (fs.readFile as Mock).mockResolvedValue('# Task 001 — T\nStatus: pending\nType: feat\nSensitivity: sensitive\n');
      expect((await provider.findTask('001'))?.sensitivity).toBe('sensitive');

      (fs.readFile as Mock).mockResolvedValue(
        '# Task 001 — T\n\n- Status: pending\n- Tipo: feat\n- Sensibilidade: internal\n\n## Descrição\nx',
      );
      expect((await provider.findTask('001'))?.sensitivity).toBe('internal');
    });

    it('leaves it undefined when absent, so the repository default applies', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-001-test.md']);
      (fs.readFile as Mock).mockResolvedValue('# Task 001 — T\nStatus: pending\nType: feat\n');
      expect((await provider.findTask('001'))?.sensitivity).toBeUndefined();
    });

    it('reads a value it does not understand as sensitive, never as something more open', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-001-test.md']);
      (fs.readFile as Mock).mockResolvedValue('# Task 001 — T\nStatus: pending\nType: feat\nSensitivity: sensitiv\n');
      expect((await provider.findTask('001'))?.sensitivity).toBe('sensitive');
    });

    it('writes it without touching the rest, and keeps it when absent from the update', async () => {
      const original = '# Task 001 — T\nStatus: pending\nType: feat\nSensitivity: internal\n\n## Description\nbody';
      (fs.readFile as Mock).mockResolvedValue(original);
      const task: TaskFile = {
        content: '',
        createdAt: new Date().toISOString(),
        filePath: '/fake/tasks/task-001.md',
        id: '001' satisfies string as TaskId,
        status: 'pending',
        title: 'T',
        type: 'feat',
        updatedAt: new Date().toISOString(),
      };
      await provider.updateTask(task);
      expect((fs.writeFile as Mock).mock.calls[0]?.[1]).toContain('Sensitivity: internal');
      (fs.writeFile as Mock).mockClear();
      await provider.updateTask({ ...task, sensitivity: 'sensitive' });
      expect((fs.writeFile as Mock).mock.calls[0]?.[1]).toMatch(/^Sensitivity: sensitive$/m);
      expect((fs.writeFile as Mock).mock.calls[0]?.[1]).toContain('## Description\nbody');
    });
  });

  describe('requires field', () => {
    it('reads Requires in English and Requer in Portuguese', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-001-test.md']);
      (fs.readFile as Mock).mockResolvedValue(
        '# Task 001 — T\nStatus: pending\nType: feat\nRequires: docker, review:design\n',
      );
      expect((await provider.findTask('001'))?.requires).toEqual(['docker', 'review:design']);

      (fs.readFile as Mock).mockResolvedValue(
        '# Task 001 — T\n\n- Status: pending\n- Tipo: feat\n- Requer: gpu\n\n## Descrição\nx',
      );
      expect((await provider.findTask('001'))?.requires).toEqual(['gpu']);
    });

    it('leaves requires undefined when the field is absent', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-001-test.md']);
      (fs.readFile as Mock).mockResolvedValue('# Task 001 — T\nStatus: pending\nType: feat\n');
      expect((await provider.findTask('001'))?.requires).toBeUndefined();
    });

    it('writes requires without touching the rest, and keeps it when absent from the update', async () => {
      const original = '# Task 001 — T\nStatus: pending\nType: feat\n\n## Description\nbody';
      (fs.readFile as Mock).mockResolvedValue(original);
      const task: TaskFile = {
        content: '',
        createdAt: new Date().toISOString(),
        filePath: '/fake/tasks/task-001.md',
        id: '001' satisfies string as TaskId,
        status: 'pending',
        title: 'T',
        type: 'feat',
        requires: ['docker', 'jdk21'],
      };
      await provider.updateTask(task);
      const written = (fs.writeFile as Mock).mock.calls[0][1] as string;
      expect(written).toMatch(/^Requires: docker, jdk21$/m);
      expect(written).toContain('## Description\nbody');

      (fs.writeFile as Mock).mockClear();
      (fs.readFile as Mock).mockResolvedValue(written);
      await provider.updateTask({ ...task, requires: undefined });
      expect((fs.writeFile as Mock).mock.calls[0][1]).toMatch(/^Requires: docker, jdk21$/m);
    });
  });

  describe('prioritization fields (Priority/Group/GroupName/Difficulty)', () => {
    it('should read Priority/Group/GroupName/Difficulty from an existing file', async () => {
      const content = `# Task 001 — Prioritized Task
Status: pending
Type: feat
Priority: 20\\
Group: g-abc123\\
GroupName: Backend\\
Difficulty: 3\\

## Description
Test description`;

      (fs.readdir as Mock).mockResolvedValue(['task-001-prioritized.md']);
      (fs.readFile as Mock).mockResolvedValue(content);

      const task = await provider.findTask('001');

      expect(task?.order).toBe(20);
      expect(task?.groupId).toBe('g-abc123');
      expect(task?.groupName).toBe('Backend');
      expect(task?.difficulty).toBe(3);
    });

    it('should leave prioritization fields undefined when absent', async () => {
      const content = `# Task 001 — Plain Task
Status: pending
Type: feat

## Description
Test description`;

      (fs.readdir as Mock).mockResolvedValue(['task-001-plain.md']);
      (fs.readFile as Mock).mockResolvedValue(content);

      const task = await provider.findTask('001');

      expect(task?.order).toBeUndefined();
      expect(task?.groupId).toBeUndefined();
      expect(task?.groupName).toBeUndefined();
      expect(task?.difficulty).toBeUndefined();
    });

    it('should write Priority/Group/Difficulty inline metadata (round-trip)', async () => {
      const originalContent = `# Task 001 — Test Task
Status: pending
Type: feat

## Description
Test description`;

      (fs.readFile as Mock).mockResolvedValue(originalContent);

      const mockTask: TaskFile = {
        content: 'not used in updateTask',
        createdAt: new Date().toISOString(),
        filePath: '/fake/tasks/task-001.md',
        id: '001' satisfies string as TaskId,
        status: 'pending',
        title: 'Test Task',
        type: 'feat',
        order: 30,
        groupId: 'g-xyz789',
        difficulty: 4,
      };

      await provider.updateTask(mockTask);

      const written = (fs.writeFile as Mock).mock.calls[0][1] as string;
      expect(written).toMatch(/^Priority: 30$/m);
      expect(written).toMatch(/^Group: g-xyz789$/m);
      // O nome do grupo nao mora mais na tarefa (task-079): vive no registro.
      expect(written).not.toMatch(/^GroupName:/m);
      expect(written).toMatch(/^Difficulty: 4$/m);

      // Round-trip: reading the written content back should yield the same fields
      (fs.readdir as Mock).mockResolvedValue(['task-001-test.md']);
      (fs.readFile as Mock).mockResolvedValue(written);
      const reread = await provider.findTask('001');
      expect(reread?.order).toBe(30);
      expect(reread?.groupId).toBe('g-xyz789');
      expect(reread?.difficulty).toBe(4);
    });

    it('should remove a prioritization field when it becomes undefined (ungroup)', async () => {
      const originalContent = `# Task 001 — Grouped Task
Status: pending
Type: feat
Priority: 10
Group: g-abc123
GroupName: Backend
Difficulty: 2

## Description
Test description`;

      (fs.readFile as Mock).mockResolvedValue(originalContent);

      const mockTask: TaskFile = {
        content: 'not used in updateTask',
        createdAt: new Date().toISOString(),
        filePath: '/fake/tasks/task-001.md',
        id: '001' satisfies string as TaskId,
        status: 'pending',
        title: 'Grouped Task',
        type: 'feat',
        order: 10,
        difficulty: 2,
        // groupId/groupName intentionally omitted (task left the group)
      };

      await provider.updateTask(mockTask);

      const written = (fs.writeFile as Mock).mock.calls[0][1] as string;
      expect(written).toMatch(/^Priority: 10$/m);
      expect(written).toMatch(/^Difficulty: 2$/m);
      expect(written).not.toMatch(/^Group:/m);
      expect(written).not.toMatch(/^GroupName:/m);
    });
  });

  describe('getAllTasks', () => {
    it('should return empty array when no task files exist', async () => {
      (fs.readdir as Mock).mockResolvedValue([]);

      const tasks = await provider.getAllTasks();

      expect(tasks).toEqual([]);
      expect(fs.readdir).toHaveBeenCalledWith(TASKS_DIR);
    });

    it('should parse all task files with correct metadata', async () => {
      const taskFiles = ['task-001-first-task.md', 'task-002-second-task.md'];

      const task1Content = `# Task 001 — First Task
Status: in-progress
Type: feat
Assignee: John Doe

## Description
First task description`;

      const task2Content = `# Task 002 — Second Task
Status: done
Type: fix
Assignee: Jane Smith

## Description
Second task description`;

      (fs.readdir as Mock).mockResolvedValue(taskFiles);
      (fs.readFile as Mock).mockResolvedValueOnce(task1Content).mockResolvedValueOnce(task2Content);

      (mockUserRegistryInstance.resolveUser as Mock).mockReturnValue(undefined);
      (mockUserRegistryInstance.createTemporaryUser as Mock).mockImplementation((name: string) => ({
        id: name.toLowerCase().replace(/\s+/g, '-'),
        name,
        email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`,
      }));

      const tasks = await provider.getAllTasks();

      expect(tasks).toHaveLength(2);

      // Verify first task
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe('First Task');
      expect(tasks[0].status).toBe('in-progress');
      expect(tasks[0].type).toBe('feat');
      expect(tasks[0].assignee).toEqual({
        id: 'john-doe',
        name: 'John Doe',
        email: 'john.doe@example.com',
      });
      expect(tasks[0].filePath).toBe('/fake/tasks/task-001-first-task.md');
      expect(tasks[0].content).toBe(task1Content);

      // Verify second task
      expect(tasks[1].id).toBe('002');
      expect(tasks[1].title).toBe('Second Task');
      expect(tasks[1].status).toBe('done');
      expect(tasks[1].type).toBe('fix');
      expect(tasks[1].assignee).toEqual({
        id: 'jane-smith',
        name: 'Jane Smith',
        email: 'jane.smith@example.com',
      });
      expect(tasks[1].filePath).toBe('/fake/tasks/task-002-second-task.md');
      expect(tasks[1].content).toBe(task2Content);
    });

    it('should handle tasks without assignee', async () => {
      const taskContent = `# Task 001 — Task Without Assignee
Status: pending
Type: feat

## Description
Task without assignee`;

      (fs.readdir as Mock).mockResolvedValue(['task-001-no-assignee.md']);
      (fs.readFile as Mock).mockResolvedValue(taskContent);

      const tasks = await provider.getAllTasks();

      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe('Task Without Assignee');
      expect(tasks[0].status).toBe('pending');
      expect(tasks[0].type).toBe('feat');
      expect(tasks[0].assignee).toBeUndefined();
    });

    it('le o status legado todo como pending, para o Task nunca sair do TaskStatus', async () => {
      (fs.readdir as Mock).mockResolvedValue(['task-001-legado.md']);
      (fs.readFile as Mock).mockResolvedValue(`# Task 001 — Legado
Status: TODO

## Description
x`);

      const [tarefa] = await provider.getAllTasks();
      const encontrada = await provider.findTask('001');

      expect(tarefa?.status).toBe('pending');
      expect(encontrada?.status).toBe('pending');
    });

    it('should use default values for missing status and type', async () => {
      const taskContent = `# Task 001 — Minimal Task

## Description
Minimal task with no status or type`;

      (fs.readdir as Mock).mockResolvedValue(['task-001-minimal.md']);
      (fs.readFile as Mock).mockResolvedValue(taskContent);

      const tasks = await provider.getAllTasks();

      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].status).toBe('pending');
      expect(tasks[0].type).toBe('feat');
    });

    it('should extract the numeric id from a file without a title slug (task-004.md)', async () => {
      const taskContent = `# Task 004 — Sem titulo
Status: pending
Type: feat
Assignee: A definir

## Description
Descrição`;

      (fs.readdir as Mock).mockResolvedValue(['task-004.md']);
      (fs.readFile as Mock).mockResolvedValue(taskContent);

      const tasks = await provider.getAllTasks();

      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe('004');
      expect(tasks[0].filePath).toBe('/fake/tasks/task-004.md');
    });

    it('should parse pt-BR localized task files', async () => {
      const taskContentPT = `# Task 001 — Tarefa em Português
Status: em-progresso
Tipo: feat
Responsável: João Silva

## Descrição
Descrição da tarefa`;

      (fs.readdir as Mock).mockResolvedValue(['task-001-tarefa.md']);
      (fs.readFile as Mock).mockResolvedValue(taskContentPT);

      (mockUserRegistryInstance.resolveUser as Mock).mockReturnValue(undefined);
      (mockUserRegistryInstance.createTemporaryUser as Mock).mockImplementation((name: string) => ({
        id: name.toLowerCase().replace(/\s+/g, '-'),
        name,
        email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`,
      }));

      const tasks = await provider.getAllTasks();

      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe('Tarefa em Português');
      expect(tasks[0].status).toBe('em-progresso');
      expect(tasks[0].type).toBe('feat');
      expect(tasks[0].assignee).toEqual({
        id: 'joão-silva',
        name: 'João Silva',
        email: 'joão.silva@example.com',
      });
    });

    it('should resolve assignee from user registry when available', async () => {
      const taskContent = `# Task 001 — Task With Registered User
Status: in-progress
Type: feat
Assignee: registereduser

## Description
Task with registered user`;

      const registeredUser = {
        id: 'user-123',
        name: 'Registered User',
        email: 'registered@example.com',
      };

      (fs.readdir as Mock).mockResolvedValue(['task-001-registered.md']);
      (fs.readFile as Mock).mockResolvedValue(taskContent);
      (mockUserRegistryInstance.resolveUser as Mock).mockReturnValue(registeredUser);

      const tasks = await provider.getAllTasks();

      expect(tasks).toHaveLength(1);
      expect(tasks[0].assignee).toEqual(registeredUser);
      expect(mockUserRegistryInstance.resolveUser).toHaveBeenCalledWith('registereduser');
    });

    it('should filter out non-task files', async () => {
      const files = ['task-001-valid.md', 'README.md', 'notes.txt', 'task-002-another.md', '.gitignore'];

      const task1Content = `# Task 001 — Valid Task\nStatus: pending`;
      const task2Content = `# Task 002 — Another Task\nStatus: pending`;

      (fs.readdir as Mock).mockResolvedValue(files);
      (fs.readFile as Mock).mockResolvedValueOnce(task1Content).mockResolvedValueOnce(task2Content);

      const tasks = await provider.getAllTasks();

      expect(tasks).toHaveLength(2);
      expect(tasks[0].id).toBe('001');
      expect(tasks[1].id).toBe('002');
      expect(fs.readFile).toHaveBeenCalledTimes(2);
    });
  });

  describe('complete task lifecycle', () => {
    it('should handle full workflow: create -> list -> start -> pause -> resume -> finish', async () => {
      const title = 'Lifecycle Test Task';

      // Step 1: Create task (ID will be auto-generated as '001')
      (fs.access as Mock).mockRejectedValue(new Error('not found'));
      (fs.mkdir as Mock).mockResolvedValue(undefined);

      // Mock readdir for creation flow (getAllTasks check, then findTask)
      (fs.readdir as Mock)
        .mockResolvedValueOnce([]) // getAllTasks returns empty initially
        .mockResolvedValue(['task-001-lifecycle-test-task.md']); // findTask finds the created file

      // Reset user registry mocks
      (mockUserRegistryInstance.resolveUser as Mock).mockReturnValue(undefined);
      (mockUserRegistryInstance.createTemporaryUser as Mock).mockImplementation((name: string) => ({
        id: name.toLowerCase().replace(/\s+/g, '-'),
        name,
        email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`,
      }));

      // Use the ACTUAL content written by createTask (captured from writeFile mock)
      let currentFileContent = '';
      (fs.writeFile as Mock).mockImplementation(async (_path: string, content: string) => {
        currentFileContent = content;
      });
      (fs.readFile as Mock).mockImplementation(async () => currentFileContent);

      const result = await provider.createTask({
        title,
        type: 'feat',
        assignee: 'Test User',
        description: 'Test lifecycle',
      });

      const taskId = result.task.id;
      expect(taskId).toBe('001');
      expect(result.task.title).toBe(title);
      expect(result.task.status).toBe('pending');
      expect(fs.writeFile).toHaveBeenCalledTimes(1);

      // Step 2: List tasks - verify data consistency
      let tasks = await provider.getAllTasks();
      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe(title);
      expect(tasks[0].status).toBe('pending');
      expect(tasks[0].type).toBe('feat');
      expect(tasks[0].assignee?.name).toBe('Test User');

      // Step 3: Start task (pending -> in-progress)
      const taskToStart = await provider.findTask(taskId);
      await provider.updateTask({ ...taskToStart!, status: 'in-progress' });
      expect(fs.writeFile).toHaveBeenCalledTimes(2);

      // Step 4: List tasks - verify status changed but other data preserved
      tasks = await provider.getAllTasks();
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe(title);
      expect(tasks[0].status).toBe('in-progress');
      expect(tasks[0].type).toBe('feat');
      expect(tasks[0].assignee?.name).toBe('Test User');

      // Step 5: Pause task (in-progress -> blocked)
      const taskToPause = await provider.findTask(taskId);
      await provider.updateTask({ ...taskToPause!, status: 'blocked' });
      expect(fs.writeFile).toHaveBeenCalledTimes(3);

      // Step 6: List tasks - verify status changed but other data preserved
      tasks = await provider.getAllTasks();
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe(title);
      expect(tasks[0].status).toBe('blocked');
      expect(tasks[0].type).toBe('feat');
      expect(tasks[0].assignee?.name).toBe('Test User');

      // Step 7: Resume task (blocked -> in-progress)
      const taskToResume = await provider.findTask(taskId);
      await provider.updateTask({ ...taskToResume!, status: 'in-progress' });
      expect(fs.writeFile).toHaveBeenCalledTimes(4);

      // Step 8: List tasks - verify status changed but other data preserved
      tasks = await provider.getAllTasks();
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe(title);
      expect(tasks[0].status).toBe('in-progress');
      expect(tasks[0].type).toBe('feat');
      expect(tasks[0].assignee?.name).toBe('Test User');

      // Step 9: Finish task (in-progress -> done)
      const taskToFinish = await provider.findTask(taskId);
      await provider.updateTask({ ...taskToFinish!, status: 'done' });
      expect(fs.writeFile).toHaveBeenCalledTimes(5);

      // Step 10: Final verification - all original data preserved
      tasks = await provider.getAllTasks();
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe(title);
      expect(tasks[0].status).toBe('done');
      expect(tasks[0].type).toBe('feat');
      expect(tasks[0].assignee?.name).toBe('Test User');
    });

    it('should handle direct transitions: create -> start -> finish', async () => {
      const title = 'Quick Task';

      // Create task (ID will be auto-generated as '001')
      (fs.access as Mock).mockRejectedValue(new Error('not found'));
      (fs.mkdir as Mock).mockResolvedValue(undefined);
      (fs.readdir as Mock).mockResolvedValueOnce([]).mockResolvedValue(['task-001-quick-task.md']);

      // Capture the actual written content
      let currentFileContent = '';
      (fs.writeFile as Mock).mockImplementation(async (_path: string, content: string) => {
        currentFileContent = content;
      });
      (fs.readFile as Mock).mockImplementation(async () => currentFileContent);

      const result = await provider.createTask({
        title,
        type: 'fix',
        assignee: 'Dev',
        description: 'Quick fix',
      });

      const taskId = result.task.id;
      expect(result.task.status).toBe('pending');
      expect(result.task.title).toBe(title);
      expect(result.task.type).toBe('fix');
      expect(result.task.assignee?.name).toBe('Dev');

      // Start immediately
      const taskToStart = await provider.findTask(taskId);
      await provider.updateTask({ ...taskToStart!, status: 'in-progress' });

      let tasks = await provider.getAllTasks();
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe(title);
      expect(tasks[0].status).toBe('in-progress');
      expect(tasks[0].type).toBe('fix');
      expect(tasks[0].assignee?.name).toBe('Dev');

      // Finish directly
      const taskToFinish = await provider.findTask(taskId);
      await provider.updateTask({ ...taskToFinish!, status: 'done' });

      tasks = await provider.getAllTasks();
      expect(tasks[0].id).toBe('001');
      expect(tasks[0].title).toBe(title);
      expect(tasks[0].status).toBe('done');
      expect(tasks[0].type).toBe('fix');
      expect(tasks[0].assignee?.name).toBe('Dev');

      // Verify only 3 writes: create, start, finish
      expect(fs.writeFile).toHaveBeenCalledTimes(3);
    });

    it('should generate markdown with inline metadata format', async () => {
      const title = 'Format Test';

      (fs.access as Mock).mockRejectedValue(new Error('not found'));
      (fs.mkdir as Mock).mockResolvedValue(undefined);
      (fs.readdir as Mock).mockResolvedValueOnce([]).mockResolvedValue(['task-001-format-test.md']);

      let writtenContent = '';
      (fs.writeFile as Mock).mockImplementation(async (_path: string, content: string) => {
        writtenContent = content;
      });
      (fs.readFile as Mock).mockImplementation(async () => writtenContent);

      await provider.createTask({
        title,
        type: 'feat',
        assignee: 'Test',
        description: 'Test description',
      });

      // Verify format: inline metadata (Key: value)
      expect(writtenContent).toMatch(/Status: pending/);
      expect(writtenContent).toMatch(/Type: feat/);
      expect(writtenContent).toMatch(/Assignee: Test/);
      expect(writtenContent).toMatch(/## Description/);
      expect(writtenContent).toMatch(/Test description/);

      // Verify format does NOT have section-based metadata
      expect(writtenContent).not.toMatch(/## Status\n/);
      expect(writtenContent).not.toMatch(/## Type\n/);
      expect(writtenContent).not.toMatch(/## Assignee\n/);
    });
  });

  describe('locale preservation', () => {
    it('should preserve Portuguese section headers when updating task status', async () => {
      const originalContent = `# 🧩 Task 001 — Tarefa em Português
Status: pending
Tipo: feat
Responsável: João Silva

## Descrição
Descrição da tarefa em português

## Tarefas
- [ ] Tarefa 1
- [ ] Tarefa 2

## Notas
Notas em português`;

      const expectedContent = `# 🧩 Task 001 — Tarefa em Português
Status: in-progress
Tipo: feat
Responsável: João Silva

## Descrição
Descrição da tarefa em português

## Tarefas
- [ ] Tarefa 1
- [ ] Tarefa 2

## Notas
Notas em português`;

      (fs.readFile as Mock).mockResolvedValue(originalContent);

      const mockTask: TaskFile = {
        content: originalContent,
        createdAt: new Date().toISOString(),
        filePath: '/fake/tasks/task-001-tarefa.md',
        id: '001' satisfies string as TaskId,
        status: 'in-progress',
        title: 'Tarefa em Português',
        type: 'feat',
      };

      await provider.updateTask(mockTask);

      expect(fs.writeFile).toHaveBeenCalledWith(mockTask.filePath, expectedContent, 'utf-8');
    });

    it('should preserve English section headers when updating task status', async () => {
      const originalContent = `# 🧩 Task 002 — English Task
Status: pending
Type: fix
Assignee: John Doe

## Description
Task description in English

## Tasks
- [ ] Task 1
- [ ] Task 2

## Notes
Notes in English`;

      const expectedContent = `# 🧩 Task 002 — English Task
Status: done
Type: fix
Assignee: John Doe

## Description
Task description in English

## Tasks
- [ ] Task 1
- [ ] Task 2

## Notes
Notes in English`;

      (fs.readFile as Mock).mockResolvedValue(originalContent);

      const mockTask: TaskFile = {
        content: originalContent,
        createdAt: new Date().toISOString(),
        filePath: '/fake/tasks/task-002-english.md',
        id: '002' satisfies string as TaskId,
        status: 'done',
        title: 'English Task',
        type: 'fix',
      };

      await provider.updateTask(mockTask);

      expect(fs.writeFile).toHaveBeenCalledWith(mockTask.filePath, expectedContent, 'utf-8');
    });

    it('should detect locale from existing tasks when creating new task', async () => {
      const existingTaskPT = `# 🧩 Task 001 — Tarefa Existente
Status: done
Type: feat
Assignee: João

## Descrição
Tarefa em português`;

      // Create provider with pt-BR locale (should use this for new tasks)
      const providerPT = new FileSystemTaskProvider(
        TASKS_DIR,
        mockUserRegistryInstance as unknown as UserRegistry,
        'pt-BR',
      );

      let capturedContent = '';
      let capturedPath = '';

      // Mock writeFile to capture content and path
      (fs.writeFile as Mock).mockImplementation(async (path: string, content: string) => {
        capturedContent = content;
        capturedPath = path;
      });

      // Mock readdir to return both existing and newly created task
      (fs.readdir as Mock).mockImplementation(async () => {
        if (capturedPath) {
          return ['task-001-tarefa-existente.md', capturedPath.split('/').pop()];
        }
        return ['task-001-tarefa-existente.md'];
      });

      // Mock readFile to return appropriate content based on filename
      (fs.readFile as Mock).mockImplementation(async (path: string): Promise<string> => {
        if (path === capturedPath) {
          return capturedContent;
        }
        if (path.includes('task-001')) {
          return existingTaskPT;
        }
        throw new Error('File not found');
      });

      (fs.access as Mock).mockRejectedValue(new Error('not found'));

      await providerPT.createTask({
        title: 'Nova Tarefa',
        type: 'feat',
        assignee: 'Maria',
        description: 'Nova descrição',
      });

      // Verify new task uses Portuguese section headers and metadata keys
      expect(capturedContent).toContain('## Descrição');
      expect(capturedContent).toContain('## Tarefas');
      expect(capturedContent).toContain('## Notas');
      // Inline metadata keys should also be in Portuguese
      expect(capturedContent).toMatch(/^- Status: pending/m);
      expect(capturedContent).toMatch(/^- Tipo: feat/m);
      expect(capturedContent).toMatch(/^- Responsável: Maria/m);
    });

    it('should inherit locale from existing tasks even with English provider', async () => {
      // Existing task in Portuguese
      const existingTaskPT = `# 🧩 Task 001 — Primeira Tarefa
Status: done
Tipo: feat
Responsável: João

## Descrição
Primeira tarefa em português`;

      // Create provider with en-US locale
      const providerEN = new FileSystemTaskProvider(
        TASKS_DIR,
        mockUserRegistryInstance as unknown as UserRegistry,
        'en-US',
      );

      let capturedContent = '';
      let capturedPath = '';

      (fs.writeFile as Mock).mockImplementation(async (path: string, content: string) => {
        capturedContent = content;
        capturedPath = path;
      });

      (fs.readdir as Mock).mockImplementation(async () => {
        if (capturedPath) {
          return ['task-001-primeira-tarefa.md', capturedPath.split('/').pop()];
        }
        return ['task-001-primeira-tarefa.md'];
      });

      (fs.readFile as Mock).mockImplementation(async (path: string): Promise<string> => {
        if (path === capturedPath) {
          return capturedContent;
        }
        if (path.includes('task-001')) {
          return existingTaskPT;
        }
        throw new Error('File not found');
      });

      (fs.access as Mock).mockRejectedValue(new Error('not found'));

      await providerEN.createTask({
        title: 'Segunda Tarefa',
        type: 'fix',
        assignee: 'Maria',
        description: 'Segunda descrição',
      });

      // Should use Portuguese from existing task, not English from provider
      expect(capturedContent).toContain('## Descrição');
      expect(capturedContent).toContain('## Tarefas');
      expect(capturedContent).toContain('## Notas');
      expect(capturedContent).toMatch(/^- Status: pending/m);
      expect(capturedContent).toMatch(/^- Tipo: fix/m);
      expect(capturedContent).toMatch(/^- Responsável: Maria/m);

      // Should NOT contain English headers
      expect(capturedContent).not.toContain('## Description');
      expect(capturedContent).not.toContain('## Tasks');
      expect(capturedContent).not.toContain('Type:');
      expect(capturedContent).not.toContain('Assignee:');
    });

    it('should use English headers by default when no locale specified', async () => {
      let capturedContent = '';
      let capturedPath = '';

      // Mock writeFile to capture content and path
      (fs.writeFile as Mock).mockImplementation(async (path: string, content: string) => {
        capturedContent = content;
        capturedPath = path;
      });

      // Mock readdir to return newly created task
      (fs.readdir as Mock).mockImplementation(async () => {
        if (capturedPath) {
          return [capturedPath.split('/').pop()];
        }
        return [];
      });

      // Mock readFile to return captured content
      (fs.readFile as Mock).mockImplementation(async (path: string): Promise<string> => {
        if (path === capturedPath) {
          return capturedContent;
        }
        throw new Error('File not found');
      });

      (fs.access as Mock).mockRejectedValue(new Error('not found'));

      await provider.createTask({
        title: 'New Task',
        type: 'feat',
        assignee: 'John',
        description: 'Task description',
      });

      // Verify new task uses English section headers
      expect(capturedContent).toContain('## Description');
      expect(capturedContent).toContain('## Tasks');
      expect(capturedContent).toContain('## Notes');
      // Inline metadata keys always in English
      expect(capturedContent).toMatch(/^- Status: pending/m);
      expect(capturedContent).toMatch(/^- Type: feat/m);
      expect(capturedContent).toMatch(/^- Assignee: John/m);
    });

    it('should not corrupt Portuguese content during multiple status changes', async () => {
      const taskContentPT = `# 🧩 Task 003 — Tarefa Complexa
Status: pending
Tipo: feat
Responsável: José

## Descrição
Esta é uma descrição com **markdown** e [links](https://example.com).

Múltiplos parágrafos são preservados.

## Tarefas
- [x] Tarefa concluída
- [ ] Tarefa pendente
- [ ] Outra tarefa

## Notas
Notas importantes:
- Item 1
- Item 2`;

      (fs.readFile as Mock).mockResolvedValue(taskContentPT);

      const mockTask: TaskFile = {
        content: taskContentPT,
        createdAt: new Date().toISOString(),
        filePath: '/fake/tasks/task-003-tarefa.md',
        id: '003' satisfies string as TaskId,
        status: 'in-progress',
        title: 'Tarefa Complexa',
        type: 'feat',
      };

      // First update: pending -> in-progress
      await provider.updateTask(mockTask);
      let writtenContent = (fs.writeFile as Mock).mock.calls[0][1];

      // Verify Portuguese sections are intact
      expect(writtenContent).toContain('## Descrição');
      expect(writtenContent).toContain('## Tarefas');
      expect(writtenContent).toContain('## Notas');
      expect(writtenContent).toContain('Esta é uma descrição com **markdown**');
      expect(writtenContent).toContain('- [x] Tarefa concluída');
      expect(writtenContent).toContain('Notas importantes:');

      // Second update: in-progress -> done
      (fs.readFile as Mock).mockResolvedValue(writtenContent);
      mockTask.status = 'done';
      await provider.updateTask(mockTask);
      writtenContent = (fs.writeFile as Mock).mock.calls[1][1];

      // Verify content still intact after second update
      expect(writtenContent).toContain('## Descrição');
      expect(writtenContent).toContain('Esta é uma descrição com **markdown**');
      expect(writtenContent).toMatch(/^Status: done/m);
    });
  });
});
