import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDate,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Columns a project list can be sorted (and cursor-paginated) by */
export const PROJECT_SORT_FIELDS = ['updatedAt', 'createdAt', 'title'] as const;
export type ProjectSortField = (typeof PROJECT_SORT_FIELDS)[number];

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

  @ApiPropertyOptional({
    default: 'updatedAt',
    enum: PROJECT_SORT_FIELDS,
  })
  @IsOptional()
  @IsIn(PROJECT_SORT_FIELDS)
  sortBy?: ProjectSortField;

  @ApiPropertyOptional({ default: 'desc', enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';

  @ApiPropertyOptional({ default: undefined })
  @IsOptional()
  @IsString()
  searchTerm?: string;

  @ApiPropertyOptional({
    description:
      'meta.nextCursor from the previous page. Leave out for the first page. With a cursor, page is ignored and no total is counted.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;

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
}
