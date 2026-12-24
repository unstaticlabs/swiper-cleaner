/* eslint-env node */
/* eslint-disable no-console */

/**
 * Stands in for X and Bluesky on this computer, with made-up accounts, so the
 * app can be tried without an account and without paying X. See the README.
 *
 * It follows their published documentation, and refuses what they refuse.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { crc32, deflateSync } from 'node:zlib';

const PORT = Number(process.env.PORT ?? 8094);
const POSTS = Number(process.env.POSTS ?? 45);
/** X allows 50 deletions every 15 minutes. */
const X_WRITES = Number(process.env.X_WRITES ?? 50);
const HOST = `http://localhost:${PORT}`;

const TEXTS = [
  'New drawing on the wall of the studio',
  'Coffee first, then the whole day in the dark room',
  'I forgot how good this road is in winter',
  'Thank you @bobstone for the light in this one',
  'Three weeks of work, finally done &amp; framed',
  'Back in Lisbon for a few days',
];
/** Each network calls the same people by other names. */
const NAMES = { '@bobstone': '@bob.test' };
const MINUTE = 60 * 1000;
const day = (i, later = 0) =>
  new Date(Date.now() - (i + 1) * 20 * 60 * MINUTE + later * MINUTE).toISOString();
const picture = i => `${HOST}/picture/${i}.png`;

/** A picture of one color, made here so nothing is downloaded. */
const png = seed => {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const size = Buffer.alloc(4);
    const crc = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, crc]);
  };
  const side = 64;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 2], 8);
  const color = createHash('md5').update(String(seed)).digest().subarray(0, 3);
  const line = Buffer.concat([Buffer.from([0]), ...Array(side).fill(color)]);
  const lines = Buffer.concat(Array(side).fill(line));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(lines)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

// X

const users = {
  1: { id: '1', name: 'Alice Martin', username: 'alice_draws' },
  2: { id: '2', name: 'Bob Stone', username: 'bobstone' },
};
for (const user of Object.values(users)) user.profile_image_url = picture(`user${user.id}`);

const x = { posts: new Map(), writes: 0, resetAt: 0, codes: new Map(), access: '', refresh: '' };
const bill = { read: 0, deleted: 0, reposted: 0 };

const addXPost = (id, post) => x.posts.set(String(id), { id: String(id), ...post });
for (let i = 0; i < POSTS; i++) {
  const id = 2_000_000_000_000_000_000n - BigInt(i) * 1_000_000_000_000n;
  const metrics = { reply_count: i % 4, repost_count: i % 7, like_count: (i * 13) % 90 };
  const post = {
    text: TEXTS[i % TEXTS.length],
    author_id: '1',
    created_at: day(i),
    public_metrics: metrics,
  };
  if (i % 5 === 2) {
    const original = `10${i}`;
    addXPost(original, { ...post, author_id: '2', created_at: day(i + 30), media: `x${i}` });
    addXPost(id, {
      ...post,
      text: `RT @bobstone: ${post.text}`,
      referenced_posts: [{ type: 'retweeted', id: original }],
    });
  } else {
    addXPost(id, i % 2 ? post : { ...post, media: `x${i}` });
  }
}

const X_FIELDS = {
  'post.fields':
    'attachments,author_id,created_at,entities,id,note_post,public_metrics,referenced_posts,text',
  expansions: 'attachments.media_keys,author_id,referenced_posts',
  'media.fields': 'alt_text,height,media_key,preview_image_url,type,url,width',
  'user.fields': 'id,name,profile_image_url,username',
};

const isAliceEntry = post => post.author_id === '1';

const xTimeline = query => {
  const allowed = [...Object.keys(X_FIELDS), 'max_results', 'since_id', 'until_id'];
  for (const [name, value] of query) {
    const known = X_FIELDS[name]?.split(',');
    if (!allowed.includes(name) || value.split(',').some(item => known && !known.includes(item))) {
      return [400, { title: 'Invalid Request', detail: `Not a parameter: ${name}=${value}` }];
    }
  }
  const size = Number(query.get('max_results') ?? 10);
  if (size < 5 || size > 100) return [400, { title: 'Invalid Request', detail: 'max_results' }];

  const since = BigInt(query.get('since_id') ?? 0);
  const until = BigInt(query.get('until_id') ?? '9999999999999999999');
  const found = [...x.posts.values()]
    .filter(isAliceEntry)
    .filter(({ id }) => BigInt(id) > since && BigInt(id) < until)
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? 1 : -1));
  const page = found.slice(0, size);
  bill.read += page.length;
  if (page.length === 0) return [200, { meta: { result_count: 0 } }];

  const originals = page.flatMap(post => x.posts.get(post.referenced_posts?.[0].id) ?? []);
  const media = [...page, ...originals].flatMap(post => post.media ?? []);
  const toJson = ({ media: key, ...post }) => ({
    ...post,
    ...(key && { attachments: { media_keys: [key] } }),
  });
  return [
    200,
    {
      data: page.map(toJson),
      includes: {
        users: Object.values(users),
        posts: originals.map(toJson),
        media: media.map(key => ({ media_key: key, type: 'photo', url: picture(key) })),
      },
      meta: { result_count: page.length, ...(found.length > size && { next_token: 'more' }) },
    },
  ];
};

const newTokens = () => {
  x.access = randomUUID();
  x.refresh = randomUUID();
  return [
    200,
    {
      token_type: 'bearer',
      expires_in: 7200,
      access_token: x.access,
      refresh_token: x.refresh,
      scope: 'tweet.read tweet.write users.read offline.access',
    },
  ];
};

const xToken = body => {
  if (body.get('grant_type') === 'refresh_token') {
    // A refresh token is only good once.
    return body.get('refresh_token') === x.refresh
      ? newTokens()
      : [400, { error: 'invalid_request', error_description: 'The token is not valid.' }];
  }
  const asked = x.codes.get(body.get('code'));
  x.codes.delete(body.get('code'));
  const proof = createHash('sha256')
    .update(body.get('code_verifier') ?? '')
    .digest('base64url');
  return asked?.challenge === proof &&
    asked.clientId === body.get('client_id') &&
    asked.redirectUri === body.get('redirect_uri')
    ? newTokens()
    : [
        400,
        { error: 'invalid_request', error_description: 'The authorization code is not valid.' },
      ];
};

const xAuthorize = query => {
  const code = randomUUID();
  x.codes.set(code, {
    challenge: query.get('code_challenge'),
    clientId: query.get('client_id'),
    redirectUri: query.get('redirect_uri'),
  });
  const back = `${query.get('redirect_uri')}?state=${query.get('state')}&code=${code}`;
  return `<meta name="viewport" content="width=device-width">
    <body style="font: 20px system-ui; padding: 2em"><h1>Test X</h1>
    <p>Asks for: ${query.get('scope')}</p><p><a href="${back}">Authorize app</a></p>`;
};

const xWrite = (method, path, body) => {
  if (Date.now() / 1000 > x.resetAt) {
    x.resetAt = Math.ceil(Date.now() / 1000) + 15 * 60;
    x.writes = 0;
  }
  if (++x.writes > X_WRITES) {
    return [429, { title: 'Too Many Requests' }, { 'x-rate-limit-reset': x.resetAt }];
  }
  const id = path.split('/').pop();
  if (method === 'DELETE' && path.startsWith('/2/tweets/')) {
    x.posts.delete(id);
    bill.deleted++;
    return [200, { data: { deleted: true } }];
  }
  const source = method === 'POST' ? body.tweet_id : id;
  const existing = [...x.posts.values()].find(
    post => isAliceEntry(post) && post.referenced_posts?.[0].id === source,
  );
  if (method === 'DELETE') {
    if (existing) x.posts.delete(existing.id);
    bill.deleted++;
    return [200, { data: { retweeted: false } }];
  }
  if (!x.posts.has(source)) return [404, { title: 'Not Found', detail: 'This post is gone.' }];
  if (!existing) {
    const newest = [...x.posts.keys()].map(BigInt).reduce((a, b) => (a > b ? a : b));
    addXPost(newest + 1_000_000_000_000n, {
      text: `RT @${users[x.posts.get(source).author_id].username}: …`,
      author_id: '1',
      created_at: new Date().toISOString(),
      referenced_posts: [{ type: 'retweeted', id: source }],
    });
  }
  bill.reposted++;
  return [200, { data: { rest_id: source, retweeted: true } }];
};

const answerX = (method, { pathname, searchParams }, headers, body) => {
  const outage = [503, { title: 'Service Unavailable', status: 503 }];
  if (pathname === '/2/oauth2/token') {
    return x.isDown ? outage : xToken(new URLSearchParams(body));
  }
  if (pathname === '/2/oauth2/revoke') return [200, { revoked: true }];
  if (headers.authorization !== `Bearer ${x.access}`) {
    return [401, { title: 'Unauthorized', status: 401, detail: 'Unauthorized' }];
  }
  if (x.isDown) return outage;
  if (pathname === '/2/users/me') return [200, { data: users[1] }];
  if (method === 'GET' && pathname === '/2/users/1/tweets') return xTimeline(searchParams);
  if (method !== 'GET') return xWrite(method, pathname, body && JSON.parse(body));
  return [404, { title: 'Not Found' }];
};

// Bluesky

/** The app never opens it, but its form is checked. */
const CID = 'bafyreigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi';
const DID = 'did:plc:alicealicealicealicealic';
const author = { did: DID, handle: 'alice.test', displayName: 'Alice Martin' };
author.avatar = picture('user1');
const bob = {
  did: 'did:plc:bobbobbobbobbobbobbobbob',
  handle: 'bob.test',
  displayName: 'Bob Stone',
};
bob.avatar = picture('user2');

const TEXTS_ON_BLUESKY = [
  'Only here: the sketch that nobody liked',
  'What are you all drawing this week?',
  'The rain stopped just in time',
];

let feed = Array.from({ length: POSTS }, (_, i) => {
  const isRepost = i % 5 === 3;
  // Like a tool that copies the posts of X, a little later. The others are only here.
  const isCopy = i % 5 < 2;
  const by = isRepost ? bob : author;
  const text = isCopy ? TEXTS[i % TEXTS.length] : TEXTS_ON_BLUESKY[i % TEXTS_ON_BLUESKY.length];
  const media = isCopy ? i % 2 === 0 && `x${i}` : i % 2 && `b${i}`;
  const uri = `at://${by.did}/app.bsky.feed.post/3post${i}`;
  return {
    post: {
      $type: 'app.bsky.feed.defs#postView',
      uri,
      cid: CID,
      author: by,
      record: {
        $type: 'app.bsky.feed.post',
        text: text.replace('&amp;', '&').replace(/@\w+/g, name => NAMES[name]),
        createdAt: day(i, 25),
      },
      ...(media && {
        embed: {
          $type: 'app.bsky.embed.images#view',
          images: [{ thumb: picture(media), fullsize: picture(media), alt: '' }],
        },
      }),
      replyCount: i % 3,
      repostCount: i % 5,
      likeCount: (i * 7) % 60,
      indexedAt: day(i, 25),
      viewer: isRepost ? { repost: `at://${DID}/app.bsky.feed.repost/3repost${i}` } : {},
    },
    ...(isRepost && {
      reason: { $type: 'app.bsky.feed.defs#reasonRepost', by: author, indexedAt: day(i, 25) },
    }),
  };
});
// Bob's posts stay on Bluesky when Alice removes her repost of them.
const blueskyPosts = new Map(feed.map(({ post }) => [post.uri, post]));

const token = seconds => {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none' })}.${encode({ exp: Math.floor(Date.now() / 1000) + seconds })}.`;
};
const blueskySession = () => ({
  did: DID,
  handle: author.handle,
  active: true,
  accessJwt: token(7200),
  refreshJwt: token(86400),
});

const answerBluesky = (method, searchParams, body) => {
  switch (method) {
    case 'com.atproto.server.createSession':
      return body.password === 'test-app-password'
        ? [200, blueskySession()]
        : [401, { error: 'AuthenticationRequired', message: 'Invalid identifier or password' }];
    case 'com.atproto.server.refreshSession':
      return [200, blueskySession()];
    case 'com.atproto.server.deleteSession':
      return [200, {}];
    case 'app.bsky.feed.getAuthorFeed': {
      const start = Number(searchParams.get('cursor') ?? 0);
      const end = start + Number(searchParams.get('limit'));
      return [
        200,
        { feed: feed.slice(start, end), ...(end < feed.length && { cursor: String(end) }) },
      ];
    }
    case 'com.atproto.repo.deleteRecord': {
      const uri = `at://${DID}/${body.collection}/${body.rkey}`;
      feed = feed.filter(({ post, reason }) => (reason ? post.viewer.repost : post.uri) !== uri);
      return [200, {}];
    }
    case 'com.atproto.repo.createRecord': {
      const uri = `at://${DID}/${body.collection}/${Date.now()}`;
      const post = blueskyPosts.get(body.record.subject.uri);
      const reason = {
        $type: 'app.bsky.feed.defs#reasonRepost',
        by: author,
        indexedAt: new Date().toISOString(),
      };
      feed.unshift({ post: { ...post, viewer: { repost: uri } }, reason });
      return [200, { uri, cid: CID }];
    }
    default:
      return [404, { error: 'MethodNotImplemented', message: method }];
  }
};

createServer(async (request, response) => {
  const url = new URL(request.url, HOST);
  let body = '';
  for await (const part of request) body += part;

  if (url.pathname.startsWith('/picture/')) {
    response.writeHead(200, { 'Content-Type': 'image/png' }).end(png(url.pathname));
    return;
  }
  if (url.pathname === '/i/oauth2/authorize') {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(xAuthorize(url.searchParams));
    return;
  }
  // Ends the access token now, instead of in two hours.
  if (url.pathname === '/expire') x.access = '';
  // X stops answering, or answers again.
  if (url.pathname === '/down') x.isDown = !x.isDown;

  const [status, answer, headers] =
    url.pathname === '/expire' || url.pathname === '/down'
      ? [200, {}]
      : url.pathname.startsWith('/xrpc/')
        ? answerBluesky(url.pathname.slice(6), url.searchParams, body && JSON.parse(body))
        : answerX(request.method, url, request.headers, body);
  response
    .writeHead(status, { 'Content-Type': 'application/json', ...headers })
    .end(JSON.stringify(answer));

  const range = ['since_id', 'until_id', 'cursor']
    .flatMap(name => (url.searchParams.has(name) ? `${name}=${url.searchParams.get(name)}` : []))
    .join(' ');
  console.log(status, request.method, url.pathname, range, `X bill: ${JSON.stringify(bill)}`);
}).listen(PORT, () => console.log(`X and Bluesky stand-in on ${HOST}`));
