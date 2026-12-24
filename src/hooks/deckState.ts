import type { Repost } from '../services/network';
import type { Card, Post } from '../types/post';

export type Decision = 'delete' | 'keep' | 'repost' | 'snooze';

/** The cards to review, and what is decided about them. */
export type DeckState = {
  cards: Card[];
  /** What was decided for the first cards. The next one is the current card. */
  decisions: Decision[];
  toDelete: Card[];
  /** The decisions up to this one can't be undone any more. */
  undoLimit: number;
};

export const EMPTY_DECK: DeckState = { cards: [], decisions: [], toDelete: [], undoLimit: 0 };

type Test = (post: Post) => boolean;

/** The cards with only the posts that pass, without the cards left empty. */
const keepPosts = (cards: Card[], test: Test): Card[] =>
  cards
    .map(card => (card.copies.every(test) ? card : { ...card, copies: card.copies.filter(test) }))
    .filter(({ copies }) => copies.length > 0);

const keysOf = (cards: Card[]) =>
  new Set(cards.flatMap(({ copies }) => copies.map(({ key }) => key)));

const isSamePost = (a: Post, b: Post) => a.network === b.network && a.ref.id === b.ref.id;

const isRepostOf = (post: Post) => (other: Post) => other.isRepost && isSamePost(other, post);

const isRepostOfCard = (card: Card) => (other: Post) =>
  card.copies.some(post => isRepostOf(post)(other));

/** Without cards. What is waiting to be deleted stays. */
export const clearCards = (deck: DeckState): DeckState => ({
  ...EMPTY_DECK,
  toDelete: deck.toDelete,
});

export function addCards(deck: DeckState, loaded: Card[]): DeckState {
  const keys = keysOf(deck.cards);
  return { ...deck, cards: [...deck.cards, ...keepPosts(loaded, ({ key }) => !keys.has(key))] };
}

/** Shows a card again after the others. */
export const showLater = (deck: DeckState, card: Card): DeckState => ({
  ...deck,
  cards: [...deck.cards, card],
});

/** Takes posts out of what is waiting to be deleted. */
export const unqueue = (deck: DeckState, test: Test): DeckState => ({
  ...deck,
  toDelete: keepPosts(deck.toDelete, post => !test(post)),
});

/** What is waiting to be deleted and goes when the card is reposted: its earlier reposts. */
export const earlierReposts = (deck: DeckState, card: Card) =>
  keepPosts(deck.toDelete, isRepostOfCard(card));

/** Decides about the current card. */
export function decide(deck: DeckState, decision: Decision): DeckState {
  const card = deck.cards[deck.decisions.length];
  if (!card) return deck;
  const keys = keysOf([card]);
  // The last decision counts, even about a post that was already waiting to be deleted.
  const { toDelete } = unqueue(deck, ({ key }) => keys.has(key));
  const decided = { ...deck, decisions: [...deck.decisions, decision], toDelete };
  switch (decision) {
    case 'delete':
      return { ...decided, toDelete: [...toDelete, card] };
    case 'snooze':
      return showLater(decided, card);
    case 'repost':
      // The earlier repost goes with the new one, which must not be deleted in its place.
      return unqueue(decided, isRepostOfCard(card));
    default:
      return decided;
  }
}

/** Follows the new repost of a post, now that the earlier one is gone. */
export function followRepost(deck: DeckState, post: Post, { key, repostId }: Repost): DeckState {
  const follow = (card: Card) => ({
    ...card,
    copies: card.copies.map(copy =>
      isSamePost(copy, post)
        ? { ...copy, key: copy.isRepost ? key : copy.key, ref: { ...copy.ref, repostId } }
        : copy,
    ),
  });
  const decided = deck.cards.slice(0, deck.decisions.length);
  const next = deck.cards.slice(deck.decisions.length);
  // The earlier repost may be waiting for its turn, on its own card.
  const left = post.isRepost ? next : keepPosts(next, other => !isRepostOf(post)(other));
  return {
    ...deck,
    cards: [...decided, ...left].map(follow),
    toDelete: deck.toDelete.map(follow),
  };
}

/**
 * Brings back what could not be reposted: the card, on the networks that failed,
 * and the earlier reposts that were waiting to be deleted there.
 */
export function missRepost(deck: DeckState, card: Card, missed: Post[], unqueued: Card[]) {
  // When the review started again meanwhile, some posts are already back, or decided about.
  const waiting = keysOf([...deck.cards.slice(deck.decisions.length), ...deck.toDelete]);
  const isMissed = (post: Post) =>
    !waiting.has(post.key) && missed.some(({ network }) => network === post.network);
  const [back] = keepPosts([card], isMissed);
  let result = back ? showLater(deck, back) : deck;
  for (const { id, copies } of keepPosts(unqueued, isMissed)) {
    const queued = result.toDelete.find(other => other.id === id);
    result = {
      ...result,
      toDelete: queued
        ? result.toDelete.map(other =>
            other === queued ? { id, copies: [...other.copies, ...copies] } : other,
          )
        : [...result.toDelete, { id, copies }],
    };
  }
  return result;
}

/** Brings the last card back. */
export function undo(deck: DeckState): DeckState {
  const last = deck.decisions.length - 1;
  const card = deck.cards[last];
  if (!card || last < deck.undoLimit) return deck;
  return {
    ...deck,
    decisions: deck.decisions.slice(0, -1),
    toDelete: deck.toDelete.filter(({ id }) => id !== card.id),
    // A snoozed card is also waiting at the end.
    cards: deck.cards.filter(({ id }, i) => i <= last || id !== card.id),
  };
}
