import { AtpAgent } from '@atproto/api';
import { XRPCError, XRPCInvalidResponseError } from '@atproto/xrpc';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OLD_APP_PASSWORD_KEY, SECRET_KEYS, STORAGE_KEYS } from '../constants/storage';
import type { Post, Trace } from '../types/post';
import { toPost } from './blueskyPosts';
import { toTrace } from './feedCards';
import { fetchInTime } from './inTime';
import {
  type LoadOptions,
  type Network,
  NetworkError,
  notRepostedAgain,
  rateLimited,
  unreachable,
} from './network';
import { secrets } from './secrets';

const SERVICE = process.env.EXPO_PUBLIC_BLUESKY_URL ?? 'https://bsky.social';
const PAGE_SIZE = 30;

type Credentials = { handle: string; appPassword: string };

export class BlueskyNetwork implements Network {
  readonly id = 'bluesky';
  readonly name = 'Bluesky';

  private readonly agent = new AtpAgent({ service: SERVICE, fetch: fetchInTime });
  private credentials: Credentials | null = null;
  private cursor: string | undefined;

  async restore() {
    const handle = await AsyncStorage.getItem(STORAGE_KEYS.BLUESKY_HANDLE);
    const appPassword = await this.restorePassword();
    this.credentials = handle && appPassword ? { handle, appPassword } : null;
    return this.credentials?.handle ?? null;
  }

  async connect(handle: string, appPassword: string) {
    try {
      await this.agent.login({ identifier: handle, password: appPassword });
    } catch (error) {
      throw error instanceof XRPCError && error.status === 401
        ? new NetworkError('failed', 'This handle and app password do not match.')
        : this.toNetworkError(error);
    }
    await AsyncStorage.setItem(STORAGE_KEYS.BLUESKY_HANDLE, handle);
    await secrets.setItem(SECRET_KEYS.BLUESKY_APP_PASSWORD, appPassword);
    this.credentials = { handle, appPassword };
    return handle;
  }

  async disconnect() {
    this.credentials = null;
    await AsyncStorage.removeItem(STORAGE_KEYS.BLUESKY_HANDLE);
    await secrets.removeItem(SECRET_KEYS.BLUESKY_APP_PASSWORD);
    await this.agent.logout().catch(() => undefined);
  }

  async loadPosts({ restart, includeReposts, isReviewed }: LoadOptions) {
    let cursor = restart ? undefined : this.cursor;
    const reviewed: Trace[] = [];
    for (;;) {
      const { data } = await this.run(() =>
        this.agent.getAuthorFeed({
          actor: this.agent.session?.did ?? '',
          cursor,
          limit: PAGE_SIZE,
        }),
      );
      cursor = data.cursor;
      const loaded = data.feed.map(toPost);
      const posts = loaded.filter(
        ({ key, isRepost }) => (includeReposts || !isRepost) && !isReviewed(key),
      );
      reviewed.push(
        ...loaded.filter(({ key, isRepost }) => !isRepost && isReviewed(key)).map(toTrace),
      );
      if (posts.length > 0 || !cursor) {
        // Not before: after a problem, the pages already reviewed are read again.
        this.cursor = cursor;
        return { posts, reviewed, hasMore: !!cursor };
      }
    }
  }

  async remove(post: Post) {
    await this.run(() =>
      post.isRepost
        ? this.agent.deleteRepost(post.ref.repostId ?? '')
        : this.agent.deletePost(post.ref.id),
    );
  }

  async repost(post: Post) {
    const { id, cid = '', repostId } = post.ref;
    // Bluesky keeps the place of the first repost, so it goes before the new one.
    if (repostId) await this.run(() => this.agent.deleteRepost(repostId));
    try {
      const { uri } = await this.run(() => this.agent.repost(id, cid));
      return { key: uri.toLowerCase(), repostId: uri };
    } catch (error) {
      throw repostId ? notRepostedAgain(error) : error;
    }
  }

  /** Signs in the first time only: Bluesky allows few sign-ins a day. */
  private async run<T>(action: () => Promise<T>): Promise<T> {
    if (!this.credentials) throw this.disconnected();
    try {
      if (!this.agent.session) {
        const { handle, appPassword } = this.credentials;
        await this.agent.login({ identifier: handle, password: appPassword });
      }
      return await action();
    } catch (error) {
      throw this.toNetworkError(error);
    }
  }

  private toNetworkError(error: unknown) {
    if (!(error instanceof XRPCError)) return unreachable(this.name);
    if (error.status === 401) return this.disconnected();
    if (error.status === 429) {
      return rateLimited(this.name, Number(error.headers?.['ratelimit-reset'] ?? 0));
    }
    if (error instanceof XRPCInvalidResponseError) {
      return new NetworkError('failed', 'Bluesky sent an answer this app does not understand.');
    }
    // The client gives connection problems a status below 100.
    if (error.status < 100 || error.status >= 500) return unreachable(this.name);
    return new NetworkError('failed', error.message);
  }

  private disconnected() {
    return new NetworkError('disconnected', 'Bluesky has signed you out.');
  }

  /** The first version kept the app password outside the keychain: this moves it. */
  private async restorePassword() {
    const old = await AsyncStorage.getItem(OLD_APP_PASSWORD_KEY);
    if (!old) return secrets.getItem(SECRET_KEYS.BLUESKY_APP_PASSWORD);
    await secrets.setItem(SECRET_KEYS.BLUESKY_APP_PASSWORD, old);
    await AsyncStorage.removeItem(OLD_APP_PASSWORD_KEY);
    return old;
  }
}
