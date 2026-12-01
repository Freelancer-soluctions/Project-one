import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

type OpenApiOperation = {
  operationId?: string;
  description?: string;
};

type OpenApiSpec = {
  paths: Record<string, Record<string, OpenApiOperation>>;
};

const spec = parse(readFileSync('openapi.yaml', 'utf8')) as OpenApiSpec;

const catalogOperations = [
  ['/api/v1/positions', 'get', 'getPositions'],
  ['/api/v1/positions', 'post', 'createPosition'],
  ['/api/v1/positions/options', 'get', 'getPositionOptions'],
  ['/api/v1/positions/{id}', 'patch', 'updatePosition'],
  ['/api/v1/positions/{id}', 'delete', 'deletePosition'],
  ['/api/v1/departments', 'get', 'getDepartments'],
  ['/api/v1/departments', 'post', 'createDepartment'],
  ['/api/v1/departments/options', 'get', 'getDepartmentOptions'],
  ['/api/v1/departments/{id}', 'patch', 'updateDepartment'],
  ['/api/v1/departments/{id}', 'delete', 'deleteDepartment'],
] as const;

describe('OpenAPI employee catalog metadata', () => {
  it.each(catalogOperations)(
    '%s %s declares an operationId and description',
    (path, method, operationId) => {
      const operation = spec.paths[path]?.[method];

      expect(operation?.operationId).toBe(operationId);
      expect(operation?.description?.trim().length).toBeGreaterThan(0);
    }
  );
});
