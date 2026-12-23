import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AuthRequest,
  exchangeCodeAsync,
  refreshAsync,
  revokeAsync,
  TokenError,
} from 'expo-auth-session';
import { SECRET_KEYS, STORAGE_KEYS } from '../constants/storage';
import type { Post } from '../types/post';
import {
  type LoadOptions,
  type Network,
  NetworkError,
  type NetworkErrorReason,
  rateLimited,
  unreachable,
} from './network';
import { secrets } from './secrets';
import { repostKey, TIMELINE_FIELDS, toPosts, type XTimelinePage, type XUser } from './xPosts';
import { mergeSeen, nextRange, type Range, type SeenPost } from './xTimeline';

const SITE = process.env.EXPO_PUBLIC_X_SITE_URL ?? 'https://x.com';
const API = process.env.EXPO_PUBLIC_X_API_URL ?? 'https://api.x.com';

const PAGE_SIZE = 30;
const SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'offline.access'];

/** Must be registered, letter for letter, in the user's app on X. */
export const X_CALLBACK_URL = 'swipercleaner://callback';

const endpoints = {
  authorizationEndpoint: `${SITE}/i/oauth2/authorize`,
  tokenEndpoint: `${API}/2/oauth2/token`,
  revocationEndpoint: `${API}/2/oauth2/revoke`,
};

type Session = {
  clientId: string;
  accessToken: string;
  refreshToken?: string;
  userId: string;
  handle: string;
};

type Problem = { type?: string; title?: string; detail?: string };

const disconnected = () => new NetworkError('disconnected', 'X has signed you out.');

export class XNetwork implements Network {
  readonly id = 'x';
  readonly name = 'X';

  private session: Session | null = null;
  private refreshing: Promise<void> | null = null;
  private seen: SeenPost[] = [];
  private position: string | undefined;

  /** The app of the user on X, to connect again without typing it. */
  get clientId() {
    return this.session?.clientId ?? '';
  }

  async restore() {
    const stored = await secrets.getItem(SECRET_KEYS.X_SESSION);
    this.session = stored ? (JSON.parse(stored) as Session) : null;
    return this.session?.handle ?? null;
  }

  /** Opens X so the user can allow the app. Returns null when they close it instead. */
  async connect(clientId: string) {
    const request = new AuthRequest({ clientId, scopes: SCOPES, redirectUri: X_CALLBACK_URL });
    const result = await request.promptAsync(endpoints);
    if (result.type === 'error') {
      throw new NetworkError(
        'failed',
        result.error?.description ?? 'X did not give access to this account.',
      );
    }
    if (result.type !== 'success') return null;

    const tokens = await exchangeCodeAsync(
      {
        clientId,
        code: result.params.code ?? '',
        redirectUri: X_CALLBACK_URL,
        extraParams: { code_verifier: request.codeVerifier ?? '' },
      },
      endpoints,
    ).catch(error => {
      throw error instanceof TokenError
        ? new NetworkError('failed', error.message)
        : unreachable(this.name);
    });
    this.session = {
      clientId,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      userId: '',
      handle: '',
    };
    try {
      const { data } = await this.request<{ data: XUser }>('GET', '/2/users/me');
      await this.save({ userId: data.id, handle: data.username });
      return data.username;
    } catch (error) {
      this.session = null;
      throw error;
    }
  }

  async disconnect() {
    const session = this.session;
    this.session = null;
    await secrets.removeItem(SECRET_KEYS.X_SESSION);
    if (!session) return;
    await AsyncStorage.multiRemove([
      this.seenStorageKey(session.userId, true),
      this.seenStorageKey(session.userId, false),
    ]);
    // The account is already disconnected here, so X being unreachable changes nothing.
    await revokeAsync(
      { clientId: session.clientId, token: session.refreshToken ?? session.accessToken },
      endpoints,
    ).catch(() => undefined);
  }

  async loadPosts({ restart, includeReposts, isReviewed }: LoadOptions) {
    const storageKey = this.seenStorageKey(this.session?.userId ?? '', includeReposts);
    if (restart) {
      const stored = await AsyncStorage.getItem(storageKey);
      this.seen = stored ? (JSON.parse(stored) as SeenPost[]) : [];
      this.position = undefined;
    }

    for (;;) {
      const range = nextRange(this.seen, isReviewed, this.position);
      if (!range) return { posts: [], hasMore: false };

      const { entries, hasMore } = await this.fetchPosts(range, includeReposts);
      const page = entries.map(({ id, post }) => ({ id, key: post.key }));
      this.seen = mergeSeen(this.seen, range, page, hasMore);
      await AsyncStorage.setItem(storageKey, JSON.stringify(this.seen));

      this.position = page.at(-1)?.id ?? range.until ?? range.since;
      if (this.position === undefined) return { posts: [], hasMore: false };

      const posts = entries.map(({ post }) => post).filter(post => !isReviewed(post.key));
      if (posts.length > 0) return { posts, hasMore: true };
    }
  }

  async remove(post: Post) {
    if (post.isRepost) {
      await this.removeRepost(post.ref.id);
    } else {
      await this.request('DELETE', `/2/tweets/${post.ref.id}`);
    }
  }

  async repost(post: Post) {
    // X ignores a second repost of the same post, so an earlier one goes first.
    await this.removeRepost(post.ref.id).catch(error => {
      if (!(error instanceof NetworkError) || error.reason !== 'failed') throw error;
    });
    await this.request('POST', `/2/users/${this.session?.userId}/retweets`, {
      body: { tweet_id: post.ref.id },
    });
    return [repostKey(post.ref.id)];
  }

  private removeRepost(postId: string) {
    return this.request('DELETE', `/2/users/${this.session?.userId}/retweets/${postId}`);
  }

  private seenStorageKey(userId: string, includeReposts: boolean) {
    return `${STORAGE_KEYS.X_SEEN_PREFIX}${userId}:${includeReposts ? 'all' : 'posts'}`;
  }

  private async fetchPosts({ since, until }: Range, includeReposts: boolean) {
    const page = await this.request<XTimelinePage>(
      'GET',
      `/2/users/${this.session?.userId}/tweets`,
      {
        query: {
          ...TIMELINE_FIELDS,
          max_results: String(PAGE_SIZE),
          ...(since && { since_id: since }),
          ...(until && { until_id: until }),
          ...(!includeReposts && { exclude: 'retweets' }),
        },
      },
    );
    const entries = toPosts(page);
    return { entries, hasMore: !!page.meta?.next_token && entries.length > 0 };
  }

  private async request<T>(
    method: string,
    path: string,
    { query, body }: { query?: Record<string, string>; body?: unknown } = {},
    isRetry = false,
  ): Promise<T> {
    if (!this.session) throw disconnected();
    const { accessToken } = this.session;
    const search = query ? `?${new URLSearchParams(query)}` : '';
    let response: Response;
    try {
      response = await fetch(`${API}${path}${search}`, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw unreachable(this.name);
    }

    if (response.ok) return (await response.json()) as T;
    // Already deleted from somewhere else.
    if (response.status === 404 && method === 'DELETE') return {} as T;
    if (response.status === 401 && !isRetry) {
      await this.refresh(accessToken);
      return this.request<T>(method, path, { query, body }, true);
    }
    throw await this.toError(response);
  }

  private async toError(response: Response) {
    if (response.status === 401) return disconnected();
    if (response.status === 429) {
      return rateLimited(this.name, Number(response.headers.get('x-rate-limit-reset')));
    }
    const problem = (await response.json().catch(() => ({}))) as Problem;
    if (response.status === 402 || problem.type?.endsWith('/credits-depleted')) {
      return new NetworkError(
        'blocked',
        'Your X developer account has no credits left. Add some at console.x.com.',
      );
    }
    // A refusal about the app itself will be the same for every post.
    const isAboutApp = /\/(client-forbidden|missing-scopes|spend-cap-reached|usage-capped)$/;
    const reason: NetworkErrorReason =
      response.status >= 500 || isAboutApp.test(problem.type ?? '') ? 'blocked' : 'failed';
    return new NetworkError(
      reason,
      problem.detail ?? problem.title ?? `X answered with error ${response.status}.`,
    );
  }

  /** Access tokens last two hours. Several requests can find out at the same time. */
  private async refresh(expiredToken: string) {
    if (this.session?.accessToken !== expiredToken) return;
    this.refreshing ??= this.renewTokens().finally(() => {
      this.refreshing = null;
    });
    await this.refreshing;
  }

  private async renewTokens() {
    const { clientId, refreshToken } = this.session ?? {};
    if (!clientId || !refreshToken) throw disconnected();
    const tokens = await refreshAsync({ clientId, refreshToken }, endpoints).catch(error => {
      throw error instanceof TokenError ? disconnected() : unreachable(this.name);
    });
    await this.save({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken ?? refreshToken,
    });
  }

  private async save(changes: Partial<Session>) {
    if (!this.session) return;
    this.session = { ...this.session, ...changes };
    await secrets.setItem(SECRET_KEYS.X_SESSION, JSON.stringify(this.session));
  }
}
