import { Snippet, Tag, User } from '@prisma/client';
import SnippetResponseDTO from './dto/snippet-response.dto';
import SnippetListItemDto from './dto/snippet-list-item.dto';
import { makeCodePreview } from 'src/common/utils/excerpt';

export type SnippetWithRelations = Snippet & {
  tags: Tag[];
  creator: Pick<User, 'id' | 'name'> | null;
};

export function mapSnippetToDTO(
  snippet: SnippetWithRelations,
): SnippetResponseDTO {
  return {
    id: snippet.id,
    name: snippet.name,
    description: snippet.description ?? undefined,
    code: snippet.code,
    tags: snippet.tags.map((tag) => tag.name),
    createdAt: snippet.createdAt,
    updatedAt: snippet.updatedAt,
  };
}

export type SnippetForList = Pick<
  Snippet,
  'id' | 'name' | 'description' | 'code' | 'createdAt' | 'updatedAt'
> & { tags: Pick<Tag, 'name'>[] };

/** Maps a snippet to the lighter shape used by lists and cards. */
export function mapSnippetToListItem(
  snippet: SnippetForList,
): SnippetListItemDto {
  const { preview, language } = makeCodePreview(snippet.code);
  return {
    id: snippet.id,
    name: snippet.name,
    description: snippet.description ?? undefined,
    tags: snippet.tags.map((tag) => tag.name),
    codePreview: preview,
    language,
    lineCount: snippet.code ? snippet.code.split('\n').length : 0,
    createdAt: snippet.createdAt,
    updatedAt: snippet.updatedAt,
  };
}
