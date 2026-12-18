import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable } from '@nestjs/common';
import { UserEntity } from 'src/user/entities/user.entity';
import { ConfigService } from '@nestjs/config';
import { AccessTokenPayload, toAppRole } from './auth-user';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private configService: ConfigService) {
    super({
      // "Look for the token in the 'Authorization' header"
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),

      // "Reject the token if it is expired"
      ignoreExpiration: false,

      // "Use this secret key to verify the signature"
      secretOrKey: configService.get<string>('JWT_SECRET') || 'secretKey',
    });
  }

  validate(payload: AccessTokenPayload): UserEntity {
    // The 'payload' is the JSON data that was inside the token.
    // We return a simple object that will be available as 'req.user' in controllers.
    // The role comes from the token, so admin checks need no database lookup;
    // a role change takes effect at the next token refresh.
    return {
      userId: payload.sub,
      email: payload.email,
      role: toAppRole(payload.role),
    };
  }
}
