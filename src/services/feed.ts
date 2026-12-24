import type { Card, Post } from '../types/post';
import {
  type LoadOptions,
  type Network,
  type NetworkError,
  type NetworkId,
  toNetworkError,
} from './network';
import { takeCards } from './feedCards';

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
      const behind = Math.max(...open.map(({ id }) => this.reach(id)));
      // Alone, a network needs to wait for no other.
      const cards = takeCards(
        this.posts,
        this.shown,
        this.networks.length > 1 ? behind : -Infinity,
      );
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

  private async loadFrom(network: Network, options: Omit<LoadOptions, 'restart'>) {
    const { id } = network;
    try {
      const restart = !this.loadedTo.has(id);
      const { posts, hasMore } = await network.loadPosts({ ...options, restart });
      this.posts.push(...posts);
      this.loadedTo.set(id, hasMore ? (posts.at(-1)?.postedAt ?? -Infinity) : -Infinity);
    } catch (error) {
      this.problems = { ...this.problems, [id]: toNetworkError(error) };
    }
  }
}
