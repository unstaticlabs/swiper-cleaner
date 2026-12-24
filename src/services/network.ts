import type { NetworkId, Post, Trace } from '../types/post';

export type { NetworkId };

/** The handles of the connected accounts. */
export type Accounts = Partial<Record<NetworkId, string>>;

export type LoadOptions = {
  /** Start again from the newest post. */
  restart: boolean;
  includeReposts: boolean;
  isReviewed: (key: string) => boolean;
};

export type LoadedPosts = {
  posts: Post[];
  /** The posts left out because they are already reviewed. */
  reviewed: Trace[];
  hasMore: boolean;
};

/** A repost just made: the key of its card, and what the network needs to remove it. */
export type Repost = { key: string; repostId?: string };

/** What the app needs from a social network. */
export interface Network {
  readonly id: NetworkId;
  readonly name: string;
  /** The handle of the connected account, or null when there is none. */
  restore(): Promise<string | null>;
  disconnect(): Promise<void>;
  /** The next posts left to review. Skips the pages where everything is reviewed. */
  loadPosts(options: LoadOptions): Promise<LoadedPosts>;
  /** Deletes a post, or takes a repost back. */
  remove(post: Post): Promise<void>;
  /** Reposts now. An earlier repost of the same post is removed first. */
  repost(post: Post): Promise<Repost>;
}

/**
 * - `disconnected`: the user has to connect the account again.
 * - `blocked`: nothing works for now (no connection, rate limit, no credits left).
 * - `failed`: only this action failed.
 */
export type NetworkErrorReason = 'disconnected' | 'blocked' | 'failed';

/** An error whose message is written for the user. */
export class NetworkError extends Error {
  readonly reason: NetworkErrorReason;

  constructor(reason: NetworkErrorReason, message: string) {
    super(message);
    this.name = 'NetworkError';
    this.reason = reason;
  }
}

export const unreachable = (network: string) =>
  new NetworkError(
    'blocked',
    `${network} can't be reached. Check your connection or try again later.`,
  );

/** Says each message once, and names together the networks that can't be reached. */
export const joinMessages = (networks: Network[], errors: NetworkError[]) => {
  const messages = new Set(errors.map(({ message }) => message));
  const down = networks
    .map(({ name }) => name)
    .filter(name => messages.delete(unreachable(name).message));
  const together = down.length > 0 ? [unreachable(down.join(' and ')).message] : [];
  return [...together, ...messages].join('\n');
};

/** Says that the earlier repost can't be brought back when the new one fails. */
export const notRepostedAgain = (error: unknown) => {
  const { reason, message } = toNetworkError(error);
  return new NetworkError(reason, `${message} Any earlier repost of it is already removed.`);
};

/** `resetAt` is a Unix time in seconds, as both networks send it. */
export const rateLimited = (network: string, resetAt: number) => {
  const time = new Date(resetAt * 1000).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return new NetworkError(
    'blocked',
    resetAt > 0
      ? `${network} limits how fast you can go. Continue after ${time}.`
      : `${network} limits how fast you can go. Try again in a few minutes.`,
  );
};

export const toNetworkError = (error: unknown) => {
  if (error instanceof NetworkError) return error;
  console.error(error);
  return new NetworkError('failed', 'Something went wrong. Try again.');
};
