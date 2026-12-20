import { Module } from '@nestjs/common';
import { EmailValidationService } from './email-validation.service.js';

@Module({
  providers: [EmailValidationService],
  exports: [EmailValidationService],
})
export class EmailValidationModule {}
