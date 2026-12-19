import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ArticleService } from 'src/article/article.service';
import { SnippetService } from 'src/snippet/snippet.service';
import {
  CommentService,
  MAX_PAGE_SIZE,
  REPLY_PREVIEW,
} from './comment.service';
import { CommentOrder, CommentTarget } from './comment-target';

const AUTHOR = 7;
const OWNER = 1;
const STRANGER = 9;

/** First-call argument of a mocked Prisma method */
type PrismaArgs = {
  where: unknown;
  orderBy: unknown;
  take: number;
  skip: number;
  include: { replies: { take?: number } };
  data: Record<string, unknown>;
};
const argsOf = (mock: jest.Mock): PrismaArgs =>
  (mock.mock.calls[0] as [PrismaArgs])[0];

const row = (over: Record<string, unknown> = {}) => ({
  id: 10,
  body: 'Nice **post**',
  createdAt: new Date('2026-12-18T10:00:00Z'),
  updatedAt: new Date('2026-12-18T10:00:00Z'),
  editedAt: null,
  deletedAt: null,
  authorId: AUTHOR,
  author: { id: AUTHOR, name: 'Ada' },
  articleId: 3,
  snippetId: null,
  parentId: null,
  replies: [],
  _count: { replies: 0 },
  ...over,
});

describe('CommentService', () => {
  let service: CommentService;
  let prisma: {
    comment: Record<string, jest.Mock>;
    article: Record<string, jest.Mock>;
    snippet: Record<string, jest.Mock>;
    user: Record<string, jest.Mock>;
    $transaction: jest.Mock;
  };
  let articleService: { invalidateArticlesCache: jest.Mock };
  let snippetService: { invalidateSnippetCache: jest.Mock };

  beforeEach(async () => {
    prisma = {
      comment: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        deleteMany: jest.fn(),
      },
      article: { findFirst: jest.fn().mockResolvedValue({ authorId: OWNER }) },
      snippet: { findFirst: jest.fn().mockResolvedValue({ creatorId: OWNER }) },
      user: { findUnique: jest.fn().mockResolvedValue({ role: 'USER' }) },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
    articleService = { invalidateArticlesCache: jest.fn() };
    snippetService = { invalidateSnippetCache: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommentService,
        { provide: PrismaService, useValue: prisma },
        { provide: ArticleService, useValue: articleService },
        { provide: SnippetService, useValue: snippetService },
      ],
    }).compile();
    service = module.get(CommentService);
  });

  describe('getComments', () => {
    it('lists top-level comments newest first with a reply preview', async () => {
      prisma.comment.findMany.mockResolvedValue([
        row({
          _count: { replies: 5 },
          replies: [row({ id: 11, parentId: 10, authorId: STRANGER })],
        }),
      ]);
      prisma.comment.count.mockResolvedValue(1);

      const res = await service.getComments(CommentTarget.ARTICLE, 3, AUTHOR);

      const args = argsOf(prisma.comment.findMany);
      expect(args.where).toEqual({ articleId: 3, parentId: null });
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
      expect(args.include.replies.take).toBe(REPLY_PREVIEW);
      expect(res.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
      expect(res.data[0]).toMatchObject({
        id: 10,
        replyCount: 5,
        canEdit: true,
        canDelete: true,
      });
      // Someone else's reply: no edit, no delete for a plain reader
      expect(res.data[0].replies[0]).toMatchObject({
        id: 11,
        canEdit: false,
        canDelete: false,
      });
    });

    it('orders oldest first and caps the page size', async () => {
      const res = await service.getComments(
        CommentTarget.SNIPPET,
        4,
        AUTHOR,
        CommentOrder.OLDEST,
        2,
        500,
      );
      const args = argsOf(prisma.comment.findMany);
      expect(args.where).toEqual({ snippetId: 4, parentId: null });
      expect(args.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
      expect(args.take).toBe(MAX_PAGE_SIZE);
      expect(args.skip).toBe(MAX_PAGE_SIZE);
      expect(res.meta.limit).toBe(MAX_PAGE_SIZE);
    });

    it('404s when the caller cannot open the item', async () => {
      prisma.article.findFirst.mockResolvedValue(null);
      await expect(
        service.getComments(CommentTarget.ARTICLE, 3, STRANGER),
      ).rejects.toThrow(NotFoundException);
    });

    it('lets the item owner delete anyone’s comment', async () => {
      prisma.comment.findMany.mockResolvedValue([row()]);
      const res = await service.getComments(CommentTarget.ARTICLE, 3, OWNER);
      expect(res.data[0]).toMatchObject({ canEdit: false, canDelete: true });
    });

    it('hides the body and author of a blanked comment', async () => {
      prisma.comment.findMany.mockResolvedValue([
        row({ body: '', deletedAt: new Date(), _count: { replies: 1 } }),
      ]);
      const res = await service.getComments(CommentTarget.ARTICLE, 3, AUTHOR);
      expect(res.data[0]).toMatchObject({
        deleted: true,
        body: '',
        author: null,
        canEdit: false,
        canDelete: false,
      });
    });
  });

  describe('createComment', () => {
    it('creates a top-level comment and refreshes article lists', async () => {
      prisma.comment.create.mockResolvedValue(row());
      await service.createComment(
        { targetType: CommentTarget.ARTICLE, targetId: 3, body: 'Hi' },
        AUTHOR,
      );
      expect(argsOf(prisma.comment.create).data).toEqual({
        body: 'Hi',
        authorId: AUTHOR,
        parentId: null,
        articleId: 3,
      });
      expect(articleService.invalidateArticlesCache).toHaveBeenCalled();
      expect(snippetService.invalidateSnippetCache).not.toHaveBeenCalled();
    });

    it('attaches a reply to a reply to the top-level comment', async () => {
      prisma.comment.findUnique.mockResolvedValue(
        row({ id: 11, parentId: 10 }),
      );
      prisma.comment.create.mockResolvedValue(row({ id: 12, parentId: 10 }));
      await service.createComment(
        {
          targetType: CommentTarget.ARTICLE,
          targetId: 3,
          body: 'Agreed',
          parentId: 11,
        },
        AUTHOR,
      );
      expect(argsOf(prisma.comment.create).data.parentId).toBe(10);
    });

    it('rejects a parent on a different item', async () => {
      prisma.comment.findUnique.mockResolvedValue(row({ articleId: 99 }));
      await expect(
        service.createComment(
          {
            targetType: CommentTarget.ARTICLE,
            targetId: 3,
            body: 'x',
            parentId: 10,
          },
          AUTHOR,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses comments on items the caller cannot open', async () => {
      prisma.snippet.findFirst.mockResolvedValue(null);
      await expect(
        service.createComment(
          { targetType: CommentTarget.SNIPPET, targetId: 4, body: 'x' },
          STRANGER,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.comment.create).not.toHaveBeenCalled();
    });
  });

  describe('updateComment', () => {
    it('lets the author edit and stamps editedAt', async () => {
      prisma.comment.findUnique.mockResolvedValue(row());
      prisma.comment.update.mockResolvedValue(row({ editedAt: new Date() }));
      await service.updateComment(10, { body: 'Fixed' }, AUTHOR);
      const data = argsOf(prisma.comment.update).data;
      expect(data.body).toBe('Fixed');
      expect(data.editedAt).toBeInstanceOf(Date);
    });

    it('forbids editing someone else’s comment, even as owner', async () => {
      prisma.comment.findUnique.mockResolvedValue(row());
      await expect(
        service.updateComment(10, { body: 'x' }, OWNER),
      ).rejects.toThrow(ForbiddenException);
    });

    it('404s for a deleted comment', async () => {
      prisma.comment.findUnique.mockResolvedValue(
        row({ deletedAt: new Date() }),
      );
      await expect(
        service.updateComment(10, { body: 'x' }, AUTHOR),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deleteComment', () => {
    it('removes a comment without replies', async () => {
      prisma.comment.findUnique.mockResolvedValue(row());
      prisma.comment.count.mockResolvedValue(0);
      await service.deleteComment(10, AUTHOR);
      expect(prisma.comment.delete).toHaveBeenCalledWith({ where: { id: 10 } });
      expect(articleService.invalidateArticlesCache).toHaveBeenCalled();
    });

    it('blanks a top-level comment that has replies', async () => {
      prisma.comment.findUnique.mockResolvedValue(row());
      prisma.comment.count.mockResolvedValue(2);
      await service.deleteComment(10, OWNER);
      expect(prisma.comment.delete).not.toHaveBeenCalled();
      const data = argsOf(prisma.comment.update).data;
      expect(data.body).toBe('');
      expect(data.deletedAt).toBeInstanceOf(Date);
    });

    it('removes a blanked parent once its last reply goes', async () => {
      prisma.comment.findUnique.mockResolvedValue(
        row({ id: 11, parentId: 10, snippetId: 4, articleId: null }),
      );
      await service.deleteComment(11, AUTHOR);
      expect(prisma.comment.delete).toHaveBeenCalledWith({ where: { id: 11 } });
      expect(prisma.comment.deleteMany).toHaveBeenCalledWith({
        where: { id: 10, deletedAt: { not: null }, replies: { none: {} } },
      });
      expect(snippetService.invalidateSnippetCache).toHaveBeenCalled();
    });

    it('lets an admin delete any comment', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
      prisma.comment.findUnique.mockResolvedValue(row());
      await service.deleteComment(10, STRANGER);
      expect(prisma.comment.delete).toHaveBeenCalled();
    });

    it('forbids other readers', async () => {
      prisma.comment.findUnique.mockResolvedValue(row());
      await expect(service.deleteComment(10, STRANGER)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.comment.delete).not.toHaveBeenCalled();
    });
  });

  it('pages a thread’s replies oldest first', async () => {
    prisma.comment.findUnique.mockResolvedValue(row());
    prisma.comment.findMany.mockResolvedValue([row({ id: 11, parentId: 10 })]);
    prisma.comment.count.mockResolvedValue(1);
    const res = await service.getReplies(10, AUTHOR, 1, 20);
    const args = argsOf(prisma.comment.findMany);
    expect(args.where).toEqual({ parentId: 10 });
    expect(args.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
    expect(res.data[0]).toMatchObject({ id: 11, parentId: 10 });
  });

  it('still lists the replies of a blanked comment', async () => {
    prisma.comment.findUnique.mockResolvedValue(
      row({ body: '', deletedAt: new Date() }),
    );
    prisma.comment.findMany.mockResolvedValue([row({ id: 11, parentId: 10 })]);
    prisma.comment.count.mockResolvedValue(1);
    const res = await service.getReplies(10, AUTHOR);
    expect(res.data).toHaveLength(1);
  });
});
