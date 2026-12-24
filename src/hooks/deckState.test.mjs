import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addCards,
  clearCards,
  decide,
  earlierReposts,
  EMPTY_DECK,
  followRepost,
  missRepost,
  showLater,
  undo,
  unqueue,
} from './deckState.ts';

const post = (id, network = 'x') => ({ network, key: id, isRepost: false, ref: { id } });
const repost = (id, repostId, network = 'x') => ({
  network,
  key: repostId,
  isRepost: true,
  ref: { id, repostId },
});
const card = (...copies) => ({ id: copies.map(({ key }) => key).join(' '), copies });

const deckOf = (...posts) =>
  addCards(
    EMPTY_DECK,
    posts.map(one => (one.copies ? one : card(one))),
  );
const keys = cards => cards.map(({ copies }) => copies.map(({ key }) => key).join(' '));

test('queues a post to delete, and takes it out again', () => {
  const deck = decide(deckOf(post('a'), post('b')), 'delete');
  assert.deepEqual(keys(deck.toDelete), ['a']);
  assert.deepEqual(undo(deck), deckOf(post('a'), post('b')));
});

test('shows a snoozed post again after the others, and only once after undo', () => {
  const deck = decide(deckOf(post('a'), post('b')), 'snooze');
  assert.deepEqual(keys(deck.cards), ['a', 'b', 'a']);
  assert.deepEqual(keys(undo(deck).cards), ['a', 'b']);
});

test('deletes the new repost, not the earlier one, after repost, undo and delete', () => {
  const earlier = repost('a', 'repost1');
  let deck = decide(deckOf(earlier), 'repost');
  deck = followRepost(deck, earlier, { key: 'repost2', repostId: 'repost2' });
  deck = decide(undo(deck), 'delete');
  assert.deepEqual(deck.toDelete[0].copies, [repost('a', 'repost2')]);
});

test('no longer deletes the earlier repost of a post reposted since', () => {
  let deck = decide(deckOf(repost('a', 'repost1'), post('b'), post('a')), 'delete');
  deck = decide(decide(deck, 'delete'), 'repost');
  assert.deepEqual(keys(deck.toDelete), ['b']);
});

test('removes the card of the earlier repost when the original is reposted', () => {
  const original = post('a');
  let deck = decide(deckOf(original, post('b'), repost('a', 'repost1')), 'repost');
  deck = followRepost(deck, original, { key: 'repost2', repostId: 'repost2' });
  assert.deepEqual(keys(deck.cards), ['a', 'b']);
});

test('keeps cards and decisions together when a repost ends after other decisions', () => {
  const original = post('a');
  let deck = deckOf(original, repost('a', 'repost1'), post('b'), post('c'));
  deck = decide(decide(deck, 'repost'), 'keep');
  deck = followRepost(deck, original, { key: 'repost2', repostId: 'repost2' });
  assert.deepEqual(keys(deck.cards)[deck.decisions.length], 'b');
});

test('undoes nothing once the queue is being deleted', () => {
  const deck = { ...decide(deckOf(post('a')), 'delete'), undoLimit: 1 };
  assert.equal(undo(deck), deck);
});

test('starts again with the posts waiting to be deleted', () => {
  const deck = clearCards(decide(deckOf(post('a'), post('b')), 'delete'));
  assert.deepEqual(deck, { ...EMPTY_DECK, toDelete: [card(post('a'))] });
});

test('decides nothing without a card', () => {
  const deck = decide(deckOf(post('a')), 'keep');
  assert.equal(decide(deck, 'delete'), deck);
  assert.deepEqual(keys(showLater(deck, card(post('a'))).cards), ['a', 'a']);
});

test('keeps a post that was waiting to be deleted when that is the last decision', () => {
  const reposted = card(post('a'));
  // The review started again during a slow repost, and the post was queued before it failed.
  let deck = decide(deckOf(reposted, post('b')), 'delete');
  deck = missRepost(deck, reposted, reposted.copies, []);
  assert.deepEqual(keys(deck.cards), ['a', 'b']);
  assert.deepEqual(keys(deck.toDelete), ['a']);
  deck = decide(decide(showLater(deck, reposted), 'keep'), 'keep');
  assert.deepEqual(deck.toDelete, []);
});

// A post and its copy on the other network

const onBoth = card(post('a'), post('A', 'bluesky'));

test('deletes a post on both networks, and keeps in the queue what is left of it', () => {
  const deck = decide(deckOf(onBoth), 'delete');
  assert.deepEqual(keys(deck.toDelete), ['a A']);
  const half = unqueue(deck, ({ key }) => key === 'a');
  assert.deepEqual(keys(half.toDelete), ['A']);
  assert.deepEqual(unqueue(half, ({ key }) => key === 'A').toDelete, []);
});

test('follows a repost on its own network only', () => {
  const both = card(repost('a', 'r1'), repost('a', 'R1', 'bluesky'));
  const deck = followRepost(decide(deckOf(both), 'repost'), both.copies[1], {
    key: 'R2',
    repostId: 'R2',
  });
  assert.deepEqual(keys(deck.cards), ['r1 R2']);
});

test('brings a card back only for the network where the repost failed', () => {
  const deck = decide(deckOf(onBoth, post('b')), 'repost');
  const back = missRepost(deck, onBoth, [onBoth.copies[1]], []);
  assert.deepEqual(keys(back.cards), ['a A', 'b', 'A']);
  assert.deepEqual(keys(undo(back).cards), ['a A', 'b']);
});

test('still deletes the earlier reposts where the new repost failed', () => {
  const earlier = card(repost('a', 'r1'), repost('A', 'R1', 'bluesky'));
  const before = decide(deckOf(earlier, onBoth), 'delete');
  const deck = decide(before, 'repost');
  assert.deepEqual(deck.toDelete, []);
  const back = missRepost(deck, onBoth, [onBoth.copies[0]], earlierReposts(before, onBoth));
  assert.deepEqual(keys(back.toDelete), ['r1']);
});

test('does not bring back what the review already shows again', () => {
  const deck = deckOf(onBoth);
  assert.deepEqual(keys(missRepost(deck, onBoth, onBoth.copies, []).cards), ['a A']);
  // The repost worked on X, so only the other copy is back.
  const half = deckOf(card(post('A', 'bluesky')));
  assert.deepEqual(keys(missRepost(half, onBoth, [onBoth.copies[1]], []).cards), ['A']);
});
