/**
 * The seam that makes the MCP path honor `automation.level`.
 *
 * `taskin start`/`finish` auto-commit the status change when the project's
 * automation asks for it; the MCP `start_task`/`finish_task` used to change the
 * status and touch nothing else, so the same operation left a different history
 * depending on which door you went through (task-066). The fix keeps the
 * `@opentask/taskin-task-server-mcp` package git-agnostic — it only calls an
 * injected `onStatusChange` hook — and builds that hook here, in the CLI, where
 * the config and git already live. It records the change through the same
 * `recordTaskStatusChange` the CLI uses, so the two doors agree — including,
 * with `autoSync` and `defaultBranch`, publishing to `origin/<defaultBranch>`
 * (task-135).
 */

import { GitService, type IGitService } from '@opentask/taskin-git-utils';
import type { TaskAssigneeChangeHook, TaskStatusChangeHook } from '@opentask/taskin-task-server-mcp';
import { recordTaskAssigneeChange } from '../assignee-commit/index.js';
import { ConfigManager } from '../config-manager.js';
import { recordTaskStatusChange } from '../status-commit/index.js';

export interface McpStatusCommitHookOptions {
  /** Project root that holds `.taskin.json`, used to resolve automation. */
  monorepoRoot: string;
  /** Working directory git runs in. Defaults to `process.cwd()`. */
  cwd?: string;
  /** Injected git service, for tests. Defaults to a real `GitService`. */
  gitService?: IGitService;
}

/**
 * Build the `onStatusChange` hook the MCP server calls after `start_task` and
 * `finish_task`. Returns `undefined` when the project's automation does not
 * auto-commit status changes (e.g. `automation.level: manual`), so no hook is
 * wired and the MCP path stays a pure status change — exactly what the CLI does
 * in the same project.
 */
export function createMcpStatusCommitHook(options: McpStatusCommitHookOptions): TaskStatusChangeHook | undefined {
  const behavior = new ConfigManager(options.monorepoRoot).getAutomationBehavior();

  if (!behavior.autoCommitStatusChange) {
    return undefined;
  }

  const git =
    options.gitService ??
    new GitService(options.cwd ?? process.cwd(), {
      ciSkipTag: behavior.ciSkipTag,
      commitLanguage: behavior.commitLanguage,
    });

  /*
   * O stdout do servidor MCP e o protocolo, entao nada de imprimir aqui: uma
   * publicacao que falha vira erro, e o servidor o registra sem desfazer o
   * status.
   */
  return async ({ taskId, status }) => {
    const record = await recordTaskStatusChange(git, taskId, status, behavior);
    if (record.outcome === 'not-published') {
      throw new Error(`Status not published to origin/${behavior.defaultBranch}: ${record.reason}`);
    }
  };
}

/**
 * Build the `onAssigneeChange` hook the MCP server calls after `assign_task`
 * writes a task (task-269). The same rule as {@link createMcpStatusCommitHook}:
 * `undefined` when the project does not auto-commit, and otherwise the change
 * is recorded through the same `recordTaskAssigneeChange` `taskin assign` uses
 * — commit on the current branch and, with `autoSync` and `defaultBranch`,
 * publication to `origin/<defaultBranch>`.
 */
export function createMcpAssigneeCommitHook(options: McpStatusCommitHookOptions): TaskAssigneeChangeHook | undefined {
  const behavior = new ConfigManager(options.monorepoRoot).getAutomationBehavior();

  if (!behavior.autoCommitStatusChange) {
    return undefined;
  }

  const git =
    options.gitService ??
    new GitService(options.cwd ?? process.cwd(), {
      ciSkipTag: behavior.ciSkipTag,
      commitLanguage: behavior.commitLanguage,
    });

  return async ({ taskId, assignee }) => {
    const record = await recordTaskAssigneeChange(git, taskId, assignee, behavior);
    if (record.outcome === 'not-published') {
      throw new Error(`Assignee not published to origin/${behavior.defaultBranch}: ${record.reason}`);
    }
  };
}
