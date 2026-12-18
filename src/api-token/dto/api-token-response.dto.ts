import { ApiProperty } from '@nestjs/swagger';
import { API_TOKEN_SCOPES, type ApiTokenScope } from '../api-token.scopes';

export class ApiTokenResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({
    description: 'First characters of the token, to tell tokens apart',
    example: 'dc_pat_Ab12',
  })
  prefix: string;

  @ApiProperty({ enum: API_TOKEN_SCOPES, isArray: true })
  scopes: ApiTokenScope[];

  @ApiProperty({ type: Date, nullable: true })
  expiresAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  lastUsedAt: Date | null;

  @ApiProperty()
  createdAt: Date;
}

export class CreatedApiTokenResponseDto extends ApiTokenResponseDto {
  @ApiProperty({
    description:
      'The full token. It is shown only once; store it somewhere safe.',
    example: 'dc_pat_Ab12...',
  })
  token: string;
}
