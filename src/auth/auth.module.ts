import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UserModule } from 'src/user/user.module';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { RefreshTokenService } from './refresh-token.service';
import { MailModule } from 'src/common/mail/mail.module';

@Module({
  providers: [AuthService, RefreshTokenService, JwtStrategy],
  controllers: [AuthController],
  imports: [UserModule, PassportModule, MailModule],
})
export class AuthModule {}
