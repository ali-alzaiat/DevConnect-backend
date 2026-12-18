import { Article } from '@prisma/client';
import ArticleResponseDto from './dto/article-response.dto';
import ArticleListItemDto from './dto/article-list-item.dto';
import { makeExcerpt, readingMinutes } from 'src/common/utils/excerpt';

export type ArticleWithAuthor = Article & {
  author: { name: string; id: number } | null;
};

export function mapArticleToDTO(
  article: ArticleWithAuthor,
): ArticleResponseDto {
  return {
    id: article.id,
    title: article.title,
    description: article.description ?? undefined,
    content: article.content,
    author: article.author
      ? { name: article.author.name, id: article.author.id }
      : { name: 'Unknown', id: 0 },
    createdAt: article.createdAt,
    updatedAt: article.updatedAt,
  };
}

export type ArticleForList = Pick<
  Article,
  'id' | 'title' | 'description' | 'content' | 'createdAt' | 'updatedAt'
> & { author: { name: string; id: number } | null };

/** Maps an article to the lighter shape used by lists and cards. */
export function mapArticleToListItem(
  article: ArticleForList,
): ArticleListItemDto {
  return {
    id: article.id,
    title: article.title,
    description: article.description ?? undefined,
    excerpt: makeExcerpt(article.content),
    readingMinutes: readingMinutes(article.content),
    author: article.author
      ? { name: article.author.name, id: article.author.id }
      : { name: 'Unknown', id: 0 },
    createdAt: article.createdAt,
    updatedAt: article.updatedAt,
  };
}
