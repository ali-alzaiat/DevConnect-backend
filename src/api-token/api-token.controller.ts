import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { ApiTokenService } from './api-token.service';
import { CreateApiTokenDto } from './dto/create-api-token.dto';
import {
  ApiTokenResponseDto,
  CreatedApiTokenResponseDto,
} from './dto/api-token-response.dto';

/**
 * Managing tokens needs a normal sign-in: these routes have no
 * @ApiTokenScopes(), so an API token cannot mint or revoke other tokens.
 */
@ApiTags('API tokens')
@Controller('api-tokens')
export class ApiTokenController {
  constructor(private apiTokenService: ApiTokenService) {}

  @Get()
  @ApiOperation({ summary: 'List your personal API tokens' })
  @ApiResponse({ status: 200, type: ApiTokenResponseDto, isArray: true })
  listApiTokens(
    @CurrentUser() user: UserEntity,
  ): Promise<ApiTokenResponseDto[]> {
    return this.apiTokenService.list(user.userId);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create a personal API token',
    description: 'The response holds the full token. It is shown only once.',
  })
  @ApiResponse({ status: 201, type: CreatedApiTokenResponseDto })
  createApiToken(
    @CurrentUser() user: UserEntity,
    @Body() body: CreateApiTokenDto,
  ): Promise<CreatedApiTokenResponseDto> {
    return this.apiTokenService.create(user.userId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke a personal API token' })
  @ApiResponse({ status: 204, description: 'Token revoked' })
  @ApiResponse({ status: 404, description: 'Token not found' })
  revokeApiToken(
    @CurrentUser() user: UserEntity,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.apiTokenService.revoke(user.userId, id);
  }
}
