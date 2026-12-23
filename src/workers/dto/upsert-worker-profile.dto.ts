import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  Max,
  IsNumber,
} from 'class-validator';

export class UpsertWorkerProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  experienceYears?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  occupation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  specialty?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  baseRate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  baseRateUnit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  coverageCity?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  coverageRadiusKm?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  coverageNotes?: string;

  @IsOptional()
  @IsIn(['AVAILABLE', 'BUSY', 'UNAVAILABLE'])
  availability?: 'AVAILABLE' | 'BUSY' | 'UNAVAILABLE';
}
