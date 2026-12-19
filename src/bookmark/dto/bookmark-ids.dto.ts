import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsNumber } from 'class-validator';

/** Everything the caller has saved, so cards can show a filled bookmark */
export default class BookmarkIdsDto {
  @IsArray()
  @IsNumber({}, { each: true })
  @ApiProperty({ type: Number, isArray: true })
  articleIds: number[];

  @IsArray()
  @IsNumber({}, { each: true })
  @ApiProperty({ type: Number, isArray: true })
  snippetIds: number[];
}
