import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TurnstileService } from './turnstile.service.js';

@Module({
  imports: [ConfigModule],
  providers: [TurnstileService],
  exports: [TurnstileService],
})
export class TurnstileModule {}
