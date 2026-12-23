export type Author = {
  name: string;
  handle: string;
  avatar?: string;
};

/** A post shown inside another one: the post it quotes or answers. */
export type EmbeddedPost = {
  author: Author;
  text: string;
  images: string[];
  embedded?: EmbeddedPost;
};

/** A post or repost to review, the same for every network. */
export type Post = EmbeddedPost & {
  /** Names the card, so a decision about it can be remembered. */
  key: string;
  /** What the network needs to act on the post. */
  ref: {
    /** The post itself, never the repost. */
    id: string;
    cid?: string;
    /** The user's own repost of it, when there is one. */
    repostId?: string;
  };
  url: string;
  createdAt: string;
  replies: number;
  reposts: number;
  likes: number;
  isRepost: boolean;
};
