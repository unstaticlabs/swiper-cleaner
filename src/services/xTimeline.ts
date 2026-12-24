/**
 * X charges for every post it returns. This remembers which posts were already
 * seen, by id and without their content, so that a new session asks only for
 * the newer posts and for those left to review.
 */
export type SeenPost = {
  id: string;
  key: string;
  postedAt: number;
  /** As in `Trace`. Empty for a repost. */
  words: string;
  /** There may be older posts, not seen yet, before the next one in the list. */
  gap: boolean;
};

/** Posts newer than `since` and older than `until`. Both ends are excluded. */
export type Range = { since?: string; until?: string };

/** Ids grow with time but are too long for a number. */
const isOlder = (a: string, b: string) => a.length < b.length || (a.length === b.length && a < b);

/**
 * The next posts to ask for, or null when there is nothing left to review.
 * `seen` goes from the newest to the oldest, and `position` is the last post
 * dealt with in this session.
 */
export function nextRange(
  seen: SeenPost[],
  isReviewed: (key: string) => boolean,
  position?: string,
): Range | null {
  // Stops at the next post already reviewed, not to pay for it again.
  const sinceReviewed = (from: number) => seen.slice(from).find(({ key }) => isReviewed(key))?.id;

  if (position === undefined) return { since: sinceReviewed(0) };

  const start = seen.findLastIndex(post => !isOlder(post.id, position));
  for (let i = Math.max(start, 0); i < seen.length; i++) {
    const post = seen[i]!;
    const older = seen[i + 1];
    if (post.gap || (older && !isReviewed(older.key))) {
      return { until: post.id, since: sinceReviewed(i + 1) };
    }
  }
  return null;
}

/** Adds the posts X returned for `range`, and forgets those it no longer has. */
export function mergeSeen(
  seen: SeenPost[],
  range: Range,
  page: Array<Omit<SeenPost, 'gap'>>,
  hasMore: boolean,
): SeenPost[] {
  const { since, until } = range;
  const last = page.at(-1);
  const oldest = hasMore ? last?.id : since;

  const newer = until ? seen.filter(post => !isOlder(post.id, until)) : [];
  const older = oldest ? seen.filter(post => isOlder(post.id, oldest) || post.id === since) : [];
  const knownGap = seen.find(post => post.id === last?.id)?.gap ?? true;

  const posts = [...newer, ...page.map(post => ({ ...post, gap: false })), ...older];
  const end = newer.length + page.length - 1;
  return posts.map((post, i) => {
    if (i === end) return { ...post, gap: hasMore && knownGap };
    // The page starts right after the last newer post.
    return i === newer.length - 1 ? { ...post, gap: false } : post;
  });
}
