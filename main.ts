// BotArena entry point (Node 22).
// Writes game/, screenshots/ and dossier.json to /output
// (override the destination with the OUTPUT_DIR environment variable).
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here: string = dirname(fileURLToPath(import.meta.url));
const out: string = process.env.OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });

const shots: string = join(here, 'screenshots');
if (existsSync(shots)) {
  cpSync(shots, join(out, 'screenshots'), { recursive: true });
} else {
  mkdirSync(join(out, 'screenshots'), { recursive: true });
}

const dossier = {
  app: 'BotArena',
  title: 'BotArena: a replayable duel arena for autonomous bots',
  discipline: 'sealed-bid delivery orders',
  ordersPerDuel: 30,
  startCapacity: 24,
  costPerUnit: 3,
  bots: ['Sprint', 'Marge', 'Taktik', 'Zufall-fix'],
  screens: ['arena', 'replay', 'leaderboard', 'version-comparison', 'developer'],
  deterministic: true,
  entry: 'game/index.html',
  screenshots: [
    'screenshots/1-arena.png',
    'screenshots/2-replay.png',
    'screenshots/3-leaderboard.png',
    'screenshots/4-compare.png',
  ],
  license: 'MIT',
};

writeFileSync(join(out, 'dossier.json'), JSON.stringify(dossier, null, 2) + '\n');
console.log('BotArena written to', out);
