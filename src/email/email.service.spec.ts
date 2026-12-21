import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { EmailService } from './email.service.js';
import { EmailTemplateService } from './email-template.service.js';

describe('EmailService', () => {
  let service: EmailService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: (key: string) => {
              const values: Record<string, string> = {
                GMAIL_CLIENT_ID: 'test-client-id',
                GMAIL_CLIENT_SECRET: 'test-client-secret',
                GMAIL_REDIRECT_URI: 'http://localhost/callback',
              };
              return values[key];
            },
          },
        },
        {
          provide: EmailTemplateService,
          useValue: {
            render: vi.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<EmailService>(EmailService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
