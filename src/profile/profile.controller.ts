import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { PublicRoute } from 'src/auth/decorator/public-route.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { ProfileService, UploadedImage } from './profile.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdatePinsDto } from './dto/update-pins.dto';
import { PinnedItemDto, ProfileResponseDto } from './dto/profile-response.dto';
import { ActivityResponseDto } from './dto/activity-response.dto';
import { AvatarResponseDto, AvatarUploadDto } from './dto/avatar.dto';
import { MAX_AVATAR_BYTES } from './profile.utils';

@ApiTags('Profiles')
@ApiBearerAuth('JWT-auth')
@Controller('user')
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Patch('me/profile')
  @ApiOperation({
    summary: 'Update your bio, location, links and skills',
    operationId: 'updateMyProfile',
  })
  @ApiOkResponse({ type: ProfileResponseDto })
  @ApiResponse({ status: 400, description: 'A field is not valid' })
  updateMyProfile(
    @CurrentUser() user: UserEntity,
    @Body() dto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    return this.profileService.updateProfile(user.userId, dto);
  }

  @Put('me/avatar')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: AvatarUploadDto })
  @ApiOperation({
    summary: 'Upload your profile picture (PNG, JPEG or WebP, up to 512 KB)',
    operationId: 'uploadMyAvatar',
  })
  @ApiOkResponse({ type: AvatarResponseDto })
  @ApiResponse({ status: 400, description: 'Not an image, or too large' })
  @ApiResponse({ status: 413, description: 'The file is too large' })
  uploadMyAvatar(
    @CurrentUser() user: UserEntity,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<AvatarResponseDto> {
    return this.profileService.setAvatar(user.userId, file);
  }

  @Delete('me/avatar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove your profile picture',
    operationId: 'removeMyAvatar',
  })
  @ApiResponse({ status: 204, description: 'Picture removed' })
  removeMyAvatar(@CurrentUser() user: UserEntity): Promise<void> {
    return this.profileService.removeAvatar(user.userId);
  }

  @Put('me/pins')
  @ApiOperation({
    summary: 'Choose up to 6 of your own items to pin, in order',
    operationId: 'setMyPins',
  })
  @ApiOkResponse({ type: [PinnedItemDto] })
  @ApiResponse({ status: 400, description: 'An item is not yours' })
  setMyPins(
    @CurrentUser() user: UserEntity,
    @Body() dto: UpdatePinsDto,
  ): Promise<PinnedItemDto[]> {
    return this.profileService.setPins(user.userId, dto);
  }

  @Get(':id/profile')
  @ApiOperation({
    summary: "A person's profile, with their public work",
    operationId: 'getProfile',
  })
  @ApiOkResponse({ type: ProfileResponseDto })
  @ApiResponse({ status: 404, description: 'User not found' })
  getProfile(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ProfileResponseDto> {
    return this.profileService.getProfile(id, user.userId);
  }

  @Get(':id/activity')
  @ApiOperation({
    summary: 'Daily activity counts for the last 53 weeks (heatmap)',
    operationId: 'getProfileActivity',
  })
  @ApiOkResponse({ type: ActivityResponseDto })
  @ApiResponse({ status: 404, description: 'User not found' })
  getActivity(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ActivityResponseDto> {
    return this.profileService.getActivity(id, user.userId);
  }

  /**
   * Public so <img> tags can load it without a token. The address carries a
   * version, so browsers may cache it for a long time.
   */
  @Get(':id/avatar')
  @PublicRoute()
  @Header('Cache-Control', 'public, max-age=604800, immutable')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  @ApiProduces('image/png', 'image/jpeg', 'image/webp')
  @ApiOperation({
    summary: "A person's profile picture",
    operationId: 'getAvatar',
  })
  @ApiResponse({ status: 200, description: 'The image' })
  @ApiResponse({ status: 404, description: 'No profile picture' })
  async getAvatar(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const avatar = await this.profileService.getAvatar(id);
    res.setHeader('Content-Type', avatar.mimeType);
    res.setHeader('Last-Modified', avatar.updatedAt.toUTCString());
    return new StreamableFile(avatar.data);
  }
}
