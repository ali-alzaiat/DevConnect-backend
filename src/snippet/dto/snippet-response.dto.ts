import { ApiProperty } from '@nestjs/swagger';
import { ReactionSummaryDto } from 'src/reaction/dto/reaction-summary.dto';
import { Visibility } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsDate,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export default class SnippetResponseDTO {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsArray()
  @ApiProperty({ type: String, isArray: true })
  tags: string[];

  @IsString()
  @ApiProperty()
  code: string;

  @IsString()
  @ApiProperty({ type: String, required: false })
  @IsOptional()
  description?: string | null;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;

  @IsEnum(Visibility)
  @ApiProperty({ enum: Visibility, enumName: 'Visibility' })
  visibility: Visibility;

  @IsIn(['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'])
  @ApiProperty({
    required: false,
    enum: ['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'],
  })
  permission?: string;

  @IsOptional()
  @ApiProperty({
    required: false,
    type: ReactionSummaryDto,
    description: 'Reaction counts and your own reactions (lists and detail)',
  })
  reactions?: ReactionSummaryDto;
}
