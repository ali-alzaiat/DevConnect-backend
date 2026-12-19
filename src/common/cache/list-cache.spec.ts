import { Cache } from 'cache-manager';
import { ListScope } from 'src/common/visibility/visibility';
import { ListCache, ListRequest } from './list-cache';

/** A Map-backed stand-in for cache-manager with one shared store */
function fakeCache() {
  const data = new Map<string, unknown>();
  const store = {
    get: jest.fn((key: string) => Promise.resolve(data.get(key))),
    set: jest.fn((key: string, value: unknown) => {
      data.set(key, value);
      return Promise.resolve(true);
    }),
  };
  return { cache: { ...store, stores: [store] } as unknown as Cache, store };
}

const page = (over: Partial<ListRequest> = {}): ListRequest => ({
  userId: 1,
  scope: ListScope.ALL,
  isAdmin: false,
  params: 'page=1',
  ...over,
});

describe('ListCache', () => {
  let lists: ListCache;

  beforeEach(() => {
    lists = new ListCache(fakeCache().cache, 'article');
  });

  it('gives the same key until something relevant is written', async () => {
    expect(await lists.keyFor(page())).toBe(await lists.keyFor(page()));
  });

  it('keeps pages, scopes and people apart', async () => {
    const base = await lists.keyFor(page());
    expect(await lists.keyFor(page({ params: 'page=2' }))).not.toBe(base);
    expect(await lists.keyFor(page({ scope: ListScope.MINE }))).not.toBe(base);
    expect(await lists.keyFor(page({ userId: 2 }))).not.toBe(base);
  });

  it("a private write refreshes only its owner's and sharees' lists", async () => {
    const owner = await lists.keyFor(page({ userId: 1 }));
    const sharee = await lists.keyFor(
      page({ userId: 2, scope: ListScope.MINE }),
    );
    const other = await lists.keyFor(page({ userId: 3 }));
    const otherMine = await lists.keyFor(
      page({ userId: 3, scope: ListScope.MINE }),
    );

    await lists.invalidate({ userIds: [1, 2], public: false });

    expect(await lists.keyFor(page({ userId: 1 }))).not.toBe(owner);
    expect(
      await lists.keyFor(page({ userId: 2, scope: ListScope.MINE })),
    ).not.toBe(sharee);
    expect(await lists.keyFor(page({ userId: 3 }))).toBe(other);
    expect(await lists.keyFor(page({ userId: 3, scope: ListScope.MINE }))).toBe(
      otherMine,
    );
  });

  it('a public write refreshes everyone\'s "all" lists but not their "mine"', async () => {
    const otherAll = await lists.keyFor(page({ userId: 3 }));
    const otherMine = await lists.keyFor(
      page({ userId: 3, scope: ListScope.MINE }),
    );

    await lists.invalidate({ userIds: [1], public: true });

    expect(await lists.keyFor(page({ userId: 3 }))).not.toBe(otherAll);
    expect(await lists.keyFor(page({ userId: 3, scope: ListScope.MINE }))).toBe(
      otherMine,
    );
  });

  it('any write refreshes admin "all" lists', async () => {
    const admin = await lists.keyFor(page({ userId: 9, isAdmin: true }));
    await lists.invalidate({ userIds: [1], public: false });
    expect(await lists.keyFor(page({ userId: 9, isAdmin: true }))).not.toBe(
      admin,
    );
  });

  it('starts a fresh stamp when one is missing, so old entries are not reused', async () => {
    const { cache, store } = fakeCache();
    const own = new ListCache(cache, 'article');
    const first = await own.keyFor(page());
    store.get.mockResolvedValue(undefined); // stamps evicted
    expect(await own.keyFor(page())).not.toBe(first);
  });

  it('reads and writes stamps in the shared (last) store only', async () => {
    const memory = { get: jest.fn(), set: jest.fn() };
    const shared = { get: jest.fn(), set: jest.fn() };
    const cache = { ...memory, stores: [memory, shared] } as unknown as Cache;
    const own = new ListCache(cache, 'snippet');
    await own.keyFor(page());
    await own.invalidate({ userIds: [1], public: true });
    expect(memory.get).not.toHaveBeenCalled();
    expect(memory.set).not.toHaveBeenCalled();
    expect(shared.set).toHaveBeenCalled();
  });
});
