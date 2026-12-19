import { Test, TestingModule } from '@nestjs/testing';
import { BookmarkController } from './bookmark.controller';
import { BookmarkService } from './bookmark.service';
import { BookmarkType } from './bookmark-type';
import { UserEntity } from 'src/user/entities/user.entity';

describe('BookmarkController', () => {
  let controller: BookmarkController;
  const user = { userId: 1, email: 'a@b.c' } as UserEntity;
  const mockService = {
    listBookmarks: jest.fn(),
    getBookmarkIds: jest.fn(),
    bookmarkArticle: jest.fn(),
    removeArticleBookmark: jest.fn(),
    bookmarkSnippet: jest.fn(),
    removeSnippetBookmark: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BookmarkController],
      providers: [{ provide: BookmarkService, useValue: mockService }],
    }).compile();
    controller = module.get(BookmarkController);
  });

  afterEach(() => jest.clearAllMocks());

  it('clamps the page size to 50', async () => {
    await controller.listBookmarks(user, 0, 500, BookmarkType.ARTICLE);
    expect(mockService.listBookmarks).toHaveBeenCalledWith(
      1,
      1,
      50,
      BookmarkType.ARTICLE,
    );
  });

  it('passes the caller to save and remove', async () => {
    await controller.bookmarkArticle(3, user);
    await controller.removeArticleBookmark(3, user);
    await controller.bookmarkSnippet(4, user);
    await controller.removeSnippetBookmark(4, user);
    expect(mockService.bookmarkArticle).toHaveBeenCalledWith(3, 1);
    expect(mockService.removeArticleBookmark).toHaveBeenCalledWith(3, 1);
    expect(mockService.bookmarkSnippet).toHaveBeenCalledWith(4, 1);
    expect(mockService.removeSnippetBookmark).toHaveBeenCalledWith(4, 1);
  });
});
