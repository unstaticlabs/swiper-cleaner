import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { forgetDecision, isReviewed, markReviewed } from '../services/decisions';
import { type Network, type NetworkError, toNetworkError } from '../services/network';
import {
  addPosts,
  clearCards,
  type Decision,
  type DeckState,
  decide as decideCurrent,
  EMPTY_DECK,
  followRepost,
  showLater,
  undo as undoLast,
} from './deckState';

/** How many cards are left when the next ones are loaded. */
const LOAD_AHEAD = 5;

type DeckOptions = {
  includeReposts: boolean;
  /** Starts again from the newest post when it changes. */
  round: number;
  /** Also forgets what is waiting to be deleted when it changes. */
  review: number;
};

/** The posts of one network to review, and what is decided about them. */
export function useDeck(network: Network, { includeReposts, round, review }: DeckOptions) {
  const [deck, setDeck] = useState(EMPTY_DECK);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [reposting, setReposting] = useState(0);
  const [error, setError] = useState<NetworkError | null>(null);

  // A network answers late: by then only this one is up to date.
  const latest = useRef(EMPTY_DECK);
  const update = useCallback((change: (deck: DeckState) => DeckState) => {
    latest.current = change(latest.current);
    setDeck(latest.current);
  }, []);

  const lastLoad = useRef(Promise.resolve());
  const load = useCallback(
    (restart: boolean) => {
      const run = async () => {
        setIsLoading(true);
        setError(null);
        if (restart) update(clearCards);
        try {
          const loaded = await network.loadPosts({
            restart,
            includeReposts,
            isReviewed: key =>
              isReviewed(key) || latest.current.toDelete.some(post => post.key === key),
          });
          update(shown => addPosts(shown, loaded.posts));
          setHasMore(loaded.hasMore);
        } catch (failure) {
          setError(toNetworkError(failure));
        }
        setIsLoading(false);
      };
      // One at a time: each load starts where the one before stopped.
      lastLoad.current = lastLoad.current.then(run);
    },
    [network, includeReposts, update],
  );

  useEffect(() => update(() => EMPTY_DECK), [update, review]);
  useEffect(() => load(true), [load, round, review]);

  const left = deck.posts.length - deck.decisions.length;
  useEffect(() => {
    if (hasMore && !isLoading && !error && left <= LOAD_AHEAD) load(false);
  }, [left, hasMore, isLoading, error, load]);

  /** `place` is the card decided about: a button may have been faster than the finger on it. */
  const decide = useCallback(
    async (decision: Decision, place = latest.current.decisions.length) => {
      const before = latest.current;
      const post = before.posts[place];
      if (!post || place !== before.decisions.length) return;
      update(shown => decideCurrent(shown, decision));
      const unqueued = before.toDelete.filter(card => !latest.current.toDelete.includes(card));
      if (decision === 'keep') await markReviewed(post.key);
      if (decision !== 'repost') return;

      setReposting(count => count + 1);
      try {
        const repost = await network.repost(post);
        update(shown => followRepost(shown, post, repost));
        await markReviewed(post.key, repost.key);
      } catch (failure) {
        update(shown => ({
          // When the review started again meanwhile, the post is already back.
          ...(shown.decisions.length > place ? showLater(shown, post) : shown),
          toDelete: [...shown.toDelete, ...unqueued],
        }));
        Alert.alert('This post is not reposted', toNetworkError(failure).message);
      }
      setReposting(count => count - 1);
    },
    [network, update],
  );

  const undo = useCallback(async () => {
    update(undoLast);
    const post = latest.current.posts[latest.current.decisions.length];
    if (post) await forgetDecision(post.key);
  }, [update]);

  const deleteAll = useCallback(async () => {
    setIsDeleting(true);
    update(shown => ({ ...shown, undoLimit: shown.decisions.length }));
    let failure: NetworkError | undefined;
    for (const { key } of latest.current.toDelete) {
      // It may have left the queue since: reposted, or to be reviewed again.
      const post = latest.current.toDelete.find(card => card.key === key);
      if (!post) continue;
      try {
        await network.remove(post);
        await markReviewed(key);
        update(shown => ({
          ...shown,
          toDelete: shown.toDelete.filter(card => card.key !== key),
        }));
      } catch (error) {
        failure = toNetworkError(error);
        if (failure.reason !== 'failed') break;
      }
    }
    setIsDeleting(false);
    if (failure) Alert.alert('Some posts are not deleted yet', failure.message);
  }, [network, update]);

  return {
    ...deck,
    current: deck.decisions.length,
    // Until the network answers, nobody knows which repost there is to undo.
    canUndo: reposting === 0 && deck.decisions.length > deck.undoLimit,
    isLoading,
    isDeleting,
    error,
    load,
    decide,
    undo,
    deleteAll,
  };
}
