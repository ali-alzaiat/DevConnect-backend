import { ApiProperty } from '@nestjs/swagger';

/** One part of a series, as shown in series navigation */
export class SeriesPartDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;
}

/** A series in the author's own list (used by the article editor) */
export class SeriesSummaryDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ required: false })
  description?: string;

  @ApiProperty({ description: 'Number of articles in the series' })
  articleCount: number;

  @ApiProperty()
  updatedAt: Date;
}

/** A series with the parts the current user is allowed to read, in order */
export class SeriesResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ required: false })
  description?: string;

  @ApiProperty()
  authorId: number;

  @ApiProperty({
    type: [SeriesPartDto],
    description: 'Parts the current user can read, in reading order',
  })
  articles: SeriesPartDto[];
}

/** Series navigation attached to a single article */
export class ArticleSeriesNavDto extends SeriesResponseDto {
  @ApiProperty({
    description:
      'Place of this article in the series, counting from 1 among the parts the user can read',
  })
  position: number;
}
