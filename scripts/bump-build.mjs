// Count the last part of app.json's version up by one before each pack (0.1.4 → 0.1.5); Even Hub refuses to upload a
// package whose version already exists. Major and minor stay as written. The file is edited as text to keep its layout.
import { readFileSync, writeFileSync } from 'node:fs';

const path = new URL('../app.json', import.meta.url);
const text = readFileSync(path, 'utf8');
const { version } = JSON.parse(text);
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
if (!match) throw new Error(`app.json version is not major.minor.build: ${version}`);
const next = `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
writeFileSync(path, text.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${next}"`));
console.log(`app.json version ${version} → ${next}`);
