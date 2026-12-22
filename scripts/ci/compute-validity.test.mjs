import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ALERT_KIND,
  DEFAULT_MAX_OLD_TASK_DRAIN_MINUTES,
  DEFAULT_MAX_STANDALONE_TASK_HOURS,
  EKS_AUTO_MAX_NODE_AGE_DAYS,
  REPORT_KIND,
  checkComputeValidity,
  evaluateNodes,
  evaluateRetirementEvents,
  evaluateTasks,
  isRetirementEvent,
} from './compute-validity.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'compute-validity.mjs');
const WORKFLOW_PATH = path.join(
  ROOT,
  '.github',
  'workflows',
  'compute-validity.yml'
);
const WORKFLOW_TEXT = fs.readFileSync(WORKFLOW_PATH, 'utf8');
const WORKFLOW = parse(WORKFLOW_TEXT);
const NOW = new Date('2026-12-20T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compute-validity-'));
  createdDirs.push(dir);
  return dir;
}

function fullInput(overrides = {}) {
  return {
    environment: 'staging',
    platform: 'ecs-fargate',
    services: [
      {
        name: 'api',
        status: 'ACTIVE',
        desiredCount: 2,
        runningCount: 2,
        taskDefinition: 'td:2',
      },
    ],
    tasks: [
      {
        taskArn: 'arn:aws:ecs:us-east-1:1:task/cluster/1',
        group: 'service:api',
        taskDefinitionArn: 'td:2',
        lastStatus: 'RUNNING',
        startedAt: '2026-12-20T08:00:00Z',
      },
      {
        taskArn: 'arn:aws:ecs:us-east-1:1:task/cluster/2',
        group: 'api',
        lastStatus: 'RUNNING',
        startedAt: '2026-12-20T11:30:00Z',
      },
    ],
    healthEvents: [],
    healthEventsAvailable: true,
    ...overrides,
  };
}

describe('node/AMI validity (task 1.2)', () => {
  it('is N/A on ECS Fargate with an explicit rule (spike decision 1.1)', () => {
    const result = evaluateNodes({
      platform: 'ecs-fargate',
      nodes: [],
      now: NOW,
    });
    expect(result.status).toBe('N/A');
    expect(result.advisory).toBe(true);
    expect(result.rule).toMatch(/ECS Fargate/);
    expect(result.rule).toMatch(/N\/A/);
    expect(result.violations).toEqual([]);
    expect(result.errors).toEqual([]);
  });

  it('rejects EKS/managed nodes declared on an ECS Fargate platform', () => {
    const result = evaluateNodes({
      platform: 'ecs-fargate',
      nodes: [
        { id: 'n1', runtime: 'eks-auto', createdAt: '2026-12-19T00:00:00Z' },
      ],
      now: NOW,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/cannot have EKS\/managed nodes/);
  });

  it('passes EKS Auto Mode nodes up to 21 days and fails older nodes', () => {
    const limit = EKS_AUTO_MAX_NODE_AGE_DAYS;
    expect(limit).toBe(21);
    const exact = evaluateNodes({
      platform: 'eks-auto',
      nodes: [
        { id: 'n1', runtime: 'eks-auto', createdAt: '2026-11-29T12:00:00Z' },
      ],
      now: NOW,
    });
    expect(exact.status).toBe('PASS');
    expect(exact.checked).toBe(1);
    expect(exact.violations).toEqual([]);

    const stale = evaluateNodes({
      platform: 'eks-auto',
      nodes: [
        { id: 'n1', runtime: 'eks-auto', createdAt: '2026-11-29T11:00:00Z' },
      ],
      now: NOW,
    });
    expect(stale.status).toBe('FAIL');
    expect(stale.violations[0]).toMatchObject({
      type: 'node-age-exceeded',
      nodeId: 'n1',
      runtime: 'eks-auto',
      thresholdDays: 21,
    });
    expect(stale.violations[0].ageDays).toBeGreaterThan(21);
  });

  it('rejects invalid EKS Auto Mode node entries', () => {
    for (const [nodes, expected] of [
      [[{ id: 'n1', createdAt: 'bad' }], /invalid createdAt/],
      [[{ id: 'n1', createdAt: '2026-12-21T00:00:00Z' }], /future/],
      [[{ createdAt: '2026-12-19T00:00:00Z' }], /must have an id/],
      [
        [{ id: 'n1', runtime: 'managed', createdAt: '2026-12-19T00:00:00Z' }],
        /does not match platform/,
      ],
      [['bad'], /must be an object/],
    ]) {
      const result = evaluateNodes({
        platform: 'eks-auto',
        nodes,
        now: NOW,
      });
      expect(result.status).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      evaluateNodes({ platform: 'eks-auto', nodes: 'bad', now: NOW }).status
    ).toBe('FAIL');
  });

  it('requires the latest patched AMI on managed node groups', () => {
    const patched = evaluateNodes({
      platform: 'managed',
      latestPatchedAmiId: 'ami-new',
      nodes: [{ id: 'n1', runtime: 'managed', amiId: 'ami-new' }],
      now: NOW,
    });
    expect(patched.status).toBe('PASS');
    expect(patched.rule).toMatch(/patched AMI/);

    const unpatched = evaluateNodes({
      platform: 'managed',
      latestPatchedAmiId: 'ami-new',
      nodes: [{ id: 'n1', runtime: 'managed', amiId: 'ami-old' }],
      now: NOW,
    });
    expect(unpatched.status).toBe('FAIL');
    expect(unpatched.violations[0]).toMatchObject({
      type: 'ami-not-patched',
      nodeId: 'n1',
      amiId: 'ami-old',
      expectedAmiId: 'ami-new',
    });

    expect(
      evaluateNodes({
        platform: 'managed',
        nodes: [{ id: 'n1', runtime: 'managed', amiId: 'ami-new' }],
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/latestPatchedAmiId/);
    expect(
      evaluateNodes({
        platform: 'managed',
        latestPatchedAmiId: 'ami-new',
        nodes: [{ id: 'n1', runtime: 'managed' }],
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/amiId/);
  });

  it('rejects invalid platform, now, and nodes input', () => {
    expect(
      evaluateNodes({ platform: 'lambda', now: NOW }).errors.join(' ')
    ).toMatch(/platform/);
    expect(
      evaluateNodes({ platform: 'ecs-fargate', now: 'bad' }).errors.join(' ')
    ).toMatch(/now/);
    expect(
      evaluateNodes({
        platform: 'ecs-fargate',
        nodes: {},
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/array/);
  });
});

describe('task retirement events (task 1.3)', () => {
  const retirementEvent = {
    eventArn:
      'arn:aws:health:us-east-1::event/ECS/AWS_ECS_TASK_RETIREMENT_SCHEDULED/1',
    service: 'ECS',
    eventTypeCode: 'AWS_ECS_TASK_RETIREMENT_SCHEDULED',
    eventTypeCategory: 'scheduledChange',
    startTime: '2026-12-20T11:00:00Z',
    endTime: '2026-12-20T13:00:00Z',
    eventDescription: [
      { language: 'en_US', latestDescription: 'Fargate task retirement' },
    ],
  };

  it('classifies ECS/Fargate retirement events', () => {
    expect(isRetirementEvent(retirementEvent)).toBe(true);
    expect(
      isRetirementEvent({ eventTypeCode: 'AWS_ECS_TASK_RETIREMENT_SCHEDULED' })
    ).toBe(true);
    expect(
      isRetirementEvent({
        eventTypeCode: 'AWS_ECS_SERVICE_TASK_RETIREMENT',
        service: 'FARGATE',
      })
    ).toBe(true);
    expect(
      isRetirementEvent({
        eventTypeCode: 'AWS_ECS_TASK_RETIREMENT_SCHEDULED',
        service: 'EC2',
      })
    ).toBe(false);
    expect(
      isRetirementEvent({
        eventTypeCode: 'AWS_EC2_INSTANCE_REBOOT',
        service: 'EC2',
      })
    ).toBe(false);
    expect(isRetirementEvent(null)).toBe(false);
  });

  it('fires an alert for a retirement event in the window', () => {
    const result = evaluateRetirementEvents({
      events: [retirementEvent],
      now: NOW,
    });
    expect(result.status).toBe('ALERT');
    expect(result.checked).toBe(1);
    expect(result.alerts).toHaveLength(1);
    expect(result.alerts[0]).toMatchObject({
      kind: ALERT_KIND,
      target: 'incident-response',
      severity: 'high',
      eventTypeCode: 'AWS_ECS_TASK_RETIREMENT_SCHEDULED',
      service: 'ECS',
      eventArn: retirementEvent.eventArn,
      startTime: '2026-12-20T11:00:00.000Z',
      endTime: '2026-12-20T13:00:00.000Z',
    });
    expect(result.alerts[0].reason).toMatch(/task retirement/i);
    expect(result.errors).toEqual([]);
  });

  it('accepts epoch timestamps from AWS Health JSON', () => {
    const epoch = {
      ...retirementEvent,
      startTime: Math.floor(new Date('2026-12-20T11:00:00Z').getTime() / 1000),
      endTime: Math.floor(new Date('2026-12-20T13:00:00Z').getTime() / 1000),
    };
    const result = evaluateRetirementEvents({ events: [epoch], now: NOW });
    expect(result.status).toBe('ALERT');
    expect(result.alerts[0].startTime).toBe('2026-12-20T11:00:00.000Z');
  });

  it('ignores old, unrelated, and non-retirement events', () => {
    const old = {
      ...retirementEvent,
      startTime: '2026-12-15T00:00:00Z',
      endTime: '2026-12-15T02:00:00Z',
    };
    expect(evaluateRetirementEvents({ events: [old], now: NOW })).toMatchObject(
      { status: 'PASS', alerts: [], checked: 1 }
    );
    expect(
      evaluateRetirementEvents({
        events: [
          {
            eventTypeCode: 'AWS_ECS_SERVICE_EVENT',
            service: 'ECS',
            startTime: '2026-12-20T11:00:00Z',
          },
        ],
        now: NOW,
      })
    ).toMatchObject({ status: 'PASS', alerts: [], checked: 0 });
    expect(
      evaluateRetirementEvents({
        events: [{ ...retirementEvent, service: 'EC2' }],
        now: NOW,
      })
    ).toMatchObject({ status: 'PASS', alerts: [], checked: 0 });
  });

  it('alerts on upcoming retirement events and sorts alerts', () => {
    const later = {
      ...retirementEvent,
      eventTypeCode: 'AWS_ECS_TASK_RETIREMENT_SCHEDULED',
      startTime: '2026-12-21T10:00:00Z',
      endTime: '2026-12-21T12:00:00Z',
    };
    const result = evaluateRetirementEvents({
      events: [later, retirementEvent],
      now: NOW,
    });
    expect(result.status).toBe('ALERT');
    expect(result.alerts.map((a) => a.startTime)).toEqual([
      '2026-12-20T11:00:00.000Z',
      '2026-12-21T10:00:00.000Z',
    ]);
  });

  it('reports malformed events and invalid inputs', () => {
    for (const [event, expected] of [
      [{ ...retirementEvent, startTime: 'bad' }, /invalid startTime/],
      [{ ...retirementEvent, endTime: 'bad' }, /invalid endTime/],
      [
        {
          ...retirementEvent,
          startTime: '2026-12-20T14:00:00Z',
          endTime: '2026-12-20T13:00:00Z',
        },
        /after endTime/,
      ],
    ]) {
      const result = evaluateRetirementEvents({ events: [event], now: NOW });
      expect(result.status).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      evaluateRetirementEvents({ events: 'bad', now: NOW }).errors.join(' ')
    ).toMatch(/array/);
    expect(
      evaluateRetirementEvents({ events: ['bad'], now: NOW }).errors.join(' ')
    ).toMatch(/object/);
    expect(
      evaluateRetirementEvents({ events: [], now: 'bad' }).errors.join(' ')
    ).toMatch(/now/);
    expect(
      evaluateRetirementEvents({
        events: [],
        now: NOW,
        windowHours: 0,
      }).errors.join(' ')
    ).toMatch(/windowHours/);
  });
});

describe('standalone lifetime and service task replacement (task 1.4)', () => {
  const baseService = {
    name: 'api',
    status: 'ACTIVE',
    taskDefinition: 'td:2',
  };

  it('passes standalone tasks up to 24h and fails older ones', () => {
    expect(DEFAULT_MAX_STANDALONE_TASK_HOURS).toBe(24);
    const exact = evaluateTasks({
      services: [baseService],
      tasks: [
        { taskArn: 't1', group: 'api', startedAt: '2026-12-19T12:00:00Z' },
      ],
      now: NOW,
    });
    expect(exact.status).toBe('PASS');
    expect(exact.counts).toEqual({ standalone: 1, service: 0 });

    const stale = evaluateTasks({
      services: [baseService],
      tasks: [
        { taskArn: 't1', group: 'api', startedAt: '2026-12-19T11:00:00Z' },
      ],
      now: NOW,
    });
    expect(stale.status).toBe('FAIL');
    expect(stale.violations[0]).toMatchObject({
      type: 'standalone-lifetime-exceeded',
      taskArn: 't1',
      group: 'api',
      thresholdHours: 24,
    });
    expect(stale.violations[0].ageHours).toBeGreaterThan(24);
  });

  it('respects custom standalone lifetime threshold', () => {
    const tasks = [
      { taskArn: 't1', group: 'api', startedAt: '2026-12-19T06:00:00Z' },
    ];
    expect(
      evaluateTasks({ services: [baseService], tasks, now: NOW }).status
    ).toBe('FAIL');
    expect(
      evaluateTasks({
        services: [baseService],
        tasks,
        now: NOW,
        maxStandaloneTaskHours: 48,
      }).status
    ).toBe('PASS');
  });

  it('fails when old service task definition tasks are not replaced', () => {
    expect(DEFAULT_MAX_OLD_TASK_DRAIN_MINUTES).toBe(60);
    const stale = evaluateTasks({
      services: [baseService],
      tasks: [
        {
          taskArn: 't-old',
          group: 'service:api',
          taskDefinitionArn: 'td:1',
          startedAt: '2026-12-20T09:00:00Z',
        },
      ],
      now: NOW,
    });
    expect(stale.status).toBe('FAIL');
    expect(stale.violations[0]).toMatchObject({
      type: 'stale-service-task',
      taskArn: 't-old',
      service: 'api',
      taskDefinitionArn: 'td:1',
      currentTaskDefinition: 'td:2',
      thresholdMinutes: 60,
    });
    expect(stale.violations[0].ageMinutes).toBe(180);
  });

  it('passes current task definitions and recent old tasks within drain threshold', () => {
    expect(
      evaluateTasks({
        services: [baseService],
        tasks: [
          {
            taskArn: 't-current',
            group: 'service:api',
            taskDefinitionArn: 'td:2',
            startedAt: '2026-12-19T00:00:00Z',
          },
        ],
        now: NOW,
      }).status
    ).toBe('PASS');

    expect(
      evaluateTasks({
        services: [baseService],
        tasks: [
          {
            taskArn: 't-old',
            group: 'service:api',
            taskDefinitionArn: 'td:1',
            startedAt: '2026-12-20T11:30:00Z',
          },
        ],
        now: NOW,
      }).status
    ).toBe('PASS');

    expect(
      evaluateTasks({
        services: [baseService],
        tasks: [
          {
            taskArn: 't-old',
            group: 'service:api',
            taskDefinitionArn: 'td:1',
            startedAt: '2026-12-20T09:00:00Z',
          },
        ],
        now: NOW,
        maxOldTaskDrainMinutes: 300,
      }).status
    ).toBe('PASS');
  });

  it('flags orphan service tasks (missing or inactive service)', () => {
    const missing = evaluateTasks({
      services: [baseService],
      tasks: [
        {
          taskArn: 't1',
          group: 'service:worker',
          startedAt: '2026-12-20T11:00:00Z',
        },
      ],
      now: NOW,
    });
    expect(missing.status).toBe('FAIL');
    expect(missing.violations[0]).toMatchObject({
      type: 'orphan-service-task',
      service: 'worker',
    });

    const inactive = evaluateTasks({
      services: [{ ...baseService, status: 'DRAINING' }],
      tasks: [
        {
          taskArn: 't1',
          group: 'service:api',
          startedAt: '2026-12-20T11:00:00Z',
        },
      ],
      now: NOW,
    });
    expect(inactive.status).toBe('FAIL');
    expect(inactive.violations[0]).toMatchObject({
      type: 'orphan-service-task',
      status: 'DRAINING',
    });
  });

  it('rejects malformed task input and invalid limits', () => {
    for (const [tasks, expected] of [
      [[{ group: 'api', startedAt: '2026-12-20T11:00:00Z' }], /taskArn/],
      [[{ taskArn: 't1', startedAt: '2026-12-20T11:00:00Z' }], /group/],
      [
        [{ taskArn: 't1', group: 'api', startedAt: 'bad' }],
        /invalid startedAt/,
      ],
      [
        [{ taskArn: 't1', group: 'api', startedAt: '2026-12-21T00:00:00Z' }],
        /future/,
      ],
      [['bad'], /object/],
    ]) {
      const result = evaluateTasks({
        services: [baseService],
        tasks,
        now: NOW,
      });
      expect(result.status).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      evaluateTasks({
        services: ['bad'],
        tasks: [],
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/must have a name/);
    expect(
      evaluateTasks({
        services: [],
        tasks: [],
        now: NOW,
        maxStandaloneTaskHours: 0,
      }).errors.join(' ')
    ).toMatch(/maxStandaloneTaskHours/);
    expect(
      evaluateTasks({
        services: [],
        tasks: [],
        now: NOW,
        maxOldTaskDrainMinutes: -1,
      }).errors.join(' ')
    ).toMatch(/maxOldTaskDrainMinutes/);
    expect(
      evaluateTasks({ services: 'bad', tasks: [], now: NOW }).errors.join(' ')
    ).toMatch(/services/);
    expect(
      evaluateTasks({ services: [], tasks: 'bad', now: NOW }).errors.join(' ')
    ).toMatch(/tasks/);
    expect(
      evaluateTasks({ services: [], tasks: [], now: 'bad' }).errors.join(' ')
    ).toMatch(/now/);
  });
});

describe('combined check', () => {
  it('passes on ECS Fargate with node check N/A and conditional advisory', () => {
    const report = checkComputeValidity(fullInput(), { now: NOW });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.platform).toBe('ecs-fargate');
    expect(report.conditional).toMatch(/ADVISORY/);
    expect(report.conditional).toMatch(/N\/A/);
    expect(report.checks.nodes.status).toBe('N/A');
    expect(report.checks.nodes.advisory).toBe(true);
    expect(report.checks.tasks.status).toBe('PASS');
    expect(report.checks.retirement.status).toBe('PASS');
    expect(report.violations).toEqual([]);
    expect(report.alerts).toEqual([]);
    expect(report.errors).toEqual([]);
    expect(report.limits).toEqual({
      eksAutoMaxNodeAgeDays: 21,
      maxStandaloneTaskHours: 24,
      maxOldTaskDrainMinutes: 60,
      retirementWindowHours: 24,
    });
    expect(report.spikeDecision.platform).toBe('ecs-fargate');
  });

  it('fails on stale standalone tasks', () => {
    const report = checkComputeValidity(
      fullInput({
        tasks: [
          {
            taskArn: 't1',
            group: 'api',
            startedAt: '2026-12-19T00:00:00Z',
          },
        ],
      }),
      { now: NOW }
    );
    expect(report.verdict).toBe('FAIL');
    expect(report.violations[0].type).toBe('standalone-lifetime-exceeded');
  });

  it('fails and exposes alerts when a retirement event occurs', () => {
    const report = checkComputeValidity(
      fullInput({
        healthEvents: [
          {
            service: 'ECS',
            eventTypeCode: 'AWS_ECS_TASK_RETIREMENT_SCHEDULED',
            startTime: '2026-12-20T11:00:00Z',
            endTime: '2026-12-20T13:00:00Z',
          },
        ],
      }),
      { now: NOW }
    );
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.retirement.status).toBe('ALERT');
    expect(report.alerts).toHaveLength(1);
    expect(report.alerts[0]).toMatchObject({
      kind: ALERT_KIND,
      target: 'incident-response',
    });
  });

  it('marks retirement N/A with a gap when AWS Health API is unavailable', () => {
    const report = checkComputeValidity(
      fullInput({
        healthEventsAvailable: false,
        healthEventsError: 'SubscriptionRequiredException',
      }),
      { now: NOW }
    );
    expect(report.verdict).toBe('PASS');
    expect(report.checks.retirement.status).toBe('N/A');
    expect(report.checks.retirement.rule).toMatch(/AWS Health API unavailable/);
    expect(report.gaps.join(' ')).toMatch(/health-api-unavailable/);
    expect(report.gaps.join(' ')).toMatch(/SubscriptionRequiredException/);
  });

  it('evaluates EKS Auto Mode and managed nodes when selected', () => {
    const eks = checkComputeValidity(
      fullInput({
        platform: 'eks-auto',
        nodes: [
          { id: 'n1', runtime: 'eks-auto', createdAt: '2026-12-19T00:00:00Z' },
        ],
      }),
      { now: NOW }
    );
    expect(eks.verdict).toBe('PASS');
    expect(eks.conditional).toBe('BLOCKING');
    expect(eks.checks.nodes.status).toBe('PASS');

    const managed = checkComputeValidity(
      fullInput({
        platform: 'managed',
        latestPatchedAmiId: 'ami-new',
        nodes: [{ id: 'n1', runtime: 'managed', amiId: 'ami-old' }],
      }),
      { now: NOW }
    );
    expect(managed.verdict).toBe('FAIL');
    expect(managed.violations[0].type).toBe('ami-not-patched');
  });

  it('rejects invalid input and now', () => {
    expect(checkComputeValidity(null, { now: NOW }).verdict).toBe('FAIL');
    expect(checkComputeValidity('bad', { now: NOW }).errors.join(' ')).toMatch(
      /object/
    );
    expect(
      checkComputeValidity(fullInput({ platform: 'lambda' }), {
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/platform/);
    expect(
      checkComputeValidity(fullInput({ environment: '' }), {
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/environment/);
    expect(checkComputeValidity(fullInput(), { now: 'bad' }).verdict).toBe(
      'FAIL'
    );
  });
});

describe('CLI', () => {
  function runCli(args) {
    try {
      return {
        status: 0,
        stdout: execFileSync(process.execPath, [CLI, ...args], {
          cwd: ROOT,
          encoding: 'utf8',
        }),
      };
    } catch (error) {
      return {
        status: error.status,
        stdout: String(error.stdout || ''),
        stderr: String(error.stderr || ''),
      };
    }
  }

  it('writes a report on PASS and exits 0', () => {
    const dir = tmpDir();
    const inputPath = path.join(dir, 'input.json');
    fs.writeFileSync(inputPath, JSON.stringify(fullInput()));
    const out = path.join(dir, 'report.json');
    const result = runCli([
      'check',
      '--input',
      inputPath,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe(NOW.toISOString());
    expect(report.checks.nodes.status).toBe('N/A');
  });

  it('exits 1 on FAIL and supports custom thresholds', () => {
    const dir = tmpDir();
    const inputPath = path.join(dir, 'input.json');
    fs.writeFileSync(
      inputPath,
      JSON.stringify(
        fullInput({
          tasks: [
            { taskArn: 't1', group: 'api', startedAt: '2026-12-19T06:00:00Z' },
          ],
        })
      )
    );
    const out = path.join(dir, 'report.json');
    expect(
      runCli([
        'check',
        '--input',
        inputPath,
        '--now',
        NOW.toISOString(),
        '--out',
        out,
      ]).status
    ).toBe(1);
    expect(
      runCli([
        'check',
        '--input',
        inputPath,
        '--now',
        NOW.toISOString(),
        '--max-standalone-hours',
        '48',
        '--out',
        out,
      ]).status
    ).toBe(0);
    expect(
      JSON.parse(fs.readFileSync(out, 'utf8')).limits.maxStandaloneTaskHours
    ).toBe(48);
  });

  it('exits 2 on bad usage, files, now, or thresholds', () => {
    const dir = tmpDir();
    const inputPath = path.join(dir, 'input.json');
    fs.writeFileSync(inputPath, JSON.stringify(fullInput()));
    expect(runCli([]).status).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
    expect(runCli(['check']).status).toBe(2);
    expect(
      runCli(['check', '--input', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['check', '--input', inputPath, '--now', 'bad']).status).toBe(
      2
    );
    expect(
      runCli(['check', '--input', inputPath, '--max-standalone-hours', '0'])
        .status
    ).toBe(2);
    expect(
      runCli(['check', '--input', inputPath, '--max-old-drain-minutes', 'bad'])
        .status
    ).toBe(2);
  });
});

describe('workflow wiring', () => {
  it('runs daily with manual dispatch and the enable gate', () => {
    expect(WORKFLOW.on.schedule[0].cron).toBe('0 5 * * *');
    expect(Object.keys(WORKFLOW.on)).toContain('workflow_dispatch');
    const job = WORKFLOW.jobs['compute-validity'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("vars.COMPUTE_VALIDITY_ENABLED == 'true'");
    expect(job.permissions).toMatchObject({
      contents: 'read',
      'id-token': 'write',
    });
  });

  it('collects ECS services/tasks and AWS Health events, evaluates, uploads evidence', () => {
    const job = WORKFLOW.jobs['compute-validity'];
    const steps = job.steps;
    expect(
      steps.some((s) =>
        s.uses?.startsWith('aws-actions/configure-aws-credentials@')
      )
    ).toBe(true);
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/aws ecs list-services/);
    expect(runText).toMatch(/aws ecs describe-services/);
    expect(runText).toMatch(/aws ecs list-tasks/);
    expect(runText).toMatch(/aws ecs describe-tasks/);
    expect(runText).toMatch(/aws health describe-events/);
    expect(runText).toMatch(/eventTypeCategories=scheduledChange/);
    expect(runText).toMatch(/compute-validity\.mjs check/);
    expect(runText).toMatch(/--input stage11-reports\/compute-input\.json/);
    expect(runText).toMatch(/healthEventsAvailable/);
    expect(runText).toMatch(/::warning::AWS Health API unavailable/);
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-compute-validity-${{ github.run_id }}'
          ) &&
          s.if === 'always()'
      )
    ).toBe(true);
  });
});

describe('documentation and scope', () => {
  it('documents the spike decision, runtime checks, alert, and exclusion', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-compute-validity.md'),
      'utf8'
    );
    expect(doc).toMatch(/ECS Fargate/);
    expect(doc).toMatch(/EKS Auto Mode/);
    expect(doc).toMatch(/21/);
    expect(doc).toMatch(/N\/A/);
    expect(doc).toMatch(/conditional-ADVISORY/);
    expect(doc).toMatch(/AWS Health/);
    expect(doc).toMatch(/standalone/i);
    expect(doc).toMatch(/24/);
    expect(doc).toMatch(/60/);
    expect(doc).toMatch(/excluded|excluido/i);
  });

  it('marks the pipeline box as existing and stays out of the aggregator', () => {
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-compute-validity \[BLOCKING, N\/A Fargate\] \(exists\)/
    );
    const deploy = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
      'utf8'
    );
    expect(deploy).not.toMatch(/compute-validity/);
  });
});
