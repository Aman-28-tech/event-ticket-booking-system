/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Owns Prisma persistence operations for `User` records and translates
 *    database unique-constraint races (`P2002`) into domain `ConflictError`s.
 * 2. Why This Design Is Optimal:
 *    Implements `IAuthRepository` so `AuthService` remains decoupled from Prisma
 *    and executes fast unit tests with in-memory doubles, while ensuring live
 *    queries handle concurrent registrations safely against PostgreSQL.
 * 3. Invariants & Trade-offs:
 *    Only selects/maps defined fields needed by the auth domain; assumes email
 *    arguments arrive pre-normalized lowercase from `AuthService`.
 */
import { Prisma, type PrismaClient } from '@prisma/client';
import { ConflictError } from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';
import type { AuthUserRecord, CreateAuthUserInput, IAuthRepository } from './auth.service';

export class PrismaAuthRepository implements IAuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByEmail(email: string): Promise<AuthUserRecord | null> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        createdAt: true,
      },
    });
    return user;
  }

  async create(input: CreateAuthUserInput): Promise<AuthUserRecord> {
    try {
      return await this.prisma.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash: input.passwordHash,
          role: input.role,
        },
        select: {
          id: true,
          name: true,
          email: true,
          passwordHash: true,
          role: true,
          createdAt: true,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError(
          'An account with this email already exists',
          ErrorCodes.EMAIL_ALREADY_EXISTS,
        );
      }
      throw err;
    }
  }
}
