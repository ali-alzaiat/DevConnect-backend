import { Comment } from '@prisma/client';
import {
  CommentReplyDto,
  CommentResponseDto,
} from './dto/comment-response.dto';

export type CommentWithAuthor = Comment & {
  author: { id: number; name: string } | null;
};

export type CommentWithReplies = CommentWithAuthor & {
  replies: CommentWithAuthor[];
  _count: { replies: number };
};

/** Who is asking, and whether they own the article or snippet */
export type CommentViewer = {
  userId: number;
  isAdmin: boolean;
  ownsTarget: boolean;
};

export function mapReplyToDTO(
  comment: CommentWithAuthor,
  viewer: CommentViewer,
): CommentReplyDto {
  const deleted = comment.deletedAt !== null;
  const isAuthor = comment.authorId === viewer.userId;
  return {
    id: comment.id,
    body: deleted ? '' : comment.body,
    author: deleted ? null : comment.author,
    parentId: comment.parentId,
    createdAt: comment.createdAt,
    editedAt: comment.editedAt,
    deleted,
    canEdit: !deleted && isAuthor,
    canDelete: !deleted && (isAuthor || viewer.ownsTarget || viewer.isAdmin),
  };
}

export function mapCommentToDTO(
  comment: CommentWithReplies,
  viewer: CommentViewer,
): CommentResponseDto {
  return {
    ...mapReplyToDTO(comment, viewer),
    replyCount: comment._count.replies,
    replies: comment.replies.map((reply) => mapReplyToDTO(reply, viewer)),
  };
}
