import { Body, Controller, Get, Post } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { UsersService } from './users.service.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';

class AddRoleDto {
  @IsIn(['WORKER', 'CLIENT'])
  role!: 'WORKER' | 'CLIENT';
}

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.users.getMe(user.userId);
  }

  @Post('me/roles')
  addRole(@CurrentUser() user: AuthUser, @Body() dto: AddRoleDto) {
    return this.users.addRole(user.userId, dto.role);
  }

  @Get('worker-only')
  @Roles('WORKER')
  workerOnly(@CurrentUser() user: AuthUser) {
    return { message: 'Eres WORKER', user };
  }

  @Get('client-only')
  @Roles('CLIENT')
  clientOnly(@CurrentUser() user: AuthUser) {
    return { message: 'Eres CLIENT', user };
  }
}
