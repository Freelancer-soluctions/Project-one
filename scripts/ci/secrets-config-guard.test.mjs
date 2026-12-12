import { describe, expect, it } from 'vitest';
import {
  analyzeTaskDefinition,
  analyzeText,
  parseArgs,
  scanRepository,
} from './secrets-config-guard.mjs';

function definition(environment, extra = {}) {
  return {
    family: 'f',
    containerDefinitions: [{ name: 'api', environment, ...extra }],
  };
}

describe('analyzeTaskDefinition (unit)', () => {
  it('acepta config no secreta y placeholders', () => {
    const findings = analyzeTaskDefinition(
      't.json',
      definition([
        { name: 'NODE_ENV', value: 'staging' },
        { name: 'DATABASE_URL', value: '${DATABASE_URL_SECRET_ARN}' },
      ])
    );

    expect(findings).toEqual([]);
  });

  it('rechaza secretos inlineados por valor literal', () => {
    const findings = analyzeTaskDefinition(
      't.json',
      definition([
        { name: 'DATABASE_URL', value: 'postgresql://u:p@db:5432/x' },
        { name: 'SECRETKEY', value: 'super-secret' },
        { name: 'STRIPE_TOKEN', value: 'tok_123' },
      ])
    );

    expect(findings).toHaveLength(3);
    expect(findings[0].message).toContain('DATABASE_URL');
    expect(findings[2].message).toContain('STRIPE_TOKEN');
  });

  it('ignora entries sin environment o sin containerDefinitions', () => {
    expect(
      analyzeTaskDefinition('t.json', { containerDefinitions: [{}] })
    ).toEqual([]);
    expect(analyzeTaskDefinition('t.json', {})).toEqual([]);
    expect(analyzeTaskDefinition('t.json', null)).toEqual([]);
  });
});

describe('analyzeText (unit)', () => {
  it('detecta password literal en URL de PostgreSQL', () => {
    const findings = analyzeText(
      'infrastructure/main.tf',
      'database_url = "postgresql://user:s3cr3t@db:5432/app"'
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain('password literal');
  });

  it('acepta URL con placeholder', () => {
    expect(
      analyzeText(
        'infrastructure/main.tf',
        'database_url = "postgresql://user:${DB_PASSWORD}@db/app"'
      )
    ).toEqual([]);
  });

  it('detecta aws_secret_access_key con valor fijo en HCL/YAML', () => {
    const findings = analyzeText(
      'infrastructure/main.tf',
      'aws_secret_access_key = "AKIAIOSFODNN7EXAMPLE"'
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain('aws_secret_access_key');
  });

  it('detecta password/secret/token fijos y reporta la línea', () => {
    const content = [
      '# comentario',
      'password = "hunter2hunter2"', // gitleaks:allow
      'secret: "abc12345"',
    ].join('\n');
    const findings = analyzeText('infrastructure/x.yml', content);

    expect(findings).toHaveLength(2);
    expect(findings[0]).toMatchObject({ line: 2 });
    expect(findings[1]).toMatchObject({ line: 3 });
  });

  it('ignora comentarios y claves *_arn', () => {
    const content = [
      '# password = "no-cuenta"',
      '// token: "tampoco"',
      'password_arn = "arn:aws:secretsmanager:..."',
    ].join('\n');

    expect(analyzeText('infrastructure/x.tf', content)).toEqual([]);
  });

  it('ignora JSON que no es task definition', () => {
    expect(
      analyzeText('deploy/other.json', '{"password":"literal-fijo"}') // gitleaks:allow
    ).toEqual([]);
    expect(analyzeText('deploy/broken.json', '{')).toEqual([]);
  });

  it('analiza JSON de task definition con environment sensible', () => {
    const content = JSON.stringify(
      definition([{ name: 'AES_GCM_KEY', value: 'AAAAAAAAAAAAAAAAAAAAAA==' }])
    );

    const findings = analyzeText('deploy/ecs/task.json', content);

    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain('AES_GCM_KEY');
  });
});

describe('scanRepository (integration)', () => {
  it('el repo actual no inlinea secretos en deploy/ ni infrastructure/', () => {
    expect(scanRepository()).toEqual([]);
  });

  it('tolera paths inexistentes', () => {
    expect(scanRepository({ paths: ['does-not-exist'] })).toEqual([]);
  });
});

describe('parseArgs (unit)', () => {
  it('parsea --paths', () => {
    expect(parseArgs(['--paths', 'deploy, infrastructure'])).toEqual({
      paths: ['deploy', 'infrastructure'],
    });
    expect(parseArgs([])).toEqual({ paths: null });
  });

  it('rechaza argumentos inválidos', () => {
    expect(() => parseArgs(['--paths'])).toThrow('--paths requiere una lista');
    expect(() => parseArgs(['--unknown'])).toThrow('argumento desconocido');
  });
});
