import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validateEmail } from '../lib/debounce.js';

export interface EmailValidationResult {
  email: string;
  status: 'Safe to Send' | 'Risky' | 'Invalid' | 'Unknown';
  reason: string;
  code: string;
  isValid: boolean;
  isRole: boolean;
  isFreeEmail: boolean;
  canReceiveTransactional: boolean;
  suggestion: string | null;
  balance: string | null;
}

@Injectable()
export class EmailValidationService {
  constructor(private readonly config: ConfigService) {}

  async validate(email: string): Promise<EmailValidationResult> {
    const normalizedEmail = email.trim().toLowerCase();

    // Modo de pruebas: no realiza peticiones a DeBounce.
    const debounceEnabled =
      this.config.get<string>('DEBOUNCE_ENABLED') === 'true';

    if (!debounceEnabled) {
      const mockResult =
        this.config.get<string>('DEBOUNCE_MOCK_RESULT') ?? 'Safe to Send';

      const allowedResults = [
        'Safe to Send',
        'Risky',
        'Invalid',
        'Unknown',
      ] as const;

      if (
        !allowedResults.includes(mockResult as (typeof allowedResults)[number])
      ) {
        throw new ServiceUnavailableException(
          'DEBOUNCE_MOCK_RESULT tiene un valor incorrecto.',
        );
      }

      const status = mockResult as EmailValidationResult['status'];

      const reasons: Record<EmailValidationResult['status'], string> = {
        'Safe to Send': 'Deliverable',
        Risky: 'Risky',
        Invalid: 'Undeliverable',
        Unknown: 'Unknown',
      };

      console.log('[DeBounce] Modo simulado activado.');

      return {
        email: normalizedEmail,
        status,
        reason: reasons[status],
        code: 'MOCK',
        isValid: status === 'Safe to Send',
        isRole: false,
        isFreeEmail: false,
        canReceiveTransactional: status === 'Safe to Send',
        suggestion: null,
        balance: null,
      };
    }

    // Modo real: consulta DeBounce.
    const apiKey = this.config.get<string>('DEBOUNCE_API_KEY');

    if (!apiKey) {
      throw new ServiceUnavailableException(
        'El servicio DeBounce no está configurado.',
      );
    }

    try {
      const result = await validateEmail(apiKey, normalizedEmail);

      return {
        email: result.email,
        status: result.result,
        reason: result.reason,
        code: result.code,
        isValid: result.result === 'Safe to Send',
        isRole: result.isRole,
        isFreeEmail: result.isFreeEmail,
        canReceiveTransactional: result.canReceiveTransactional,
        suggestion: result.suggestion,
        balance: result.balance,
      };
    } catch (error) {
      console.error('[DeBounce] Error:', error);

      throw new ServiceUnavailableException(
        'No fue posible validar el correo electrónico. Intenta nuevamente.',
      );
    }
  }
}

//version produccion

// @Injectable()
// export class EmailValidationService {
//   constructor(private readonly config: ConfigService) {}

//   async validate(email: string): Promise<EmailValidationResult> {
//     const apiKey = this.config.get<string>('DEBOUNCE_API_KEY');

//     if (!apiKey) {
//       throw new ServiceUnavailableException(
//         'El servicio de validación de correos no está configurado.',
//       );
//     }

//     try {
//       const result = await validateEmail(apiKey, email);

//       return {
//         email: result.email,
//         status: result.result,
//         reason: result.reason,
//         code: result.code,

//         // Política estricta: solo aceptar Safe to Send.
//         isValid: result.result === 'Safe to Send',

//         isRole: result.isRole,
//         isFreeEmail: result.isFreeEmail,
//         canReceiveTransactional: result.canReceiveTransactional,
//         suggestion: result.suggestion,
//         balance: result.balance,
//       };
//     } catch (error) {
//       console.error('[DeBounce] Error:', error);

//       throw new ServiceUnavailableException(
//         'No fue posible validar el correo electrónico. Intenta nuevamente.',
//       );
//     }
//   }
// }
