import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import {
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { ApiPaginatedResponse } from 'src/common/decorators/ApiPaginatedResponse';
import { UserResponseDTO } from './dto/user-response.dto';
import {
  PreferencesResponseDto,
  UpdatePreferencesDto,
} from './dto/preferences.dto';
import { Roles } from 'src/auth/decorator/roles.decorator';

@ApiTags('Users')
@ApiBearerAuth('JWT-auth')
@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new user' })
  @ApiResponse({ status: 201, description: 'User created' })
  createUser(@Body() createUserDto: CreateUserDto) {
    return this.userService.create(createUserDto);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Get all users with pagination (admin only)',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  @ApiQuery({
    name: 'q',
    required: false,
    type: String,
    description: 'Search users by name or email',
  })
  @ApiPaginatedResponse(UserResponseDTO)
  findAllUsers(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10,
    @Query('q') q?: string,
  ): Promise<PaginatedResponseDto<UserResponseDTO>> {
    return this.userService.findAll(page, limit, q);
  }

  @Get('id/:id')
  @HttpCode(HttpStatus.OK)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Get a user by ID (admin only)' })
  @ApiResponse({
    status: 200,
    description: 'User found',
    type: UserResponseDTO,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  findUserByID(@Param('id', ParseIntPipe) id: number) {
    return this.userService.findById(id);
  }

  @Get('email/:email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a user by email' })
  @ApiResponse({ status: 200, description: 'User found' })
  @ApiResponse({ status: 404, description: 'User not found' })
  findUserByEmail(@Param('email') email: string) {
    return this.userService.findByEmail(email);
  }

  @Patch()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update your own profile' })
  @ApiResponse({ status: 200, description: 'Profile updated' })
  updateProfile(
    @CurrentUser() user: UserEntity,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.userService.update(user.userId, updateUserDto);
  }

  @Patch('preferences')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update your own preferences (theme, language)',
  })
  @ApiResponse({
    status: 200,
    description: 'Preferences saved',
    type: PreferencesResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Unknown theme or language' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  updatePreferences(
    @CurrentUser() user: UserEntity,
    @Body() updatePreferencesDto: UpdatePreferencesDto,
  ): Promise<PreferencesResponseDto> {
    return this.userService.updatePreferences(
      user.userId,
      updatePreferencesDto,
    );
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete your own profile' })
  @ApiResponse({ status: 204, description: 'Profile deleted' })
  deleteProfile(@CurrentUser() user: UserEntity) {
    return this.userService.remove(user.userId);
  }
}
