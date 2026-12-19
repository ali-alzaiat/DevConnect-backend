import { ApiProperty } from '@nestjs/swagger';
import { ReactionType } from '@prisma/client';
import { IsArray, IsEnum, IsInt, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

/** How many people added each reaction to an item */
export class ReactionCountsDto {
  @IsInt()
  @Min(0)
  @ApiProperty({ example: 3 })
  LIKE: number;

  @IsInt()
  @Min(0)
  @ApiProperty({ example: 1 })
  INSIGHTFUL: number;

  @IsInt()
  @Min(0)
  @ApiProperty({ example: 0 })
  FIRE: number;
}

/** Reaction counts for one item plus the ones the caller added */
export class ReactionSummaryDto {
  @ValidateNested()
  @Type(() => ReactionCountsDto)
  @ApiProperty({ type: ReactionCountsDto })
  counts: ReactionCountsDto;

  @IsArray()
  @IsEnum(ReactionType, { each: true })
  @ApiProperty({
    enum: ReactionType,
    enumName: 'ReactionType',
    isArray: true,
    description: 'Reactions the signed-in user added to this item',
  })
  mine: ReactionType[];
}
