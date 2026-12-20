import {
  Controller,
  Get,
  Post,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { EmailService } from './email.service.js';
import { Public } from '../common/decorators/public.decorator.js';

@Controller('email/google')
export class EmailController {
  constructor(
    private readonly emailService: EmailService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Get()
  authorize() {
    return {
      authorizationUrl: this.emailService.getAuthorizationUrl(),
    };
  }

  @Public()
  @Get('callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error?: string,
  ) {
    if (error) {
      throw new BadRequestException(`Google rechazó la autorización: ${error}`);
    }

    if (!code || !state) {
      throw new BadRequestException('Faltan los parámetros de autorización.');
    }

    return this.emailService.exchangeCode(code, state);
  }

  @Post('test-send')
  async testSend() {
    const sender = this.config.getOrThrow<string>('GMAIL_SENDER');

    return this.emailService.sendEmail(
      sender,
      'Prueba de correo - InfoTrabajos',
      `
        <div style="font-family: Arial, sans-serif; padding: 20px;">
          <h2 style="color: #515F7C;">¡InfoTrabajos está conectado!</h2>
          <p>Este es un correo de prueba enviado mediante Gmail API.</p>
          <p>La integración de correo funciona correctamente.</p>
        </div>
      `,
    );
  }
}
