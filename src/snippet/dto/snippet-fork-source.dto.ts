import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString } from 'class-validator';

/** The snippet a fork was copied from, shown as a "forked from" link */
export default class SnippetForkSourceDTO {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsString()
  @IsOptional()
  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    description: 'Name of the person who wrote the original',
  })
  creatorName?: string | null;
}
