import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export class UpdatePreferencesDto {
  @IsOptional()
  @IsBoolean()
  emailNotifications?: boolean;

  @IsOptional()
  @IsBoolean()
  platformNotifications?: boolean;

  @IsOptional()
  @IsBoolean()
  searchableProfile?: boolean;

  @IsOptional()
  @IsIn(['LIGHT', 'DARK', 'SYSTEM'])
  theme?: 'LIGHT' | 'DARK' | 'SYSTEM';
}
