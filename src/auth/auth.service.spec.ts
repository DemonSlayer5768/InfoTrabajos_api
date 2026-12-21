import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EmailService } from '../email/email.service.js';
import { EmailValidationService } from '../email-validation/email-validation.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService email verification', () => {
  let service: AuthService;

  const transactionClient = {
    email_verification_tokens: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    users: {
      updateMany: vi.fn(),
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
    refresh_tokens: {
      create: vi.fn(),
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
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
              };
              return values[key];
            }),
          },
        },
        { provide: EmailValidationService, useValue: {} },
        { provide: EmailService, useValue: {} },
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

    expect(transactionClient.email_verification_tokens.updateMany).toHaveBeenCalledWith(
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
});
