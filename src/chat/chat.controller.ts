import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { ChatPageDto, ChatResponseDto } from './dto/chat-response.dto';
import { GetChatsQueryDto } from './dto/get-chats-query.dto';
import { FindPeopleQueryDto } from './dto/find-people-query.dto';
import { MarkReadDto } from './dto/mark-read.dto';
import { CreateChatDto } from './dto/create-chat.dto';
import { GetMessagesQueryDto } from './dto/get-messages-query.dto';
import {
  ChatMessageDto,
  ChatUserDto,
  MessagePageDto,
  UnreadTotalDto,
} from './dto/chat-message.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { EditMessageDto } from './dto/edit-message.dto';

@ApiTags('Chats')
@Controller('chat')
export class ChatController {
  constructor(
    private chatService: ChatService,
    private chatGateway: ChatGateway,
  ) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Get the current user's chats, most recent first, a page at a time",
  })
  @ApiResponse({ status: 200, type: ChatPageDto })
  @ApiResponse({ status: 400, description: 'Invalid cursor' })
  getChats(
    @Query() query: GetChatsQueryDto,
    @CurrentUser() user: UserEntity,
  ): Promise<ChatPageDto> {
    return this.chatService.getChats(user.userId, query);
  }

  @Get('people')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Find people to start a chat with. Open to every signed-in user and returns only id and name.',
  })
  @ApiResponse({ status: 200, type: [ChatUserDto] })
  findPeople(
    @Query() query: FindPeopleQueryDto,
    @CurrentUser() user: UserEntity,
  ): Promise<ChatUserDto[]> {
    return this.chatService.findPeople(user.userId, query);
  }

  @Get('unread')
  @HttpCode(200)
  @ApiOperation({
    summary: "Count unread messages across all of the user's chats",
  })
  @ApiResponse({ status: 200, type: UnreadTotalDto })
  getUnreadTotal(@CurrentUser() user: UserEntity): Promise<UnreadTotalDto> {
    return this.chatService.getUnreadTotal(user.userId);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a chat',
    description:
      'Without a name and with one other member this is a direct chat; an existing one is returned with status 200.',
  })
  @ApiResponse({ status: 201, type: ChatResponseDto })
  @ApiResponse({
    status: 200,
    type: ChatResponseDto,
    description: 'Existing direct chat',
  })
  @ApiResponse({ status: 400, description: 'Invalid members or missing name' })
  @ApiResponse({ status: 404, description: 'A member was not found' })
  async createChat(
    @Body() body: CreateChatDto,
    @CurrentUser() user: UserEntity,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChatResponseDto> {
    const { chat, created } = await this.chatService.createChat(
      body,
      user.userId,
    );
    res.status(created ? 201 : 200);
    if (created) {
      const memberIds = chat.members.map((m) => m.id);
      this.chatGateway.emitChatCreated(memberIds, chat.id);
    }
    return chat;
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get a chat by ID' })
  @ApiResponse({ status: 200, type: ChatResponseDto })
  @ApiResponse({ status: 404, description: 'Chat not found' })
  getChat(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ChatResponseDto> {
    return this.chatService.getChat(id, user.userId);
  }

  @Get(':id/messages')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get messages in a chat, paged backwards in time' })
  @ApiResponse({ status: 200, type: MessagePageDto })
  @ApiResponse({ status: 404, description: 'Chat not found' })
  getMessages(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: GetMessagesQueryDto,
    @CurrentUser() user: UserEntity,
  ): Promise<MessagePageDto> {
    return this.chatService.getMessages(
      id,
      user.userId,
      query.cursor,
      query.limit,
    );
  }

  @Post(':id/messages')
  @HttpCode(201)
  @ApiOperation({ summary: 'Send a message to a chat' })
  @ApiResponse({ status: 201, type: ChatMessageDto })
  @ApiResponse({ status: 404, description: 'Chat not found' })
  async sendMessage(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: SendMessageDto,
    @CurrentUser() user: UserEntity,
  ): Promise<ChatMessageDto> {
    const message = await this.chatService.sendMessage(
      id,
      user.userId,
      body.content,
    );
    const memberIds = await this.chatService.getMemberIds(id);
    this.chatGateway.emitMessage(memberIds, message);
    return message;
  }

  @Patch(':id/messages/:messageId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Edit one of your own messages' })
  @ApiResponse({ status: 200, type: ChatMessageDto })
  @ApiResponse({ status: 403, description: 'Not your message' })
  @ApiResponse({ status: 404, description: 'Chat or message not found' })
  async editMessage(
    @Param('id', ParseIntPipe) id: number,
    @Param('messageId', ParseIntPipe) messageId: number,
    @Body() body: EditMessageDto,
    @CurrentUser() user: UserEntity,
  ): Promise<ChatMessageDto> {
    const message = await this.chatService.editMessage(
      id,
      messageId,
      user.userId,
      body.content,
    );
    const memberIds = await this.chatService.getMemberIds(id);
    this.chatGateway.emitMessageUpdated(memberIds, message);
    return message;
  }

  @Delete(':id/messages/:messageId')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Delete one of your own messages',
    description:
      'The message stays in the history as deleted, with its content removed.',
  })
  @ApiResponse({ status: 200, type: ChatMessageDto })
  @ApiResponse({ status: 403, description: 'Not your message' })
  @ApiResponse({ status: 404, description: 'Chat or message not found' })
  async deleteMessage(
    @Param('id', ParseIntPipe) id: number,
    @Param('messageId', ParseIntPipe) messageId: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ChatMessageDto> {
    const message = await this.chatService.deleteMessage(
      id,
      messageId,
      user.userId,
    );
    const memberIds = await this.chatService.getMemberIds(id);
    this.chatGateway.emitMessageUpdated(memberIds, message);
    return message;
  }

  @Delete(':id/members/me')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Leave a group chat',
    description: 'A group is deleted when its last member leaves.',
  })
  @ApiResponse({ status: 204, description: 'Left the chat' })
  @ApiResponse({ status: 400, description: 'Direct chats cannot be left' })
  @ApiResponse({ status: 404, description: 'Chat not found' })
  async leaveChat(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<void> {
    const remaining = await this.chatService.leaveChat(id, user.userId);
    this.chatGateway.emitMemberLeft(remaining, id, user.userId);
  }

  @Post(':id/read')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Mark a chat as read, up to a message or entirely',
  })
  @ApiResponse({ status: 204, description: 'Marked as read' })
  @ApiResponse({ status: 404, description: 'Chat or message not found' })
  markRead(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: MarkReadDto,
    @CurrentUser() user: UserEntity,
  ): Promise<void> {
    return this.chatService.markRead(id, user.userId, body?.lastMessageId);
  }
}
