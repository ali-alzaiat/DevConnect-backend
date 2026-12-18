import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';

export class MarkReadDto {
  @ApiPropertyOptional({
    description:
      'ID of the newest message the user has seen. Marks the chat read up to that message; omit to mark everything read.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  lastMessageId?: number;
}
