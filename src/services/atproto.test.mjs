import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { schemas } = require('@atproto/api');
const { isValidDidDoc } = require('@atproto/common-web');
const { parseLexiconDoc } = require('@atproto/lexicon');

test('the Bluesky schemas still parse', () => {
  for (const schema of schemas) parseLexiconDoc(schema);
});

test('a sign-in answer is still read', () => {
  for (const serviceEndpoint of ['https://pds.example', { uri: 'https://pds.example' }]) {
    const service = [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint }];
    assert.equal(isValidDidDoc({ id: 'did:plc:x', service }), true);
  }
});

test('a malformed document is refused', () => {
  assert.equal(isValidDidDoc({ id: 1 }), false);
});
