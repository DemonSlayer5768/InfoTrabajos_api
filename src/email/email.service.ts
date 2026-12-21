import {
  Injectable,
  BadRequestException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { google } from 'googleapis';
import { randomBytes } from 'node:crypto';

@Injectable()
export class EmailService {
  private readonly oauth2Client;
  private readonly states = new Map<string, number>();
  private readonly logger = new Logger(EmailService.name);

  private readonly scopes = ['https://www.googleapis.com/auth/gmail.send'];

  constructor(private readonly config: ConfigService) {
    this.oauth2Client = new google.auth.OAuth2(
      this.config.getOrThrow<string>('GMAIL_CLIENT_ID'),
      this.config.getOrThrow<string>('GMAIL_CLIENT_SECRET'),
      this.config.getOrThrow<string>('GMAIL_REDIRECT_URI'),
    );
  }

  /**
   * Genera la URL para autorizar la cuenta Gmail.
   */
  getAuthorizationUrl(): string {
    const state = randomBytes(32).toString('hex');

    this.states.set(state, Date.now());

    // Elimina estados antiguos.
    for (const [key, createdAt] of this.states.entries()) {
      if (Date.now() - createdAt > 10 * 60 * 1000) {
        this.states.delete(key);
      }
    }

    return this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: this.scopes,
      state,
    });
  }

  /**
   * Intercambia el código OAuth por los tokens de Google.
   */
  async exchangeCode(code: string, state: string) {
    const createdAt = this.states.get(state);

    if (!createdAt || Date.now() - createdAt > 10 * 60 * 1000) {
      throw new BadRequestException('Estado OAuth inválido o expirado.');
    }

    this.states.delete(state);

    try {
      const { tokens } = await this.oauth2Client.getToken(code);

      if (!tokens.refresh_token) {
        throw new BadRequestException(
          'Google no proporcionó un refresh token. Revoca el acceso anterior y vuelve a autorizar.',
        );
      }

      return {
        message: 'Autorización de Gmail completada.',
        email: this.config.getOrThrow<string>('GMAIL_SENDER'),
        refreshToken: tokens.refresh_token,
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'No se pudo completar la autorización de Gmail.',
      );
    }
  }

  /**
   * Envía un correo mediante Gmail API.
   */
  async sendEmail(to: string, subject: string, html: string) {
    try {
      const refreshToken = this.config.getOrThrow<string>(
        'GMAIL_REFRESH_TOKEN',
      );

      this.oauth2Client.setCredentials({
        refresh_token: refreshToken,
      });

      const gmail = google.gmail({
        version: 'v1',
        auth: this.oauth2Client,
      });

      const sender = this.config.getOrThrow<string>('GMAIL_SENDER');

      const encodedSubject = Buffer.from(subject, 'utf-8').toString('base64');

      const message = [
        `From: InfoTrabajos <${sender}>`,
        `To: ${to}`,
        `Subject: =?UTF-8?B?${encodedSubject}?=`,
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
        '',
        Buffer.from(html, 'utf-8')
          .toString('base64')
          .match(/.{1,76}/g)!
          .join('\r\n'),
      ].join('\r\n');

      const raw = Buffer.from(message, 'utf-8').toString('base64url');

      this.logger.log(`Enviando correo a: ${to}`);

      const response = await gmail.users.messages.send({
        userId: 'me',
        requestBody: { raw },
      });

      this.logger.log(
        `Correo aceptado por Gmail. Message ID: ${response.data.id}`,
      );

      return {
        success: true,
        messageId: response.data.id,
      };
    } catch (error: any) {
      this.logger.error(
        'Error al enviar correo mediante Gmail API',
        error?.response?.data
          ? JSON.stringify(error.response.data)
          : (error?.message ?? 'Error desconocido'),
      );

      throw new InternalServerErrorException(
        'No se pudo enviar el correo mediante Gmail API.',
      );
    }
  }
}
