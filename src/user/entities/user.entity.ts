import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsObject,
} from 'class-validator';
import type { AppRole } from 'src/auth/decorator/roles.decorator';

export class UserPreferenceEntity {
  @IsString()
  @ApiProperty()
  theme: string;

  @IsString()
  @ApiProperty()
  language: string;
}

export class UserEntity {
  @IsString()
  @IsOptional()
  @ApiProperty({ required: false })
  name?: string;

  @IsString()
  @ApiProperty()
  email: string;

  @IsNumber()
  @ApiProperty({ required: false })
  userId: number;

  @IsIn(['USER', 'ADMIN'])
  @ApiProperty({ enum: ['USER', 'ADMIN'] })
  role: AppRole;

  @IsString()
  @IsOptional()
  @ApiProperty({ required: false })
  password?: string;

  @IsObject()
  @IsOptional()
  @ApiProperty({ required: false, type: UserPreferenceEntity })
  preferences?: UserPreferenceEntity;
}
