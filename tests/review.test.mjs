// Guards for what Even Hub review checked in the sibling apps (even-minitimer, even-conversation-assist):
// the root-page double tap, the network whitelist and the package metadata.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { playerGesture } from '../shared/gestures.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a double tap on the player (the root page) always asks for the system exit confirmation', () => {
  for (const canControl of [true, false]) assert.equal(playerGesture('double', canControl), 'exit');
  assert.equal(playerGesture('tap', true), 'toggle');
  assert.equal(playerGesture('up', true), 'previous');
  assert.equal(playerGesture('down', true), 'next');
  for (const kind of ['tap', 'up', 'down']) assert.equal(playerGesture(kind, false), null);
  // The exit goes through the confirmation (mode 1), never an immediate close.
  const main = read('src/main.ts');
  assert.match(main, /shutDownPageContainer\(1\)/);
  assert.doesNotMatch(main, /shutDownPageContainer\(0\)/);
});
test('the network whitelist lists exactly the origins the app fetches', () => {
  const manifest = JSON.parse(read('app.json'));
  const whitelist = manifest.permissions.find(p => p.name === 'network').whitelist;
  const sources = [...readdirSync(new URL('../src', import.meta.url)).map(name => `src/${name}`),
    ...readdirSync(new URL('../shared', import.meta.url)).map(name => `shared/${name}`)].filter(name => /\.(ts|mjs)$/.test(name));
  const fetched = new Set();
  for (const source of sources) {
    for (const match of read(source).matchAll(/(?:fetch\(|new WebSocket\()\s*[`'"]((?:https|wss):\/\/[^/`'"$]+)/g)) fetched.add(match[1]);
  }
  assert.deepEqual([...fetched].sort(), [...whitelist].sort());
});
test('package metadata: name, version format, entry point and a matching package file', () => {
  const manifest = JSON.parse(read('app.json'));
  assert.equal(manifest.name, 'Spotify Lyrics');
  assert.match(read('index.html'), /<title>Spotify Lyrics<\/title>/);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.ok(manifest.package_id && manifest.entrypoint === 'index.html');
  const pack = JSON.parse(read('package.json')).scripts.pack;
  const file = /-o\s+(\S+\.ehpk)/.exec(pack)[1];
  assert.match(read('.hecaton/.command/Pack.cmake'), new RegExp(`set\\(PACKAGE_FILE "${file.replace('.', '\\.')}"\\)`));
});
