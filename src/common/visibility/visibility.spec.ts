import { Visibility } from '@prisma/client';
import { ListScope, detailAccessFilter, listAccessFilter } from './visibility';

describe('visibility filters', () => {
  const own = [{ authorId: 7 }, { permissions: { some: { userId: 7 } } }];

  describe('listAccessFilter', () => {
    it('adds everyone’s public items to the default scope', () => {
      expect(listAccessFilter(own, ListScope.ALL, false)).toEqual({
        OR: [...own, { visibility: Visibility.PUBLIC }],
      });
    });

    it('never lists unlisted items from other people', () => {
      const filter = JSON.stringify(
        listAccessFilter(own, ListScope.ALL, false),
      );
      expect(filter).not.toContain(Visibility.UNLISTED);
    });

    it('keeps only own and shared items for the "mine" scope', () => {
      expect(listAccessFilter(own, ListScope.MINE, false)).toEqual({
        OR: own,
      });
    });

    it('lets admins list everything, but "mine" still means their own', () => {
      expect(listAccessFilter(own, ListScope.ALL, true)).toEqual({});
      expect(listAccessFilter(own, ListScope.MINE, true)).toEqual({ OR: own });
    });
  });

  describe('detailAccessFilter', () => {
    it('opens public and unlisted items for anyone with the link', () => {
      expect(detailAccessFilter(own, false)).toEqual({
        OR: [
          ...own,
          { visibility: { in: [Visibility.PUBLIC, Visibility.UNLISTED] } },
        ],
      });
    });

    it('lets admins open anything', () => {
      expect(detailAccessFilter(own, true)).toEqual({});
    });
  });
});
