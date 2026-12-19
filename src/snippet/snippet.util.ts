import { Snippet, Tag, User } from '@prisma/client';
import SnippetResponseDTO from './dto/snippet-response.dto';
import { commentCountOf } from 'src/comment/comment-count';

export type SnippetWithRelations = Snippet & {
  tags: Tag[];
  creator: Pick<User, 'id' | 'name'> | null;
  _count?: { comments?: number };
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
    visibility: snippet.visibility,
    commentCount: commentCountOf(snippet),
    createdAt: snippet.createdAt,
    updatedAt: snippet.updatedAt,
  };
}
