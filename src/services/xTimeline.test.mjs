import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeSeen, nextRange } from './xTimeline.ts';

const post = id => ({ id: String(id), key: `x:${id}` });

/** An account on X that counts what it returns, as X charges for it. */
const account = (...ids) => {
  const x = {
    ids,
    read: 0,
    page({ since, until }, size) {
      const found = x.ids
        .filter(id => (!since || id > Number(since)) && (!until || id < Number(until)))
        .sort((a, b) => b - a);
      const page = found.slice(0, size).map(post);
      x.read += page.length;
      return { page, hasMore: found.length > size };
    },
  };
  return x;
};

/** Reviews `count` posts from the newest, and returns them in the order shown. */
const review = (x, seen, reviewed, { count = Infinity, size = 3 } = {}) => {
  const isReviewed = key => reviewed.has(key);
  const shown = [];
  let position;
  for (let i = 0; i < 1000 && shown.length < count; i++) {
    const range = nextRange(seen, isReviewed, position);
    if (!range) return { seen, shown };
    const { page, hasMore } = x.page(range, size);
    seen = mergeSeen(seen, range, page, hasMore);
    position = page.at(-1)?.id ?? range.until ?? range.since;
    if (position === undefined) return { seen, shown };
    shown.push(...page.filter(({ key }) => !isReviewed(key)).map(({ id }) => Number(id)));
  }
  for (const id of shown.slice(0, count)) reviewed.add(`x:${id}`);
  return { seen, shown };
};

const reviewAll = (x, seen, reviewed, options) => {
  const result = review(x, seen, reviewed, options);
  for (const id of result.shown) reviewed.add(`x:${id}`);
  return result;
};

test('shows every post once, from the newest to the oldest', () => {
  const { shown } = reviewAll(account(1, 2, 3, 4, 5, 6, 7), [], new Set());
  assert.deepEqual(shown, [7, 6, 5, 4, 3, 2, 1]);
});

test('reads nothing again once everything is reviewed', () => {
  const x = account(1, 2, 3, 4, 5, 6, 7);
  const reviewed = new Set();
  const { seen } = reviewAll(x, [], reviewed);
  x.read = 0;
  assert.deepEqual(reviewAll(x, seen, reviewed).shown, []);
  assert.equal(x.read, 0);
});

test('reads only the new posts when the rest is reviewed', () => {
  const x = account(1, 2, 3, 4, 5, 6, 7);
  const reviewed = new Set();
  const { seen } = reviewAll(x, [], reviewed);
  x.ids.push(8, 9, 10, 11, 12);
  x.read = 0;
  assert.deepEqual(reviewAll(x, seen, reviewed).shown, [12, 11, 10, 9, 8]);
  assert.equal(x.read, 5);
});

test('continues where the last session stopped', () => {
  const x = account(1, 2, 3, 4, 5, 6, 7, 8, 9);
  const reviewed = new Set();
  const { seen } = review(x, [], reviewed, { count: 4 });
  assert.deepEqual([...reviewed], ['x:9', 'x:8', 'x:7', 'x:6']);
  x.read = 0;
  assert.deepEqual(reviewAll(x, seen, reviewed).shown, [5, 4, 3, 2, 1]);
  assert.equal(x.read, 5);
});

test('goes back to the gap left by a session that stopped among new posts', () => {
  const x = account(1, 2, 3);
  const reviewed = new Set();
  let { seen } = reviewAll(x, [], reviewed);
  x.ids.push(4, 5, 6, 7, 8, 9, 10);
  ({ seen } = review(x, seen, reviewed, { count: 3 }));
  x.ids.push(11);
  x.read = 0;
  assert.deepEqual(reviewAll(x, seen, reviewed).shown, [11, 7, 6, 5, 4]);
  assert.equal(x.read, 5);
});

test('shows a post again when its review interval is over', () => {
  const x = account(1, 2, 3, 4, 5, 6, 7);
  const reviewed = new Set();
  const { seen } = reviewAll(x, [], reviewed);
  reviewed.delete('x:4');
  x.read = 0;
  assert.deepEqual(reviewAll(x, seen, reviewed).shown, [4]);
  assert.equal(x.read, 3);
});

test('forgets the posts deleted somewhere else', () => {
  const x = account(1, 2, 3, 4, 5, 6, 7);
  const reviewed = new Set();
  let { seen } = reviewAll(x, [], reviewed);
  x.ids = [1, 2, 3, 6, 7];
  reviewed.delete('x:5');
  reviewed.delete('x:4');
  ({ seen } = reviewAll(x, seen, reviewed));
  x.read = 0;
  assert.deepEqual(reviewAll(x, seen, reviewed).shown, []);
  assert.equal(x.read, 0);
  assert.deepEqual(
    seen.map(({ id }) => id),
    ['7', '6', '3', '2', '1'],
  );
});

test('compares ids of different lengths', () => {
  const x = account(99, 100, 1000);
  assert.deepEqual(reviewAll(x, [], new Set(), { size: 1 }).shown, [1000, 100, 99]);
});

test('ends on an account without posts', () => {
  assert.deepEqual(reviewAll(account(), [], new Set()).shown, []);
});
