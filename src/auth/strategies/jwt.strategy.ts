import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service.js';

interface JwtPayload {
  sub: string;
  email: string;
  roles: string[];
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    let userId: bigint;
    try {
      userId = BigInt(payload.sub);
    } catch {
      return false;
    }

    const user = await this.prisma.users.findUnique({
      where: { id: userId },
    });

    if (
      !user ||
      user.status === 'SUSPENDED' ||
      user.status === 'INACTIVE'
    ) {
      return false;
    }

    const roleRows = await this.prisma.user_roles.findMany({
      where: { user_id: user.id },
      include: { roles: true },
    });

    return {
      userId: user.id.toString(),
      email: user.email,
      roles: roleRows.map((row) => row.roles.name_role),
    };
  }
}
