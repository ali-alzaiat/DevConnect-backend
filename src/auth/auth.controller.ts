import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { LoginDto } from './dto/login.dto';
import { AuthService } from './auth.service';
import { SignupDto } from './dto/signup.dto';
import { UserService } from 'src/user/user.service';
import { PublicRoute } from './decorator/public-route.decorator';
import { CurrentUser } from './decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { UserResponseDTO } from 'src/user/dto/user-response.dto';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { LoginResponseDto } from './dto/login-response.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { MessageResponseDto } from './dto/message-response.dto';
import { AuthSession } from './auth.service';
import { REFRESH_COOKIE_NAME, refreshCookieOptions } from './refresh-cookie';

const readRefreshCookie = (req: Request): string | undefined => {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value ? value : undefined;
};

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
    private readonly configService: ConfigService,
  ) {}

  @PublicRoute()
  @Post('/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Login',
    description:
      'Returns a short-lived access token and sets the refresh token in an httpOnly cookie.',
  })
  @ApiResponse({
    status: 200,
    type: LoginResponseDto,
    description: 'Login successful',
  })
  async login(
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    return this.startSession(res, await this.authService.login(loginDto));
  }

  @PublicRoute()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('refresh-cookie')
  @ApiOperation({
    summary: 'Get a new access token',
    description:
      'Uses the refresh token cookie, replaces it with a new one and returns a new access token.',
  })
  @ApiResponse({
    status: 200,
    type: LoginResponseDto,
    description: 'Session refreshed',
  })
  @ApiResponse({ status: 401, description: 'Missing, expired or revoked' })
  async refreshToken(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    try {
      const session = await this.authService.refresh(readRefreshCookie(req));
      return this.startSession(res, session);
    } catch (error) {
      this.clearRefreshCookie(res);
      throw error;
    }
  }

  @PublicRoute()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('refresh-cookie')
  @ApiOperation({ summary: 'Sign out and revoke the refresh token' })
  @ApiResponse({ status: 204, description: 'Signed out' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.authService.logout(readRefreshCookie(req));
    this.clearRefreshCookie(res);
  }

  @PublicRoute()
  @Post('signup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Signup' })
  @ApiResponse({ status: 200, description: 'Signup successful' })
  signup(@Body() signupDto: SignupDto) {
    return this.authService.signup(signupDto);
  }

  @PublicRoute()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password reset link by email' })
  @ApiResponse({
    status: 200,
    type: MessageResponseDto,
    description: 'Reset link sent if the account exists',
  })
  forgotPassword(
    @Body() forgotPasswordDto: ForgotPasswordDto,
  ): Promise<MessageResponseDto> {
    return this.authService.forgotPassword(forgotPasswordDto);
  }

  @PublicRoute()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set a new password using a reset token' })
  @ApiResponse({
    status: 200,
    type: MessageResponseDto,
    description: 'Password reset',
  })
  @ApiResponse({ status: 400, description: 'Invalid or expired token' })
  resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
  ): Promise<MessageResponseDto> {
    return this.authService.resetPassword(resetPasswordDto);
  }

  @Get('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check login status' })
  @ApiResponse({
    status: 200,
    type: UserResponseDTO,
    description: 'User found',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async checkLoginStatus(@CurrentUser() user: UserEntity) {
    return this.userService.findById(user.userId);
  }

  private startSession(res: Response, session: AuthSession) {
    res.cookie(
      REFRESH_COOKIE_NAME,
      session.refreshToken.token,
      refreshCookieOptions(this.configService, session.refreshToken.expiresAt),
    );
    return session.response;
  }

  private clearRefreshCookie(res: Response) {
    res.clearCookie(
      REFRESH_COOKIE_NAME,
      refreshCookieOptions(this.configService),
    );
  }
}
