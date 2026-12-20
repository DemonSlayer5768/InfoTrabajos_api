import { Body, Controller, Get, Put } from '@nestjs/common';
import { WorkersService } from './workers.service.js';
import { UpsertWorkerProfileDto } from './dto/upsert-worker-profile.dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator.js';

@Controller('workers')
@Roles('WORKER')
export class WorkersController {
  constructor(private readonly workers: WorkersService) {}

  @Get('me/profile')
  getMyProfile(@CurrentUser() user: AuthUser) {
    return this.workers.getMyProfile(user.userId);
  }

  @Put('me/profile')
  upsertMyProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpsertWorkerProfileDto,
  ) {
    return this.workers.upsertMyProfile(user.userId, dto);
  }
}
