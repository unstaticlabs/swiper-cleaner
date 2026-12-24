import type { AppBskyFeedDefs } from '@atproto/api';
import type { EmbeddedPost, Post } from '../types/post';

type PostView = AppBskyFeedDefs.PostView;
type Embed = { $type?: string } & Record<string, unknown>;
type QuotedView = {
  author?: PostView['author'];
  value?: { text?: string };
  embeds?: Embed[];
};

const toAuthor = (author: PostView['author']) => ({
  name: author.displayName ?? '',
  handle: author.handle,
  avatar: author.avatar,
});

const readImages = (embed?: Embed): string[] => {
  switch (embed?.$type) {
    case 'app.bsky.embed.images#view':
      return (embed.images as Array<{ thumb: string }>).map(({ thumb }) => thumb);
    case 'app.bsky.embed.video#view':
      return embed.thumbnail ? [embed.thumbnail as string] : [];
    case 'app.bsky.embed.recordWithMedia#view':
      return readImages(embed.media as Embed);
    default:
      return [];
  }
};

const readQuote = (embed?: Embed): EmbeddedPost | undefined => {
  const record =
    embed?.$type === 'app.bsky.embed.recordWithMedia#view'
      ? (embed.record as Embed).record
      : embed?.$type === 'app.bsky.embed.record#view'
        ? embed.record
        : undefined;
  // A quoted post that was deleted or blocked has no author.
  const quoted = record as QuotedView | undefined;
  if (!quoted?.author || !quoted.value) return undefined;
  return {
    author: toAuthor(quoted.author),
    text: quoted.value.text ?? '',
    images: readImages(quoted.embeds?.[0]),
  };
};

const toEmbedded = (view: unknown): EmbeddedPost | undefined => {
  const post = view as PostView | undefined;
  // An answered post that was deleted or blocked has another type.
  if (post?.$type !== 'app.bsky.feed.defs#postView') return undefined;
  return {
    author: toAuthor(post.author),
    text: (post.record as { text?: string }).text ?? '',
    images: readImages(post.embed as Embed),
  };
};

export function toPost({ post, reason, reply }: AppBskyFeedDefs.FeedViewPost): Post {
  const isRepost = reason?.$type === 'app.bsky.feed.defs#reasonRepost';
  const { indexedAt } = isRepost ? (reason as AppBskyFeedDefs.ReasonRepost) : post;
  const repostId = post.viewer?.repost;
  const record = post.record as {
    text?: string;
    createdAt?: string;
    reply?: unknown;
    embed?: { $type?: string };
  };
  const createdAt = record.createdAt ?? post.indexedAt;
  const parent = toEmbedded(reply?.parent);
  const root = toEmbedded(reply?.root);

  return {
    network: 'bluesky',
    key: (isRepost && repostId ? repostId : post.uri).toLowerCase(),
    ref: { id: post.uri, cid: post.cid, repostId },
    url: `https://bsky.app/profile/${post.author.did}/post/${post.uri.split('/').pop()}`,
    author: toAuthor(post.author),
    text: record.text ?? '',
    images: readImages(post.embed as Embed),
    embedded:
      readQuote(post.embed as Embed) ??
      (parent && {
        ...parent,
        // In a direct answer to the first post, both are the same one.
        embedded: reply?.parent.uri === reply?.root.uri ? undefined : root,
      }),
    createdAt,
    // Like Bluesky, which puts a post dated in the future where it received it.
    postedAt: Date.parse(isRepost || createdAt > indexedAt ? indexedAt : createdAt) || 0,
    replies: post.replyCount ?? 0,
    reposts: post.repostCount ?? 0,
    likes: post.likeCount ?? 0,
    isRepost,
    isReaction: !!record.reply || !!record.embed?.$type?.startsWith('app.bsky.embed.record'),
  };
}
