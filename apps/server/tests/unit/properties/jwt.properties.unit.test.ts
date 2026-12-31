import * as fc from 'fast-check';
import jwt from 'jsonwebtoken';
import type { Algorithm, JwtPayload } from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createToken } from '../../../src/utils/jwt/createToken.js';
import { verifyToken } from '../../../src/middleware/verifyToken.js';

vi.mock('../../../src/logger/index.js', () => ({
  default: {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const FALLBACK_SECRET = 'pbt-jwt-secret-key-for-properties-0123456789';
let previousSecret: string | undefined;

beforeAll(() => {
  previousSecret = process.env.SECRETKEY;
  if (!previousSecret) process.env.SECRETKEY = FALLBACK_SECRET;
});

afterAll(() => {
  if (previousSecret === undefined) delete process.env.SECRETKEY;
  else process.env.SECRETKEY = previousSecret;
});

function signingSecret(): string {
  return process.env.SECRETKEY ?? FALLBACK_SECRET;
}

const FUTURE_EXP = Math.floor(
  new Date('2099-01-01T00:00:00.000Z').getTime() / 1000
);
const NOW = new Date('2026-01-01T00:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);

type TokenPayload = { id: number; rol?: string };
const payloadArb: fc.Arbitrary<TokenPayload> = fc
  .record({
    id: fc.integer({ min: 1, max: 1_000_000 }),
    rol: fc.option(fc.constantFrom('ADMIN', 'USER'), { nil: undefined }),
  })
  .map(({ id, rol }) => (rol === undefined ? { id } : { id, rol }));

type VerifyOutcome = {
  accepted: boolean;
  user?: JwtPayload;
  status?: number;
  body?: unknown;
};

async function verifyWith(token: string): Promise<VerifyOutcome> {
  const req = {
    headers: { authorization: `Bearer ${token}` },
    ip: '127.0.0.1',
    path: '/pbt',
    method: 'GET',
  } as unknown as Request;
  const resObject: { status: number; body: unknown } = {
    status: 200,
    body: undefined,
  };
  const res = {
    status(code: number) {
      resObject.status = code;
      return res;
    },
    json(payload: unknown) {
      resObject.body = payload;
      return res;
    },
  } as unknown as Response;
  let nextCalled = false;
  const next: NextFunction = () => {
    nextCalled = true;
  };
  await verifyToken(req, res, next);
  return nextCalled
    ? { accepted: true, user: req.user }
    : { accepted: false, status: resObject.status, body: resObject.body };
}

function customClaims(
  payload: JwtPayload | undefined
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...payload };
  delete copy.iat;
  delete copy.exp;
  delete copy.iss;
  delete copy.aud;
  return copy;
}

function signWithOptions(
  id: number,
  options: { algorithm?: Algorithm; secret?: string; exp?: number } = {}
): string {
  return jwt.sign(
    { id, exp: options.exp ?? FUTURE_EXP },
    options.secret ?? signingSecret(),
    {
      algorithm: options.algorithm ?? 'HS256',
      issuer: 'mi-api',
      audience: 'mi-front',
    }
  );
}

function craftNoneToken(id: number): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'none', typ: 'JWT' })
  ).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      id,
      iss: 'mi-api',
      aud: 'mi-front',
      exp: FUTURE_EXP,
    })
  ).toString('base64url');
  return `${header}.${payload}.`;
}

describe('JWT properties', () => {
  it('round-trip sign and verify preserves the payload claims', async () => {
    await fc.assert(
      fc.asyncProperty(payloadArb, async (payload) => {
        const token = await createToken(payload);
        const result = await verifyWith(token);
        expect(result.accepted).toBe(true);
        expect(customClaims(result.user)).toEqual(payload);
      })
    );
  });

  it('rejects a token when any single character is modified', async () => {
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    await fc.assert(
      fc.asyncProperty(
        payloadArb,
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 63 }),
        async (payload, rawPosition, rawChar) => {
          const token = await createToken(payload);
          // Exclude the final character: base64url padding bits can map two
          // distinct last characters to the same decoded signature bytes.
          const position = rawPosition % (token.length - 1);
          let charIndex = rawChar % alphabet.length;
          if (alphabet[charIndex] === token[position]) {
            charIndex = (charIndex + 1) % alphabet.length;
          }
          const tampered = `${token.slice(0, position)}${alphabet[charIndex]}${token.slice(position + 1)}`;
          expect(tampered).not.toBe(token);
          const result = await verifyWith(tampered);
          expect(result.accepted).toBe(false);
          expect(result.user).toBeUndefined();
        }
      )
    );
  });

  it('accepts at exp - 1s and rejects at exp + 1s', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    try {
      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 1, max: 1_000_000 }), async (id) => {
          const validToken = signWithOptions(id, {
            exp: NOW_SECONDS + 1,
          });
          const validResult = await verifyWith(validToken);
          expect(validResult.accepted).toBe(true);
          expect(validResult.user?.id).toBe(id);

          const expiredToken = signWithOptions(id, {
            exp: NOW_SECONDS - 1,
          });
          const expiredResult = await verifyWith(expiredToken);
          expect(expiredResult.accepted).toBe(false);
          expect(expiredResult.user).toBeUndefined();
        })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects alg none and mismatched algorithms', async () => {
    type ConfusionKind = 'alg-none' | 'HS512' | 'HS384' | 'wrong-secret';
    const confusionArb: fc.Arbitrary<ConfusionKind> = fc.constantFrom(
      'alg-none',
      'HS512',
      'HS384',
      'wrong-secret'
    );
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1_000_000 }),
        confusionArb,
        async (id, kind) => {
          const token =
            kind === 'alg-none'
              ? craftNoneToken(id)
              : kind === 'wrong-secret'
                ? signWithOptions(id, {
                    secret: 'different-secret-key-for-pbt',
                  })
                : signWithOptions(id, { algorithm: kind });
          const result = await verifyWith(token);
          expect(result.accepted).toBe(false);
          expect(result.user).toBeUndefined();
        }
      )
    );
  });
});
