import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDate,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ListScope } from 'src/common/visibility/visibility';

export class ProjectListingFilter {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ default: 'updatedAt' })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ default: 'desc', enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';

  @ApiPropertyOptional({ default: undefined })
  @IsOptional()
  @IsString()
  searchTerm?: string;

  @ApiPropertyOptional({ default: undefined })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  updatedAtFrom?: Date;

  @ApiPropertyOptional({ default: undefined })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  updatedAtTo?: Date;

  @ApiPropertyOptional({
    enum: ListScope,
    enumName: 'ListScope',
    default: ListScope.ALL,
    description:
      'all: yours, shared with you and everyone public. mine: yours and shared with you only',
  })
  @IsOptional()
  @IsEnum(ListScope)
  scope?: ListScope;
}
