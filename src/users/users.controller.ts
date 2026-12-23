import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { IsIn } from 'class-validator';
import { UsersService } from './users.service.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UpdateMeDto } from './dto/update-me.dto.js';
import { UpdatePreferencesDto } from './dto/update-preferences.dto.js';
import { CreateAddressDto } from './dto/create-address.dto.js';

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

  @Patch('me')
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    return this.users.updateMe(user.userId, dto);
  }

  @Patch('me/preferences')
  updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.users.updatePreferences(user.userId, dto);
  }

  @Post('me/addresses')
  createAddress(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateAddressDto,
  ) {
    return this.users.createAddress(user.userId, dto);
  }

  @Delete('me/addresses/:id')
  deleteAddress(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.deleteAddress(user.userId, id);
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
