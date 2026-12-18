import { ApiProperty } from '@nestjs/swagger';

export class ChatUserDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;
}

export class ChatMessageDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  chatId: number;

  @ApiProperty({ description: 'Empty when the message was deleted' })
  content: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'When the author last edited the message',
  })
  editedAt: Date | null;

  @ApiProperty({ description: 'True when the author deleted the message' })
  deleted: boolean;

  @ApiProperty({
    type: ChatUserDto,
    nullable: true,
    description: 'Null when the author account was deleted',
  })
  author: ChatUserDto | null;
}

export class UnreadTotalDto {
  @ApiProperty({
    description: "Unread messages across all of the user's chats",
  })
  total: number;
}

export class MessagePageDto {
  @ApiProperty({
    type: [ChatMessageDto],
    description: 'Messages in chronological order (oldest first)',
  })
  data: ChatMessageDto[];

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Pass as cursor to load older messages; null when none remain',
  })
  nextCursor: number | null;
}
