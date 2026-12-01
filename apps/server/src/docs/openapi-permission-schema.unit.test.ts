import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

type OpenApiProperty = {
  type?: string;
  maxLength?: number;
};

type OpenApiSpec = {
  components?: {
    schemas?: Record<string, { properties?: Record<string, OpenApiProperty> }>;
  };
};

const spec = parse(readFileSync('openapi.yaml', 'utf8')) as OpenApiSpec;

describe('OpenAPI Permission schema', () => {
  it('documents comments with the same 1000-character limit as Joi', () => {
    const comments =
      spec.components?.schemas?.['Permission']?.properties?.['comments'];

    expect(comments).toMatchObject({ type: 'string', maxLength: 1000 });
  });
});
