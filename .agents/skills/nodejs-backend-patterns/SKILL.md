---
name: nodejs-backend-patterns
description: Build production-ready Node.js backend services with Express/Fastify, implementing middleware patterns, error handling, authentication, database integration, and API design best practices. Use when creating Node.js servers, REST APIs, GraphQL backends, or microservices architectures. Do not use for Prisma schema/migrations (use `prisma-postgres`) or PostgreSQL table design (use `postgresql-table-design`).
metadata:
  version: '1.0'
---

# Node.js Backend Patterns

Comprehensive guidance for building scalable, maintainable, and production-ready Node.js backend applications with modern frameworks, architectural patterns, and best practices.

## When to Use This Skill

- Building REST APIs or GraphQL servers
- Creating microservices with Node.js
- Implementing authentication and authorization
- Designing scalable backend architectures
- Setting up middleware and error handling
- Integrating databases (SQL and NoSQL)
- Building real-time applications with WebSockets
- Implementing background job processing

## Core Frameworks

### Express.js - Minimalist Framework

**Basic Setup:**

```typescript
import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(',') }));
app.use(compression());

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging
app.use((req: Request, res: Response, next: NextFunction) => {
  console.log(`${req.method} ${req.path}`);
  next();
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
```

### Fastify - High Performance Framework

**Basic Setup:**

```typescript
import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import compress from '@fastify/compress';

const fastify = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || 'info',
    transport: {
      target: 'pino-pretty',
      options: { colorize: true },
    },
  },
});

// Plugins
await fastify.register(helmet);
await fastify.register(cors, { origin: true });
await fastify.register(compress);

// Type-safe routes with schema validation
fastify.post<{
  Body: { name: string; email: string };
  Reply: { id: string; name: string };
}>(
  '/users',
  {
    schema: {
      body: {
        type: 'object',
        required: ['name', 'email'],
        properties: {
          name: { type: 'string', minLength: 1 },
          email: { type: 'string', format: 'email' },
        },
      },
    },
  },
  async (request, reply) => {
    const { name, email } = request.body;
    return { id: '123', name };
  }
);

await fastify.listen({ port: 3000, host: '0.0.0.0' });
```

## Architectural Patterns

### Pattern 1: Layered Architecture

Structure: `controllers/` (HTTP), `services/` (business logic), `repositories/` (data access), `models/`, `middleware/`, `routes/`, `utils/`, `config/`, `types/`. Controllers delegate to services, services to repositories. Read [`references/layered-architecture.md`](references/layered-architecture.md) for full controller/service/repository implementations.

### Pattern 2: Dependency Injection

Use a DI container to wire up repositories, services, and controllers. Full container implementation in [`references/advanced-patterns.md`](references/advanced-patterns.md).

## Middleware Patterns

- **Authentication**: JWT Bearer token verification + role-based `authorize(...roles)`. Read [`references/middleware.md`](references/middleware.md) for `authenticate`/`authorize` implementation.
- **Validation**: Zod schema validation middleware (`validate(schema)`) parsing body/query/params. Read [`references/middleware.md`](references/middleware.md).
- **Rate limiting**: Redis-backed `apiLimiter` (100 req/15min) and stricter `authLimiter` (5 req/15min). Read [`references/middleware.md`](references/middleware.md).
- **Request logging**: pino-based logger with duration tracking. Read [`references/middleware.md`](references/middleware.md).

## Error Handling

Use custom error classes (`AppError`, `ValidationError`, `NotFoundError`, `UnauthorizedError`, `ForbiddenError`, `ConflictError`) plus a global `errorHandler` and `asyncHandler` wrapper. Read [`references/error-handling.md`](references/error-handling.md) for full implementations. Rule: never leak error details in production; log unexpected errors.

## Database, Auth, Caching, API Response

- **Database**: PostgreSQL (pg Pool) + MongoDB (Mongoose) + transaction pattern (BEGIN/COMMIT/ROLLBACK). See [`references/advanced-patterns.md`](references/advanced-patterns.md).
- **Authentication & Authorization**: JWT access (15m) + refresh (7d) tokens, `AuthService` with bcrypt. See [`references/advanced-patterns.md`](references/advanced-patterns.md).
- **Caching**: Redis `CacheService` (get/set/delete/invalidatePattern) + `@Cacheable` decorator. See [`references/advanced-patterns.md`](references/advanced-patterns.md).
- **API Response Format**: `ApiResponse` helper with `success`, `error`, `paginated`. See [`references/advanced-patterns.md`](references/advanced-patterns.md).

## Best Practices

1. **Use TypeScript**: Type safety prevents runtime errors
2. **Implement proper error handling**: Use custom error classes
3. **Validate input**: Use libraries like Zod or Joi
4. **Use environment variables**: Never hardcode secrets
5. **Implement logging**: Use structured logging (Pino, Winston)
6. **Add rate limiting**: Prevent abuse
7. **Use HTTPS**: Always in production
8. **Implement CORS properly**: Don't use `*` in production
9. **Use dependency injection**: Easier testing and maintenance
10. **Write tests**: Unit, integration, and E2E tests
11. **Handle graceful shutdown**: Clean up resources
12. **Use connection pooling**: For databases
13. **Implement health checks**: For monitoring
14. **Use compression**: Reduce response size
15. **Monitor performance**: Use APM tools

## Testing Patterns

See `javascript-testing-patterns` skill for comprehensive testing guidance.
