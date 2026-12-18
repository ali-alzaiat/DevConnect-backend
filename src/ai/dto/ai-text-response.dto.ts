import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString } from 'class-validator';

export class AiTextResponseDto {
  @IsString()
  @ApiProperty({ description: 'Markdown text written by the AI' })
  text: string;

  @IsBoolean()
  @ApiProperty({
    description:
      'True when the answer came from the cache for this exact content version (free, does not count against the limit)',
  })
  cached: boolean;
}
