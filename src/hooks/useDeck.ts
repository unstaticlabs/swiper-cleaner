import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { forgetDecisions, isReviewed, markReviewed } from '../services/decisions';
import { Feed, type Problems } from '../services/feed';
import {
  type Accounts,
  joinMessages,
  type Network,
  type NetworkError,
  type NetworkId,
  toNetworkError,
} from '../services/network';
import type { Post } from '../types/post';
import {
  addCards,
  clearCards,
  type Decision,
  type DeckState,
  decide as decideCurrent,
  earlierReposts,
  EMPTY_DECK,
  followRepost,
  missRepost,
  undo as undoLast,
  unqueue,
} from './deckState';

/** How many cards are left when the next ones are loaded. */
const LOAD_AHEAD = 5;

type DeckOptions = {
  networks: Network[];
  accounts: Accounts;
  includeReposts: boolean;
  /** Starts again from the newest post when it changes. */
  round: number;
  /** Also forgets what is waiting to be deleted when it changes. */
  review: number;
};

type Failure = { post: Post; error: NetworkError };

const namesOf = (networks: Network[], failures: Failure[]) =>
  networks
    .filter(({ id }) => failures.some(({ post }) => post.network === id))
    .map(({ name }) => name)
    .join(' or ');

const messagesOf = (networks: Network[], failures: Failure[]) =>
  joinMessages(
    networks,
    failures.map(({ error }) => error),
  );

/** The posts of the connected networks to review, and what is decided about them. */
export function useDeck({ networks, accounts, includeReposts, round, review }: DeckOptions) {
  const [deck, setDeck] = useState(EMPTY_DECK);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [reposting, setReposting] = useState(0);
  const [problems, setProblems] = useState<Problems>({});

  // A network answers late: by then only this one is up to date.
  const latest = useRef(EMPTY_DECK);
  const update = useCallback((change: (deck: DeckState) => DeckState) => {
    latest.current = change(latest.current);
    setDeck(latest.current);
  }, []);

  const feed = useRef(new Feed([]));
  const lastLoad = useRef(Promise.resolve());
  const load = useCallback(
    ({ restart = false, retry = false } = {}) => {
      setIsLoading(true);
      if (restart || retry) setProblems({});
      if (restart) {
        feed.current = new Feed(networks);
        update(clearCards);
      }
      const asked = feed.current;
      const run = async () => {
        // The review may start again while a network answers.
        if (asked !== feed.current) return;
        const loaded = await asked.load({
          retry,
          includeReposts,
          isReviewed: key =>
            isReviewed(key) ||
            latest.current.toDelete.some(({ copies }) => copies.some(post => post.key === key)),
        });
        if (asked !== feed.current) return;
        update(shown => addCards(shown, loaded.cards));
        setHasMore(loaded.hasMore);
        setProblems(loaded.problems);
        setIsLoading(false);
      };
      // One at a time: each load starts where the one before stopped.
      lastLoad.current = lastLoad.current.then(run);
    },
    [networks, includeReposts, update],
  );

  const connected = useRef(accounts);
  useEffect(() => {
    // What was waiting to be deleted belongs to the account that was there.
    const before = connected.current;
    connected.current = accounts;
    update(shown => unqueue(shown, ({ network }) => accounts[network] !== before[network]));
  }, [accounts, update]);
  useEffect(() => update(() => EMPTY_DECK), [update, review]);
  useEffect(() => load({ restart: true }), [load, round, review]);

  const left = deck.cards.length - deck.decisions.length;
  useEffect(() => {
    if (hasMore && !isLoading && left <= LOAD_AHEAD) load();
  }, [left, hasMore, isLoading, load]);

  const networkOf = useCallback(
    (post: Post) => {
      const network = networks.find(({ id }) => id === post.network);
      if (!network) throw new Error(`Not connected: ${post.network}`);
      return network;
    },
    [networks],
  );

  /** `place` is the card decided about: a button may have been faster than the finger on it. */
  const decide = useCallback(
    async (decision: Decision, place = latest.current.decisions.length) => {
      const before = latest.current;
      const card = before.cards[place];
      if (!card || place !== before.decisions.length) return;
      update(shown => decideCurrent(shown, decision));
      if (decision === 'keep') await markReviewed(...card.copies.map(({ key }) => key));
      if (decision !== 'repost') return;

      setReposting(count => count + 1);
      const asked = connected.current;
      const failures: Failure[] = [];
      await Promise.all(
        card.copies.map(async post => {
          try {
            const repost = await networkOf(post).repost(post);
            update(shown => followRepost(shown, post, repost));
            await markReviewed(post.key, repost.key);
          } catch (error) {
            failures.push({ post, error: toNetworkError(error) });
          }
        }),
      );
      // An account disconnected meanwhile has no card to bring back.
      const missed = failures.filter(
        ({ post: { network } }) => connected.current[network] === asked[network],
      );
      if (missed.length > 0) {
        const posts = missed.map(({ post }) => post);
        const unqueued = earlierReposts(before, card);
        update(shown => missRepost(shown, card, posts, unqueued));
        Alert.alert(
          `This post is not reposted on ${namesOf(networks, missed)}`,
          messagesOf(networks, missed),
        );
      }
      setReposting(count => count - 1);
    },
    [networks, networkOf, update],
  );

  const undo = useCallback(async () => {
    update(undoLast);
    const card = latest.current.cards[latest.current.decisions.length];
    if (card) await forgetDecisions(...card.copies.map(({ key }) => key));
  }, [update]);

  const deleteAll = useCallback(async () => {
    setIsDeleting(true);
    update(shown => ({ ...shown, undoLimit: shown.decisions.length }));
    const failures: Failure[] = [];
    const stopped = new Set<NetworkId>();
    for (const { id } of latest.current.toDelete) {
      // It may have left the queue since: reposted, or to be reviewed again.
      const card = latest.current.toDelete.find(queued => queued.id === id);
      const copies = card?.copies.filter(({ network }) => !stopped.has(network)) ?? [];
      await Promise.all(
        copies.map(async post => {
          try {
            await networkOf(post).remove(post);
            await markReviewed(post.key);
            update(shown => unqueue(shown, ({ key }) => key === post.key));
          } catch (error) {
            const failure = { post, error: toNetworkError(error) };
            failures.push(failure);
            if (failure.error.reason !== 'failed') stopped.add(post.network);
          }
        }),
      );
    }
    setIsDeleting(false);
    if (failures.length > 0) {
      Alert.alert('Some posts are not deleted yet', messagesOf(networks, failures));
    }
  }, [networks, networkOf, update]);

  return {
    ...deck,
    current: deck.decisions.length,
    // Until the network answers, nobody knows which repost there is to undo.
    canUndo: reposting === 0 && deck.decisions.length > deck.undoLimit,
    isLoading,
    isDeleting,
    problems,
    load,
    decide,
    undo,
    deleteAll,
  };
}
