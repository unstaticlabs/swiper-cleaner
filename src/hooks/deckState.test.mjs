import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addPosts,
  clearCards,
  decide,
  EMPTY_DECK,
  followRepost,
  showLater,
  undo,
} from './deckState.ts';

const post = id => ({ key: id, isRepost: false, ref: { id } });
const repost = (id, repostId) => ({ key: repostId, isRepost: true, ref: { id, repostId } });

const deckOf = (...posts) => addPosts(EMPTY_DECK, posts);
const keys = posts => posts.map(({ key }) => key);

test('queues a post to delete, and takes it out again', () => {
  const deck = decide(deckOf(post('a'), post('b')), 'delete');
  assert.deepEqual(keys(deck.toDelete), ['a']);
  assert.deepEqual(undo(deck), deckOf(post('a'), post('b')));
});

test('shows a snoozed post again after the others, and only once after undo', () => {
  const deck = decide(deckOf(post('a'), post('b')), 'snooze');
  assert.deepEqual(keys(deck.posts), ['a', 'b', 'a']);
  assert.deepEqual(keys(undo(deck).posts), ['a', 'b']);
});

test('deletes the new repost, not the earlier one, after repost, undo and delete', () => {
  const card = repost('a', 'repost1');
  let deck = decide(deckOf(card), 'repost');
  deck = followRepost(deck, card, { key: 'repost2', repostId: 'repost2' });
  deck = decide(undo(deck), 'delete');
  assert.deepEqual(deck.toDelete, [repost('a', 'repost2')]);
});

test('follows the new repost when it is made after undo and delete', () => {
  const card = repost('a', 'repost1');
  let deck = decide(undo(decide(deckOf(card), 'repost')), 'delete');
  deck = followRepost(deck, card, { key: 'repost2', repostId: 'repost2' });
  assert.deepEqual(deck.toDelete, [repost('a', 'repost2')]);
});

test('no longer deletes the earlier repost of a post reposted since', () => {
  const [earlier, original] = [repost('a', 'repost1'), post('a')];
  let deck = decide(deckOf(earlier, post('b'), original), 'delete');
  deck = decide(decide(deck, 'delete'), 'repost');
  assert.deepEqual(keys(deck.toDelete), ['b']);
});

test('removes the card of the earlier repost when the original is reposted', () => {
  const original = post('a');
  let deck = decide(deckOf(original, post('b'), repost('a', 'repost1')), 'repost');
  deck = followRepost(deck, original, { key: 'repost2', repostId: 'repost2' });
  assert.deepEqual(keys(deck.posts), ['a', 'b']);
});

test('keeps cards and decisions together when a repost ends after other decisions', () => {
  const original = post('a');
  let deck = deckOf(original, repost('a', 'repost1'), post('b'), post('c'));
  deck = decide(decide(deck, 'repost'), 'keep');
  deck = followRepost(deck, original, { key: 'repost2', repostId: 'repost2' });
  assert.equal(deck.posts[deck.decisions.length].key, 'b');
});

test('undoes nothing once the queue is being deleted', () => {
  const deck = { ...decide(deckOf(post('a')), 'delete'), undoLimit: 1 };
  assert.equal(undo(deck), deck);
});

test('starts again with the posts waiting to be deleted', () => {
  const deck = clearCards(decide(deckOf(post('a'), post('b')), 'delete'));
  assert.deepEqual(deck, { ...EMPTY_DECK, toDelete: [post('a')] });
});

test('decides nothing without a card', () => {
  const deck = decide(deckOf(post('a')), 'keep');
  assert.equal(decide(deck, 'delete'), deck);
  assert.deepEqual(keys(showLater(deck, post('a')).posts), ['a', 'a']);
});
