import type { Card, Post, Trace } from '../types/post';
import { takeCards, toTrace } from './feedCards';
import {
  type LoadOptions,
  type Network,
  type NetworkError,
  type NetworkId,
  toNetworkError,
} from './network';

export type Problems = Partial<Record<NetworkId, NetworkError>>;

export type LoadedCards = { cards: Card[]; hasMore: boolean; problems: Problems };

type FeedOptions = Omit<LoadOptions, 'restart'> & {
  /** Also asks the networks that had a problem before. */
  retry: boolean;
};

/** The posts of every connected network, as one list from the newest to the oldest. */
export class Feed {
  private readonly networks: Network[];
  private readonly posts: Post[] = [];
  private readonly traces = new Map<string, Trace>();
  private readonly shown = new Set<Post>();
  /** How far back each network is loaded: the time of its last post. */
  private readonly loadedTo = new Map<NetworkId, number>();
  private problems: Problems = {};

  constructor(networks: Network[]) {
    this.networks = networks;
  }

  /** The next cards. A network with a problem does not hold the others back. */
  async load({ retry, ...options }: FeedOptions): Promise<LoadedCards> {
    if (retry) this.problems = {};

    for (;;) {
      const open = this.networks.filter(
        ({ id }) => !this.problems[id] && this.reach(id) !== -Infinity,
      );
      const behind = this.latestReach(open);
      const { posts, traces, shown } = this;
      const cards = takeCards({
        posts,
        traces,
        shown,
        // Alone, a network needs to wait for no other.
        loadedTo: this.networks.length > 1 ? behind : -Infinity,
        knownTo: this.latestReach(this.networks),
      });
      if (cards.length > 0 || open.length === 0) {
        return { cards, hasMore: open.length > 0, problems: this.problems };
      }
      await Promise.all(
        open
          .filter(({ id }) => this.reach(id) === behind)
          .map(network => this.loadFrom(network, options)),
      );
    }
  }

  private reach(id: NetworkId) {
    return this.loadedTo.get(id) ?? Infinity;
  }

  /** How far back all these networks are loaded. */
  private latestReach(networks: Network[]) {
    return Math.max(...networks.map(({ id }) => this.reach(id)));
  }

  private async loadFrom(network: Network, options: Omit<LoadOptions, 'restart'>) {
    const { id } = network;
    try {
      const restart = !this.loadedTo.has(id);
      const { posts, reviewed, hasMore } = await network.loadPosts({ ...options, restart });
      this.posts.push(...posts);
      // The copy of a repost can't be told from another repost.
      for (const trace of [...reviewed, ...posts.filter(post => !post.isRepost).map(toTrace)]) {
        this.traces.set(trace.key, trace);
      }
      this.loadedTo.set(id, hasMore ? (posts.at(-1)?.postedAt ?? -Infinity) : -Infinity);
    } catch (error) {
      this.problems = { ...this.problems, [id]: toNetworkError(error) };
    }
  }
}
