import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';

function build(output, settings) {
  const env = { ...process.env };
  delete env.DIGEST_BASE_PATH;
  delete env.DIGEST_DEMO;
  delete env.DIGEST_EDITIONS_DIR;
  return spawnSync('npm', ['run', 'build', '--', '--outDir', output], {
    env: { ...env, ...settings },
    encoding: 'utf8',
  });
}

function buildSite(output, settings) {
  const result = build(output, settings);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

function page(output, route = '') {
  return readFileSync(join(output, route, 'index.html'), 'utf8');
}

function assertInOrder(html, values) {
  let offset = 0;
  for (const value of values) {
    const index = html.indexOf(value, offset);
    assert.ok(index >= 0, `Missing or out of order: ${value}`);
    offset = index + value.length;
  }
}

test('demo opens on the latest edition and links every date beneath the base path', (t) => {
  const output = mkdtempSync(join(process.cwd(), '.test-dist-'));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  buildSite(output, { DIGEST_DEMO: '1', DIGEST_BASE_PATH: '/ai-digest' });

  const home = page(output);
  assert.match(home, /December 30, 2026/);
  assert.match(home, /A test runner shows which agent tools changed between replays/);
  assert.match(home, /href="\/ai-digest\/archive\//);
  assert.match(home, /href="\/ai-digest\/editions\/2026-12-30\//);
  assert.match(home, /href="\/ai-digest\/_astro\/[^"]+\.css"/);

  const archive = page(output, 'archive');
  const dates = ['2026-12-30', '2026-12-29', '2026-12-28'];
  assertInOrder(archive, dates.map((date) => `href="/ai-digest/editions/${date}/"`));
  const dated = dates.map((date) => page(output, `editions/${date}`));
  assert.match(dated[0], /A test runner shows which agent tools changed between replays/);
  assert.match(dated[2], /No qualifying discussions in this window\./);
  for (const html of [home, archive, ...dated]) {
    assert.match(html, /Sample edition data/);
    assert.match(html, /href="\/ai-digest\/"[^>]*>Latest<\/a>/);
    assert.match(html, /href="\/ai-digest\/archive\/"[^>]*>Archive<\/a>/);
    assert.doesNotMatch(html, /<script\b/);
  }
});

function testDirectories(t) {
  const root = mkdtempSync(join(tmpdir(), 'digest-editions-'));
  const output = mkdtempSync(join(process.cwd(), '.test-dist-'));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(output, { recursive: true, force: true });
  });
  return { root, output };
}

function copyEdition(input, fixture, date) {
  const file = join(input, `${date}.md`);
  copyFileSync(new URL(`./fixtures/${fixture}-edition.md`, import.meta.url), file);
  return file;
}

test('real builds render all stories and citations and replace previous output', (t) => {
  const { root, output } = testDirectories(t);
  const input = join(root, 'editions');
  mkdirSync(input);
  const long = copyEdition(input, 'long', '2026-11-20');
  copyEdition(input, 'citation', '2026-11-19');
  writeFileSync(join(input, 'notes.txt'), 'Internal notes');
  copyEdition(input, 'long', '2026-11-31');
  symlinkSync(long, join(input, '2026-11-25.md'));
  mkdirSync(join(input, '2026-11-24.md'));
  copyEdition(join(input, '2026-11-24.md'), 'long', '2026-11-23');

  buildSite(output, { DIGEST_DEMO: '1' });
  assert.ok(existsSync(join(output, 'editions/2026-12-30/index.html')));

  buildSite(output, { DIGEST_EDITIONS_DIR: input });
  assert.deepEqual(readdirSync(join(output, 'editions')).sort(), ['2026-11-19', '2026-11-20']);
  const home = page(output);
  assert.match(home, /November 20, 2026/);
  assert.match(home, /Window \(UTC\): 2026-11-19T09:00:00Z to 2026-11-20T09:00:00Z\./);
  assert.match(home, /Hacker News discussion evidence is included\. No usable X discussion evidence in this edition\./);
  for (const html of [home, page(output, 'editions/2026-11-20')]) {
    assert.deepEqual([...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((match) => match[1]), [
      'Video labeling gains an offline mode',
      'Agents trade notes on retry limits',
      'A retrieval benchmark adds a time split',
      'Speech tool exports annotated transcripts',
      'Builders share local model profiles',
      'A cache tool measures duplicate prompts',
    ]);
    assertInOrder(html, [
      'https://example.net/video?thread=9&amp;order=old">Discussion 1',
      'https://example.net/video/thread-2">Discussion 2',
      'https://example.net/video/release">Primary source 1',
      'https://example.net/video/manual">Primary source 2',
      'https://example.net/agents/thread">Discussion',
      'https://example.net/agents/notes">Primary source',
      'https://example.net/retrieval/thread">Discussion',
      'https://example.net/speech/thread">Discussion',
      'https://example.net/speech/release">Primary source',
      'https://example.net/profiles/thread">Discussion',
      'https://example.net/cache/thread">Discussion',
      'https://example.net/cache/release">Primary source',
    ]);
    assert.equal([...html.matchAll(/href="https:\/\/example\.net\//g)].length, 12);
  }

  const archive = page(output, 'archive');
  assertInOrder(archive, ['href="/editions/2026-11-20/"', 'href="/editions/2026-11-19/"']);
  const citation = page(output, 'editions/2026-11-19');
  assert.match(citation, /href="https:\/\/example\.net\/citation\?thread=9&amp;order=old">Discussion/);
  assert.deepEqual([...citation.matchAll(/href="((?!\/)[^"]+)"/g)].map((match) => match[1]), [
    'https://example.net/citation?thread=9&amp;order=old',
  ]);
  assert.doesNotMatch(citation, /<(em|iframe|img)\b/);
  for (const html of [home, archive, citation, page(output, 'editions/2026-11-20')]) {
    assert.doesNotMatch(html, /Internal notes|Sample edition data|Ternbench|2026-12-30/);
  }

  copyEdition(input, 'quiet', '2026-11-21');
  buildSite(output, { DIGEST_EDITIONS_DIR: input });
  const quiet = page(output);
  assert.match(quiet, /November 21, 2026/);
  assert.match(quiet, /No qualifying discussions in this window\./);
  assert.doesNotMatch(quiet, /<article\b|No editions yet/);
  assertInOrder(page(output, 'archive'), ['2026-11-21', '2026-11-20', '2026-11-19']);

  buildSite(output, { DIGEST_DEMO: '1' });
  assert.deepEqual(readdirSync(join(output, 'editions')).sort(), ['2026-12-28', '2026-12-29', '2026-12-30']);
});

test('an empty input builds only the home and archive', (t) => {
  const { root, output } = testDirectories(t);
  buildSite(output, { DIGEST_EDITIONS_DIR: root });
  assert.equal(existsSync(join(output, 'editions')), false);
  for (const route of ['', 'archive']) {
    const html = page(output, route);
    assert.match(html, /No editions yet/);
    assert.doesNotMatch(html, /No qualifying discussions|Sample edition data/);
  }
});

test('misconfigured inputs and unreadable editions return actionable errors', (t) => {
  const { root, output } = testDirectories(t);
  const cases = [
    [{}, /Set exactly one build input/],
    [{ DIGEST_DEMO: '1', DIGEST_EDITIONS_DIR: root }, /Set exactly one build input/],
    [{ DIGEST_DEMO: '0' }, /DIGEST_DEMO=1/],
    [{ DIGEST_EDITIONS_DIR: join(root, 'missing') }, /Check that the directory exists and is readable/],
  ];
  // Root can read a file with no permissions, so only exercise that case as an ordinary user.
  if (process.getuid?.() > 0) {
    const unreadable = copyEdition(root, 'long', '2026-11-20');
    chmodSync(unreadable, 0o000);
    cases.push([{ DIGEST_EDITIONS_DIR: root }, /Cannot read edition 2026-11-20\.md.*Check the file permissions/]);
  }
  for (const [settings, message] of cases) {
    const result = build(output, settings);
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, message);
  }
});
