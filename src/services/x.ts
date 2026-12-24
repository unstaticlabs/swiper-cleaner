import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AuthRequest,
  exchangeCodeAsync,
  refreshAsync,
  revokeAsync,
  TokenError,
  type TokenResponse,
} from 'expo-auth-session';
import { SECRET_KEYS, STORAGE_KEYS } from '../constants/storage';
import type { Post, Trace } from '../types/post';
import { toTrace } from './feedCards';
import { fetchInTime, inTime } from './inTime';
import {
  type LoadOptions,
  type Network,
  NetworkError,
  notRepostedAgain,
  rateLimited,
  unreachable,
} from './network';
import { secrets } from './secrets';
import {
  isRepostKey,
  repostKey,
  TIMELINE_FIELDS,
  toPosts,
  type XTimelinePage,
  type XUser,
} from './xPosts';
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

    const tokens = await this.readTokens(
      exchangeCodeAsync(
        {
          clientId,
          code: result.params.code ?? '',
          redirectUri: X_CALLBACK_URL,
          extraParams: { code_verifier: request.codeVerifier ?? '' },
        },
        endpoints,
      ),
      refusal => new NetworkError('failed', refusal.message),
    );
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
    // The account is already disconnected here, so X being unreachable changes nothing.
    await inTime(
      revokeAsync(
        { clientId: session.clientId, token: session.refreshToken ?? session.accessToken },
        endpoints,
      ),
    ).catch(() => undefined);
  }

  async loadPosts({ restart, includeReposts, isReviewed }: LoadOptions) {
    const storageKey = STORAGE_KEYS.X_SEEN_PREFIX + (this.session?.userId ?? '');
    // Reposts are loaded once even when they are not shown, so the list of posts has no holes.
    const isDone = (key: string) => isReviewed(key) || (!includeReposts && isRepostKey(key));
    const reviewed: Trace[] = [];
    if (restart) {
      const stored = await AsyncStorage.getItem(storageKey);
      this.seen = stored ? (JSON.parse(stored) as SeenPost[]) : [];
      this.position = undefined;
      for (const { key, postedAt, words } of this.seen) {
        if (words && isReviewed(key)) reviewed.push({ network: this.id, key, postedAt, words });
      }
    }

    for (;;) {
      const range = nextRange(this.seen, isDone, this.position);
      if (!range) return { posts: [], reviewed, hasMore: false };

      const { entries, hasMore } = await this.fetchPosts(range);
      const page = entries.map(({ id, post }) => {
        const { key, postedAt, words } = toTrace(post);
        return { id, key, postedAt, words: post.isRepost ? '' : words };
      });
      this.seen = mergeSeen(this.seen, range, page, hasMore);
      await AsyncStorage.setItem(storageKey, JSON.stringify(this.seen));

      this.position = page.at(-1)?.id ?? range.until ?? range.since;
      if (this.position === undefined) return { posts: [], reviewed, hasMore: false };

      const posts = entries.map(({ post }) => post).filter(post => !isDone(post.key));
      if (posts.length > 0) return { posts, reviewed, hasMore: true };
    }
  }

  async remove(post: Post) {
    if (post.isRepost) {
      await this.removeRepost(post.ref.id);
    } else {
      const { data } = await this.request<{ data?: { deleted?: boolean } }>(
        'DELETE',
        `/2/tweets/${post.ref.id}`,
      );
      if (data?.deleted === false) {
        throw new NetworkError('failed', 'X did not delete a post.');
      }
    }
  }

  async repost(post: Post) {
    // X ignores a second repost of the same post, so an earlier one goes first.
    await this.removeRepost(post.ref.id).catch(error => {
      if (!(error instanceof NetworkError) || error.reason !== 'failed') throw error;
    });
    await this.request('POST', `/2/users/${this.session?.userId}/retweets`, {
      body: { tweet_id: post.ref.id },
    }).catch(error => {
      throw notRepostedAgain(error);
    });
    return { key: repostKey(post.ref.id) };
  }

  private removeRepost(postId: string) {
    return this.request('DELETE', `/2/users/${this.session?.userId}/retweets/${postId}`);
  }

  private async fetchPosts({ since, until }: Range) {
    const page = await this.request<XTimelinePage>(
      'GET',
      `/2/users/${this.session?.userId}/tweets`,
      {
        query: {
          ...TIMELINE_FIELDS,
          max_results: String(PAGE_SIZE),
          ...(since && { since_id: since }),
          ...(until && { until_id: until }),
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
      response = await fetchInTime(`${API}${path}${search}`, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.ok) return (await response.json()) as T;
    } catch {
      throw unreachable(this.name);
    }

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
    if (response.status >= 500) return unreachable(this.name);
    const problem = (await response.json().catch(() => ({}))) as Problem;
    if (response.status === 402 || problem.type?.endsWith('/credits-depleted')) {
      return new NetworkError(
        'blocked',
        'Your X developer account has no credits left. Add some at console.x.com.',
      );
    }
    // A refusal about the app itself will be the same for every post.
    const isAboutApp = /\/(client-forbidden|missing-scopes|spend-cap-reached|usage-capped)$/;
    return new NetworkError(
      isAboutApp.test(problem.type ?? '') ? 'blocked' : 'failed',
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
    const tokens = await this.readTokens(
      refreshAsync({ clientId, refreshToken }, endpoints),
      disconnected,
    );
    await this.save({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken ?? refreshToken,
    });
  }

  /** An answer without a token means that X has a problem, unless it says it refuses. */
  private async readTokens(
    answer: Promise<TokenResponse>,
    onRefused: (refusal: TokenError) => NetworkError,
  ) {
    const tokens = await inTime(answer).catch(error => {
      throw error instanceof TokenError ? onRefused(error) : unreachable(this.name);
    });
    if (!tokens.accessToken) throw unreachable(this.name);
    return tokens;
  }

  private async save(changes: Partial<Session>) {
    if (!this.session) return;
    this.session = { ...this.session, ...changes };
    await secrets.setItem(SECRET_KEYS.X_SESSION, JSON.stringify(this.session));
  }
}
