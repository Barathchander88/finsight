/**
 * Builds the install icons from the FinSight mark (src/app/icon.svg's design):
 *   public/icons/icon-192.png, icon-512.png  (rounded square, "any")
 *   public/icons/maskable-512.png            (full-bleed, mark inside the safe zone)
 *   src/app/apple-icon.png                   (180×180, full-bleed; iOS rounds it)
 * Uses the sharp copy Next.js already depends on. Run: node scripts/generate-icons.mjs
 */
import { createRequire } from "node:module";
import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Resolve from next's real folder in the pnpm store, where its own dependencies live.
const require = createRequire(join(realpathSync(join(root, "node_modules", "next")), "package.json"));
const sharp = require("sharp");

const NAVY = "#13264b";
const PAPER = "#f4f6f9";
const MINT = "#6fd8bd";

/** The mark drawn in a 32-unit box; `inset` shrinks it toward the centre. */
function svg({ rounded, inset }) {
  const s = 32;
  const k = 1 - inset * 2;
  const t = (s * inset).toFixed(3);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" rx="${rounded ? 9 : 0}" fill="${NAVY}"/>
  <g transform="translate(${t} ${t}) scale(${k})">
    <circle cx="16" cy="16" r="9.25" stroke="${PAPER}" stroke-width="2" fill="none" opacity="0.55"/>
    <path d="M7.5 20.5 13 15l3.5 3.5 8-8" stroke="${PAPER}" stroke-width="2.25" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="24.5" cy="10.5" r="2.25" fill="${MINT}"/>
  </g>
</svg>`;
}

async function write(file, size, opts) {
  mkdirSync(dirname(file), { recursive: true });
  await sharp(Buffer.from(svg(opts)), { density: 1200 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log("wrote", file.replace(root + "/", ""));
}

await write(join(root, "public/icons/icon-192.png"), 192, { rounded: true, inset: 0 });
await write(join(root, "public/icons/icon-512.png"), 512, { rounded: true, inset: 0 });
await write(join(root, "public/icons/maskable-512.png"), 512, { rounded: false, inset: 0.12 });
await write(join(root, "src/app/apple-icon.png"), 180, { rounded: false, inset: 0.06 });
