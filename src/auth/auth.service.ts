import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';

import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { EmailValidationService } from '../email-validation/email-validation.service.js';
import { EmailService } from '../email/email.service.js';

const INTENT_ROLES: Record<string, string[]> = {
  CLIENT: ['CLIENT'],
  WORKER: ['WORKER'],
  BOTH: ['CLIENT', 'WORKER'],
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly emailValidator: EmailValidationService,
    private readonly emailService: EmailService,
  ) {}

  private sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };
      return entities[char];
    });
  }

  private async getRolesForUser(userId: bigint): Promise<string[]> {
    const rows = await this.prisma.user_roles.findMany({
      where: { user_id: userId },
      include: { roles: true },
    });

    return rows.map((r) => r.roles.name_role);
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();

    // 1. Comprobar si el correo ya existe.
    const existing = await this.prisma.users.findUnique({
      where: { email },
    });

    if (existing) {
      throw new ConflictException('El correo ya está registrado');
    }

    // 2. Validar correo mediante DeBounce.
    const validation = await this.emailValidator.validate(email);

    if (!validation.isValid) {
      throw new BadRequestException({
        message: 'El correo electrónico no es válido o no es aceptado.',
        status: validation.status,
        reason: validation.reason,
        suggestion: validation.suggestion,
      });
    }

    // 3. Preparar contraseña, roles y token de verificación.
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const roleNames = INTENT_ROLES[dto.intent];

    const verificationToken = randomBytes(32).toString('hex');
    const verificationTokenHash = this.sha256(verificationToken);

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // 4. Crear usuario, roles y token en una sola transacción.
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.users.create({
        data: {
          name: dto.name,
          last_name: dto.lastName,
          email,
          password_hash: passwordHash,
          phone: dto.phone ?? null,
          status: 'PENDING',
          email_validation_status: validation.status,
          email_validation_reason: validation.reason,
          email_validated_at: new Date(),
        },
      });

      const roles = await tx.roles.findMany({
        where: { name_role: { in: roleNames } },
      });

      if (roles.length !== roleNames.length) {
        throw new Error('No se encontraron todos los roles solicitados');
      }

      await tx.user_roles.createMany({
        data: roles.map((r) => ({
          user_id: created.id,
          role_id: r.id,
        })),
      });

      await tx.email_verification_tokens.create({
        data: {
          user_id: created.id,
          token_hash: verificationTokenHash,
          expires_at: expiresAt,
        },
      });

      return created;
    });

    // 5. Enviar correo después de confirmar la transacción.
    const frontendUrl = this.config
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/$/, '');

    const verificationUrl = `${frontendUrl}/verify-email?token=${encodeURIComponent(verificationToken)}`;

    const safeName = this.escapeHtml(user.name);

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; color: #515F7C;">
        <h2 style="color: #515F7C;">¡Bienvenido a InfoTrabajos, ${safeName}!</h2>

        <p>Gracias por registrarte. Para activar tu cuenta necesitamos confirmar que eres el propietario de esta dirección de correo electrónico.</p>

        <div style="text-align: center; margin: 32px 0;">
          <a
            href="${verificationUrl}"
            style="background-color: #72819B; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; display: inline-block;"
          >
            Verificar mi correo
          </a>
        </div>

        <p>Este enlace expirará en <strong>24 horas</strong>.</p>

        <p>Si no creaste una cuenta en InfoTrabajos, puedes ignorar este mensaje.</p>

        <hr style="border: 0; border-top: 1px solid #ddd; margin: 24px 0;" />

        <p style="font-size: 12px; color: #888;">
          Si el botón no funciona, copia y pega este enlace en tu navegador:
          <br />
          ${verificationUrl}
        </p>
      </div>
    `;

    await this.emailService.sendEmail(
      user.email,
      'Verifica tu correo electrónico - InfoTrabajos',
      html,
    );

    // 6. No generar JWT hasta que el correo esté verificado.
    return {
      success: true,
      message:
        'Registro completado. Revisa tu correo electrónico para activar tu cuenta.',
      user: {
        id: user.id.toString(),
        name: user.name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone,
        status: user.status,
        emailValidationStatus: user.email_validation_status,
        emailValidatedAt: user.email_validated_at,
      },
    };
  }

  async verifyEmail(token: string) {
    if (!token || token.length !== 64) {
      throw new BadRequestException('El enlace de verificación no es válido.');
    }

    const tokenHash = this.sha256(token);
    const now = new Date();

    const user = await this.prisma.$transaction(async (tx) => {
      const stored = await tx.email_verification_tokens.findUnique({
        where: { token_hash: tokenHash },
        include: { users: true },
      });

      if (!stored || stored.used_at || stored.expires_at <= now) {
        throw new BadRequestException(
          'El enlace de verificación es inválido, ya fue utilizado o expiró.',
        );
      }

      if (stored.users.status !== 'PENDING') {
        throw new BadRequestException(
          'La cuenta no se encuentra pendiente de verificación.',
        );
      }

      // Consumir el token de forma atómica para evitar reutilizaciones.
      const consumed = await tx.email_verification_tokens.updateMany({
        where: {
          id: stored.id,
          used_at: null,
          expires_at: { gt: now },
        },
        data: {
          used_at: now,
        },
      });

      if (consumed.count !== 1) {
        throw new BadRequestException(
          'El enlace de verificación ya no está disponible.',
        );
      }

      // Activar la cuenta únicamente si sigue pendiente.
      const activated = await tx.users.updateMany({
        where: {
          id: stored.user_id,
          status: 'PENDING',
        },
        data: {
          status: 'ACTIVE',
          email_verified_at: now,
        },
      });

      if (activated.count !== 1) {
        throw new BadRequestException('No fue posible activar la cuenta.');
      }

      return {
        id: stored.users.id,
        name: stored.users.name,
        lastName: stored.users.last_name,
        email: stored.users.email,
        phone: stored.users.phone,
        emailVerifiedAt: now,
      };
    });

    const roles = await this.getRolesForUser(user.id);
    const tokens = await this.issueTokens(user.id, user.email, roles);

    return {
      success: true,
      message: 'Tu correo electrónico ha sido verificado. Tu cuenta está activa.',
      user: {
        id: user.id.toString(),
        name: user.name,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        status: 'ACTIVE',
        emailVerifiedAt: user.emailVerifiedAt,
        roles,
      },
      ...tokens,
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();

    const user = await this.prisma.users.findUnique({
      where: { email },
    });

    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const valid = await bcrypt.compare(dto.password, user.password_hash);

    if (!valid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (user.status === 'PENDING') {
      throw new ForbiddenException(
        'Debes verificar tu correo electrónico antes de iniciar sesión.',
      );
    }

    if (user.status === 'SUSPENDED' || user.status === 'INACTIVE') {
      throw new ForbiddenException('Cuenta no disponible');
    }

    const roles = await this.getRolesForUser(user.id);
    const tokens = await this.issueTokens(user.id, user.email, roles);

    return {
      user: {
        id: user.id.toString(),
        name: user.name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone,
        status: user.status,
        emailVerifiedAt: user.email_verified_at,
        roles,
      },
      ...tokens,
    };
  }

  private async issueTokens(userId: bigint, email: string, roles: string[]) {
    const payload = {
      sub: userId.toString(),
      email,
      roles,
    };

    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.parseDurationSeconds(
        this.config.getOrThrow<string>('JWT_ACCESS_EXPIRES_IN'),
      ),
    });

    const refreshToken = randomBytes(48).toString('hex');
    const tokenHash = this.sha256(refreshToken);

    const expiresAt = new Date(
      Date.now() +
        this.parseDuration(
          this.config.getOrThrow<string>('JWT_REFRESH_EXPIRES_IN'),
        ),
    );

    await this.prisma.refresh_tokens.create({
      data: {
        user_id: userId,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
    });

    return { accessToken, refreshToken, roles };
  }

  private parseDuration(value: string): number {
    const match = /^(\d+)([smhd])$/.exec(value);

    if (!match) return 7 * 24 * 60 * 60 * 1000;

    const n = Number(match[1]);
    const unit = match[2];

    const mult: Record<string, number> = {
      s: 1000,
      m: 60_000,
      h: 3_600_000,
      d: 86_400_000,
    };

    return n * mult[unit];
  }

  private parseDurationSeconds(value: string): number {
    return this.parseDuration(value) / 1000;
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.sha256(refreshToken);

    const stored = await this.prisma.refresh_tokens.findUnique({
      where: { token_hash: tokenHash },
    });

    if (!stored || stored.revoked_at || stored.expires_at < new Date()) {
      throw new UnauthorizedException('Refresh token inválido');
    }

    const user = await this.prisma.users.findUnique({
      where: { id: stored.user_id },
    });

    if (!user) {
      throw new UnauthorizedException('Refresh token inválido');
    }

    if (user.status === 'PENDING') {
      throw new ForbiddenException('Debes verificar tu correo electrónico.');
    }

    if (user.status === 'SUSPENDED' || user.status === 'INACTIVE') {
      throw new ForbiddenException('Cuenta no disponible');
    }

    // Rotación: revocar el actual.
    await this.prisma.refresh_tokens.update({
      where: { id: stored.id },
      data: { revoked_at: new Date() },
    });

    const roles = await this.getRolesForUser(user.id);

    return this.issueTokens(user.id, user.email, roles);
  }

  async logout(refreshToken: string) {
    const tokenHash = this.sha256(refreshToken);

    await this.prisma.refresh_tokens.updateMany({
      where: { token_hash: tokenHash, revoked_at: null },
      data: { revoked_at: new Date() },
    });

    return { success: true };
  }
}
