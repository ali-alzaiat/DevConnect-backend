import { Snippet, Tag, User } from '@prisma/client';
import SnippetResponseDTO from './dto/snippet-response.dto';

export type SnippetWithRelations = Snippet & {
  tags: Tag[];
  creator: Pick<User, 'id' | 'name'> | null;
  _count?: { forks: number };
};

/** Prisma include that adds the fork count to a snippet query */
export const SNIPPET_FORK_COUNT = {
  _count: { select: { forks: true } },
} as const;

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
    forkCount: snippet._count?.forks ?? 0,
    createdAt: snippet.createdAt,
    updatedAt: snippet.updatedAt,
  };
}
