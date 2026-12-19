import { Article, Bookmark, Snippet, Tag } from '@prisma/client';
import BookmarkResponseDto from './dto/bookmark-response.dto';
import { BookmarkType } from './bookmark-type';

type Person = { id: number; name: string } | null;

export type BookmarkWithItem = Bookmark & {
  article:
    | (Pick<
        Article,
        'id' | 'title' | 'description' | 'visibility' | 'createdAt'
      > & { author: Person })
    | null;
  snippet:
    | (Pick<
        Snippet,
        'id' | 'name' | 'description' | 'visibility' | 'createdAt'
      > & { creator: Person; tags: Pick<Tag, 'name'>[] })
    | null;
};

/** Prisma `select` for the item fields a reading list row shows */
export const BOOKMARK_ITEM_INCLUDE = {
  article: {
    select: {
      id: true,
      title: true,
      description: true,
      visibility: true,
      createdAt: true,
      author: { select: { id: true, name: true } },
    },
  },
  snippet: {
    select: {
      id: true,
      name: true,
      description: true,
      visibility: true,
      createdAt: true,
      creator: { select: { id: true, name: true } },
      tags: { select: { name: true } },
    },
  },
} as const;

const toAuthor = (person: Person) =>
  person ? { id: person.id, name: person.name } : { id: 0, name: 'Unknown' };

export function mapBookmarkToDTO(
  bookmark: BookmarkWithItem,
): BookmarkResponseDto {
  const { article, snippet } = bookmark;
  return {
    id: bookmark.id,
    type: article ? BookmarkType.ARTICLE : BookmarkType.SNIPPET,
    createdAt: bookmark.createdAt,
    article: article
      ? {
          id: article.id,
          title: article.title,
          description: article.description ?? undefined,
          author: toAuthor(article.author),
          visibility: article.visibility,
          createdAt: article.createdAt,
        }
      : undefined,
    snippet: snippet
      ? {
          id: snippet.id,
          name: snippet.name,
          description: snippet.description ?? undefined,
          tags: snippet.tags.map((tag) => tag.name),
          author: toAuthor(snippet.creator),
          visibility: snippet.visibility,
          createdAt: snippet.createdAt,
        }
      : undefined,
  };
}
