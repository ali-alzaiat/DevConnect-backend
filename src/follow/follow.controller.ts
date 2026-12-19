import {
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ApiPaginatedResponse } from 'src/common/decorators/ApiPaginatedResponse';
import { FollowService } from './follow.service';
import {
  FollowPersonDto,
  FollowStateDto,
  FollowedTagDto,
  TagDetailDto,
  UserProfileDto,
} from './dto/follow.dto';

/** Profiles, following people and following tags */
@ApiTags('Follows')
@ApiBearerAuth('JWT-auth')
@Controller()
export class FollowController {
  constructor(private readonly followService: FollowService) {}

  @Get('user/:id/profile')
  @ApiOperation({
    summary: "A person's public profile with follower and following counts",
  })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 404, description: 'User not found' })
  getUserProfile(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<UserProfileDto> {
    return this.followService.getProfile(id, user.userId);
  }

  @Post('user/:id/follow')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Follow a person (doing it twice is fine)' })
  @ApiResponse({ status: 200, type: FollowStateDto })
  @ApiResponse({ status: 400, description: "You can't follow yourself" })
  @ApiResponse({ status: 404, description: 'User not found' })
  followUser(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<FollowStateDto> {
    return this.followService.followUser(id, user.userId);
  }

  @Delete('user/:id/follow')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stop following a person' })
  @ApiResponse({ status: 200, type: FollowStateDto })
  @ApiResponse({ status: 404, description: 'User not found' })
  unfollowUser(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<FollowStateDto> {
    return this.followService.unfollowUser(id, user.userId);
  }

  @Get('user/:id/followers')
  @ApiOperation({ summary: 'People who follow this person, newest first' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiPaginatedResponse(FollowPersonDto)
  getFollowers(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ): Promise<PaginatedResponseDto<FollowPersonDto>> {
    return this.followService.getFollowers(id, user.userId, page, limit);
  }

  @Get('user/:id/following')
  @ApiOperation({ summary: 'People this person follows, newest first' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiPaginatedResponse(FollowPersonDto)
  getFollowing(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ): Promise<PaginatedResponseDto<FollowPersonDto>> {
    return this.followService.getFollowing(id, user.userId, page, limit);
  }

  @Get('user/:id/followed-tags')
  @ApiOperation({ summary: 'Tags this person follows, A to Z' })
  @ApiResponse({ status: 200, type: FollowedTagDto, isArray: true })
  getFollowedTags(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<FollowedTagDto[]> {
    return this.followService.getFollowedTags(id, user.userId);
  }

  @Get('tag/:name')
  @ApiOperation({ summary: 'A tag with its follower and content counts' })
  @ApiResponse({ status: 200, type: TagDetailDto })
  getTag(
    @Param('name') name: string,
    @CurrentUser() user: UserEntity,
  ): Promise<TagDetailDto> {
    return this.followService.getTag(name, user.userId);
  }

  @Post('tag/:name/follow')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Follow a tag (doing it twice is fine)' })
  @ApiResponse({ status: 200, type: FollowStateDto })
  followTag(
    @Param('name') name: string,
    @CurrentUser() user: UserEntity,
  ): Promise<FollowStateDto> {
    return this.followService.followTag(name, user.userId);
  }

  @Delete('tag/:name/follow')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stop following a tag' })
  @ApiResponse({ status: 200, type: FollowStateDto })
  unfollowTag(
    @Param('name') name: string,
    @CurrentUser() user: UserEntity,
  ): Promise<FollowStateDto> {
    return this.followService.unfollowTag(name, user.userId);
  }
}
