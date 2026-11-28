import { describe, expect, it } from 'vitest';
import {
  AutomationConfigSchema,
  CAPABILITIES,
  CodeMetricsSchema,
  CommitSizeSchema,
  ContributionMetricsSchema,
  DayOfWeekSchema,
  EngagementMetricsSchema,
  GitCommitSchema,
  GroupSchema,
  isValidRequirement,
  LABS_FEATURES,
  LabsFeatureSchema,
  MascotConfigSchema,
  MascotNoiseReactionConfigSchema,
  NOTIFICATION_EVENTS,
  NotificationConfigSchema,
  NotificationDiscordConfigSchema,
  NotificationEventSchema,
  NotificationFieldSchema,
  NotificationMessageSchema,
  NotificationResultSchema,
  NotificationTelegramConfigSchema,
  parseGroupId,
  parseSensitivity,
  parseTaskId,
  RefactoringMetricsSchema,
  resolveMascotNoiseSettings,
  resolveShhhReactionPlan,
  SENSITIVITIES,
  SensitivitySchema,
  StatsPeriodSchema,
  StatsQuerySchema,
  TASK_STATUSES,
  TASK_TYPES,
  TaskIdSchema,
  TaskinConfigSchema,
  TaskSchema,
  TaskSchema as TaskSchemaForRequires,
  TaskStatsSchema,
  TaskStatusSchema,
  TaskTypeSchema,
  TeamStatsSchema,
  TemporalMetricsSchema,
  TimeOfDaySchema,
  UserSchema,
  UserStatsSchema,
} from './taskin.schemas.js';
import type { GroupId } from './taskin.types.js';

describe('Taskin Schemas', () => {
  describe('TaskIdSchema', () => {
    it.each(['001', '020', '123', '1000'])('should accept the numeric id %j', (id) => {
      expect(TaskIdSchema.parse(id)).toBe(id);
    });

    it('should reject anything that is not a task id', () => {
      // 'unknown' era o fallback do provider e chegava a virar id de task
      expect(() => TaskIdSchema.parse('unknown')).toThrow();
      expect(() => TaskIdSchema.parse('task-020')).toThrow();
      expect(() => TaskIdSchema.parse('')).toThrow();
      // O schema antigo exigia isto — e nenhuma task real se parecia com isso
      expect(() => TaskIdSchema.parse('550e8400-e29b-41d4-a716-446655440000')).toThrow();
    });
  });

  describe('parseTaskId / parseGroupId', () => {
    it('should build a branded TaskId from a real id', () => {
      expect(parseTaskId('020')).toBe('020');
    });

    it('should refuse to build a TaskId from garbage', () => {
      expect(() => parseTaskId('nao-e-id')).toThrow();
    });

    it('should build a branded GroupId from an opaque short id', () => {
      expect(parseGroupId('g-4f2a')).toBe('g-4f2a');
    });

    it('should refuse an empty GroupId', () => {
      expect(() => parseGroupId('')).toThrow();
    });
  });

  describe('TaskStatusSchema', () => {
    it('should accept all valid statuses', () => {
      TASK_STATUSES.forEach((status) => {
        expect(TaskStatusSchema.parse(status)).toBe(status);
      });
    });

    it('should reject invalid status', () => {
      expect(() => TaskStatusSchema.parse('invalid')).toThrow();
    });
  });

  describe('TaskTypeSchema', () => {
    it('should accept all valid types', () => {
      TASK_TYPES.forEach((type) => {
        expect(TaskTypeSchema.parse(type)).toBe(type);
      });
    });

    it('should reject invalid type', () => {
      expect(() => TaskTypeSchema.parse('invalid')).toThrow();
    });
  });

  describe('UserSchema', () => {
    /*
     * O `.taskin/README.md` documenta campos de perfil ha tempos, e o registro
     * real deste repo ja guarda `website`, `github` e `linkedin` — mas o schema
     * nao os tinha, entao eram dados mortos: sobreviviam no arquivo e nenhum
     * codigo podia le-los com tipo.
     */
    it('should keep the profile links a user registry carries', () => {
      const user = UserSchema.parse({
        id: 'bruno-castro',
        name: 'Bruno Castro',
        email: 'bruno@example.com',
        website: 'https://example.com/bruno-castro',
        github: 'https://example.com/github/bruno-castro',
        linkedin: 'https://example.com/in/bruno-castro/',
      });

      expect(user.github).toBe('https://example.com/github/bruno-castro');
      expect(user.linkedin).toBe('https://example.com/in/bruno-castro/');
      expect(user.website).toBe('https://example.com/bruno-castro');
    });

    it('should reject a profile link that is not a url', () => {
      const notAUrl = { id: 'x', name: 'X', email: 'x@example.com', github: 'bruno-castro' };

      expect(() => UserSchema.parse(notAUrl)).toThrow();
    });

    it('should accept valid user', () => {
      const user = {
        id: 'user-123',
        name: 'Sidarta Veloso',
        email: 'sidarta@example.com',
      };
      expect(UserSchema.parse(user)).toEqual(user);
    });

    it('should reject invalid email', () => {
      const invalidUser = {
        id: 'user-123',
        name: 'Sidarta',
        email: 'not-an-email',
      };
      expect(() => UserSchema.parse(invalidUser)).toThrow();
    });
  });

  describe('TaskSchema', () => {
    it('should accept valid task', () => {
      const task = {
        id: '020',
        title: 'Implement feature',
        type: 'feat' as const,
        status: 'in-progress' as const,
        createdAt: '2026-01-07T10:00:00Z',
        description: 'Description here',
      };
      expect(TaskSchema.parse(task)).toEqual(task);
    });

    it('should accept task with optional fields', () => {
      const minimalTask = {
        id: '020',
        title: 'Task',
        type: 'feat' as const,
        status: 'pending' as const,
        createdAt: '2026-01-07T10:00:00Z',
      };
      expect(TaskSchema.parse(minimalTask)).toEqual(minimalTask);
    });
  });
});

describe('Stats & Track Record Schemas', () => {
  describe('StatsPeriodSchema', () => {
    it('should accept valid period values', () => {
      expect(StatsPeriodSchema.parse('day')).toBe('day');
      expect(StatsPeriodSchema.parse('week')).toBe('week');
      expect(StatsPeriodSchema.parse('month')).toBe('month');
      expect(StatsPeriodSchema.parse('quarter')).toBe('quarter');
      expect(StatsPeriodSchema.parse('year')).toBe('year');
      expect(StatsPeriodSchema.parse('all')).toBe('all');
    });

    it('should reject invalid period values', () => {
      expect(() => StatsPeriodSchema.parse('invalid')).toThrow();
      expect(() => StatsPeriodSchema.parse('daily')).toThrow();
    });
  });

  describe('TimeOfDaySchema', () => {
    it('should accept valid time of day values', () => {
      expect(TimeOfDaySchema.parse('morning')).toBe('morning');
      expect(TimeOfDaySchema.parse('afternoon')).toBe('afternoon');
      expect(TimeOfDaySchema.parse('evening')).toBe('evening');
      expect(TimeOfDaySchema.parse('night')).toBe('night');
    });

    it('should reject invalid time of day values', () => {
      expect(() => TimeOfDaySchema.parse('dawn')).toThrow();
      expect(() => TimeOfDaySchema.parse('noon')).toThrow();
    });
  });

  describe('DayOfWeekSchema', () => {
    it('should accept valid day of week numbers (0-6)', () => {
      expect(DayOfWeekSchema.parse(0)).toBe(0); // Sunday
      expect(DayOfWeekSchema.parse(3)).toBe(3); // Wednesday
      expect(DayOfWeekSchema.parse(6)).toBe(6); // Saturday
    });

    it('should reject invalid day of week numbers', () => {
      expect(() => DayOfWeekSchema.parse(-1)).toThrow();
      expect(() => DayOfWeekSchema.parse(7)).toThrow();
      expect(() => DayOfWeekSchema.parse(10)).toThrow();
    });
  });

  describe('CommitSizeSchema', () => {
    it('should accept valid commit size classifications', () => {
      expect(CommitSizeSchema.parse('small')).toBe('small');
      expect(CommitSizeSchema.parse('medium')).toBe('medium');
      expect(CommitSizeSchema.parse('large')).toBe('large');
    });

    it('should reject invalid commit sizes', () => {
      expect(() => CommitSizeSchema.parse('tiny')).toThrow();
      expect(() => CommitSizeSchema.parse('huge')).toThrow();
    });
  });

  describe('GitCommitSchema', () => {
    it('should accept valid git commit data', () => {
      const commit = {
        hash: 'abc123def456',
        author: 'sidarta',
        date: '2026-01-07T10:30:00Z',
        message: 'feat: add stats feature',
        filesChanged: 5,
        linesAdded: 120,
        linesRemoved: 30,
      };

      expect(GitCommitSchema.parse(commit)).toEqual(commit);
    });

    it('should accept commits with co-authors', () => {
      const commit = {
        hash: 'abc123',
        author: 'sidarta',
        date: '2026-01-07T10:30:00Z',
        message: 'feat: add feature',
        filesChanged: 3,
        linesAdded: 50,
        linesRemoved: 10,
        coAuthors: ['maria', 'joão'],
      };

      expect(GitCommitSchema.parse(commit)).toEqual(commit);
    });

    it('should reject commits with negative values', () => {
      const invalidCommit = {
        hash: 'abc123',
        author: 'sidarta',
        date: '2026-01-07T10:30:00Z',
        message: 'fix: bug fix',
        filesChanged: -1,
        linesAdded: 10,
        linesRemoved: 5,
      };

      expect(() => GitCommitSchema.parse(invalidCommit)).toThrow();
    });

    it('should reject commits with invalid datetime', () => {
      const invalidCommit = {
        hash: 'abc123',
        author: 'sidarta',
        date: 'invalid-date',
        message: 'fix: bug fix',
        filesChanged: 1,
        linesAdded: 10,
        linesRemoved: 5,
      };

      expect(() => GitCommitSchema.parse(invalidCommit)).toThrow();
    });
  });

  describe('CodeMetricsSchema', () => {
    it('should accept valid code metrics', () => {
      const metrics = {
        linesAdded: 1245,
        linesRemoved: 832,
        netChange: 413,
        characters: 89430,
        filesChanged: 37,
        commits: 23,
      };

      expect(CodeMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should accept negative net change for refactoring', () => {
      const metrics = {
        linesAdded: 200,
        linesRemoved: 500,
        netChange: -300,
        characters: 15000,
        filesChanged: 8,
        commits: 5,
      };

      expect(CodeMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should reject negative values for lines added/removed', () => {
      const invalidMetrics = {
        linesAdded: -100,
        linesRemoved: 50,
        netChange: -150,
        characters: 5000,
        filesChanged: 3,
        commits: 2,
      };

      expect(() => CodeMetricsSchema.parse(invalidMetrics)).toThrow();
    });
  });

  describe('RefactoringMetricsSchema', () => {
    it('should calculate excellent refactoring (ratio > 1.5)', () => {
      const metrics = {
        simplificationRatio: 1.97,
        linesRemoved: 450,
        linesAdded: 228,
        netReduction: -222,
        reductionPercentage: 25,
        quality: 'excellent' as const,
      };

      expect(RefactoringMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should calculate good refactoring (ratio > 1.0)', () => {
      const metrics = {
        simplificationRatio: 1.2,
        linesRemoved: 120,
        linesAdded: 100,
        netReduction: -20,
        reductionPercentage: 10,
        quality: 'good' as const,
      };

      expect(RefactoringMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should handle neutral refactoring (similar volume)', () => {
      const metrics = {
        simplificationRatio: 1.0,
        linesRemoved: 100,
        linesAdded: 100,
        netReduction: 0,
        reductionPercentage: 0,
        quality: 'neutral' as const,
      };

      expect(RefactoringMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should handle expansion refactoring (code grew)', () => {
      const metrics = {
        simplificationRatio: 0.5,
        linesRemoved: 50,
        linesAdded: 100,
        netReduction: 50,
        reductionPercentage: -50,
        quality: 'expansion' as const,
      };

      expect(RefactoringMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should reject zero or negative simplification ratio', () => {
      const invalidMetrics = {
        simplificationRatio: 0,
        linesRemoved: 0,
        linesAdded: 100,
        netReduction: 100,
        reductionPercentage: -100,
        quality: 'expansion' as const,
      };

      expect(() => RefactoringMetricsSchema.parse(invalidMetrics)).toThrow();
    });
  });

  describe('TemporalMetricsSchema', () => {
    it('should accept valid temporal metrics with weekly distribution', () => {
      const metrics = {
        byDayOfWeek: {
          '0': 2, // Sunday
          '1': 5, // Monday
          '2': 3, // Tuesday
          '3': 8, // Wednesday
          '4': 4, // Thursday
          '5': 2, // Friday
          '6': 1, // Saturday
        },
        byTimeOfDay: {
          morning: 15,
          afternoon: 5,
          evening: 3,
          night: 0,
        },
        streak: 7,
        trend: 'increasing' as const,
      };

      expect(TemporalMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should accept all trend types', () => {
      const increasing = TemporalMetricsSchema.parse({
        byDayOfWeek: {},
        byTimeOfDay: {},
        streak: 5,
        trend: 'increasing',
      });
      expect(increasing.trend).toBe('increasing');

      const stable = TemporalMetricsSchema.parse({
        byDayOfWeek: {},
        byTimeOfDay: {},
        streak: 5,
        trend: 'stable',
      });
      expect(stable.trend).toBe('stable');

      const decreasing = TemporalMetricsSchema.parse({
        byDayOfWeek: {},
        byTimeOfDay: {},
        streak: 5,
        trend: 'decreasing',
      });
      expect(decreasing.trend).toBe('decreasing');
    });
  });

  describe('ContributionMetricsSchema', () => {
    it('should accept valid contribution metrics with task distribution', () => {
      const metrics = {
        totalCommits: 23,
        tasksCompleted: 4,
        averageCompletionTime: 3.5,
        taskTypeDistribution: {
          feat: 2,
          fix: 1,
          docs: 1,
          refactor: 0,
          test: 0,
          chore: 0,
        },
        activityFrequency: 3.3,
      };

      expect(ContributionMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should reject negative commit values', () => {
      const invalidMetrics = {
        totalCommits: -5,
        tasksCompleted: 4,
        averageCompletionTime: 3.5,
        taskTypeDistribution: { feat: 2 },
        activityFrequency: 3.3,
      };

      expect(() => ContributionMetricsSchema.parse(invalidMetrics)).toThrow();
    });
  });

  describe('EngagementMetricsSchema', () => {
    it('should accept valid engagement metrics', () => {
      const metrics = {
        commitsPerDay: 3.3,
        consistency: 0.85,
        activeTasksCount: 2,
        completionRate: 0.8,
      };

      expect(EngagementMetricsSchema.parse(metrics)).toEqual(metrics);
    });

    it('should reject consistency values outside 0-1 range', () => {
      const invalidMetrics = {
        commitsPerDay: 3.3,
        consistency: 1.5,
        activeTasksCount: 2,
        completionRate: 0.8,
      };

      expect(() => EngagementMetricsSchema.parse(invalidMetrics)).toThrow();
    });

    it('should reject completion rate outside 0-1 range', () => {
      const invalidMetrics = {
        commitsPerDay: 3.3,
        consistency: 0.85,
        activeTasksCount: 2,
        completionRate: 1.2,
      };

      expect(() => EngagementMetricsSchema.parse(invalidMetrics)).toThrow();
    });
  });

  describe('TaskStatsSchema', () => {
    const validTaskStats = {
      taskId: '020',
      title: 'Refactor authentication',
      type: 'refactor' as const,
      status: 'done' as const,
      assignee: 'sidarta',
      duration: 3,
      created: '2026-01-03T09:15:00Z',
      firstCommit: '2026-01-03T10:30:00Z',
      lastCommit: '2026-01-06T14:22:00Z',
      statusChangedToDone: '2026-01-06T15:00:00Z',
      contributors: [
        { name: 'sidarta', commits: 8 },
        { name: 'maria', commits: 2, isCoAuthor: true },
      ],
      codeMetrics: {
        linesAdded: 228,
        linesRemoved: 450,
        netChange: -222,
        characters: 12800,
        filesChanged: 8,
        commits: 10,
      },
      refactoringMetrics: {
        simplificationRatio: 1.97,
        linesRemoved: 450,
        linesAdded: 228,
        netReduction: -222,
        reductionPercentage: 25,
        quality: 'excellent' as const,
      },
      temporalMetrics: {
        byDayOfWeek: { '3': 4, '4': 3, '5': 2, '6': 1 },
        byTimeOfDay: { morning: 6, afternoon: 3, evening: 1, night: 0 },
        streak: 4,
        trend: 'stable' as const,
      },
      workPattern: {
        mostActiveTimeOfDay: 'morning' as const,
        daysWorked: 4,
        gaps: 0,
      },
      commitHistory: {
        totalCommits: 10,
        averageCommitSize: 85,
        largestCommit: { linesAdded: 150, linesRemoved: 280 },
        smallestCommit: { linesAdded: 5, linesRemoved: 8 },
      },
    };

    it('should accept valid task stats with all fields', () => {
      expect(TaskStatsSchema.parse(validTaskStats)).toEqual(validTaskStats);
    });

    it('should accept task stats without refactoring metrics for non-refactor tasks', () => {
      const { refactoringMetrics: _unused, ...statsWithoutRefactoring } = validTaskStats;
      expect(TaskStatsSchema.parse(statsWithoutRefactoring)).toEqual(statsWithoutRefactoring);
    });

    it('should accept task stats without optional timestamp fields', () => {
      const minimalStats = {
        ...validTaskStats,
        firstCommit: undefined,
        lastCommit: undefined,
        statusChangedToDone: undefined,
        assignee: undefined,
      };

      const parsed = TaskStatsSchema.parse(minimalStats);
      expect(parsed.firstCommit).toBeUndefined();
      expect(parsed.lastCommit).toBeUndefined();
      expect(parsed.statusChangedToDone).toBeUndefined();
      expect(parsed.assignee).toBeUndefined();
    });
  });

  describe('UserStatsSchema', () => {
    const validUserStats = {
      username: 'sidarta',
      period: 'week' as const,
      periodStart: '2026-01-01T00:00:00Z',
      periodEnd: '2026-01-07T23:59:59Z',
      codeMetrics: {
        linesAdded: 1245,
        linesRemoved: 832,
        netChange: 413,
        characters: 89430,
        filesChanged: 37,
        commits: 23,
      },
      temporalMetrics: {
        byDayOfWeek: { '1': 5, '2': 3, '3': 8, '4': 4, '5': 2 },
        byTimeOfDay: { morning: 15, afternoon: 5, evening: 3, night: 0 },
        streak: 7,
        trend: 'increasing' as const,
      },
      contributionMetrics: {
        totalCommits: 23,
        tasksCompleted: 4,
        averageCompletionTime: 3.5,
        taskTypeDistribution: {
          feat: 2,
          fix: 1,
          docs: 1,
          refactor: 0,
          test: 0,
          chore: 0,
        },
        activityFrequency: 3.3,
      },
      engagementMetrics: {
        commitsPerDay: 3.3,
        consistency: 0.85,
        activeTasksCount: 2,
        completionRate: 0.8,
      },
      topTasks: [
        {
          taskId: '020',
          title: 'Task 1',
          commits: 10,
        },
        {
          taskId: '021',
          title: 'Task 2',
          commits: 8,
        },
      ],
    };

    it('should accept valid user stats for a weekly period', () => {
      expect(UserStatsSchema.parse(validUserStats)).toEqual(validUserStats);
    });

    it('should accept user stats with refactoring metrics', () => {
      const statsWithRefactoring = {
        ...validUserStats,
        refactoringMetrics: {
          simplificationRatio: 1.5,
          linesRemoved: 300,
          linesAdded: 200,
          netReduction: -100,
          reductionPercentage: 15,
          quality: 'good' as const,
        },
      };

      expect(UserStatsSchema.parse(statsWithRefactoring)).toEqual(statsWithRefactoring);
    });

    it('should reject more than 10 top tasks', () => {
      const tooManyTasks = {
        ...validUserStats,
        topTasks: Array.from({ length: 11 }, (_, i) => ({
          taskId: `550e8400-e29b-41d4-a716-44665544000${i}`,
          title: `Task ${i}`,
          commits: 5,
        })),
      };

      expect(() => UserStatsSchema.parse(tooManyTasks)).toThrow();
    });
  });

  describe('TeamStatsSchema', () => {
    const validTeamStats = {
      period: 'month' as const,
      periodStart: '2026-01-01T00:00:00Z',
      periodEnd: '2026-01-31T23:59:59Z',
      totalContributors: 3,
      totalCommits: 50,
      totalTasksCompleted: 12,
      codeMetrics: {
        linesAdded: 2500,
        linesRemoved: 1200,
        netChange: 1300,
        characters: 180000,
        filesChanged: 85,
        commits: 50,
      },
      contributors: [
        {
          username: 'sidarta',
          commits: 25,
          tasksCompleted: 6,
          codeMetrics: {
            linesAdded: 1200,
            linesRemoved: 600,
            netChange: 600,
            characters: 90000,
            filesChanged: 40,
            commits: 25,
          },
        },
        {
          username: 'maria',
          commits: 15,
          tasksCompleted: 4,
          codeMetrics: {
            linesAdded: 800,
            linesRemoved: 400,
            netChange: 400,
            characters: 60000,
            filesChanged: 30,
            commits: 15,
          },
        },
      ],
      taskTypeDistribution: {
        feat: 5,
        fix: 3,
        docs: 2,
        refactor: 1,
        test: 1,
        chore: 0,
      },
    };

    it('should accept valid team stats for a monthly period', () => {
      expect(TeamStatsSchema.parse(validTeamStats)).toEqual(validTeamStats);
    });

    it('should accept empty contributors array for new projects', () => {
      const emptyTeam = {
        ...validTeamStats,
        totalContributors: 0,
        contributors: [],
      };

      expect(TeamStatsSchema.parse(emptyTeam)).toEqual(emptyTeam);
    });
  });

  describe('StatsQuerySchema', () => {
    it('should accept query with all parameters', () => {
      const query = {
        period: 'week' as const,
        user: 'sidarta',
        taskId: '020',
        detailed: true,
        format: 'json' as const,
      };

      expect(StatsQuerySchema.parse(query)).toEqual(query);
    });

    it('should accept query with no parameters for default stats', () => {
      expect(StatsQuerySchema.parse({})).toEqual({});
    });

    it('should accept query with only period filter', () => {
      const query = { period: 'month' as const };
      expect(StatsQuerySchema.parse(query)).toEqual(query);
    });

    it('should accept all format options', () => {
      expect(StatsQuerySchema.parse({ format: 'text' }).format).toBe('text');
      expect(StatsQuerySchema.parse({ format: 'json' }).format).toBe('json');
      expect(StatsQuerySchema.parse({ format: 'html' }).format).toBe('html');
    });

    it('should reject invalid format', () => {
      expect(() => StatsQuerySchema.parse({ format: 'xml' })).toThrow();
    });

    it('should accept taskId filter for task-specific stats', () => {
      const query = {
        taskId: '020',
        detailed: true,
      };
      expect(StatsQuerySchema.parse(query)).toEqual(query);
    });
  });
});

// ============================================================================
// Task 019 — autoSync and originBranch fields
// ============================================================================

describe('AutomationConfigSchema - autoSync', () => {
  it('should have autoSync default to true when field is absent', () => {
    const result = AutomationConfigSchema.parse({ level: 'autopilot' });
    expect(result.autoSync).toBe(true);
  });

  it('should accept autoSync: false', () => {
    const result = AutomationConfigSchema.parse({
      level: 'autopilot',
      autoSync: false,
    });
    expect(result.autoSync).toBe(false);
  });

  it('should reject autoSync with non-boolean value (string)', () => {
    const result = AutomationConfigSchema.safeParse({
      level: 'autopilot',
      autoSync: 'yes',
    });
    expect(result.success).toBe(false);
  });

  it('should reject autoSync with non-boolean value (number)', () => {
    const result = AutomationConfigSchema.safeParse({
      level: 'autopilot',
      autoSync: 1,
    });
    expect(result.success).toBe(false);
  });
});

describe('AutomationConfigSchema - originBranch', () => {
  it('should accept originBranch: "develop"', () => {
    const result = AutomationConfigSchema.parse({
      level: 'autopilot',
      originBranch: 'develop',
    });
    expect(result.originBranch).toBe('develop');
  });

  it('should be optional when absent (undefined)', () => {
    const result = AutomationConfigSchema.parse({ level: 'autopilot' });
    expect(result.originBranch).toBeUndefined();
  });

  it('should reject originBranch with non-string value (boolean)', () => {
    const result = AutomationConfigSchema.safeParse({
      level: 'autopilot',
      originBranch: true,
    });
    expect(result.success).toBe(false);
  });

  it('should reject originBranch with non-string value (number)', () => {
    const result = AutomationConfigSchema.safeParse({
      level: 'autopilot',
      originBranch: 42,
    });
    expect(result.success).toBe(false);
  });

  it('should accept originBranch as empty string', () => {
    const result = AutomationConfigSchema.parse({
      level: 'autopilot',
      originBranch: '',
    });
    expect(result.originBranch).toBe('');
  });
});

describe('AutomationConfigSchema - autoSync + originBranch combined', () => {
  it('should accept both fields together', () => {
    const result = AutomationConfigSchema.parse({
      level: 'autopilot',
      autoSync: false,
      originBranch: 'main',
    });
    expect(result.autoSync).toBe(false);
    expect(result.originBranch).toBe('main');
  });

  it('should preserve existing fields (defaultBranch, commits)', () => {
    const result = AutomationConfigSchema.parse({
      level: 'assisted',
      autoSync: true,
      defaultBranch: 'tasks',
      originBranch: 'develop',
      commits: {
        taskStatusChanges: false,
        workInProgress: true,
        completedWork: false,
      },
    });
    expect(result.level).toBe('assisted');
    expect(result.autoSync).toBe(true);
    expect(result.defaultBranch).toBe('tasks');
    expect(result.originBranch).toBe('develop');
    expect(result.commits?.taskStatusChanges).toBe(false);
  });
});

// ============================================================================
// Task 020 — Notification System Schemas
// ============================================================================

describe('NotificationEventSchema', () => {
  it('should accept all valid notification events', () => {
    NOTIFICATION_EVENTS.forEach((event) => {
      expect(NotificationEventSchema.parse(event)).toBe(event);
    });
  });

  it('should reject invalid notification event', () => {
    expect(() => NotificationEventSchema.parse('task:invalid')).toThrow();
    expect(() => NotificationEventSchema.parse('invalid')).toThrow();
  });
});

describe('NotificationFieldSchema', () => {
  it('should accept valid field with all properties', () => {
    const field = { name: 'Status', value: 'done', inline: true };
    expect(NotificationFieldSchema.parse(field)).toEqual(field);
  });

  it('should accept field without inline flag', () => {
    const field = { name: 'Status', value: 'done' };
    expect(NotificationFieldSchema.parse(field)).toEqual(field);
  });

  it('should reject field missing name', () => {
    expect(() => NotificationFieldSchema.parse({ value: 'done' })).toThrow();
  });
});

describe('NotificationMessageSchema', () => {
  it('should accept valid message with all fields', () => {
    const message = {
      title: 'Task #020 — Notifications',
      description: 'Foi finalizada por **Sidarta Veloso**',
      color: 5763719,
      fields: [
        { name: 'Status', value: 'pending → done', inline: true },
        { name: 'Branch', value: 'feat/task-020', inline: true },
      ],
      mentions: ['@Sidarta'],
      footer: { text: 'Taskin • task-020' },
    };
    expect(NotificationMessageSchema.parse(message)).toEqual(message);
  });

  it('should accept minimal message (title + description only)', () => {
    const message = {
      title: 'Task #020',
      description: 'Task completed',
    };
    expect(NotificationMessageSchema.parse(message)).toEqual(message);
  });

  it('should reject message missing title', () => {
    expect(() => NotificationMessageSchema.parse({ description: 'desc' })).toThrow();
  });
});

describe('NotificationResultSchema', () => {
  it('should accept successful result', () => {
    const result = { success: true, provider: 'discord', duration: 150 };
    expect(NotificationResultSchema.parse(result)).toEqual(result);
  });

  it('should accept failed result with error', () => {
    const result = {
      success: false,
      provider: 'discord',
      error: 'Network error',
      duration: 5000,
    };
    expect(NotificationResultSchema.parse(result)).toEqual(result);
  });

  it('should reject negative duration', () => {
    expect(() =>
      NotificationResultSchema.parse({
        success: true,
        provider: 'discord',
        duration: -1,
      }),
    ).toThrow();
  });
});

describe('NotificationDiscordConfigSchema', () => {
  it('should accept valid discord config', () => {
    const config = {
      webhookUrl: 'https://discord.com/api/webhooks/123/abc',
      events: ['task:done' as const],
    };
    expect(NotificationDiscordConfigSchema.parse(config)).toEqual(config);
  });

  it('should accept discord config with mentions', () => {
    const config = {
      webhookUrl: 'https://discord.com/api/webhooks/123/abc',
      mentions: { 'Sidarta Veloso': '<@12345>' },
      events: ['task:done' as const, 'task:start' as const],
    };
    expect(NotificationDiscordConfigSchema.parse(config)).toEqual(config);
  });

  it('should reject discord config with invalid event', () => {
    expect(() =>
      NotificationDiscordConfigSchema.parse({
        webhookUrl: 'https://discord.com/api/webhooks/123/abc',
        events: ['task:invalid'],
      }),
    ).toThrow();
  });

  it('should reject discord config missing webhookUrl', () => {
    expect(() =>
      NotificationDiscordConfigSchema.parse({
        events: ['task:done'],
      }),
    ).toThrow();
  });
});

describe('NotificationTelegramConfigSchema', () => {
  it('should accept valid telegram config', () => {
    const config = {
      botToken: '123456:ABC-DEF1234ghIkl',
      chatId: '-1001234567890',
      events: ['task:done' as const],
    };
    expect(NotificationTelegramConfigSchema.parse(config)).toEqual(config);
  });

  it('should reject telegram config missing botToken', () => {
    expect(() =>
      NotificationTelegramConfigSchema.parse({
        chatId: '-1001234567890',
        events: ['task:done'],
      }),
    ).toThrow();
  });
});

describe('NotificationConfigSchema', () => {
  it('should accept config with both providers', () => {
    const config = {
      discord: {
        webhookUrl: 'https://discord.com/api/webhooks/123/abc',
        events: ['task:done' as const],
      },
      telegram: {
        botToken: '123456:ABC-DEF1234ghIkl',
        chatId: '-1001234567890',
        events: ['task:start' as const],
      },
    };
    expect(NotificationConfigSchema.parse(config)).toEqual(config);
  });

  it('should accept config with only discord', () => {
    const config = {
      discord: {
        webhookUrl: 'https://discord.com/api/webhooks/123/abc',
        events: ['task:done' as const],
      },
    };
    expect(NotificationConfigSchema.parse(config)).toEqual(config);
  });

  it('should accept config with only telegram', () => {
    const config = {
      telegram: {
        botToken: '123456:ABC-DEF1234ghIkl',
        chatId: '-1001234567890',
        events: ['task:done' as const],
      },
    };
    expect(NotificationConfigSchema.parse(config)).toEqual(config);
  });

  it('should accept empty config (no providers)', () => {
    expect(NotificationConfigSchema.parse({})).toEqual({});
  });
});

describe('TaskinConfigSchema - with notifications', () => {
  it('should accept full config with notifications', () => {
    const config = {
      version: '1.0.0',
      provider: { type: 'fs', config: { tasksDir: 'TASKS' } },
      notifications: {
        discord: {
          webhookUrl: 'https://discord.com/api/webhooks/123/abc',
          events: ['task:done' as const],
        },
      },
    };
    const result = TaskinConfigSchema.parse(config);
    expect(result.notifications?.discord?.webhookUrl).toBe('https://discord.com/api/webhooks/123/abc');
  });

  it('should accept config without notifications', () => {
    const config = {
      version: '1.0.0',
      provider: { type: 'fs', config: { tasksDir: 'TASKS' } },
    };
    const result = TaskinConfigSchema.parse(config);
    expect(result.notifications).toBeUndefined();
  });
});

describe('MascotNoiseReactionConfigSchema', () => {
  it('fills conservative defaults for an empty block, off by default', () => {
    expect(MascotNoiseReactionConfigSchema.parse({})).toEqual({
      enabled: false,
      threshold: 0.06,
      debounceMs: 1500,
      sound: false,
      name: '',
      phrase: 'Shhhhhh...',
      volume: 1,
      sustainMs: 0,
      sustainRatio: 0.6,
    });
  });

  it('keeps values the user set', () => {
    const config = {
      enabled: true,
      threshold: 0.7,
      debounceMs: 5000,
      sustainMs: 2000,
      sustainRatio: 0.4,
      sound: true,
      name: 'Bruno',
      phrase: 'Shhhhhhhhhhhh...',
      volume: 0.8,
    };
    expect(MascotNoiseReactionConfigSchema.parse(config)).toEqual(config);
  });

  it('rejects a threshold outside the 0..1 amplitude range', () => {
    expect(MascotNoiseReactionConfigSchema.safeParse({ threshold: 1.5 }).success).toBe(false);
    expect(MascotNoiseReactionConfigSchema.safeParse({ threshold: -0.1 }).success).toBe(false);
  });

  it('rejects a negative or fractional debounce', () => {
    expect(MascotNoiseReactionConfigSchema.safeParse({ debounceMs: -1 }).success).toBe(false);
    expect(MascotNoiseReactionConfigSchema.safeParse({ debounceMs: 12.5 }).success).toBe(false);
  });
});

describe('MascotConfigSchema', () => {
  it('defaults the reactions block so an empty mascot config is inert', () => {
    expect(MascotConfigSchema.parse({})).toEqual({
      reactions: {
        noise: {
          enabled: false,
          threshold: 0.06,
          debounceMs: 1500,
          sustainMs: 0,
          sustainRatio: 0.6,
          sound: false,
          name: '',
          phrase: 'Shhhhhh...',
          volume: 1,
        },
      },
    });
  });

  it('reads a partial noise block and fills the rest', () => {
    const result = MascotConfigSchema.parse({ reactions: { noise: { enabled: true, threshold: 0.5 } } });
    expect(result.reactions.noise).toEqual({
      enabled: true,
      threshold: 0.5,
      debounceMs: 1500,
      sound: false,
      name: '',
      phrase: 'Shhhhhh...',
      volume: 1,
      sustainMs: 0,
      sustainRatio: 0.6,
    });
  });
});

describe('TaskinConfigSchema - with mascot', () => {
  it('parses the mascot noise reaction from .taskin.json', () => {
    const config = {
      version: '1.0.0',
      provider: { type: 'fs', config: { tasksDir: 'TASKS' } },
      mascot: { reactions: { noise: { enabled: true, threshold: 0.7, debounceMs: 5000, sound: false } } },
    };
    const result = TaskinConfigSchema.parse(config);
    expect(result.mascot?.reactions.noise.enabled).toBe(true);
    expect(result.mascot?.reactions.noise.threshold).toBe(0.7);
  });

  it('leaves mascot undefined when the block is absent, so the feature is off', () => {
    const config = {
      version: '1.0.0',
      provider: { type: 'fs', config: { tasksDir: 'TASKS' } },
    };
    expect(TaskinConfigSchema.parse(config).mascot).toBeUndefined();
  });
});

describe('resolveMascotNoiseSettings', () => {
  it('returns the conservative defaults when no mascot block is given', () => {
    expect(resolveMascotNoiseSettings()).toEqual({
      enabled: false,
      threshold: 0.06,
      debounceMs: 1500,
      sound: false,
      name: '',
      phrase: 'Shhhhhh...',
      volume: 1,
      sustainMs: 0,
      sustainRatio: 0.6,
    });
  });

  it('treats null the same as an absent block', () => {
    expect(resolveMascotNoiseSettings(null)).toEqual(resolveMascotNoiseSettings());
  });

  it('flattens a full mascot block into ready-to-pass settings', () => {
    const settings = resolveMascotNoiseSettings({
      reactions: {
        noise: {
          enabled: true,
          threshold: 0.7,
          debounceMs: 5000,
          sustainMs: 2000,
          sustainRatio: 0.4,
          sound: true,
          name: 'Bruno',
          phrase: 'Shhhhhhhhhhhh...',
          volume: 0.5,
        },
      },
    });
    expect(settings).toEqual({
      enabled: true,
      threshold: 0.7,
      debounceMs: 5000,
      sustainMs: 2000,
      sustainRatio: 0.4,
      sound: true,
      name: 'Bruno',
      phrase: 'Shhhhhhhhhhhh...',
      volume: 0.5,
    });
  });

  it('fills the defaults for fields omitted from a partial noise block', () => {
    expect(resolveMascotNoiseSettings({ reactions: { noise: { enabled: true } } })).toEqual({
      enabled: true,
      threshold: 0.06,
      debounceMs: 1500,
      sound: false,
      name: '',
      phrase: 'Shhhhhh...',
      volume: 1,
      sustainMs: 0,
      sustainRatio: 0.6,
    });
  });

  it('carrega a sustentacao, que ate aqui so existia como prop do componente', () => {
    const settings = resolveMascotNoiseSettings({
      reactions: { noise: { sustainMs: 2000, sustainRatio: 0.4 } },
    });
    expect(settings.sustainMs).toBe(2000);
    expect(settings.sustainRatio).toBe(0.4);
  });

  it('nao sustenta nada por padrao: dispara na primeira amostra alta', () => {
    expect(resolveMascotNoiseSettings().sustainMs).toBe(0);
    expect(resolveMascotNoiseSettings().sustainRatio).toBe(0.6);
  });

  it('recusa fracao de sustentacao fora de 0..1', () => {
    expect(() => resolveMascotNoiseSettings({ reactions: { noise: { sustainRatio: 1.2 } } })).toThrow();
  });

  it('guarda o nome de quem chamar, separado da frase', () => {
    const settings = resolveMascotNoiseSettings({ reactions: { noise: { name: 'Bruno' } } });
    expect(settings.name).toBe('Bruno');
    expect(settings.phrase).toBe('Shhhhhh...');
  });

  it('aceita a frase com o nome de quem esta falando alto — e o caso de uso', () => {
    const settings = resolveMascotNoiseSettings({
      reactions: { noise: { phrase: 'Bruno, Shhhhhhhhhhhh...' } },
    });
    expect(settings.phrase).toBe('Bruno, Shhhhhhhhhhhh...');
  });

  it('recusa volume fora de 0..1, que so poderia distorcer o som', () => {
    expect(() => resolveMascotNoiseSettings({ reactions: { noise: { volume: 1.5 } } })).toThrow();
  });

  it('recusa frase vazia: um balao em branco nao pede silencio a ninguem', () => {
    expect(() => resolveMascotNoiseSettings({ reactions: { noise: { phrase: '   ' } } })).toThrow();
  });

  it('throws on an out-of-range threshold, refusing to pass an invalid setting downstream', () => {
    expect(() => resolveMascotNoiseSettings({ reactions: { noise: { threshold: 2 } } })).toThrow();
  });
});

describe('resolveShhhReactionPlan', () => {
  it('animates and stays silent by default (motion allowed, sound off)', () => {
    expect(resolveShhhReactionPlan({ sound: false })).toEqual({
      animate: true,
      playSound: false,
      showBadge: false,
    });
  });

  it('plays the audio cue only when sound is opted in', () => {
    expect(resolveShhhReactionPlan({ sound: true })).toEqual({
      animate: true,
      playSound: true,
      showBadge: false,
    });
  });

  it('swaps the animation for a static badge under reduced motion', () => {
    expect(resolveShhhReactionPlan({ sound: false, prefersReducedMotion: true })).toEqual({
      animate: false,
      playSound: false,
      showBadge: true,
    });
  });

  it('keeps sound orthogonal to motion: reduced-motion user who opted into sound still hears it', () => {
    expect(resolveShhhReactionPlan({ sound: true, prefersReducedMotion: true })).toEqual({
      animate: false,
      playSound: true,
      showBadge: true,
    });
  });
});

describe('AutomationConfigSchema - ciSkipTag', () => {
  it('defaults to [skip ci], the only form GitHub, GitLab and Bitbucket all accept', () => {
    const result = AutomationConfigSchema.parse({ level: 'assisted' });
    expect(result.ciSkipTag).toBe('[skip ci]');
  });

  it('accepts another documented tag', () => {
    const result = AutomationConfigSchema.parse({ level: 'assisted', ciSkipTag: '[ci skip]' });
    expect(result.ciSkipTag).toBe('[ci skip]');
  });

  it('accepts an empty string, which means "do not mark the commit at all"', () => {
    const result = AutomationConfigSchema.parse({ level: 'assisted', ciSkipTag: '' });
    expect(result.ciSkipTag).toBe('');
  });

  it('accepts a tag no platform documents, for a self-hosted or Azure pipeline', () => {
    const result = AutomationConfigSchema.parse({ level: 'assisted', ciSkipTag: '***NO_CI***' });
    expect(result.ciSkipTag).toBe('***NO_CI***');
  });

  it('rejects a non-string tag', () => {
    const result = AutomationConfigSchema.safeParse({ level: 'assisted', ciSkipTag: 42 });
    expect(result.success).toBe(false);
  });
});

/**
 * Grupo como entidade.
 *
 * A identidade ja existia (`GroupIdSchema`, marcado). O que faltava era o lugar
 * onde o **nome** mora. Ate aqui ele era um campo solto repetido em cada tarefa
 * do grupo — e a repeticao nao e teorica: o taskin ja tem essa desnormalizacao
 * no assignee, que gravou o nome de exibicao em vez do id e custou 52 avisos de
 * lint num repositorio consumidor.
 */
describe('GroupSchema', () => {
  it('aceita um grupo com id e nome', () => {
    const grupo = GroupSchema.parse({ id: 'g-abc', name: 'Sprint de outubro' });

    expect(grupo.id).toBe('g-abc');
    expect(grupo.name).toBe('Sprint de outubro');
  });

  it('recusa nome vazio — um grupo sem nome nao se distingue dos outros', () => {
    expect(() => GroupSchema.parse({ id: 'g-abc', name: '' })).toThrow();
  });

  it('recusa id vazio', () => {
    expect(() => GroupSchema.parse({ id: '', name: 'Sprint' })).toThrow();
  });

  it('o id vem marcado, como o das tarefas', () => {
    const grupo = GroupSchema.parse({ id: 'g-abc', name: 'Sprint' });
    const aceitaSoGroupId = (id: GroupId) => id;

    expect(aceitaSoGroupId(grupo.id)).toBe('g-abc');
  });
});

describe('TaskinConfigSchema - labs', () => {
  const base = { version: '1.0.3', provider: { type: 'fs', config: {} } };

  it('keeps the labs features a project switched on', () => {
    expect(TaskinConfigSchema.parse({ ...base, labs: ['estimate'] }).labs).toEqual(['estimate']);
  });

  it('keeps a feature it does not know, instead of rejecting the whole config', () => {
    expect(TaskinConfigSchema.safeParse({ ...base, labs: ['estimate', 'from-a-newer-taskin'] }).success).toBe(true);
  });

  it('has no labs when the block is missing', () => {
    expect(TaskinConfigSchema.parse(base).labs).toBeUndefined();
  });

  it('lists estimate as a labs feature', () => {
    expect(LABS_FEATURES).toContain('estimate');
    expect(LabsFeatureSchema.safeParse('estimate').success).toBe(true);
    expect(LabsFeatureSchema.safeParse('nope').success).toBe(false);
  });
});

describe('sensitivity', () => {
  it('a task aceita os tres valores e fica sem o campo quando ele nao vem', () => {
    expect(SENSITIVITIES).toEqual(['public', 'internal', 'sensitive']);
    expect(SensitivitySchema.parse('internal')).toBe('internal');
    expect(() => SensitivitySchema.parse('secreto')).toThrow();
  });

  it('o valor lido de um arquivo se normaliza, e o que nao se entende vale como sensitive', () => {
    expect(parseSensitivity(' Internal ')).toBe('internal');
    expect(parseSensitivity('sensitiv')).toBe('sensitive');
    expect(parseSensitivity('')).toBe('sensitive');
  });
});

describe('requires', () => {
  const base = { id: '001', title: 't', status: 'pending', type: 'feat', createdAt: '2026-01-01T00:00:00Z' };

  it('lists the closed capabilities', () => {
    expect(CAPABILITIES).toEqual([
      'docker',
      'android-sdk',
      'jdk21',
      'gpu',
      'interactive',
      'microphone',
      'visual-review',
    ]);
  });

  it('accepts capabilities and review:<competence>', () => {
    expect(isValidRequirement('docker')).toBe(true);
    expect(isValidRequirement('review:design')).toBe(true);
    expect(isValidRequirement('review:electronics')).toBe(true);
  });

  it('rejects unknown values', () => {
    expect(isValidRequirement('dockr')).toBe(false);
    expect(isValidRequirement('review:')).toBe(false);
    expect(isValidRequirement('review:Design')).toBe(false);
  });

  it('validates requires on the TaskSchema, optional', () => {
    expect(TaskSchemaForRequires.safeParse(base).success).toBe(true);
    expect(TaskSchemaForRequires.safeParse({ ...base, requires: ['docker', 'review:design'] }).success).toBe(true);
    expect(TaskSchemaForRequires.safeParse({ ...base, requires: ['nope'] }).success).toBe(false);
  });
});
