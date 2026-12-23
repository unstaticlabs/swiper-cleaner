import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toPosts } from './xPosts.ts';

const users = [
  {
    id: '1',
    name: 'Alice',
    username: 'alice',
    profile_image_url: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg',
  },
  { id: '2', name: 'Bob', username: 'bob' },
];

const only = page => {
  const entries = toPosts(page);
  assert.equal(entries.length, 1);
  return entries[0];
};

test('reads a post with its picture, links and counts', () => {
  const { id, post } = only({
    data: [
      {
        id: '10',
        text: 'Q&amp;A tonight https://t.co/a https://t.co/b',
        author_id: '1',
        created_at: '2026-12-01T10:00:00.000Z',
        attachments: { media_keys: ['3_1'] },
        entities: {
          urls: [
            { url: 'https://t.co/a', display_url: 'example.com' },
            { url: 'https://t.co/b', display_url: 'pic.x.com/b', media_key: '3_1' },
          ],
        },
        public_metrics: { reply_count: 1, repost_count: 2, like_count: 3 },
      },
    ],
    includes: { users, media: [{ media_key: '3_1', url: 'https://pbs.twimg.com/media/1.jpg' }] },
  });
  assert.equal(id, '10');
  assert.equal(post.key, 'x:10');
  assert.equal(post.text, 'Q&A tonight example.com');
  assert.deepEqual(post.images, ['https://pbs.twimg.com/media/1.jpg']);
  assert.equal(post.author.avatar, 'https://pbs.twimg.com/profile_images/1/a_bigger.jpg');
  assert.deepEqual([post.replies, post.reposts, post.likes], [1, 2, 3]);
  assert.equal(post.isRepost, false);
});

for (const [names, references, others] of [
  ['new', 'referenced_posts', 'posts'],
  ['old', 'referenced_tweets', 'tweets'],
]) {
  test(`shows the original of a repost, with the ${names} field names`, () => {
    const { id, post } = only({
      data: [
        {
          id: '20',
          text: 'RT @bob: The beginning of a long…',
          author_id: '1',
          [references]: [{ type: 'retweeted', id: '5' }],
        },
      ],
      includes: {
        users,
        [others]: [
          {
            id: '5',
            text: 'The beginning of a long post',
            author_id: '2',
            created_at: '2025-01-01T00:00:00.000Z',
            attachments: { media_keys: ['7_1'] },
            public_metrics: { retweet_count: 9 },
          },
        ],
        media: [{ media_key: '7_1', preview_image_url: 'https://pbs.twimg.com/video/1.jpg' }],
      },
    });
    assert.equal(id, '20');
    assert.equal(post.key, 'x:repost:5');
    assert.deepEqual(post.ref, { id: '5', repostId: '20' });
    assert.equal(post.author.handle, 'bob');
    assert.equal(post.text, 'The beginning of a long post');
    assert.equal(post.createdAt, '2025-01-01T00:00:00.000Z');
    assert.deepEqual(post.images, ['https://pbs.twimg.com/video/1.jpg']);
    assert.equal(post.reposts, 9);
    assert.equal(post.isRepost, true);
  });
}

test('still shows a repost whose original is gone', () => {
  const { post } = only({
    data: [
      {
        id: '20',
        text: 'RT @bob: Two\nlines',
        author_id: '1',
        referenced_posts: [{ type: 'retweeted', id: '5' }],
      },
    ],
    includes: { users },
  });
  assert.deepEqual(post.author, { name: '', handle: 'bob' });
  assert.equal(post.text, 'Two\nlines');
  assert.equal(post.ref.id, '5');
});

test('shows the post it quotes, and the whole text of a long post', () => {
  const { post } = only({
    data: [
      {
        id: '30',
        text: 'Short…',
        note_post: { text: 'The whole text' },
        author_id: '1',
        referenced_posts: [{ type: 'quoted', id: '6' }],
      },
    ],
    includes: { users, posts: [{ id: '6', text: 'Quoted', author_id: '2' }] },
  });
  assert.equal(post.text, 'The whole text');
  assert.equal(post.embedded.text, 'Quoted');
  assert.equal(post.embedded.author.handle, 'bob');
});

test('reads an empty page', () => {
  assert.deepEqual(toPosts({ meta: {} }), []);
});
