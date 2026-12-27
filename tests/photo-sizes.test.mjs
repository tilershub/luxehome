import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { photoSizes, projectCover, shareImage } from '../src/lib/photo-sizes.mjs';

const live = 'https://luxehome.lk/media/projects/some-project/PH-004-532079d500ee';
test('published photos use their stored phone sizes', () => {
  assert.equal(photoSizes(`${live}-large.webp`).small, `${live}-small.webp`);
  assert.match(photoSizes(`${live}-large.webp`).srcset, /-small\.webp 480w, .*-medium\.webp 960w/);
});
test('other addresses are left untouched', () => {
  const url = 'https://i.ytimg.com/vi/abc/hq.jpg';
  assert.deepEqual(photoSizes(url), { small: url, medium: url, share: url, srcset: undefined });
  assert.equal(photoSizes(null), null);
  assert.equal(shareImage(null), undefined);
});
test('every archive photo has its phone sizes and a light share picture', () => {
  for (const file of readdirSync('public/archive/media').filter((f) => /^[0-9a-f]{64}\.webp$/.test(f))) {
    const { small, medium, share } = photoSizes(`/archive/media/${file}`);
    for (const url of [small, medium, share]) assert.ok(existsSync(`public${url}`), url);
    assert.ok(readFileSync(`public${share}`).length < 300_000, share);
  }
});
test('a cover is the finished photo, then the original room, then the newest site photo, never a drawing', () => {
  const gallery = [{ kind: 'layout', image_url: 'plan', taken_on: '2026-12-30', sort_order: 0 }, { kind: 'progress', image_url: 'old', taken_on: '2026-12-01', sort_order: 0 }, { kind: 'evidence', image_url: 'new', taken_on: '2026-12-24', sort_order: 0 }];
  assert.equal(projectCover({ after_image_url: 'a', before_image_url: 'b', gallery }), 'a');
  assert.equal(projectCover({ after_image_url: null, before_image_url: 'b', gallery }), 'b');
  assert.equal(projectCover({ gallery }), 'new');
  assert.equal(projectCover({ gallery: [gallery[0]] }), null);
});
test('page addresses are served without a trailing slash', () => assert.match(readFileSync('wrangler.jsonc', 'utf8'), /"html_handling": "drop-trailing-slash"/));
