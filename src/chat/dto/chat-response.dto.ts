import { ApiProperty } from '@nestjs/swagger';
import { ChatUserDto, MessageResponseDto } from './message-response.dto';

export class ChatMemberDto extends ChatUserDto {
  @ApiProperty({ description: 'Whether the user currently has the app open' })
  online: boolean;
}

export class ChatResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty({
    description:
      "Display name: the group name, or the other member's name in a direct chat",
  })
  name: string;

  @ApiProperty({ description: 'True for named group chats' })
  isGroup: boolean;

  @ApiProperty({
    type: [ChatMemberDto],
    description: 'Members other than the current user',
  })
  members: ChatMemberDto[];

  @ApiProperty({ type: MessageResponseDto, nullable: true })
  lastMessage: MessageResponseDto | null;

  @ApiProperty({
    description: 'Messages from others since the current user last read it',
  })
  unreadCount: number;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ description: 'Time of the latest activity in the chat' })
  updatedAt: Date;
}

export class ChatPageDto {
  @ApiProperty({
    type: [ChatResponseDto],
    description: 'Chats ordered by latest activity, newest first',
  })
  data: ChatResponseDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as cursor to load the next page; null when none remain',
  })
  nextCursor: string | null;
}
