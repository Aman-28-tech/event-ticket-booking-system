/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Orchestrates user registration, password hashing (`bcryptjs`), credential
 *    verification, and stateless JWT issuance. Depends strictly on
 *    `IAuthRepository` and never imports Express `Request`/`Response` or Prisma.
 * 2. Why This Design Is Optimal:
 *    Constructor dependency injection makes security invariants (email
 *    normalization, unconditional `USER` role on registration, constant-shape
 *    `401` login failures, and constant-time dummy compare) unit-testable in
 *    milliseconds without database overhead.
 * 3. Invariants & Trade-offs:
 *    `SanitizedUser` explicitly projects safe public columns so `passwordHash`
 *    can never leak across API boundaries; stateless HS256 JWTs remain valid
 *    until `jwtExpiresIn` expires.
 */
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { ConflictError, UnauthorizedError } from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';

export type UserRole = 'USER' | 'ADMIN';

export interface AuthUserRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly role: UserRole;
  readonly createdAt: Date;
}

export interface CreateAuthUserInput {
  readonly name: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly role: UserRole;
}

export interface IAuthRepository {
  findByEmail(email: string): Promise<AuthUserRecord | null>;
  create(input: CreateAuthUserInput): Promise<AuthUserRecord>;
}

export interface AuthConfig {
  readonly jwtSecret: string;
  readonly jwtExpiresIn: string;
  readonly bcryptSaltRounds: number;
}

export interface SanitizedUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly createdAt: string;
}

export interface AuthResult {
  readonly token: string;
  readonly user: SanitizedUser;
}

export interface RegisterCommand {
  readonly name: string;
  readonly email: string;
  readonly password: string;
}

export interface LoginCommand {
  readonly email: string;
  readonly password: string;
}

// Used when an email does not exist to equalize bcrypt verification timing at default cost 12.
const DUMMY_BCRYPT_HASH = '$2b$12$1UCWqPKfZ8Q73PrJsOjHH.4Q5wma66CPisffSgisA0R8yqaUQUE2m';

export class AuthService {
  constructor(
    private readonly authRepository: IAuthRepository,
    private readonly config: AuthConfig,
  ) {}

  async register(command: RegisterCommand): Promise<AuthResult> {
    const normalizedEmail = command.email.trim().toLowerCase();
    const normalizedName = command.name.trim();

    const existing = await this.authRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError(
        'An account with this email already exists',
        ErrorCodes.EMAIL_ALREADY_EXISTS,
      );
    }

    const passwordHash = await bcrypt.hash(command.password, this.config.bcryptSaltRounds);
    const created = await this.authRepository.create({
      name: normalizedName,
      email: normalizedEmail,
      passwordHash,
      role: 'USER',
    });

    return this.buildAuthResult(created);
  }

  async login(command: LoginCommand): Promise<AuthResult> {
    const normalizedEmail = command.email.trim().toLowerCase();
    const user = await this.authRepository.findByEmail(normalizedEmail);
    const hashToCompare = user?.passwordHash ?? DUMMY_BCRYPT_HASH;
    const isPasswordValid = await bcrypt.compare(command.password, hashToCompare);

    if (!user || !isPasswordValid) {
      throw new UnauthorizedError('Invalid email or password', ErrorCodes.INVALID_CREDENTIALS);
    }

    return this.buildAuthResult(user);
  }

  private buildAuthResult(user: AuthUserRecord): AuthResult {
    return {
      token: this.signToken(user),
      user: this.sanitizeUser(user),
    };
  }

  private signToken(user: AuthUserRecord): string {
    const options: SignOptions = {
      expiresIn: this.config.jwtExpiresIn as SignOptions['expiresIn'],
    };
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
      },
      this.config.jwtSecret,
      options,
    );
  }

  private sanitizeUser(user: AuthUserRecord): SanitizedUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    };
  }
}
