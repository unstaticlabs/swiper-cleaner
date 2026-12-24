import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// The app is bundled, so its imports have no extension.
registerHooks({
  resolve: (name, context, next) =>
    next(name.startsWith('./') && !/\.\w+$/.test(name) ? `${name}.ts` : name, context),
});
const { Feed } = await import('./feed.ts');
const { joinMessages, NetworkError, rateLimited, unreachable } = await import('./network.ts');

const HOUR = 60 * 60 * 1000;

/** `hours` is how long ago. */
const post = (network, hours, text, changes = {}) => ({
  network,
  key: `${network}${hours}`,
  ref: { id: `${network}${hours}` },
  postedAt: 1e12 - hours * HOUR,
  text,
  images: [],
  isRepost: false,
  ...changes,
});

/** A network that gives its posts a few at a time. */
const networkOf = (id, posts, pageSize = 2) => {
  const network = { id, requests: 0, error: null };
  let at = 0;
  network.loadPosts = async ({ restart }) => {
    network.requests++;
    if (network.error) throw network.error;
    if (restart) at = 0;
    at += pageSize;
    return { posts: posts.slice(at - pageSize, at), hasMore: at < posts.length };
  };
  return network;
};

const options = { retry: false, includeReposts: true, isReviewed: () => false };
const keys = cards => cards.map(({ copies }) => copies.map(({ key }) => key).join('+'));

const readAll = async feed => {
  const cards = [];
  for (;;) {
    const loaded = await feed.load(options);
    cards.push(...keys(loaded.cards));
    if (!loaded.hasMore) return cards;
  }
};
const cardsOf = (x, bluesky) =>
  readAll(new Feed([networkOf('x', x), networkOf('bluesky', bluesky)]));

test('mixes both networks from the newest to the oldest', async () => {
  const x = [1, 30, 90, 200, 201].map(hours => post('x', hours, `X ${hours}`));
  const bluesky = [2, 3, 4, 5, 100].map(hours => post('bluesky', hours, `B ${hours}`));
  assert.deepEqual(
    await cardsOf(x, bluesky),
    'x1 bluesky2 bluesky3 bluesky4 bluesky5 x30 x90 bluesky100 x200 x201'.split(' '),
  );
});

test('puts a post and its copy on one card, X first', async () => {
  const x = [post('x', 10, 'Good  morning'), post('x', 50, 'Hello')];
  const bluesky = [post('bluesky', 2, 'Good morning\n'), post('bluesky', 49.5, 'Hello')];
  assert.deepEqual(await cardsOf(x, bluesky), ['x10+bluesky2', 'x50+bluesky49.5']);
});

test('finds a copy whose names and links changed, when it came soon after', async () => {
  const text = 'New film with @bob_x, see example.com/abc…';
  const copied = 'New film with @bob.example.com, see https://t.co/abc';
  assert.deepEqual(await cardsOf([post('x', 10, text)], [post('bluesky', 9.5, copied)]), [
    'x10+bluesky9.5',
  ]);
  assert.deepEqual(await cardsOf([post('x', 10, text)], [post('bluesky', 5, copied)]), [
    'bluesky5',
    'x10',
  ]);
});

test('keeps posts apart when it can not tell which is the copy', async () => {
  const morning = hours => post('x', hours, 'Good morning');
  assert.deepEqual(
    await cardsOf([morning(1), morning(11)], [post('bluesky', 10.5, 'Good morning')]),
    ['x1', 'bluesky10.5', 'x11'],
  );
  // Even when the other candidate comes in a later page.
  const others = [2, 3, 4, 5].map(hours => post('x', hours, `Other ${hours}`));
  assert.deepEqual(
    await cardsOf([morning(1), ...others, morning(13)], [post('bluesky', 0.5, 'Good morning')]),
    ['x1+bluesky0.5', 'x2', 'x3', 'x4', 'x5', 'x13'],
  );
  assert.deepEqual(
    await cardsOf([morning(1), ...others, morning(12)], [post('bluesky', 0.5, 'Good morning')]),
    ['bluesky0.5', 'x1', 'x2', 'x3', 'x4', 'x5', 'x12'],
  );
});

test('keeps apart posts that only look alike', async () => {
  const apart = async (a, b) => assert.equal((await cardsOf([a], [b])).length, 2);
  await apart(post('x', 1, ''), post('bluesky', 1.1, ''));
  await apart(post('x', 1, '@bob'), post('bluesky', 1.1, '@alice.test'));
  await apart(post('x', 1, 'Hi', { images: ['a'] }), post('bluesky', 1.1, 'Hi'));
  await apart(post('x', 1, 'Hi', { isRepost: true }), post('bluesky', 1.1, 'Hi'));
  await apart(post('x', 1, 'Hi'), post('bluesky', 14, 'Hi'));
});

test('goes on with one network when the other has a problem, and asks it again on demand', async () => {
  const x = networkOf('x', [post('x', 1, 'X 1'), post('x', 60, 'X 60')]);
  const bluesky = networkOf(
    'bluesky',
    [2, 40, 80].map(h => post('bluesky', h, `B ${h}`)),
    1,
  );
  x.error = new NetworkError('blocked', 'No credits left.');
  const feed = new Feed([x, bluesky]);

  const first = await feed.load(options);
  assert.deepEqual(keys(first.cards), ['bluesky2']);
  assert.equal(first.problems.x.message, 'No credits left.');
  await feed.load(options);
  assert.equal(x.requests, 1);

  x.error = null;
  const cards = [];
  let loaded = await feed.load({ ...options, retry: true });
  assert.deepEqual(loaded.problems, {});
  cards.push(...keys(loaded.cards));
  while (loaded.hasMore) {
    loaded = await feed.load(options);
    cards.push(...keys(loaded.cards));
  }
  assert.deepEqual(
    cards.filter(key => key.startsWith('x')),
    ['x1', 'x60'],
  );
});

test('loads no further than needed', async () => {
  const x = networkOf(
    'x',
    Array.from({ length: 50 }, (_, i) => post('x', i * 20, `X ${i}`)),
    5,
  );
  const bluesky = networkOf('bluesky', [post('bluesky', 5, 'B')], 5);
  await new Feed([x, bluesky]).load(options);
  assert.equal(x.requests, 1);
});

test('shows every post once, in order, whatever the pages and the copies', async () => {
  let seed = 7;
  const random = max => (seed = (seed * 48271) % 2147483647) % max;
  for (let round = 0; round < 300; round++) {
    const make = network => {
      let hours = 0;
      return Array.from({ length: random(40) }, () => {
        hours += 0.1 + random(200) / 10;
        return post(network, hours, `Text ${random(8)}`);
      });
    };
    const [x, bluesky] = [make('x'), make('bluesky')];
    const feed = new Feed([
      networkOf('x', x, 1 + random(9)),
      networkOf('bluesky', bluesky, 1 + random(9)),
    ]);
    const cards = [];
    for (let loaded = { hasMore: true }; loaded.hasMore; ) {
      loaded = await feed.load(options);
      cards.push(...loaded.cards);
    }
    const shown = cards.flatMap(({ copies }) => copies);
    assert.equal(shown.length, x.length + bluesky.length);
    assert.equal(new Set(shown).size, shown.length);
    const times = cards.map(({ copies }) => Math.max(...copies.map(({ postedAt }) => postedAt)));
    assert.deepEqual(
      times,
      times.toSorted((a, b) => b - a),
    );

    // A card on both networks: same words, close in time, and nothing else it could be.
    const isPossible = (a, b) =>
      a.text === b.text && Math.abs(a.postedAt - b.postedAt) <= 12 * HOUR;
    const pairs = cards.filter(({ copies }) => copies.length > 1);
    const expected = x.filter(a => {
      const [b, ...others] = bluesky.filter(other => isPossible(a, other));
      return b && !others.length && x.filter(other => isPossible(other, b)).length === 1;
    });
    assert.deepEqual(new Set(pairs.map(({ copies }) => copies[0])), new Set(expected));
  }
});

test('names together the networks that can not be reached', () => {
  const networks = [{ name: 'X' }, { name: 'Bluesky' }];
  const [x, bluesky] = networks.map(({ name }) => unreachable(name));
  assert.match(
    joinMessages(networks, [bluesky, x, x]),
    /^X and Bluesky can't be reached\. [^\n]+$/,
  );
  assert.equal(joinMessages(networks, [bluesky]), bluesky.message);
  const limited = rateLimited('X', 0);
  assert.equal(
    joinMessages(networks, [limited, bluesky]),
    `${bluesky.message}\n${limited.message}`,
  );
});
