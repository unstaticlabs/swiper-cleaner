import type { Card, Post, Trace } from '../types/post';

const HOUR = 60 * 60 * 1000;

/** A copy may wait for the morning before it is posted on the other network. */
const COPIED_WITHIN = 12 * HOUR;
/** Names and links change from one network to the other: then a copy must come sooner. */
const REWRITTEN_WITHIN = 2 * HOUR;

/** To know that a post has a single possible copy, all posts this much older must be known. */
const LOOK_BACK = 2 * COPIED_WITHIN;

const withoutSpaces = (text: string) => text.replace(/\s+/g, ' ').trim();

const withoutNamesAndLinks = (text: string) =>
  withoutSpaces(
    text
      .replace(/https?:\/\/\S+/g, '')
      .replace(/@[\w.-]+/g, '')
      // A link shown without "https://". Prices and hours stay: "4.99" ends with no letters.
      .replace(/\b[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b(\/\S*)?/g, ''),
  );

/** Short enough to remember thousands of posts. Two texts may share one. */
const toHash = (text: string) => {
  let hash = 0;
  for (const letter of text) hash = (Math.imul(hash, 31) + letter.codePointAt(0)!) | 0;
  return text && hash.toString(36);
};

export const toTrace = ({ network, key, postedAt, text }: Post): Trace => ({
  network,
  key,
  postedAt,
  words: toHash(withoutNamesAndLinks(text)),
});

/** Whether the card can show one post for both. */
const isCopy = (a: Post, b: Post) => {
  // The card would show the conversation of only one of them.
  if (a.isReaction || b.isReaction) return false;
  const [x, bluesky] = a.network === 'x' ? [a, b] : [b, a];
  // The card shows the pictures of X. Tools that copy posts may leave some out.
  if (!x.images.length !== !bluesky.images.length) return false;
  if (bluesky.images.length > x.images.length) return false;
  return (
    withoutSpaces(a.text) === withoutSpaces(b.text) ||
    (withoutNamesAndLinks(a.text) === withoutNamesAndLinks(b.text) &&
      Math.abs(a.postedAt - b.postedAt) <= REWRITTEN_WITHIN)
  );
};

type Known = {
  posts: Post[];
  /** Every known post that could have a copy, by key, also those that are not reviewed again. */
  traces: Map<string, Trace>;
  /** The posts that already have a card. The new ones are added. */
  shown: Set<Post>;
  /** No post newer than this will still be loaded, so the cards can be put in order. */
  loadedTo: number;
  /** Every post newer than this is known, on both networks. */
  knownTo: number;
};

/**
 * The next cards, from the newest post to the oldest. A post shares its card with its copy on
 * the other network only when nothing else could be the copy: the wrong one could be deleted.
 */
export function takeCards({ posts, traces, shown, loadedTo, knownTo }: Known): Card[] {
  const byWords = new Map<string, Trace[]>();
  for (const trace of traces.values()) {
    if (trace.words) byWords.set(trace.words, [...(byWords.get(trace.words) ?? []), trace]);
  }
  const findOnlyMatch = (key: string) => {
    const trace = traces.get(key);
    const matches = byWords
      .get(trace?.words ?? '')
      ?.filter(
        ({ network, postedAt }) =>
          network !== trace!.network && Math.abs(postedAt - trace!.postedAt) <= COPIED_WITHIN,
      );
    return matches?.length === 1 ? matches[0]!.key : undefined;
  };
  const findCopy = (post: Post) => {
    const match = post.postedAt >= knownTo + LOOK_BACK && findOnlyMatch(post.key);
    if (!match || findOnlyMatch(match) !== post.key) return undefined;
    return posts.find(other => other.key === match && !shown.has(other) && isCopy(post, other));
  };

  const cards: Card[] = [];
  const waiting = posts.filter(post => !shown.has(post)).sort((a, b) => b.postedAt - a.postedAt);
  for (const post of waiting) {
    if (post.postedAt < loadedTo + LOOK_BACK) break;
    if (shown.has(post)) continue;
    const copy = findCopy(post);
    const copies = copy ? [post, copy] : [post];
    // X first, whichever came first.
    copies.sort((a, b) => b.network.localeCompare(a.network));
    cards.push({ id: copies.map(({ key }) => key).join(' '), copies });
    for (const one of copies) shown.add(one);
  }
  return cards;
}
