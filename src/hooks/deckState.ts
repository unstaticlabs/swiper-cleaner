import type { Repost } from '../services/network';
import type { Post } from '../types/post';

export type Decision = 'delete' | 'keep' | 'repost' | 'snooze';

/** The cards of one network, and what is decided about them. */
export type DeckState = {
  posts: Post[];
  /** What was decided for the first posts. The next one is the current card. */
  decisions: Decision[];
  toDelete: Post[];
  /** The decisions up to this one can't be undone any more. */
  undoLimit: number;
};

export const EMPTY_DECK: DeckState = { posts: [], decisions: [], toDelete: [], undoLimit: 0 };

const isRepostOf = (card: Post, post: Post) => card.isRepost && card.ref.id === post.ref.id;

/** Without cards. What is waiting to be deleted stays. */
export const clearCards = (deck: DeckState): DeckState => ({
  ...EMPTY_DECK,
  toDelete: deck.toDelete,
});

export function addPosts(deck: DeckState, loaded: Post[]): DeckState {
  const keys = new Set(deck.posts.map(post => post.key));
  return { ...deck, posts: [...deck.posts, ...loaded.filter(post => !keys.has(post.key))] };
}

/** Shows a post again after the others. */
export const showLater = (deck: DeckState, post: Post): DeckState => ({
  ...deck,
  posts: [...deck.posts, post],
});

/** Decides about the current card. */
export function decide(deck: DeckState, decision: Decision): DeckState {
  const post = deck.posts[deck.decisions.length];
  if (!post) return deck;
  const decided = { ...deck, decisions: [...deck.decisions, decision] };
  switch (decision) {
    case 'delete':
      return { ...decided, toDelete: [...deck.toDelete, post] };
    case 'snooze':
      return showLater(decided, post);
    case 'repost':
      // The earlier repost goes with the new one, which must not be deleted in its place.
      return { ...decided, toDelete: deck.toDelete.filter(card => !isRepostOf(card, post)) };
    default:
      return decided;
  }
}

/** Follows the new repost of a post, now that the earlier one is gone. */
export function followRepost(deck: DeckState, post: Post, { key, repostId }: Repost): DeckState {
  const follow = (card: Post) =>
    card.ref.id === post.ref.id
      ? { ...card, key: card.isRepost ? key : card.key, ref: { ...card.ref, repostId } }
      : card;
  return {
    ...deck,
    posts: deck.posts
      // The earlier repost may be waiting for its turn, on its own card.
      .filter((card, i) => i < deck.decisions.length || post.isRepost || !isRepostOf(card, post))
      .map(follow),
    toDelete: deck.toDelete.map(follow),
  };
}

/** Brings the last card back. */
export function undo(deck: DeckState): DeckState {
  const last = deck.decisions.length - 1;
  const post = deck.posts[last];
  if (!post || last < deck.undoLimit) return deck;
  return {
    ...deck,
    decisions: deck.decisions.slice(0, -1),
    toDelete: deck.toDelete.filter(({ key }) => key !== post.key),
    // A snoozed post is also waiting at the end.
    posts: deck.posts.filter(({ key }, i) => i <= last || key !== post.key),
  };
}
