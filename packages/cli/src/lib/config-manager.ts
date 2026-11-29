/**
 * Configuration manager for Taskin
 * Handles loading, saving, and validating .taskin.json configuration
 */

import {
  type CommitLanguage,
  DEFAULT_CI_SKIP_TAG,
  detectDefaultBranch,
  resolveCommitLanguage,
} from '@opentask/taskin-git-utils';
import type {
  AutomationConfig,
  AutomationLevel,
  CommandHooks,
  CommitAutomation,
  HookSettings,
  LabsFeature,
  NotificationConfig,
  TaskinConfig,
  TaskinConfigInput,
} from '@opentask/taskin-types';
import {
  LabsFeatureSchema,
  type MascotNoiseSettings,
  resolveMascotNoiseSettings,
  TaskinConfigSchema,
} from '@opentask/taskin-types';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

/**
 * The automation block a project gets when `.taskin.json` declares none.
 */
const DEFAULT_AUTOMATION_CONFIG: AutomationConfig = {
  level: 'assisted',
  autoSync: true,
  ciSkipTag: DEFAULT_CI_SKIP_TAG,
};

/**
 * Automation behavior resolved from config
 */
export interface AutomationBehavior {
  /** Auto-commit task status changes (start command) */
  autoCommitStatusChange: boolean;
  /** Auto-commit work in progress (pause command) */
  autoCommitPause: boolean;
  /** Auto-commit completed work (finish command) */
  autoCommitFinish: boolean;
  /**
   * Branch that holds the shared task status. In autopilot, when
   * `.taskin.json` leaves it out, it is detected (develop, main, master).
   */
  defaultBranch?: string;
  /**
   * With `defaultBranch`: `taskin new` fetches, rebases and pushes, and every
   * status change (start, review, finish, MCP) is committed on the current
   * branch and published to `origin/<defaultBranch>` without a checkout.
   */
  autoSync?: boolean;
  /** Target branch for squash commits when a task is marked as done */
  originBranch?: string;
  /** Prefix of the task branch by task type; a type left out uses its own name. */
  branchPrefixes?: Readonly<Record<string, string>>;
  /** Tag appended to the commits Taskin writes on its own. Empty means none. */
  ciSkipTag?: string;
  /** Language of the status commits; `en` unless `.taskin.json` says otherwise. */
  commitLanguage?: CommitLanguage;
}

/**
 * Resolves automation behavior from level and optional granular settings
 */
export function getAutomationBehavior(level: AutomationLevel, commits?: CommitAutomation): AutomationBehavior {
  // Define preset behaviors for each level
  const presets: Record<AutomationLevel, AutomationBehavior> = {
    manual: {
      autoCommitStatusChange: false,
      autoCommitPause: false,
      autoCommitFinish: false,
    },
    assisted: {
      autoCommitStatusChange: true,
      autoCommitPause: true,
      autoCommitFinish: false,
    },
    autopilot: {
      autoCommitStatusChange: true,
      autoCommitPause: true,
      autoCommitFinish: true,
    },
  };

  const behavior = presets[level];

  // Apply granular overrides if provided
  if (commits) {
    return {
      autoCommitStatusChange: commits.taskStatusChanges ?? behavior.autoCommitStatusChange,
      autoCommitPause: commits.workInProgress ?? behavior.autoCommitPause,
      autoCommitFinish: commits.completedWork ?? behavior.autoCommitFinish,
    };
  }

  return behavior;
}

/**
 * Configuration manager for Taskin
 */
export class ConfigManager {
  private configPath: string;

  constructor(private readonly projectRoot: string = process.cwd()) {
    this.configPath = join(projectRoot, '.taskin.json');
  }

  /**
   * Load configuration from .taskin.json
   * @throws Error if config file not found or invalid
   */
  loadConfig(): TaskinConfig {
    if (!existsSync(this.configPath)) {
      throw new Error(`Taskin configuration not found at ${this.configPath}.\nRun 'taskin init' to initialize.`);
    }

    const content = readFileSync(this.configPath, 'utf-8');
    const json: unknown = JSON.parse(content);

    // Validate with Zod schema
    const result = TaskinConfigSchema.safeParse(json);

    if (!result.success) {
      throw new Error(`Invalid Taskin configuration:\n${result.error.message}`);
    }

    return result.data;
  }

  /**
   * Save configuration to .taskin.json
   *
   * Takes the *input* shape: the schema fills in what it has defaults for, so
   * a caller need not spell out `automation.ciSkipTag` to save a config.
   */
  saveConfig(config: TaskinConfigInput): void {
    // Validate before saving
    const validated = TaskinConfigSchema.parse(config);

    writeFileSync(this.configPath, JSON.stringify(validated, null, 2), 'utf-8');
  }

  /**
   * Get automation level from config
   * Returns 'assisted' as default if not configured or if config loading fails
   */
  getAutomationLevel(): AutomationLevel {
    try {
      const config = this.loadConfig();
      return config.automation?.level ?? 'assisted';
    } catch {
      // If config doesn't exist or is invalid, return default
      return 'assisted';
    }
  }

  /**
   * Set automation level in config
   */
  setAutomationLevel(level: AutomationLevel): void {
    const config = this.loadConfig();

    config.automation = {
      ...DEFAULT_AUTOMATION_CONFIG,
      ...config.automation,
      level,
    };

    this.saveConfig(config);
  }

  /**
   * Get automation configuration
   */
  getAutomationConfig(): AutomationConfig {
    try {
      const config = this.loadConfig();
      return config.automation ?? DEFAULT_AUTOMATION_CONFIG;
    } catch {
      // If config doesn't exist or is invalid, return default
      return DEFAULT_AUTOMATION_CONFIG;
    }
  }

  /**
   * Tag appended to the commits Taskin writes on its own, so a status change
   * does not trigger the project's pipeline.
   *
   * Returns `[skip ci]` when unconfigured. An empty string is a real answer —
   * it means the project wants CI to run — so it is returned as-is.
   */
  /**
   * Como o mascote deve reagir ao ruido, com os padroes ja aplicados.
   *
   * O schema e o resolvedor (`resolveMascotNoiseSettings`) ja existiam, mas
   * nada lia o bloco do `.taskin.json` — a configuracao existia no papel e nao
   * no produto. Este metodo e a ponte.
   *
   * Um bloco invalido cai no padrao em vez de derrubar o comando: alguem edita
   * esse arquivo a mao, e o mascote nao e motivo para o CLI parar.
   */
  getMascotNoiseSettings(): MascotNoiseSettings {
    try {
      return resolveMascotNoiseSettings(this.loadConfig().mascot);
    } catch {
      return resolveMascotNoiseSettings(undefined);
    }
  }

  /**
   * As funcionalidades de labs ligadas neste projeto, so as que este taskin
   * conhece. Config ausente ou invalida nao liga nada: um experimento nunca
   * aparece por acidente.
   */
  getLabs(): LabsFeature[] {
    return this.labsNoArquivo().flatMap((nome) => {
      const lido = LabsFeatureSchema.safeParse(nome);
      return lido.success ? [lido.data] : [];
    });
  }

  /** O que esta em `labs` e este taskin nao conhece — de uma versao mais nova, ou que saiu de labs. */
  getUnknownLabs(): string[] {
    return this.labsNoArquivo().filter((nome) => !LabsFeatureSchema.safeParse(nome).success);
  }

  isLabsEnabled(feature: LabsFeature): boolean {
    return this.getLabs().includes(feature);
  }

  /** Liga ou desliga uma funcionalidade; as entradas desconhecidas ficam como estavam. */
  setLabs(feature: LabsFeature, enabled: boolean): void {
    const config = this.loadConfig();
    const outras = (config.labs ?? []).filter((nome) => nome !== feature);
    const labs = enabled ? [...outras, feature] : outras;
    const { labs: _antes, ...resto } = config;
    this.saveConfig(labs.length > 0 ? { ...resto, labs } : resto);
  }

  private labsNoArquivo(): string[] {
    try {
      return this.loadConfig().labs ?? [];
    } catch {
      return [];
    }
  }

  getCiSkipTag(): string {
    return this.getAutomationConfig().ciSkipTag ?? DEFAULT_CI_SKIP_TAG;
  }

  /**
   * Set the CI-skip tag, preserving the rest of the automation block.
   */
  setCiSkipTag(ciSkipTag: string): void {
    const config = this.loadConfig();

    config.automation = {
      ...DEFAULT_AUTOMATION_CONFIG,
      ...config.automation,
      ciSkipTag,
    };

    this.saveConfig(config);
  }

  /**
   * Language of the status commits. A missing or unknown value is `en`.
   */
  getCommitLanguage(): CommitLanguage {
    return resolveCommitLanguage(this.getAutomationConfig().commitLanguage);
  }

  /**
   * Set the language of the status commits, preserving the rest of the
   * automation block.
   */
  setCommitLanguage(commitLanguage: CommitLanguage): void {
    const config = this.loadConfig();

    config.automation = {
      ...DEFAULT_AUTOMATION_CONFIG,
      ...config.automation,
      commitLanguage,
    };

    this.saveConfig(config);
  }

  /**
   * Set the branch that holds the shared task status, preserving the rest of
   * the automation block.
   */
  setDefaultBranch(defaultBranch: string): void {
    const config = this.loadConfig();

    config.automation = {
      ...DEFAULT_AUTOMATION_CONFIG,
      ...config.automation,
      defaultBranch,
    };

    this.saveConfig(config);
  }

  /**
   * The branch autopilot would use when none is configured: develop, main or
   * master, from the refs this clone already knows. `null` when none exists.
   */
  detectDefaultBranch(): string | null {
    return detectDefaultBranch(this.projectRoot);
  }

  /**
   * Set automation configuration
   */
  setAutomationConfig(automation: AutomationConfig): void {
    const config = this.loadConfig();
    config.automation = automation;
    this.saveConfig(config);
  }

  /**
   * Get resolved automation behavior
   */
  getAutomationBehavior(): AutomationBehavior {
    const automation = this.getAutomationConfig();
    return {
      ...getAutomationBehavior(automation.level, automation.commits),
      defaultBranch:
        automation.defaultBranch ??
        (automation.level === 'autopilot' ? (this.detectDefaultBranch() ?? undefined) : undefined),
      autoSync: automation.autoSync,
      originBranch: automation.originBranch,
      branchPrefixes: automation.branchPrefixes,
      ciSkipTag: automation.ciSkipTag ?? DEFAULT_CI_SKIP_TAG,
      commitLanguage: resolveCommitLanguage(automation.commitLanguage),
    };
  }

  /**
   * The integration branch, the one a task branch starts from: the
   * `baseBranch` of the hooks, or else the `originBranch`, or else the
   * `defaultBranch` (in autopilot, possibly the detected one). The first one
   * the project configured wins, so a board on a branch of its own
   * (`defaultBranch: "tasks"`, `originBranch: "develop"`) is not taken for it.
   */
  getIntegrationBranch(): string | undefined {
    const behavior = this.getAutomationBehavior();
    let hookBase: string | undefined;
    try {
      hookBase = this.loadConfig().hookConfig?.baseBranch;
    } catch {
      hookBase = undefined;
    }
    return hookBase || behavior.originBranch || behavior.defaultBranch || undefined;
  }

  /**
   * Check if config file exists
   */
  exists(): boolean {
    return existsSync(this.configPath);
  }

  /**
   * Get hooks for a specific command.
   * Returns empty object if hooks are not configured.
   *
   * @param command - Command name ('start', 'pause', 'finish', 'review')
   * @returns Command hooks configuration
   */
  getCommandHooks(command: 'start' | 'pause' | 'finish' | 'review'): CommandHooks {
    try {
      const config = this.loadConfig();
      return config.hooks?.[command] ?? {};
    } catch {
      // If config doesn't exist or is invalid, return empty hooks
      return {};
    }
  }

  /**
   * The hooks of a command exactly as `.taskin.json` declares them, and
   * `undefined` when it declares none. Unlike {@link getCommandHooks}, it
   * tells "declared empty" from "not declared", which is what decides whether
   * the built-in hooks run.
   */
  getDeclaredCommandHooks(command: 'start' | 'pause' | 'finish' | 'review'): CommandHooks | undefined {
    try {
      return this.loadConfig().hooks?.[command];
    } catch {
      return undefined;
    }
  }

  /**
   * Get global hook settings.
   * Returns defaults if not configured.
   *
   * @returns Global hook settings
   */
  getHookSettings(): HookSettings {
    try {
      const config = this.loadConfig();
      return {
        baseBranch: config.hookConfig?.baseBranch ?? 'main',
        continueOnError: config.hookConfig?.continueOnError ?? false,
        timeout: config.hookConfig?.timeout ?? 300000,
        cwd: config.hookConfig?.cwd,
        defaultHooks: config.hookConfig?.defaultHooks ?? true,
      };
    } catch {
      // If config doesn't exist or is invalid, return defaults
      return {
        baseBranch: 'main',
        continueOnError: false,
        timeout: 300000,
        defaultHooks: true,
      };
    }
  }

  /**
   * Get notification configuration.
   * Returns undefined if notifications are not configured.
   */
  getNotifications(): NotificationConfig | undefined {
    try {
      const config = this.loadConfig();
      return config.notifications;
    } catch {
      return undefined;
    }
  }

  /**
   * Set notification configuration.
   */
  setNotifications(notifications: NotificationConfig): void {
    const config = this.loadConfig();
    config.notifications = notifications;
    this.saveConfig(config);
  }
}
