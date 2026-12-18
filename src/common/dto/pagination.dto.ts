import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PaginationMetaDto {
  @ApiPropertyOptional({
    description:
      'Page number, only on page-number requests (no cursor). Absent on cursor pages.',
  })
  page?: number;

  @ApiProperty()
  limit: number;

  @ApiPropertyOptional({
    description:
      'Total matching items. Counted only for requests without a cursor, so later cursor pages skip the count.',
  })
  total?: number;

  @ApiPropertyOptional({
    description: 'Total pages. Present only when total is.',
  })
  totalPages?: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Pass as ?cursor= to get the next page. null on the last page.',
  })
  nextCursor: string | null;
}

export class PaginatedResponseDto<T> {
  data: T[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
