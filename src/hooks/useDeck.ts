import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { forgetDecision, isReviewed, markReviewed } from '../services/decisions';
import { type Network, type NetworkError, toNetworkError } from '../services/network';
import type { Post } from '../types/post';

/** How many cards are left when the next ones are loaded. */
const LOAD_AHEAD = 5;

export type Decision = 'delete' | 'keep' | 'repost' | 'snooze';

/**
 * The posts of one network to review, and what is decided about them.
 * `round` starts the review again from the newest post when it changes.
 */
export function useDeck(network: Network, includeReposts: boolean, round: number) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const current = decisions.length;
  const [toDelete, setToDelete] = useState<Post[]>([]);
  const [undoLimit, setUndoLimit] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<NetworkError | null>(null);

  const toDeleteKeys = useRef(new Set<string>());
  useEffect(() => {
    toDeleteKeys.current = new Set(toDelete.map(post => post.key));
  }, [toDelete]);

  const lastLoad = useRef(Promise.resolve());
  const load = useCallback(
    (restart: boolean) => {
      const run = async () => {
        setIsLoading(true);
        setError(null);
        if (restart) {
          setPosts([]);
          setDecisions([]);
          setUndoLimit(0);
        }
        try {
          const loaded = await network.loadPosts({
            restart,
            includeReposts,
            isReviewed: key => isReviewed(key) || toDeleteKeys.current.has(key),
          });
          setPosts(shown => {
            const keys = new Set(shown.map(post => post.key));
            return [...shown, ...loaded.posts.filter(post => !keys.has(post.key))];
          });
          setHasMore(loaded.hasMore);
        } catch (failure) {
          setError(toNetworkError(failure));
        }
        setIsLoading(false);
      };
      // One at a time: each load starts where the one before stopped.
      lastLoad.current = lastLoad.current.then(run);
    },
    [network, includeReposts],
  );

  useEffect(() => load(true), [load, round]);

  useEffect(() => {
    if (hasMore && !isLoading && !error && posts.length - current <= LOAD_AHEAD) load(false);
  }, [posts.length, current, hasMore, isLoading, error, load]);

  const decide = useCallback(
    async (decision: Decision) => {
      const post = posts[current];
      if (!post) return;
      setDecisions([...decisions, decision]);
      const showAgainLater = () => setPosts(shown => [...shown, post]);

      switch (decision) {
        case 'delete':
          setToDelete(queue => [...queue, post]);
          break;
        case 'keep':
          await markReviewed(post.key);
          break;
        case 'snooze':
          showAgainLater();
          break;
        case 'repost':
          try {
            await markReviewed(post.key, ...(await network.repost(post)));
            // The earlier repost of this post is gone, and so is its card.
            setPosts(shown =>
              shown.filter(
                (other, i) => i <= current || !other.isRepost || other.ref.id !== post.ref.id,
              ),
            );
          } catch (failure) {
            showAgainLater();
            Alert.alert('This post is not reposted', toNetworkError(failure).message);
          }
      }
    },
    [network, posts, decisions, current],
  );

  const undo = useCallback(async () => {
    const post = posts[current - 1];
    if (!post) return;
    setDecisions(decisions.slice(0, -1));
    setToDelete(queue => queue.filter(({ key }) => key !== post.key));
    // A snoozed post is also waiting at the end.
    setPosts(shown => shown.filter(({ key }, i) => i < current || key !== post.key));
    await forgetDecision(post.key);
  }, [posts, decisions, current]);

  const deleteAll = useCallback(async () => {
    setIsDeleting(true);
    setUndoLimit(current);
    let failure: NetworkError | undefined;
    for (const post of toDelete) {
      try {
        await network.remove(post);
        await markReviewed(post.key);
        setToDelete(queue => queue.filter(({ key }) => key !== post.key));
      } catch (error) {
        failure = toNetworkError(error);
        if (failure.reason !== 'failed') break;
      }
    }
    setIsDeleting(false);
    if (failure) Alert.alert('Some posts are not deleted yet', failure.message);
  }, [network, toDelete, current]);

  return {
    posts,
    current,
    decisions,
    toDelete,
    canUndo: current > undoLimit,
    isLoading,
    isDeleting,
    error,
    load,
    decide,
    undo,
    deleteAll,
  };
}
