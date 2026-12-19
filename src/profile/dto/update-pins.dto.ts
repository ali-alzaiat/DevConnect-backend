import { ApiProperty } from '@nestjs/swagger';
import { PinKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_PINS } from '../profile.utils';

export class PinRefDto {
  @ApiProperty({ enum: PinKind, enumName: 'PinKind' })
  @IsEnum(PinKind)
  kind: PinKind;

  @ApiProperty({ example: 12 })
  @IsInt()
  @Min(1)
  id: number;
}

/** The full, ordered list of pins; it replaces the current one */
export class UpdatePinsDto {
  @ApiProperty({ type: [PinRefDto], maxItems: MAX_PINS })
  @IsArray()
  @ArrayMaxSize(MAX_PINS)
  @ValidateNested({ each: true })
  @Type(() => PinRefDto)
  pins: PinRefDto[];
}
