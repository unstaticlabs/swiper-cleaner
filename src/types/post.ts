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

export type NetworkId = 'bluesky' | 'x';

/** A post or repost to review, the same for every network. */
export type Post = EmbeddedPost & {
  network: NetworkId;
  /** Names the post, so a decision about it can be remembered. */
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
  /** When the author wrote it. */
  createdAt: string;
  /** Its place among the others: for a repost, when the user made it. */
  postedAt: number;
  replies: number;
  reposts: number;
  likes: number;
  isRepost: boolean;
  /** Answers or quotes another post, even one that is no longer there. */
  isReaction: boolean;
};

/** What is remembered of a post to tell which one another post is the copy of. */
export type Trace = {
  network: NetworkId;
  key: string;
  postedAt: number;
  /** Stands for its text without names and links. Empty when nothing is left. */
  words: string;
};

/** What is reviewed at once: a post, with its copy on the other network when it has one. */
export type Card = {
  id: string;
  copies: Post[];
};
