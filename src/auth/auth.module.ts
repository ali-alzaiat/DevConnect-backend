import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UserModule } from 'src/user/user.module';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { RefreshTokenService } from './refresh-token.service';
import { GithubAuthController } from './github/github-auth.controller';
import { GithubOAuthClient } from './github/github-oauth.client';
import { MailModule } from 'src/common/mail/mail.module';

@Module({
  providers: [AuthService, RefreshTokenService, JwtStrategy, GithubOAuthClient],
  controllers: [AuthController, GithubAuthController],
  imports: [UserModule, PassportModule, MailModule],
})
export class AuthModule {}
