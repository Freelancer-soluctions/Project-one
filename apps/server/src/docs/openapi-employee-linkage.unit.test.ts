import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

type OpenApiSpec = {
  paths: Record<string, Record<string, unknown>>;
};

const spec = parse(readFileSync('openapi.yaml', 'utf8')) as OpenApiSpec;

describe('OpenAPI employee-user-linkage', () => {
  it('documents /employees/account-options', () => {
    expect(spec.paths['/api/v1/employees/account-options']).toBeDefined();
  });

  it('documents /employees/me with the safe self-service schema', () => {
    const response = spec.paths['/api/v1/employees/me']?.['get'] as {
      responses?: Record<
        string,
        {
          content?: Record<
            string,
            { schema?: { properties?: { data?: { $ref?: string } } } }
          >;
        }
      >;
    };
    const ref =
      response?.responses?.['200']?.content?.['application/json']?.schema
        ?.properties?.data?.$ref;

    expect(ref).toBe('#/components/schemas/ResponseGetEmployeeSelf');
  });
});
