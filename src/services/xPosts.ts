import type { EmbeddedPost, Post } from '../types/post';

/*
 * X renames "tweets" to "posts" in its API one endpoint at a time, and its
 * documentation still shows both. Every renamed field is read under either name.
 */
type XReference = { type: 'retweeted' | 'quoted' | 'replied_to'; id: string };

type XEntities = {
  urls?: Array<{ url: string; display_url?: string; media_key?: string }>;
};

type XMetrics = {
  reply_count?: number;
  like_count?: number;
  repost_count?: number;
  retweet_count?: number;
};

type XPost = {
  id: string;
  text: string;
  author_id?: string;
  created_at?: string;
  attachments?: { media_keys?: string[] };
  entities?: XEntities;
  public_metrics?: XMetrics;
  referenced_posts?: XReference[];
  referenced_tweets?: XReference[];
  note_post?: { text: string; entities?: XEntities };
  note_tweet?: { text: string; entities?: XEntities };
};

export type XUser = { id: string; name: string; username: string; profile_image_url?: string };

type XMedia = { media_key: string; url?: string; preview_image_url?: string };

export type XTimelinePage = {
  data?: XPost[];
  includes?: { users?: XUser[]; media?: XMedia[]; posts?: XPost[]; tweets?: XPost[] };
  meta?: { next_token?: string };
};

export const TIMELINE_FIELDS = {
  'post.fields': 'attachments,created_at,entities,note_post,public_metrics,text',
  expansions: 'attachments.media_keys,author_id,referenced_posts',
  'media.fields': 'preview_image_url,url',
  'user.fields': 'name,profile_image_url,username',
};

/** A repost is named after the post it repeats, because X removes it by that id. */
export const repostKey = (postId: string) => `x:repost:${postId}`;
export const isRepostKey = (key: string) => key.startsWith(repostKey(''));

const readText = (post: XPost) => {
  const full = post.note_post ?? post.note_tweet;
  let text = full?.text ?? post.text;
  for (const link of (full?.entities ?? post.entities)?.urls ?? []) {
    // The link X adds for a picture repeats what the card already shows.
    const isMedia = link.media_key || link.display_url?.startsWith('pic.');
    text = text.replace(link.url, isMedia ? '' : (link.display_url ?? link.url));
  }
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').trim();
};

/** Turns a page of X's timeline into cards, each with its own id in the timeline. */
export function toPosts({ data = [], includes = {} }: XTimelinePage) {
  const users = new Map(includes.users?.map(user => [user.id, user]));
  const media = new Map(includes.media?.map(item => [item.media_key, item]));
  const others = new Map((includes.posts ?? includes.tweets)?.map(post => [post.id, post]));

  const reference = (post: XPost, ...types: Array<XReference['type']>) =>
    (post.referenced_posts ?? post.referenced_tweets)?.find(({ type }) => types.includes(type));

  const toEmbedded = (post: XPost): EmbeddedPost => {
    const author = users.get(post.author_id ?? '');
    const embedded = reference(post, 'quoted') ?? reference(post, 'replied_to');
    const embeddedPost = embedded && others.get(embedded.id);
    return {
      author: {
        name: author?.name ?? '',
        handle: author?.username ?? '',
        avatar: author?.profile_image_url?.replace('_normal.', '_bigger.'),
      },
      text: readText(post),
      images: (post.attachments?.media_keys ?? []).flatMap(key => {
        const item = media.get(key);
        return item?.url ?? item?.preview_image_url ?? [];
      }),
      embedded: embeddedPost && toEmbedded(embeddedPost),
    };
  };

  return data.map((entry): { id: string; post: Post } => {
    const repeated = reference(entry, 'retweeted');
    const original = repeated && others.get(repeated.id);
    const source = original ?? entry;
    const id = repeated?.id ?? entry.id;
    const content = toEmbedded(source);

    if (repeated && !original) {
      // X no longer shows the original: all that is left is "RT @handle: text".
      const [, handle = '', text = content.text] = /^RT @(\w+): (.*)$/s.exec(content.text) ?? [];
      content.author = { name: '', handle };
      content.text = text;
    }

    return {
      id: entry.id,
      post: {
        ...content,
        network: 'x',
        key: repeated ? repostKey(id) : `x:${id}`,
        ref: { id, repostId: repeated && entry.id },
        url: `https://x.com/i/status/${id}`,
        createdAt: source.created_at ?? '',
        postedAt: Date.parse(entry.created_at ?? '') || 0,
        replies: source.public_metrics?.reply_count ?? 0,
        reposts: source.public_metrics?.repost_count ?? source.public_metrics?.retweet_count ?? 0,
        likes: source.public_metrics?.like_count ?? 0,
        isRepost: !!repeated,
        // An answer starts with the name of the one it answers.
        isReaction: !!reference(source, 'quoted', 'replied_to') || content.text.startsWith('@'),
      },
    };
  });
}
