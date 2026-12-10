/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Unit-tests `AuthService` domain invariants (email normalization, bcrypt
 *    hashing, role-escalation prevention, duplicate rejection, constant-shape
 *    401 responses, and JWT signing) using an injected in-memory repository.
 * 2. Why This Design Is Optimal:
 *    Repository dependency injection decouples domain rules from Express and
 *    Prisma, giving sub-second deterministic feedback on security invariants.
 * 3. Invariants & Trade-offs:
 *    Verifies `passwordHash` is never returned in service outputs; real bcrypt
 *    with fast test cost (4) exercises actual cryptographic hashing/comparison.
 */
import jwt from 'jsonwebtoken';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuthService,
  type AuthUserRecord,
  type CreateAuthUserInput,
  type IAuthRepository,
} from '../../src/modules/auth/auth.service';
import { ConflictError, UnauthorizedError } from '../../src/shared/errors/app-error';
import { ErrorCodes } from '../../src/shared/errors/error-codes';

class InMemoryAuthRepository implements IAuthRepository {
  private users: AuthUserRecord[] = [];
  private seq = 0;

  async findByEmail(email: string): Promise<AuthUserRecord | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async create(input: CreateAuthUserInput): Promise<AuthUserRecord> {
    this.seq += 1;
    const record: AuthUserRecord = {
      id: `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`,
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      role: input.role,
      createdAt: new Date('2026-12-10T18:00:00.000Z'),
    };
    this.users.push(record);
    return record;
  }
}

const TEST_AUTH_CONFIG = {
  jwtSecret: 'super-secret-unit-test-key-at-least-32-chars',
  jwtExpiresIn: '1h',
  bcryptSaltRounds: 4,
};

describe('AuthService (Unit)', () => {
  let repo: InMemoryAuthRepository;
  let service: AuthService;

  beforeEach(() => {
    repo = new InMemoryAuthRepository();
    service = new AuthService(repo, TEST_AUTH_CONFIG);
  });

  it('registers a user with lowercase email, hashed password, USER role, and valid JWT', async () => {
    const result = await service.register({
      name: '  Aarav Sharma ',
      email: '  Aarav.Sharma@Example.COM ',
      password: 'StrongPassword123!',
    });

    expect(result.user).toEqual({
      id: expect.any(String),
      name: 'Aarav Sharma',
      email: 'aarav.sharma@example.com',
      role: 'USER',
      createdAt: expect.any(String),
    });
    expect('passwordHash' in result.user).toBe(false);

    const saved = await repo.findByEmail('aarav.sharma@example.com');
    expect(saved).not.toBeNull();
    expect(saved?.passwordHash).not.toBe('StrongPassword123!');
    expect(saved?.role).toBe('USER');

    const decoded = jwt.verify(result.token, TEST_AUTH_CONFIG.jwtSecret) as {
      sub: string;
      email: string;
      role: string;
    };
    expect(decoded.sub).toBe(result.user.id);
    expect(decoded.email).toBe('aarav.sharma@example.com');
    expect(decoded.role).toBe('USER');
  });

  it('rejects duplicate email registration (case-insensitive) with 409 ConflictError', async () => {
    await service.register({
      name: 'First User',
      email: 'duplicate@example.com',
      password: 'StrongPassword123!',
    });

    await expect(
      service.register({
        name: 'Second User',
        email: 'DUPLICATE@EXAMPLE.COM',
        password: 'AnotherPassword123!',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.EMAIL_ALREADY_EXISTS,
    });

    await expect(
      service.register({
        name: 'Second User',
        email: 'DUPLICATE@EXAMPLE.COM',
        password: 'AnotherPassword123!',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('authenticates valid credentials regardless of email casing and omits passwordHash', async () => {
    await service.register({
      name: 'Meera Patel',
      email: 'meera@example.com',
      password: 'CorrectHorseBattery99!',
    });

    const result = await service.login({
      email: 'MEERA@Example.com',
      password: 'CorrectHorseBattery99!',
    });

    expect(result.user.email).toBe('meera@example.com');
    expect(result.user.role).toBe('USER');
    expect('passwordHash' in result.user).toBe(false);
    expect(typeof result.token).toBe('string');
  });

  it('returns identical 401 UnauthorizedError for unknown email and wrong password', async () => {
    await service.register({
      name: 'Existing User',
      email: 'existing@example.com',
      password: 'ValidPassword123!',
    });

    let unknownEmailErr: unknown;
    let wrongPassErr: unknown;

    try {
      await service.login({ email: 'nobody@example.com', password: 'ValidPassword123!' });
    } catch (err) {
      unknownEmailErr = err;
    }

    try {
      await service.login({ email: 'existing@example.com', password: 'WrongPassword!' });
    } catch (err) {
      wrongPassErr = err;
    }

    expect(unknownEmailErr).toBeInstanceOf(UnauthorizedError);
    expect(wrongPassErr).toBeInstanceOf(UnauthorizedError);
    expect((unknownEmailErr as UnauthorizedError).statusCode).toBe(401);
    expect((wrongPassErr as UnauthorizedError).statusCode).toBe(401);
    expect((unknownEmailErr as UnauthorizedError).code).toBe(ErrorCodes.INVALID_CREDENTIALS);
    expect((wrongPassErr as UnauthorizedError).code).toBe(ErrorCodes.INVALID_CREDENTIALS);
    expect((unknownEmailErr as UnauthorizedError).message).toBe('Invalid email or password');
    expect((wrongPassErr as UnauthorizedError).message).toBe('Invalid email or password');
  });
});
