import { ApiProperty } from '@nestjs/swagger';

export class ActivityDayDto {
  @ApiProperty({ example: '2026-12-18', description: 'UTC day' })
  date: string;

  @ApiProperty({ description: 'Articles written that day' })
  articles: number;

  @ApiProperty({ description: 'Snippets saved that day' })
  snippets: number;

  @ApiProperty({ description: 'Tasks moved to Done that day' })
  tasks: number;
}

export class ActivityResponseDto {
  @ApiProperty({ example: '2025-12-20', description: 'First UTC day covered' })
  from: string;

  @ApiProperty({ example: '2026-12-18', description: 'Last UTC day covered' })
  to: string;

  @ApiProperty({ description: 'Sum of all counts in the range' })
  total: number;

  @ApiProperty({
    type: [ActivityDayDto],
    description: 'Only days with activity, oldest first',
  })
  days: ActivityDayDto[];
}
