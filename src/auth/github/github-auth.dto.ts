import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class GithubStartQueryDto {
  @ApiPropertyOptional({
    description: 'App path to open after signing in, such as /projects',
    example: '/projects',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  next?: string;
}

export class GithubCallbackQueryDto {
  @ApiPropertyOptional({ description: 'One-time code from GitHub' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  code?: string;

  @ApiPropertyOptional({ description: 'The state sent to GitHub' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  state?: string;

  @ApiPropertyOptional({
    description: 'Set by GitHub when the user cancels, e.g. access_denied',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  error?: string;
}

export class AuthProvidersDto {
  @ApiProperty({ description: 'Whether "Continue with GitHub" is available' })
  github: boolean;
}
