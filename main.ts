// Aurora Runway entry builder: copies game/ + screenshots/ to the output
// directory and writes dossier.json. Node standard library only, no network,
// deterministic (sorted traversal, byte-for-byte copies).
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function copyTree(src: string, dst: string): void {
  mkdirSync(dst, { recursive: true });
  const entries = readdirSync(src).sort();
  for (const name of entries) {
    const from = join(src, name);
    const to = join(dst, name);
    if (statSync(from).isDirectory()) copyTree(from, to);
    else copyFileSync(from, to);
  }
}

mkdirSync(out, { recursive: true });
for (const part of ['game', 'screenshots']) {
  const src = join(here, part);
  const dst = join(out, part);
  if (existsSync(dst)) rmSync(dst, { recursive: true, force: true });
  copyTree(src, dst);
  console.log(`copied ${part}/ -> ${relative(process.cwd(), dst) || dst}`);
}

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`wrote dossier.json (${dossier.length} bytes)`);
