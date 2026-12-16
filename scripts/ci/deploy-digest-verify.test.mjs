import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  verifyDeployedDigest,
  verifyEcrImage,
  verifyPushedDigest,
  verifyRunningTasks,
  verifyServiceTaskDefinition,
  verifyTaskDefinitionImage,
} from './deploy-digest-verify.mjs';

const SCRIPT = fileURLToPath(
  new URL('./deploy-digest-verify.mjs', import.meta.url)
);
const WORKFLOW = fileURLToPath(
  new URL('../../.github/workflows/deploy.yml', import.meta.url)
);

const DIGEST = `sha256:${'a'.repeat(64)}`;
const OTHER_DIGEST = `sha256:${'b'.repeat(64)}`;
const TASK_DEF_ARN =
  'arn:aws:ecs:us-east-1:123456789012:task-definition/project-one-staging-api:7';

function taskDefinition({ digest = DIGEST } = {}) {
  return {
    taskDefinition: {
      containerDefinitions: [
        {
          name: 'api',
          image: `123456789012.dkr.ecr.us-east-1.amazonaws.com/project-one-server@${digest}`,
        },
      ],
    },
  };
}

describe('verifyPushedDigest', () => {
  it('accepts the digest ECR reports when it matches the gate platformDigest', () => {
    expect(
      verifyPushedDigest({ expectedDigest: DIGEST, pushedDigest: DIGEST })
    ).toEqual({ ok: true, errors: [] });
  });

  it('fails when ECR received a different digest (manifest-to-manifest)', () => {
    const result = verifyPushedDigest({
      expectedDigest: DIGEST,
      pushedDigest: OTHER_DIGEST,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('DIGEST MISMATCH');
  });

  it('fails when the gate digest is absent', () => {
    const result = verifyPushedDigest({
      expectedDigest: '',
      pushedDigest: DIGEST,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('platformDigest del gate');
  });
});

describe('verifyEcrImage', () => {
  it('accepts when describe-images reports the expected digest', () => {
    expect(
      verifyEcrImage({
        expectedDigest: DIGEST,
        ecrImage: { imageDetails: [{ imageDigest: DIGEST }] },
      })
    ).toEqual({ ok: true, errors: [] });
  });

  it('fails when ECR does not contain the digest', () => {
    const result = verifyEcrImage({
      expectedDigest: DIGEST,
      ecrImage: { imageDetails: [{ imageDigest: OTHER_DIGEST }] },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('ECR no tiene el digest');
  });

  it('fails closed when the response has no imageDetails', () => {
    const result = verifyEcrImage({ expectedDigest: DIGEST, ecrImage: {} });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('imageDetails');
  });
});

describe('verifyTaskDefinitionImage', () => {
  it('accepts a task definition pinned by the expected digest', () => {
    expect(
      verifyTaskDefinitionImage({
        expectedDigest: DIGEST,
        taskDefinition: taskDefinition(),
      })
    ).toEqual({ ok: true, errors: [] });
  });

  it('rejects a mismatched digest (negative: must fail the deploy)', () => {
    const result = verifyTaskDefinitionImage({
      expectedDigest: DIGEST,
      taskDefinition: taskDefinition({ digest: OTHER_DIGEST }),
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('DIGEST MISMATCH');
  });

  it('rejects a tag reference, even the traceability sha tag', () => {
    const result = verifyTaskDefinitionImage({
      expectedDigest: DIGEST,
      taskDefinition: {
        taskDefinition: {
          containerDefinitions: [
            {
              name: 'api',
              image:
                '123456789012.dkr.ecr.us-east-1.amazonaws.com/project-one-server:abc123',
            },
          ],
        },
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain(
      'no referencia la imagen por digest'
    );
  });

  it('rejects a short or malformed digest suffix', () => {
    const result = verifyTaskDefinitionImage({
      expectedDigest: DIGEST,
      taskDefinition: {
        taskDefinition: {
          containerDefinitions: [
            {
              name: 'api',
              image: 'repo@sha256:deadbeef',
            },
          ],
        },
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('@sha256:<64 hex>');
  });
});

describe('verifyServiceTaskDefinition', () => {
  const service = (arn = TASK_DEF_ARN) => ({
    services: [{ taskDefinition: arn }],
  });

  it('accepts the service pointing at the registered revision', () => {
    expect(
      verifyServiceTaskDefinition({
        service: service(),
        expectedTaskDefinitionArn: TASK_DEF_ARN,
      })
    ).toEqual({ ok: true, errors: [] });
  });

  it('fails when the circuit breaker rolled back to another revision', () => {
    const result = verifyServiceTaskDefinition({
      service: service(
        'arn:aws:ecs:us-east-1:123456789012:task-definition/project-one-staging-api:6'
      ),
      expectedTaskDefinitionArn: TASK_DEF_ARN,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('circuit breaker');
  });

  it('fails when no expected revision ARN is given', () => {
    const result = verifyServiceTaskDefinition({
      service: service(),
      expectedTaskDefinitionArn: '',
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('expectedTaskDefinitionArn');
  });
});

describe('verifyRunningTasks', () => {
  it('accepts tasks running the registered revision', () => {
    expect(
      verifyRunningTasks({
        tasks: {
          tasks: [
            { taskArn: 'arn:task/1', taskDefinitionArn: TASK_DEF_ARN },
            { taskArn: 'arn:task/2', taskDefinitionArn: TASK_DEF_ARN },
          ],
        },
        expectedTaskDefinitionArn: TASK_DEF_ARN,
      })
    ).toEqual({ ok: true, errors: [] });
  });

  it('fails when a running task still uses the previous revision', () => {
    const result = verifyRunningTasks({
      tasks: {
        tasks: [
          {
            taskArn: 'arn:task/1',
            taskDefinitionArn:
              'arn:aws:ecs:us-east-1:123456789012:task-definition/project-one-staging-api:6',
          },
        ],
      },
      expectedTaskDefinitionArn: TASK_DEF_ARN,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('arn:task/1');
  });

  it('fails closed when no tasks are running', () => {
    const result = verifyRunningTasks({
      tasks: { tasks: [] },
      expectedTaskDefinitionArn: TASK_DEF_ARN,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('no hay tasks RUNNING');
  });
});

describe('verifyDeployedDigest', () => {
  it('aggregates a full deployment verification', () => {
    const result = verifyDeployedDigest({
      expectedDigest: DIGEST,
      pushedDigest: DIGEST,
      ecrImage: { imageDetails: [{ imageDigest: DIGEST }] },
      taskDefinition: taskDefinition(),
      service: { services: [{ taskDefinition: TASK_DEF_ARN }] },
      tasks: {
        tasks: [{ taskArn: 'arn:task/1', taskDefinitionArn: TASK_DEF_ARN }],
      },
      expectedTaskDefinitionArn: TASK_DEF_ARN,
    });

    expect(result.ok).toBe(true);
    expect(result.checks).toEqual([
      'pushed-digest',
      'ecr-image',
      'task-definition',
      'service',
      'running-tasks',
    ]);
  });

  it('fails when no check can be performed', () => {
    const result = verifyDeployedDigest({ expectedDigest: DIGEST });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain(
      'no se pidió ninguna comprobación'
    );
  });
});

describe('deploy-digest-verify (CLI)', () => {
  const write = (name, value) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'deploy-digest-'));
    const file = path.join(dir, name);
    writeFileSync(file, JSON.stringify(value), 'utf8');
    return file;
  };

  it('exits 0 on a verified deployment', () => {
    const stdout = execFileSync(
      process.execPath,
      [
        SCRIPT,
        '--expected-digest',
        DIGEST,
        '--task-definition-json',
        write('task-def.json', taskDefinition()),
        '--expected-task-definition-arn',
        TASK_DEF_ARN,
        '--service-json',
        write('service.json', { services: [{ taskDefinition: TASK_DEF_ARN }] }),
      ],
      { stdio: 'pipe', encoding: 'utf8' }
    );

    expect(stdout).toContain('Deploy por digest OK');
  });

  it('exits 1 on a mismatched digest', () => {
    let status = 0;
    let stderr = '';
    try {
      execFileSync(
        process.execPath,
        [
          SCRIPT,
          '--expected-digest',
          DIGEST,
          '--task-definition-json',
          write(
            'task-def-other.json',
            taskDefinition({ digest: OTHER_DIGEST })
          ),
        ],
        { stdio: 'pipe', encoding: 'utf8' }
      );
    } catch (error) {
      status = error.status;
      stderr = error.stderr ?? '';
    }

    expect(status).toBe(1);
    expect(stderr).toContain('DIGEST MISMATCH');
  });

  it('exits 1 when a JSON input cannot be read', () => {
    let status = 0;
    try {
      execFileSync(
        process.execPath,
        [
          SCRIPT,
          '--expected-digest',
          DIGEST,
          '--ecr-image-json',
          path.join(tmpdir(), 'does-not-exist', 'images.json'),
        ],
        { stdio: 'pipe', encoding: 'utf8' }
      );
    } catch (error) {
      status = error.status;
    }

    expect(status).toBe(1);
  });
});

describe('deploy.yml wiring (digest-only deploy)', () => {
  const workflow = readFileSync(WORKFLOW, 'utf8');

  it('publishes no :latest tag to ECR', () => {
    expect(workflow).not.toContain('project-one-server:latest');
  });

  it('references the pushed digest in the inline production task definition', () => {
    // Staging ya no lleva JSON inline (change `cd-stage6-manifest-render`):
    // se renderiza de un template versionado. Producción sigue inline hasta
    // Stage 10, con el digest expandido desde el heredoc.
    const pinned = workflow.match(
      /"image": "\$\{AWS_ACCOUNT_ID\}\.dkr\.ecr\.\$\{AWS_REGION\}\.amazonaws\.com\/project-one-server@\$\{IMAGE_DIGEST\}"/g
    );
    expect(pinned).toHaveLength(1);
    expect(workflow).toContain('needs.ecr-push.outputs.digest');
    expect(workflow).toContain(
      'platform-digest: ${{ steps.pkg.outputs.platform-digest }}'
    );
  });

  it('renders the staging task definition from the versioned template', () => {
    expect(workflow).toContain(
      'deploy/ecs/task-definition.staging.template.json'
    );
    expect(workflow).toContain('scripts/ci/render-task-definition.mjs');
    expect(workflow).toContain(
      'project-one-server@${{ needs.ecr-push.outputs.digest }}'
    );
    expect(workflow).toContain('--cli-input-json');
  });

  it('verifies the build attestation before applying', () => {
    // Gate-before-apply del change `cd-stage6-manifest-render`: el step de
    // atestación debe preceder al render/registro de la revisión.
    const attest = workflow.indexOf(
      'Verify build attestation before apply (staging)'
    );
    const render = workflow.indexOf('Render task definition (staging)');
    expect(attest).toBeGreaterThan(-1);
    expect(render).toBeGreaterThan(attest);
  });
});
