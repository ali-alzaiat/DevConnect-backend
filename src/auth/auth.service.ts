import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { UserService } from 'src/user/user.service';
import { User } from '@prisma/client';
import { LoginResponseDto } from './dto/login-response.dto';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { MailService } from 'src/common/mail/mail.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { MessageResponseDto } from './dto/message-response.dto';
import {
  IssuedRefreshToken,
  INVALID_REFRESH_TOKEN_MESSAGE,
  RefreshTokenService,
} from './refresh-token.service';
import { AccessTokenPayload, toAppRole } from './auth-user';

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export const FORGOT_PASSWORD_MESSAGE =
  'If an account exists for that email, a password reset link has been sent.';
export const RESET_PASSWORD_MESSAGE = 'Your password has been reset.';
const INVALID_RESET_TOKEN_MESSAGE =
  'This password reset link is invalid or has expired.';

/** What a sign-in or refresh hands back: the body and the cookie's token. */
export interface AuthSession {
  response: LoginResponseDto;
  refreshToken: IssuedRefreshToken;
}

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private jwtService: JwtService,
    private userService: UserService,
    private prisma: PrismaService,
    private mailService: MailService,
    private configService: ConfigService,
    private refreshTokenService: RefreshTokenService,
  ) {}

  async signup(dto: SignupDto) {
    this.logger.log('signing up', dto.email);
    const user = await this.userService.create(dto);
    this.logger.log('signed up successfully', dto.email);
    return user;
  }

  async login(dto: LoginDto): Promise<AuthSession> {
    let user: User;
    try {
      user = await this.userService.findByEmailWithPassword(dto.email);
    } catch {
      this.logger.warn(`login failed because user doesn't exist`, dto.email);
      throw new UnauthorizedException('Invalid credentials');
    }

    // Compare plain text password with the Hash in DB
    const isPasswordValid = await bcrypt.compare(dto.password, user.password);

    if (!isPasswordValid) {
      this.logger.warn(`login failed because of invalid password`, dto.email);
      throw new UnauthorizedException('Invalid credentials');
    }

    const refreshToken = await this.refreshTokenService.issue(user.id);
    this.logger.log('logged in successfully', dto.email);
    return { response: this.createLoginResponse(user), refreshToken };
  }

  /**
   * Exchanges the refresh token from the cookie for a new access token and a
   * new refresh token (rotation).
   */
  async refresh(rawRefreshToken: string | undefined): Promise<AuthSession> {
    const { userId, ...refreshToken } =
      await this.refreshTokenService.rotate(rawRefreshToken);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, role: true },
    });
    if (!user) throw new UnauthorizedException(INVALID_REFRESH_TOKEN_MESSAGE);
    return { response: this.createLoginResponse(user), refreshToken };
  }

  /** Revokes the session behind the refresh token, if there is one. */
  async logout(rawRefreshToken: string | undefined): Promise<void> {
    await this.refreshTokenService.revoke(rawRefreshToken);
  }

  private createLoginResponse(
    user: Pick<User, 'id' | 'email' | 'name' | 'role'>,
  ): LoginResponseDto {
    // The role is read from the database here, at sign-in and on every
    // refresh, so a role change reaches the user at their next refresh.
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: toAppRole(user.role),
    };
    return {
      token: this.jwtService.sign(payload),
      user: { id: user.id, email: user.email, name: user.name },
    };
  }

  /**
   * Starts a password reset. Always answers with the same message whether or
   * not the email belongs to an account, so the endpoint cannot be used to
   * discover registered emails.
   */
  async forgotPassword(dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true },
    });

    if (!user) {
      this.logger.warn('password reset requested for unknown email');
      return { message: FORGOT_PASSWORD_MESSAGE };
    }

    const token = randomBytes(32).toString('hex');
    // Only the newest link works: earlier unused tokens are dropped.
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.deleteMany({
        where: { userId: user.id },
      }),
      this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        },
      }),
    ]);

    const frontendUrl =
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:5173';
    const resetUrl = `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${token}`;
    await this.mailService.sendPasswordResetEmail(user.email, resetUrl);

    this.logger.log(`password reset requested for user ${user.id}`);
    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  /** Sets a new password using a single-use token from the reset link. */
  async resetPassword(dto: ResetPasswordDto): Promise<MessageResponseDto> {
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(dto.token) },
    });

    if (
      !resetToken ||
      resetToken.usedAt ||
      resetToken.expiresAt.getTime() < Date.now()
    ) {
      this.logger.warn('password reset attempted with invalid token');
      throw new BadRequestException(INVALID_RESET_TOKEN_MESSAGE);
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetToken.userId },
        data: { password: hashedPassword },
      }),
      this.prisma.passwordResetToken.deleteMany({
        where: { userId: resetToken.userId },
      }),
    ]);
    // Whoever knew the old password may still be signed in somewhere.
    await this.refreshTokenService.revokeAllForUser(resetToken.userId);

    this.logger.log(`password reset for user ${resetToken.userId}`);
    return { message: RESET_PASSWORD_MESSAGE };
  }
}
