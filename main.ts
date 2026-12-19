// Skyward Post — The Dawn Mail Run
// Entry hand-in program for the make.fun "best flight game" bounty.
//
// Copies the static game (game/) and its screenshots (screenshots/) into the
// output directory, then writes dossier.json there using the vendored
// make.fun game library. The dossier is built from the copied tree, so what
// is described is exactly what was handed in.
//
// Output directory: $MAKEFUN_OUTPUT_DIR, or /output when unset.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// Caps this entry holds itself to. Screenshots are capped tighter than the
// dossier ceiling so every shot stays a light JPEG; the game tree caps keep
// the static bundle small enough to open instantly from disk.
const CAPS = {
  text_max_bytes: 4 * 1024 * 1024,
  screenshots: { max: 8, max_bytes: 256 * 1024 },
  game_max_files: 64,
  game_max_bytes: 2 * 1024 * 1024,
  game_path_max_bytes: 200,
};

function requireDir(name: string): string {
  const dir = join(here, name);
  if (!existsSync(dir)) {
    throw new Error(`missing ${name}/ next to main.ts — nothing to hand in`);
  }
  return dir;
}

function copyTree(name: string): number {
  const from = requireDir(name);
  const to = join(outDir, name);
  cpSync(from, to, { recursive: true, force: true });
  return readdirSync(to).length;
}

// The entry promises four light screenshots (title, play, landing, victory).
// Refuse to hand in if they are missing or over the per-shot cap, rather
// than letting the dossier gate discover it later.
function checkScreenshots(): string[] {
  const dir = requireDir('screenshots');
  const shots = readdirSync(dir).filter((name) => name.endsWith('.jpg')).sort();
  if (shots.length < 4) {
    throw new Error(`expected at least 4 screenshots, found ${shots.length}: ${shots.join(', ')}`);
  }
  for (const shot of shots) {
    const bytes = statSync(join(dir, shot)).size;
    if (bytes > CAPS.screenshots.max_bytes) {
      throw new Error(`screenshot ${shot} is ${bytes} bytes, over the ${CAPS.screenshots.max_bytes} cap`);
    }
    console.log(`  screenshot ${shot}: ${bytes} bytes`);
  }
  return shots;
}

function main(): void {
  const shots = checkScreenshots();
  mkdirSync(outDir, { recursive: true });

  const gameEntries = copyTree('game');
  const shotEntries = copyTree('screenshots');

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outDir, CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`dossier refused (${err.limit ?? 'input'}): ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(
    `Skyward Post handed in: game/ (${gameEntries} entries) + ` +
      `screenshots/ (${shotEntries} entries, ${shots.length} JPEGs) -> ${outDir}, ` +
      `dossier.json ${dossier.byteLength} bytes`,
  );
  console.log('Route 7 ready: coast, canyon, harbour — mind the storm cells.');
}

main();
