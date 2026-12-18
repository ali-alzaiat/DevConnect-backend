import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { API_TOKEN_SCOPES, type ApiTokenScope } from '../api-token.scopes';

export class CreateApiTokenDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @ApiProperty({ example: 'My laptop CLI', maxLength: 100 })
  name: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(API_TOKEN_SCOPES, { each: true })
  @ApiProperty({ enum: API_TOKEN_SCOPES, isArray: true })
  scopes: ApiTokenScope[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  @ApiProperty({
    required: false,
    minimum: 1,
    maximum: 365,
    description: 'Days until the token expires. Leave out for no expiry.',
  })
  expiresInDays?: number;
}
