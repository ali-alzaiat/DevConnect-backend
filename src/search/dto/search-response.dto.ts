import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SearchArticleHitDto {
  @ApiProperty() id: number;
  @ApiProperty() title: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  description: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  authorName: string | null;
}

export class SearchSnippetHitDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  description: string | null;
  @ApiProperty({ type: [String] }) tags: string[];
}

export class SearchProjectHitDto {
  @ApiProperty() id: number;
  @ApiProperty() title: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  description: string | null;
}

export class SearchPersonHitDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
}

export class SearchArticleResultsDto {
  @ApiProperty({ type: [SearchArticleHitDto] }) items: SearchArticleHitDto[];
  @ApiProperty({ description: 'All matches, not just the ones returned' })
  total: number;
}

export class SearchSnippetResultsDto {
  @ApiProperty({ type: [SearchSnippetHitDto] }) items: SearchSnippetHitDto[];
  @ApiProperty({ description: 'All matches, not just the ones returned' })
  total: number;
}

export class SearchProjectResultsDto {
  @ApiProperty({ type: [SearchProjectHitDto] }) items: SearchProjectHitDto[];
  @ApiProperty({ description: 'All matches, not just the ones returned' })
  total: number;
}

export class SearchPeopleResultsDto {
  @ApiProperty({ type: [SearchPersonHitDto] }) items: SearchPersonHitDto[];
  @ApiProperty({ description: 'All matches, not just the ones returned' })
  total: number;
}

/** Best matches of each kind, best first, for a search box or command palette */
export class SearchResponseDto {
  @ApiProperty({ type: SearchArticleResultsDto })
  articles: SearchArticleResultsDto;
  @ApiProperty({ type: SearchSnippetResultsDto })
  snippets: SearchSnippetResultsDto;
  @ApiProperty({ type: SearchProjectResultsDto })
  projects: SearchProjectResultsDto;
  @ApiProperty({ type: SearchPeopleResultsDto })
  people: SearchPeopleResultsDto;
}
