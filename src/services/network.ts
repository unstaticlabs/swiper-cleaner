import type { Post } from '../types/post';

export type NetworkId = 'bluesky' | 'x';

export type LoadOptions = {
  /** Start again from the newest post. */
  restart: boolean;
  includeReposts: boolean;
  isReviewed: (key: string) => boolean;
};

export type LoadedPosts = { posts: Post[]; hasMore: boolean };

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
  /** Reposts now, and returns the keys of the cards this adds to the account. */
  repost(post: Post): Promise<string[]>;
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
