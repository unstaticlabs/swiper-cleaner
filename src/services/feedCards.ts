import type { Card, Post } from '../types/post';

const HOUR = 60 * 60 * 1000;

/** A copy may wait for the morning before it is posted on the other network. */
const COPIED_WITHIN = 12 * HOUR;
/** Names and links change from one network to the other: then only the time tells posts apart. */
const REWRITTEN_WITHIN = 2 * HOUR;

/** Two posts that could be mistaken for each other are at most this far apart. */
const LOOK_BACK = 2 * COPIED_WITHIN;

const withoutSpaces = (text: string) => text.replace(/\s+/g, ' ').trim();

const withoutNamesAndLinks = (text: string) =>
  withoutSpaces(
    text
      .replace(/https?:\/\/\S+/g, '')
      .replace(/@[\w.-]+/g, '')
      .replace(/\b[\w-]+(\.[\w-]+)+(\/\S*)?/g, ''),
  );

const isCopy = (a: Post, b: Post) => {
  const apart = Math.abs(a.postedAt - b.postedAt);
  if (a.network === b.network || apart > COPIED_WITHIN) return false;
  if (a.isRepost !== b.isRepost || !a.images.length !== !b.images.length) return false;
  const text = withoutSpaces(a.text);
  if (text && text === withoutSpaces(b.text)) return true;
  const words = withoutNamesAndLinks(a.text);
  return apart <= REWRITTEN_WITHIN && !!words && words === withoutNamesAndLinks(b.text);
};

/** The same post on the other network. None when several could be: the wrong one could be deleted. */
const findCopy = (post: Post, posts: Post[]) => {
  const [copy, ...others] = posts.filter(other => isCopy(post, other));
  if (!copy || others.length > 0) return undefined;
  return posts.filter(other => isCopy(copy, other)).length === 1 ? copy : undefined;
};

/**
 * Turns posts into cards, from the newest to the oldest, and adds them to `shown`.
 * Stops where an older post, not loaded yet, could still belong on a card:
 * `loadedTo` is the time every network is loaded back to.
 */
export function takeCards(posts: Post[], shown: Set<Post>, loadedTo: number): Card[] {
  const cards: Card[] = [];
  const waiting = posts.filter(post => !shown.has(post)).sort((a, b) => b.postedAt - a.postedAt);
  for (const post of waiting) {
    if (post.postedAt < loadedTo + LOOK_BACK) break;
    if (shown.has(post)) continue;
    const copy = findCopy(post, posts);
    const copies = copy && !shown.has(copy) ? [post, copy] : [post];
    // X first, whichever came first.
    copies.sort((a, b) => b.network.localeCompare(a.network));
    cards.push({ id: copies.map(({ key }) => key).join(' '), copies });
    for (const one of copies) shown.add(one);
  }
  return cards;
}
