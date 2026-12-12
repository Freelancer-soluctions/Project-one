import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  RenderError,
  collectPlaceholders,
  parseArgs,
  renderTaskDefinition,
} from './render-task-definition.mjs';

const DIGEST = `sha256:${'a'.repeat(64)}`;
const IMAGE = `123456789012.dkr.ecr.us-east-1.amazonaws.com/project-one-server@${DIGEST}`;

function template(overrides = {}) {
  return JSON.stringify({
    family: 'project-one-staging-api',
    networkMode: 'awsvpc',
    requiresCompatibilities: ['FARGATE'],
    cpu: '256',
    memory: '512',
    executionRoleArn: '${EXECUTION_ROLE_ARN}',
    taskRoleArn: '${TASK_ROLE_ARN}',
    containerDefinitions: [
      {
        name: 'api',
        image: '${IMAGE_URI}',
        environment: [{ name: 'NODE_ENV', value: 'staging' }],
        secrets: [
          { name: 'DATABASE_URL', valueFrom: '${DATABASE_URL_SECRET_ARN}' },
        ],
      },
    ],
    ...overrides,
  });
}

function vars(overrides = {}) {
  return {
    EXECUTION_ROLE_ARN: 'arn:aws:iam::123456789012:role/exec',
    TASK_ROLE_ARN: 'arn:aws:iam::123456789012:role/task',
    IMAGE_URI: IMAGE,
    DATABASE_URL_SECRET_ARN:
      'arn:aws:secretsmanager:us-east-1:123456789012:secret:db',
    ...overrides,
  };
}

describe('collectPlaceholders (unit)', () => {
  it('lista y ordena los placeholders únicos', () => {
    expect(collectPlaceholders('{"a":"${B}","b":"${A}","c":"${B}"}')).toEqual([
      'A',
      'B',
    ]);
    expect(collectPlaceholders('sin placeholders')).toEqual([]);
  });
});

describe('renderTaskDefinition (unit)', () => {
  it('sustituye todas las variables y produce JSON válido', () => {
    const { json, taskDefinition } = renderTaskDefinition({
      template: template(),
      vars: vars(),
    });

    expect(JSON.parse(json)).toEqual(taskDefinition);
    expect(taskDefinition.containerDefinitions[0].image).toBe(IMAGE);
    expect(taskDefinition.executionRoleArn).toBe(vars().EXECUTION_ROLE_ARN);
    expect(json.endsWith('\n')).toBe(true);
  });

  it('es determinista: mismas entradas, mismos bytes', () => {
    const first = renderTaskDefinition({
      template: template(),
      vars: vars(),
    }).json;
    const second = renderTaskDefinition({
      template: template(),
      vars: vars(),
    }).json;

    expect(second).toBe(first);
  });

  it('falla cerrado si falta una variable y la nombra', () => {
    const incomplete = vars();
    delete incomplete.TASK_ROLE_ARN;

    expect(() =>
      renderTaskDefinition({ template: template(), vars: incomplete })
    ).toThrow(/variables sin valor: TASK_ROLE_ARN/);
  });

  it('tolera variables extra sin incluirlas en el manifest', () => {
    const { json } = renderTaskDefinition({
      template: template(),
      vars: vars({ UNUSED: 'x' }),
    });

    expect(json).not.toContain('UNUSED');
  });

  it('escapa correctamente valores con comillas y saltos de línea', () => {
    const { taskDefinition } = renderTaskDefinition({
      template: template(),
      vars: vars({ EXECUTION_ROLE_ARN: 'arn:with"quote\nline' }),
    });

    expect(taskDefinition.executionRoleArn).toBe('arn:with"quote\nline');
  });

  it('rechaza templates que no son JSON objeto', () => {
    expect(() => renderTaskDefinition({ template: '{', vars: {} })).toThrow(
      RenderError
    );
    expect(() => renderTaskDefinition({ template: '[]', vars: {} })).toThrow(
      'el template debe ser un objeto JSON'
    );
  });

  it('exige family y containers no vacíos', () => {
    expect(() =>
      renderTaskDefinition({ template: template({ family: '' }), vars: vars() })
    ).toThrow('`family` es obligatoria');
    expect(() =>
      renderTaskDefinition({
        template: template({ containerDefinitions: [] }),
        vars: vars(),
      })
    ).toThrow('`containerDefinitions` debe ser un array no vacío');
    expect(() =>
      renderTaskDefinition({
        template: template({ containerDefinitions: ['nope'] }),
        vars: vars(),
      })
    ).toThrow('containerDefinitions[0] debe ser un objeto');
  });

  it('exige imagen por digest: rechaza tags', () => {
    expect(() =>
      renderTaskDefinition({
        template: template(),
        vars: vars({ IMAGE_URI: 'repo/project-one-server:latest' }),
      })
    ).toThrow(/debe ser por digest/);
  });

  it('rechaza un digest con longitud o alfabeto inválidos', () => {
    expect(() =>
      renderTaskDefinition({
        template: template(),
        vars: vars({ IMAGE_URI: 'repo/server@sha256:abc' }),
      })
    ).toThrow(/debe ser por digest/);
  });
});

describe('parseArgs (unit)', () => {
  it('parsea template, out y variables repetidas', () => {
    const options = parseArgs([
      '--template',
      't.json',
      '--out',
      'o.json',
      '--var',
      'A=1',
      '--var',
      'B=x=y',
    ]);

    expect(options).toEqual({
      template: 't.json',
      out: 'o.json',
      vars: { A: '1', B: 'x=y' },
    });
  });

  it('rechaza argumentos inválidos', () => {
    expect(() => parseArgs(['--template'])).toThrow(
      '--template requiere un valor'
    );
    expect(() => parseArgs(['--out'])).toThrow('--out requiere un valor');
    expect(() => parseArgs(['--template', 't', '--out', 'o', '--var'])).toThrow(
      '--var requiere KEY=VALUE'
    );
    expect(() =>
      parseArgs(['--template', 't', '--out', 'o', '--var', 'bad-key=1'])
    ).toThrow('--var con nombre inválido');
    expect(() => parseArgs(['--unknown'])).toThrow('argumento desconocido');
    expect(() => parseArgs(['--out', 'o'])).toThrow(
      '--template es obligatorio'
    );
    expect(() => parseArgs(['--template', 't'])).toThrow(
      '--out es obligatorio'
    );
  });
});

describe('template versionado de staging (integration)', () => {
  const templatePath = 'deploy/ecs/task-definition.staging.template.json';

  it('declara exactamente las variables que provisiona el workflow', () => {
    const raw = readFileSync(path.resolve(templatePath), 'utf8');

    expect(collectPlaceholders(raw)).toEqual([
      'AES_GCM_KEY_SECRET_ARN',
      'AWS_REGION',
      'AWS_REGION_SECRET_ARN',
      'DATABASE_URL_SECRET_ARN',
      'EXECUTION_ROLE_ARN',
      'GIT_SHA',
      'IMAGE_URI',
      'JWT_SECRET_SECRET_ARN',
      'REFRESH_SECRETKEY_SECRET_ARN',
      'SENTRY_DSN_SECRET_ARN',
      'TASK_ROLE_ARN',
    ]);
  });

  it('renderiza con las variables del entorno sin secretos inline', () => {
    const raw = readFileSync(path.resolve(templatePath), 'utf8');
    const { json } = renderTaskDefinition({
      template: raw,
      vars: {
        EXECUTION_ROLE_ARN: 'arn:exec',
        TASK_ROLE_ARN: 'arn:task',
        IMAGE_URI: IMAGE,
        DATABASE_URL_SECRET_ARN: 'arn:secret:db',
        JWT_SECRET_SECRET_ARN: 'arn:secret:jwt',
        REFRESH_SECRETKEY_SECRET_ARN: 'arn:secret:refresh',
        AES_GCM_KEY_SECRET_ARN: 'arn:secret:aes',
        AWS_REGION_SECRET_ARN: 'arn:secret:region',
        SENTRY_DSN_SECRET_ARN: 'arn:secret:sentry',
        GIT_SHA: 'abc123',
        AWS_REGION: 'us-east-1',
      },
    });

    expect(json).not.toContain('${');
    expect(json).not.toMatch(/postgres(ql)?:\/\//);
    expect(JSON.parse(json).containerDefinitions[0].secrets).toHaveLength(6);
  });
});
