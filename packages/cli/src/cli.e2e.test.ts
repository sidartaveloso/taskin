/**
 * End-to-end tests for Taskin CLI
 * Tests the complete workflow including file persistence
 */

import { exec, spawn } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { promisify } from 'util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const execAsync = promisify(exec);

const TEST_DIR = join(process.cwd(), 'test-temp-e2e');
const CLI_PATH = join(process.cwd(), 'dist/index.js');

/**
 * Roda o CLI respondendo a cada prompt quando ele aparece.
 *
 * O jeito anterior era um pipe com `sleep` entre as respostas, e ele dependia
 * de o CLI alcancar cada prompt dentro da janela do `sleep`. Quando o `stdin`
 * nao e um TTY e os dados ja estao no buffer, o readline entrega o pedaco
 * inteiro de uma vez: o prompt de confirmacao engolia as tres linhas, e o
 * seguinte (`Full name:`) abria vazio e morria com
 * `User force closed the prompt`.
 *
 * Na maquina local o CLI chegava ao primeiro prompt antes da segunda linha ser
 * escrita e passava; no runner do GitHub, frio, nao chegava — falhava toda
 * vez, e so la. Aumentar os `sleep` nao resolve, so move a aposta.
 *
 * Aqui cada resposta so e escrita quando o texto do prompt correspondente
 * aparece no stdout, e o `stdin` fica aberto ate o processo sair. Sem
 * temporizacao nenhuma.
 */
function runCliWithAnswers(
  args: readonly string[],
  answers: ReadonlyArray<{ prompt: RegExp; answer: string }>,
  options: { cwd: string; env?: NodeJS.ProcessEnv },
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('node', [CLI_PATH, ...args], {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let next = 0;

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      // Um `while`, e nao um `if`: dois prompts podem chegar no mesmo chunk.
      while (next < answers.length && answers[next]?.prompt.test(stdout)) {
        child.stdin.write(answers[next]?.answer ?? '');
        next++;
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on('error', reject);
    child.on('close', (code) => {
      child.stdin.end();
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(new Error(`CLI exited with ${code}\n--- stdout ---\n${stdout}\n--- stderr ---\n${stderr}`));
    });
  });
}

describe('Taskin CLI E2E Tests', { concurrent: false }, () => {
  beforeEach(async () => {
    // Create clean test directory
    if (existsSync(TEST_DIR)) {
      rmSync(TEST_DIR, { recursive: true, force: true });
    }
    mkdirSync(TEST_DIR, { recursive: true });

    // Initialize git repo sequentially
    await execAsync('git init', { cwd: TEST_DIR });
    await execAsync('git config user.email "test@test.com"', { cwd: TEST_DIR });
    await execAsync('git config user.name "Test User"', { cwd: TEST_DIR });
  }, 60000);

  afterEach(() => {
    // Cleanup
    if (existsSync(TEST_DIR)) {
      rmSync(TEST_DIR, { recursive: true, force: true });
    }
  }, 60000);

  describe('taskin init', { concurrent: false }, () => {
    it('should initialize taskin project structure', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });

      expect(stdout).toContain('initialized successfully');
      expect(existsSync(join(TEST_DIR, 'TASKS'))).toBe(true);
      expect(existsSync(join(TEST_DIR, '.taskin.json'))).toBe(true);
    }, 60000);

    it('should create a sample task file', async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });

      const tasksDir = join(TEST_DIR, 'TASKS');
      const files = await execAsync('ls', { cwd: tasksDir });

      expect(files.stdout).toContain('task-001');
    }, 60000);

    it('should detect existing TASKS directory and inform user', async () => {
      // Create TASKS directory manually before init
      const tasksDir = join(TEST_DIR, 'TASKS');
      mkdirSync(tasksDir, { recursive: true });

      const { stdout } = await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });

      expect(stdout).toContain('initialized successfully');
      expect(existsSync(join(TEST_DIR, '.taskin.json'))).toBe(true);
    }, 60000);

    it('should default the CI skip tag to the form every platform accepts', async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });

      const config = JSON.parse(readFileSync(join(TEST_DIR, '.taskin.json'), 'utf-8'));
      expect(config.automation.ciSkipTag).toBe('[skip ci]');
    }, 60000);

    it('should never write the hyphenated tag, which no platform recognizes', async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });

      expect(readFileSync(join(TEST_DIR, '.taskin.json'), 'utf-8')).not.toContain('[skip-ci]');
    }, 60000);

    it('should honour --ci-skip-tag', async () => {
      await execAsync(`node ${CLI_PATH} init --ci-skip-tag "[ci skip]"`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });

      const config = JSON.parse(readFileSync(join(TEST_DIR, '.taskin.json'), 'utf-8'));
      expect(config.automation.ciSkipTag).toBe('[ci skip]');
    }, 60000);

    it('should store an empty tag when --ci-skip-tag is none', async () => {
      await execAsync(`node ${CLI_PATH} init --ci-skip-tag none`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });

      const config = JSON.parse(readFileSync(join(TEST_DIR, '.taskin.json'), 'utf-8'));
      expect(config.automation.ciSkipTag).toBe('');
    }, 60000);

    it('should ask for the CI skip tag when running interactively', async () => {
      const { stdout } = await runCliWithAnswers(
        ['init', '-p', 'fs'],
        [
          { prompt: /Tag for Taskin commits:/, answer: '\n' },
          { prompt: /Create the first user now\?/, answer: 'n\n' },
        ],
        { cwd: TEST_DIR, env: { ...process.env, CI: 'false' } },
      );

      expect(stdout).toContain('Tag for Taskin commits:');

      const config = JSON.parse(readFileSync(join(TEST_DIR, '.taskin.json'), 'utf-8'));
      expect(config.automation.ciSkipTag).toBe('[skip ci]');
    }, 60000);

    it('should create and persist first user when prompted interactively', async () => {
      const { stdout } = await runCliWithAnswers(
        ['init', '-p', 'fs', '--ci-skip-tag', '[skip ci]'],
        [
          { prompt: /Create the first user now\?/, answer: 'y\n' },
          { prompt: /Full name:/, answer: 'Test User\n' },
          { prompt: /Email:/, answer: 'test@test.com\n' },
        ],
        { cwd: TEST_DIR, env: { ...process.env, CI: 'false' } },
      );

      expect(stdout).toContain('User "Test User" (test@test.com) created successfully');

      const usersPath = join(TEST_DIR, '.taskin', '.taskin-users.json');
      expect(existsSync(usersPath)).toBe(true);

      const data = JSON.parse(readFileSync(usersPath, 'utf-8'));
      expect(data.users['test-user']).toEqual({
        id: 'test-user',
        name: 'Test User',
        email: 'test@test.com',
      });
    }, 60000);
  });

  describe('the CI skip tag in the commands', { concurrent: false }, () => {
    const setCiSkipTag = (tag: string): void => {
      const configPath = join(TEST_DIR, '.taskin.json');
      const config = JSON.parse(readFileSync(configPath, 'utf-8'));
      config.automation = { ...config.automation, level: 'manual', ciSkipTag: tag };
      writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
    };

    beforeEach(async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });
    }, 60000);

    it('should suggest [skip ci] in the start dry run', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} start 001 --dry-run`, { cwd: TEST_DIR });

      expect(stdout).toContain('[skip ci]');
      expect(stdout).not.toContain('[skip-ci]');
    }, 60000);

    it('should suggest the configured tag in the start dry run', async () => {
      setCiSkipTag('[ci skip]');

      const { stdout } = await execAsync(`node ${CLI_PATH} start 001 --dry-run`, { cwd: TEST_DIR });

      expect(stdout).toContain('[ci skip]');
    }, 60000);

    it('should suggest no tag at all when the project configured none', async () => {
      setCiSkipTag('');

      const { stdout } = await execAsync(`node ${CLI_PATH} start 001 --dry-run`, { cwd: TEST_DIR });

      expect(stdout).toContain('update status to in-progress"');
    }, 60000);

    it('should suggest [skip ci] in the finish dry run', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} finish 001 --dry-run`, { cwd: TEST_DIR });

      expect(stdout).toContain('[skip ci]');
      expect(stdout).not.toContain('[skip-ci]');
    }, 60000);

    it('should mark the auto-committed status change with [skip ci]', async () => {
      await execAsync(`node ${CLI_PATH} start 001`, { cwd: TEST_DIR });

      const { stdout } = await execAsync('git log -1 --pretty=%s', { cwd: TEST_DIR });

      expect(stdout.trim()).toBe('docs(TASKS): task-001 - update status to in-progress [skip ci]');
    }, 60000);

    it('should mark the auto-committed status change with the configured tag', async () => {
      setCiSkipTag('[no ci]');
      const configPath = join(TEST_DIR, '.taskin.json');
      const config = JSON.parse(readFileSync(configPath, 'utf-8'));
      config.automation.level = 'assisted';
      writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');

      await execAsync(`node ${CLI_PATH} start 001`, { cwd: TEST_DIR });

      const { stdout } = await execAsync('git log -1 --pretty=%s', { cwd: TEST_DIR });

      expect(stdout.trim()).toBe('docs(TASKS): task-001 - update status to in-progress [no ci]');
    }, 60000);

    it('should write the auto-committed status change in the configured language', async () => {
      const configPath = join(TEST_DIR, '.taskin.json');
      const config = JSON.parse(readFileSync(configPath, 'utf-8'));
      config.automation.level = 'assisted';
      config.automation.commitLanguage = 'pt-BR';
      writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');

      await execAsync(`node ${CLI_PATH} start 001`, { cwd: TEST_DIR });

      const { stdout } = await execAsync('git log -1 --pretty=%s', { cwd: TEST_DIR });

      expect(stdout.trim()).toBe('docs(TASKS): task-001 - atualiza status para in-progress [skip ci]');
    }, 60000);
  });

  describe('taskin list', { concurrent: false }, () => {
    beforeEach(async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });
    }, 60000);

    it('should list all tasks', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} list`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('Task List');
      expect(stdout).toContain('001');
      expect(stdout).toContain('pending');
    }, 60000);

    it('should show task count summary', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} list`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toMatch(/Total: \d+ task/);
      expect(stdout).toMatch(/Pending: \d+/);
    }, 60000);
  });

  describe('taskin lint', { concurrent: false }, () => {
    beforeEach(async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });
    }, 60000);

    it('should validate valid task files', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} lint`, {
        cwd: TEST_DIR,
      });

      /*
       * Afirma a ausencia de erro, e nao a palavra "valid".
       *
       * A assercao antiga era `toContain('valid')`, que passava por acidente:
       * casava tanto com `All task files are valid!` quanto com a palavra
       * dentro de qualquer outra frase. O que importa aqui e o comando nao ter
       * encontrado erro — e `execAsync` ja garante isso, porque o lint sai com
       * codigo != 0 quando encontra.
       */
      expect(stdout).not.toContain('error(s)');
      expect(stdout).toMatch(/All task files are valid!|No errors/);
    }, 60000);

    it('should detect invalid task files', async () => {
      const invalidTaskPath = join(TEST_DIR, 'TASKS', 'task-002-invalid.md');
      writeFileSync(invalidTaskPath, '# Invalid Task\n\nNo metadata here');

      // O lint sai com codigo != 0 quando encontra erro. Antes a assercao vivia
      // dentro de um `catch`, entao o teste passava sem verificar nada se o
      // lint saisse com 0 — o oposto do que o nome dele promete.
      type LintOutcome = { stdout?: string; stderr?: string; code?: number };
      const result: LintOutcome = await execAsync(`node ${CLI_PATH} lint`, { cwd: TEST_DIR }).catch(
        (error: unknown) => error as LintOutcome,
      );

      expect(result.code ?? 0).not.toBe(0);
      expect(result.stdout || result.stderr).toMatch(/Found \d+ error/);
    }, 60000);
  });

  describe('taskin start', { concurrent: false }, () => {
    beforeEach(async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });
      await execAsync('git add -A && git commit -m "initial"', {
        cwd: TEST_DIR,
      });
    }, 60000);

    it('should start a task and update status in file', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} start 001`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('started successfully');

      // Check if status was actually updated in the file
      const taskFiles = await execAsync('ls TASKS/', { cwd: TEST_DIR });
      const taskFile = taskFiles.stdout.split('\n').find((f) => f.includes('001'));
      const taskPath = join(TEST_DIR, 'TASKS', taskFile!);
      const content = readFileSync(taskPath, 'utf-8');

      expect(content).toMatch(/(## Status|Status:)/);
      expect(content).toContain('in-progress');
      expect(content).not.toContain('pending');
    }, 60000);

    it('should reflect status change in list command', async () => {
      await execAsync(`node ${CLI_PATH} start 001`, { cwd: TEST_DIR });

      const { stdout } = await execAsync(`node ${CLI_PATH} list`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('in-progress');
      expect(stdout).toMatch(/In Progress: 1/);
      expect(stdout).toMatch(/Pending: 0/);
    }, 60000);

    it('should fail if task does not exist', async () => {
      try {
        await execAsync(`node ${CLI_PATH} start 999`, { cwd: TEST_DIR });
        expect.fail('Should have thrown an error');
      } catch (error: unknown) {
        const err = error as { code?: number };
        expect(err.code).toBe(1);
      }
    }, 60000);

    it('should auto-commit status change in autopilot mode', async () => {
      // Update .taskin.json to use autopilot mode
      const configPath = join(TEST_DIR, '.taskin.json');
      const config = JSON.parse(readFileSync(configPath, 'utf-8'));
      config.automation = { level: 'autopilot' };
      writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
      // The start opens the task branch, and that needs a clean working tree.
      await execAsync('git commit -am "autopilot"', { cwd: TEST_DIR });

      // Start task
      const { stdout } = await execAsync(`node ${CLI_PATH} start 001`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('Created branch');
      expect(stdout).toContain('started successfully');
      expect(stdout).toContain('Auto-committed status change');
      expect(stdout).not.toContain('Commit the status change'); // Should not show manual suggestion

      // Verify git commit was created
      const gitLog = await execAsync('git log --oneline -1', {
        cwd: TEST_DIR,
      });
      expect(gitLog.stdout).toContain('task-001');
      expect(gitLog.stdout).toContain('in-progress');
    }, 60000);
  });

  describe('taskin pause', { concurrent: false }, () => {
    beforeEach(async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });
      await execAsync('git add -A && git commit -m "initial"', {
        cwd: TEST_DIR,
      });
      await execAsync(`node ${CLI_PATH} start 001`, { cwd: TEST_DIR });
    }, 60000);

    it('should pause an in-progress task', async () => {
      // Make some changes
      writeFileSync(join(TEST_DIR, 'test.txt'), 'test content');
      await execAsync('git add test.txt', { cwd: TEST_DIR });

      const { stdout } = await execAsync(`node ${CLI_PATH} pause 001`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('paused');

      // Verify git commit was made
      const { stdout: logOutput } = await execAsync('git log --oneline', {
        cwd: TEST_DIR,
      });
      expect(logOutput).toContain('WIP');
    }, 60000);

    it('should fail if task is not in progress', async () => {
      // Finish the task first to make it not in-progress
      await execAsync(`node ${CLI_PATH} finish 001`, { cwd: TEST_DIR });

      try {
        await execAsync(`node ${CLI_PATH} pause 001`, { cwd: TEST_DIR });
        expect.fail('Should have thrown an error');
      } catch (error: unknown) {
        const err = error as { stderr?: string; stdout?: string };
        expect(err.stderr || err.stdout).toContain('not in progress');
      }
    }, 60000);
  });

  describe('taskin finish', { concurrent: false }, () => {
    beforeEach(async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });
      await execAsync('git add -A && git commit -m "initial"', {
        cwd: TEST_DIR,
      });
      await execAsync(`node ${CLI_PATH} start 001`, { cwd: TEST_DIR });
    }, 60000);

    it('should finish a task and update status in file', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} finish 001`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('completed');

      // Check if status was actually updated in the file
      const taskFiles = await execAsync('ls TASKS/', { cwd: TEST_DIR });
      const taskFile = taskFiles.stdout.split('\n').find((f) => f.includes('001'));
      const taskPath = join(TEST_DIR, 'TASKS', taskFile!);
      const content = readFileSync(taskPath, 'utf-8');

      expect(content).toMatch(/(## Status|Status:)/);
      expect(content).toContain('done');
      expect(content).not.toContain('in-progress');
      expect(content).not.toContain('pending');
    }, 60000);

    it('should reflect status change in list command', async () => {
      await execAsync(`node ${CLI_PATH} finish 001`, { cwd: TEST_DIR });

      // Sem criterio, a lista so traz as abertas; a concluida aparece com --all.
      const { stdout } = await execAsync(`node ${CLI_PATH} list --all`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('done');
      expect(stdout).toMatch(/Done: 1/);
      expect(stdout).toMatch(/In Progress: 0/);
    }, 60000);

    it('should provide commit message suggestion', async () => {
      const { stdout } = await execAsync(`node ${CLI_PATH} finish 001`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('git commit');
    }, 60000);
  });

  describe('workflow integration', { concurrent: false }, () => {
    beforeEach(async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });
      await execAsync('git add -A && git commit -m "initial"', {
        cwd: TEST_DIR,
      });
    }, 60000);

    it('should support complete workflow: start -> pause -> start -> finish', async () => {
      // Start task
      await execAsync(`node ${CLI_PATH} start 001`, { cwd: TEST_DIR });

      let listOutput = await execAsync(`node ${CLI_PATH} list`, {
        cwd: TEST_DIR,
      });
      expect(listOutput.stdout).toContain('in-progress');

      // Make changes and pause
      writeFileSync(join(TEST_DIR, 'work.txt'), 'progress 1');
      await execAsync('git add work.txt', { cwd: TEST_DIR });
      await execAsync(`node ${CLI_PATH} pause 001`, { cwd: TEST_DIR });

      // Continue work
      await execAsync(`node ${CLI_PATH} start 001`, { cwd: TEST_DIR });
      writeFileSync(join(TEST_DIR, 'work.txt'), 'progress 2');
      await execAsync('git add work.txt', { cwd: TEST_DIR });

      // Finish
      await execAsync(`node ${CLI_PATH} finish 001`, { cwd: TEST_DIR });

      listOutput = await execAsync(`node ${CLI_PATH} list --all`, { cwd: TEST_DIR });
      expect(listOutput.stdout).toContain('done');
      expect(listOutput.stdout).toMatch(/Done: 1/);
    }, 60000);

    it('should handle multiple tasks', async () => {
      // Create additional tasks
      const task2Path = join(TEST_DIR, 'TASKS', 'task-002-feature-b.md');
      const task2Content = `# Task 002 — Feature B

Status: pending
Type: feat
Assignee: developer

## Description
Another task`;

      writeFileSync(task2Path, task2Content);

      const { stdout } = await execAsync(`node ${CLI_PATH} list`, {
        cwd: TEST_DIR,
      });

      expect(stdout).toContain('001');
      expect(stdout).toContain('002');
      expect(stdout).toMatch(/Total: 2 task/);
    }, 60000);
  });

  describe('taskin new', { concurrent: false }, () => {
    beforeEach(async () => {
      await execAsync(`node ${CLI_PATH} init`, {
        cwd: TEST_DIR,
        env: { ...process.env, CI: 'true' },
      });
    }, 60000);

    it('should create task with accented characters normalized in filename', async () => {
      const title = 'Exclusão de propagação';
      const expectedSlug = 'exclusao-de-propagacao';

      await execAsync(`node ${CLI_PATH} new -t feat -T "${title}" -d "Test description"`, { cwd: TEST_DIR });

      const tasksDir = join(TEST_DIR, 'TASKS');
      const files = await execAsync('ls', { cwd: tasksDir });

      // Should create task-002 (001 is created by init)
      expect(files.stdout).toContain(`task-002-${expectedSlug}.md`);
      expect(files.stdout).not.toContain('ã');
      expect(files.stdout).not.toContain('ç');

      // Verify file content preserves original title with accents
      const taskFile = join(tasksDir, `task-002-${expectedSlug}.md`);
      const content = readFileSync(taskFile, 'utf-8');
      expect(content).toContain(title); // Original title with accents in content
    }, 60000);

    it('should normalize various accented characters from different languages', async () => {
      const testCases = [
        {
          title: 'Configuração Avançada',
          expectedSlug: 'configuracao-avancada',
        },
        { title: 'Ação de Integração', expectedSlug: 'acao-de-integracao' },
        { title: 'São Paulo café', expectedSlug: 'sao-paulo-cafe' },
      ];

      for (const [index, testCase] of testCases.entries()) {
        await execAsync(`node ${CLI_PATH} new -t feat -T "${testCase.title}"`, {
          cwd: TEST_DIR,
        });

        const tasksDir = join(TEST_DIR, 'TASKS');
        const files = await execAsync('ls', { cwd: tasksDir });

        // Task IDs: 001 (init), 002, 003, 004
        const taskId = String(index + 2).padStart(3, '0');
        const expectedFileName = `task-${taskId}-${testCase.expectedSlug}.md`;

        expect(files.stdout).toContain(expectedFileName);
        expect(files.stdout).not.toMatch(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/i);

        // Verify content preserves accents
        const taskFile = join(tasksDir, expectedFileName);
        const content = readFileSync(taskFile, 'utf-8');
        expect(content).toContain(testCase.title);
      }
    }, 60000);
  });

  describe('error handling', { concurrent: false }, () => {
    it('should show helpful error when not in a taskin project', async () => {
      try {
        await execAsync(`node ${CLI_PATH} list`, { cwd: TEST_DIR });
        expect.fail('Should have thrown an error');
      } catch (error) {
        const err = error as { stderr?: string; stdout?: string };
        expect(err.stderr || err.stdout).toContain('not initialized');
      }
    }, 60000);

    it('should show helpful error when TASKS directory is missing', async () => {
      // Config valida de proposito: o que este teste exercita e a ausencia do
      // diretorio TASKS. Com a forma antiga (`{"provider": "fs"}`) a CLI
      // parava antes, na validacao do config, e a mensagem nem mencionava
      // TASKS — o teste passava por outro motivo.
      writeFileSync(
        join(TEST_DIR, '.taskin.json'),
        JSON.stringify({ version: '1.0.0', provider: { type: 'fs', config: { tasksDir: 'TASKS' } } }),
      );

      try {
        await execAsync(`node ${CLI_PATH} list`, { cwd: TEST_DIR });
        expect.fail('Should have thrown an error');
      } catch (error) {
        const err = error as { stderr?: string; stdout?: string };
        expect(err.stderr || err.stdout).toContain('TASKS');
      }
    }, 60000);
  });
});
