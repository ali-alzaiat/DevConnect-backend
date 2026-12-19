import { Snippet, SnippetRevision, Tag, User } from '@prisma/client';
import SnippetResponseDTO from './dto/snippet-response.dto';
import SnippetRevisionDTO from './dto/snippet-revision.dto';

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
    language: snippet.language ?? null,
    tags: snippet.tags.map((tag) => tag.name),
    createdAt: snippet.createdAt,
    updatedAt: snippet.updatedAt,
  };
}

export type SnippetRevisionWithAuthor = SnippetRevision & {
  author: Pick<User, 'id' | 'name'> | null;
};

export function mapRevisionToDTO(
  revision: SnippetRevisionWithAuthor,
): SnippetRevisionDTO {
  return {
    id: revision.id,
    number: revision.number,
    name: revision.name,
    description: revision.description,
    code: revision.code,
    language: revision.language,
    restoredFrom: revision.restoredFrom,
    author: revision.author,
    createdAt: revision.createdAt,
  };
}

type SnippetContent = Pick<
  Snippet,
  'name' | 'description' | 'code' | 'language'
>;

/** True when two saves differ in what a version records (tags are not versioned) */
export function contentChanged(a: SnippetContent, b: SnippetContent): boolean {
  return (
    a.name !== b.name ||
    (a.description ?? null) !== (b.description ?? null) ||
    a.code !== b.code ||
    (a.language ?? null) !== (b.language ?? null)
  );
}
