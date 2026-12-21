import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from '../src/auth/auth.service.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    process.env.JWT_ACCESS_SECRET =
      'test-only-access-secret-at-least-32-chars';
    process.env.JWT_ACCESS_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = '7d';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AuthService)
      .useValue({
        resendVerification: vi.fn().mockResolvedValue({
          success: true,
          message:
            'Si existe una cuenta pendiente con ese correo, recibirás un nuevo enlace de verificación.',
        }),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('limits resend-verification to three requests per IP in fifteen minutes', async () => {
    for (let requestNumber = 0; requestNumber < 3; requestNumber += 1) {
      await request(app.getHttpServer())
        .post('/auth/resend-verification')
        .send({ email: 'ana@example.com' })
        .expect(200);
    }

    await request(app.getHttpServer())
      .post('/auth/resend-verification')
      .send({ email: 'ana@example.com' })
      .expect(429);
  });

  afterEach(async () => {
    await app.close();
  });
});
