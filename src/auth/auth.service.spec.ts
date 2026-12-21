import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { EmailService } from '../email/email.service.js';
import { EmailValidationService } from '../email-validation/email-validation.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { TurnstileService } from '../common/turnstile/turnstile.service.js';

describe('AuthService email verification', () => {
  let service: AuthService;
  const turnstileService = {
    validateToken: vi.fn(),
  };

  const transactionClient = {
    $queryRaw: vi.fn(),
    email_verification_tokens: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    users: {
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
  };

  const prisma = {
    $transaction: vi.fn(
      async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
        callback(transactionClient),
    ),
    user_roles: {
      findMany: vi.fn(),
    },
    users: {
      findUnique: vi.fn(),
    },
    refresh_tokens: {
      create: vi.fn(),
    },
  };
  const emailService = {
    sendTemplate: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    turnstileService.validateToken.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: TurnstileService,
        useValue: turnstileService,
        },

        { provide: PrismaService, useValue: prisma },
        {
          provide: JwtService,
          useValue: { signAsync: vi.fn().mockResolvedValue('access-token') },
        },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: vi.fn((key: string) => {
              const values: Record<string, string> = {
                JWT_ACCESS_SECRET: 'test-secret-with-more-than-32-characters',
                JWT_ACCESS_EXPIRES_IN: '15m',
                JWT_REFRESH_EXPIRES_IN: '7d',
                FRONTEND_URL: 'http://localhost:5173',
              };
              return values[key];
            }),
          },
        },
        { provide: EmailValidationService, useValue: {} },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  it('activates the account and returns session tokens after consuming a valid token', async () => {
    const token = 'a'.repeat(64);
    const userId = 42n;
    const now = new Date();

    transactionClient.email_verification_tokens.findUnique.mockResolvedValue({
      id: 12n,
      user_id: userId,
      used_at: null,
      expires_at: new Date(now.getTime() + 60_000),
      users: {
        id: userId,
        name: 'Ana',
        last_name: 'Pérez',
        email: 'ana@example.com',
        phone: null,
        status: 'PENDING',
      },
    });
    transactionClient.email_verification_tokens.updateMany.mockResolvedValue({
      count: 1,
    });
    transactionClient.users.updateMany.mockResolvedValue({ count: 1 });
    prisma.user_roles.findMany.mockResolvedValue([
      { roles: { name_role: 'CLIENT' } },
    ]);
    prisma.refresh_tokens.create.mockResolvedValue({});

    const result = await service.verifyEmail(token);

    expect(
      transactionClient.email_verification_tokens.updateMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 12n,
          used_at: null,
        }),
      }),
    );
    expect(transactionClient.users.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: userId, status: 'PENDING' },
        data: expect.objectContaining({ status: 'ACTIVE' }),
      }),
    );
    expect(prisma.refresh_tokens.create).toHaveBeenCalled();
    expect(result).toMatchObject({
      success: true,
      user: {
        id: '42',
        email: 'ana@example.com',
        status: 'ACTIVE',
        roles: ['CLIENT'],
      },
      accessToken: 'access-token',
      roles: ['CLIENT'],
    });
    expect(result.refreshToken).toMatch(/^[a-f0-9]{96}$/);
  });

  it('replaces pending verification tokens and sends the verification template', async () => {
    prisma.users.findUnique.mockResolvedValue({
      id: 42n,
      name: 'Ana',
      email: 'ana@example.com',
      status: 'PENDING',
    });
    transactionClient.$queryRaw.mockResolvedValue([{ id: 42n }]);
    transactionClient.email_verification_tokens.updateMany.mockResolvedValue({
      count: 1,
    });
    transactionClient.email_verification_tokens.create.mockResolvedValue({});
    emailService.sendTemplate.mockResolvedValue({ success: true });

    const result = await service.resendVerification(' ANA@example.com ');

    const updateCall =
      transactionClient.email_verification_tokens.updateMany.mock.calls[0][0];
    const createCall =
      transactionClient.email_verification_tokens.create.mock.calls[0][0];
    const variables = emailService.sendTemplate.mock.calls[0][2];
    const token = new URL(variables.verificationUrl).searchParams.get('token');

    if (!token) {
      throw new Error('Verification URL did not include a token.');
    }

    expect(result.success).toBe(true);
    expect(prisma.users.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'ana@example.com' } }),
    );
    expect(
      transactionClient.email_verification_tokens.updateMany,
    ).toHaveBeenCalledWith({
      where: { user_id: 42n, used_at: null },
      data: { used_at: expect.any(Date) },
    });
    expect(createCall.data.token_hash).toBe(
      createHash('sha256').update(token).digest('hex'),
    );
    expect(
      createCall.data.expires_at.getTime() - updateCall.data.used_at.getTime(),
    ).toBe(24 * 60 * 60 * 1000);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(emailService.sendTemplate).toHaveBeenCalledWith(
      'ana@example.com',
      'EMAIL_VERIFICATION',
      expect.objectContaining({
        name: 'Ana',
        verificationUrl: expect.stringContaining(token),
        expirationHours: 24,
      }),
    );
  });

  it('does not send a verification email to active users', async () => {
    prisma.users.findUnique.mockResolvedValue({
      id: 42n,
      name: 'Ana',
      email: 'ana@example.com',
      status: 'ACTIVE',
    });

    const result = await service.resendVerification('ana@example.com');

    expect(result.success).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(emailService.sendTemplate).not.toHaveBeenCalled();
  });

  it('does not send if the account becomes active before the resend transaction', async () => {
    prisma.users.findUnique.mockResolvedValue({
      id: 42n,
      name: 'Ana',
      email: 'ana@example.com',
      status: 'PENDING',
    });
    transactionClient.$queryRaw.mockResolvedValue([]);

    await service.resendVerification('ana@example.com');

    expect(
      transactionClient.email_verification_tokens.create,
    ).not.toHaveBeenCalled();
    expect(emailService.sendTemplate).not.toHaveBeenCalled();
  });

  it('validates the Turnstile token before looking up login credentials', async () => {
    const token = 'turnstile-response';
    const validationError = new Error('Turnstile verification failed');
    turnstileService.validateToken.mockRejectedValueOnce(validationError);

    await expect(
      service.login({
        email: 'ana@example.com',
        password: 'password',
        turnstileToken: token,
      }),
    ).rejects.toBe(validationError);

    expect(turnstileService.validateToken).toHaveBeenCalledWith(token, 'login');
    expect(prisma.users.findUnique).not.toHaveBeenCalled();
  });
});
