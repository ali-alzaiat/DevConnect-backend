import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString } from 'class-validator';

export class createArticleDto {
  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @IsOptional()
  @ApiProperty()
  description?: string;

  @IsString()
  @ApiProperty()
  content: string;

  @IsInt()
  @IsOptional()
  @ApiProperty({
    required: false,
    nullable: true,
    type: Number,
    description:
      'Series to add the article to (must be one of your own). Send null to take it out of its series.',
  })
  seriesId?: number | null;
}
