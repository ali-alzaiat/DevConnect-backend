import { ApiProperty } from '@nestjs/swagger';

export class ChatUserDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;
}

export class MessageResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  chatId: number;

  @ApiProperty()
  content: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({
    type: ChatUserDto,
    nullable: true,
    description: 'Null when the author account was deleted',
  })
  author: ChatUserDto | null;
}

export class MessagePageDto {
  @ApiProperty({
    type: [MessageResponseDto],
    description: 'Messages in chronological order (oldest first)',
  })
  data: MessageResponseDto[];

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Pass as cursor to load older messages; null when none remain',
  })
  nextCursor: number | null;
}
