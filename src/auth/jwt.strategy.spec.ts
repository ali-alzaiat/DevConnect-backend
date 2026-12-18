import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  const strategy = new JwtStrategy({
    get: () => 'test-secret',
  } as unknown as ConfigService);

  it('puts the role from the token on the request user', () => {
    expect(
      strategy.validate({ sub: 4, email: 'a@test.com', role: 'ADMIN' }),
    ).toEqual({ userId: 4, email: 'a@test.com', role: 'ADMIN' });
  });

  it('treats a token issued before the role claim as USER', () => {
    expect(strategy.validate({ sub: 4, email: 'a@test.com' } as never)).toEqual(
      { userId: 4, email: 'a@test.com', role: 'USER' },
    );
  });
});
