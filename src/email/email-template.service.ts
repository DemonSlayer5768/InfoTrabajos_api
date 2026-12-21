import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string | null;
}

@Injectable()
export class EmailTemplateService {
  constructor(private readonly prisma: PrismaService) {}

  async render(
    templateKey: string,
    variables: Record<string, string | number>,
    locale = 'es-MX',
  ): Promise<RenderedEmail> {
    const template = await this.prisma.email_templates.findFirst({
      where: {
        template_key: templateKey,
        locale,
        is_active: true,
      },
    });

    if (!template) {
      throw new NotFoundException(
        `No se encontró una plantilla activa: ${templateKey}`,
      );
    }

    const requiredVariables = template.variables;

    if (
      Array.isArray(requiredVariables) &&
      requiredVariables.some(
        (key) =>
          typeof key !== 'string' ||
          !(key in variables) ||
          variables[key] === undefined ||
          variables[key] === null,
      )
    ) {
      throw new BadRequestException(
        'Faltan variables requeridas para la plantilla de correo.',
      );
    }

    const escapeHtml = (value: string | number): string =>
      String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const replaceVariables = (content: string): string =>
      content.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (match, key: string) => {
        if (!(key in variables)) {
          throw new BadRequestException(`Variable no proporcionada: ${key}`);
        }

        return escapeHtml(variables[key]);
      });

    try {
      return {
        subject: replaceVariables(template.subject),
        html: replaceVariables(template.html_body),
        text: template.text_body ? replaceVariables(template.text_body) : null,
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Error al procesar la plantilla de correo.',
      );
    }
  }
}
