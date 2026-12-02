#!/usr/bin/env node
/**
 * Wraps the generated Platane/snk SVG in the profile page frame so the
 * contribution matrix keeps the same width, rails, and header as every other
 * slice. The snake markup itself is untouched.
 *
 * Usage:
 *   node scripts/wrap-snake.mjs dist/matrix-snake.svg [output.svg]
 */
import { readFile, writeFile } from "node:fs/promises";

const input = process.argv[2];
const output = process.argv[3] || input;

if (!input) {
  console.error("Usage: node scripts/wrap-snake.mjs <input.svg> [output.svg]");
  process.exit(1);
}

const MONO = "'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace";
const BG = "#060A08";
const BORDER = "#1E3A2A";
const GRID = "#12261A";
const GREEN = "#00FF41";
const GREEN_DIM = "#4A7A5B";

const source = await readFile(input, "utf8");
const match = source.match(/<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/);

if (!match) {
  console.error(`Could not find an <svg> root in ${input}`);
  process.exit(1);
}

const attrs = match[1];
const inner = match[2];

// Move the snake's stylesheet to the wrapper root so CSS variables and
// keyframes apply consistently in every SVG renderer.
const styles = [...inner.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/g)]
  .map((style) => style[0])
  .join("\n");
const content = inner
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, "")
  .replace(/\s+rx="[^"]*"/g, "")
  .replace(/\s+ry="[^"]*"/g, "")
  // The generated cells rely on CSS geometry; mirror it as attributes so the
  // grid also renders in non-browser SVG engines.
  .replace(/<rect\b([^>]*class="c[^"]*"[^>]*)\/>/g, (original, attrs) => {
    let out = attrs;
    if (!/\swidth=/.test(out)) out += ' width="12"';
    if (!/\sheight=/.test(out)) out += ' height="12"';
    if (!/\sfill=/.test(out)) out += ' fill="#12261A"';
    return `<rect${out}/>`;
  });

const viewBox = attrs.match(/viewBox="([^"]+)"/)?.[1] || "-16 -32 880 192";
const [vx, vy, vw, vh] = viewBox.split(/[\s,]+/).map(Number);

// Crop to the actual cell grid so the section does not carry the generator's
// empty top/bottom padding.
const PAD = 16;
let minX = Infinity;
let minY = Infinity;
let maxX = -Infinity;
let maxY = -Infinity;
for (const tag of content.match(/<rect\b[^>]*>/g) || []) {
  if (!/class="c[^"]*"/.test(tag)) continue;
  const x = Number(tag.match(/\bx="(-?[\d.]+)"/)?.[1]);
  const y = Number(tag.match(/\by="(-?[\d.]+)"/)?.[1]);
  const w = Number(tag.match(/\bwidth="([\d.]+)"/)?.[1] ?? 12);
  const h = Number(tag.match(/\bheight="([\d.]+)"/)?.[1] ?? 12);
  if (![x, y].every(Number.isFinite)) continue;
  minX = Math.min(minX, x);
  minY = Math.min(minY, y);
  maxX = Math.max(maxX, x + w);
  maxY = Math.max(maxY, y + h);
}

const hasBounds = [minX, minY, maxX, maxY].every(Number.isFinite);
const cropX = hasBounds ? minX - PAD : vx;
const cropY = hasBounds ? minY - PAD : vy;
const cropW = hasBounds ? maxX - minX + PAD * 2 : vw;
const cropH = hasBounds ? maxY - minY + PAD * 2 : vh;

const W = 850;
const HEADER = 40;
const scale = W / cropW;
const height = Math.ceil(HEADER + cropH * scale);

const tx = (-cropX * scale).toFixed(3);
const ty = (HEADER - cropY * scale).toFixed(3);

const wrapped = `<svg width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  ${styles}
  <style>
    .live { animation: livepulse 2.4s ease-in-out infinite; }
    @keyframes livepulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.28; } }
  </style>
  <rect width="${W}" height="${height}" fill="${BG}" />
  <text x="36" y="26" font-family="${MONO}" font-size="9.5" letter-spacing="2.6" fill="${GREEN_DIM}">CONTRIBUTION_MATRIX // LAST 12 MONTHS</text>
  <circle cx="784" cy="23" r="3" fill="${GREEN}" class="live" />
  <text x="814" y="26" text-anchor="end" font-family="${MONO}" font-size="9" letter-spacing="1.6" fill="${GREEN_DIM}">LIVE</text>
  <g transform="translate(${tx}, ${ty}) scale(${scale.toFixed(6)})">${content}</g>
  <line x1="0" y1="0.5" x2="${W}" y2="0.5" stroke="${BORDER}" />
  <line x1="0.5" y1="0" x2="0.5" y2="${height}" stroke="${BORDER}" />
  <line x1="${W - 0.5}" y1="0" x2="${W - 0.5}" y2="${height}" stroke="${BORDER}" />
  <line x1="0" y1="${HEADER - 0.5}" x2="${W}" y2="${HEADER - 0.5}" stroke="${GRID}" />
</svg>
`;

await writeFile(output, wrapped, "utf8");
console.log(`wrapped ${input} -> ${output} (${W}x${height})`);
