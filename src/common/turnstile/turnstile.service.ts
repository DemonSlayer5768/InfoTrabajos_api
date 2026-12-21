import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

interface TurnstileResponse {
  success: boolean;
  hostname?: string;
  action?: string;
  'error-codes'?: string[];
}

@Injectable()
export class TurnstileService {
  private readonly secretKey: string;
  private readonly allowedHostnames: string[];

  private readonly siteverifyUrl =
    'https://challenges.cloudflare.com/turnstile/v0/siteverify';

  constructor(private readonly configService: ConfigService) {
    this.secretKey =
      this.configService.get<string>('TURNSTILE_SECRET_KEY') ?? '';

    this.allowedHostnames = (
      this.configService.get<string>('TURNSTILE_ALLOWED_HOSTNAMES') ?? ''
    )
      .split(',')
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean);

    if (!this.secretKey || this.allowedHostnames.length === 0) {
      throw new Error('Turnstile configuration is missing.');
    }
  }

  async validateToken(token: string, expectedAction: string): Promise<void> {
    if (
      typeof token !== 'string' ||
      token.trim().length === 0 ||
      token.length > 2048
    ) {
      throw new BadRequestException('Verificación de seguridad requerida.');
    }

    let result: TurnstileResponse;

    try {
      const response = await fetch(this.siteverifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          secret: this.secretKey,
          response: token,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        throw new Error('Cloudflare Siteverify returned an error.');
      }

      result = (await response.json()) as TurnstileResponse;
    } catch {
      throw new ServiceUnavailableException(
        'No fue posible verificar la seguridad. Intenta nuevamente.',
      );
    }

    const hostname = result.hostname?.toLowerCase();

    if (
      result.success !== true ||
      result.action !== expectedAction ||
      !hostname ||
      !this.allowedHostnames.includes(hostname)
    ) {
      throw new ForbiddenException(
        'La verificación de seguridad no fue válida.',
      );
    }
  }
}
