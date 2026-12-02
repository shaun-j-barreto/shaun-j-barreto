#!/usr/bin/env node
/**
 * Builds the static profile slices that share the page frame.
 *
 *   assets/featured-blueprint.svg
 *   assets/featured-shortlist.svg
 *   assets/featured-sooper.svg
 *   assets/action-shortlist.svg
 *   assets/action-sooper.svg
 *   assets/archive.svg
 *   assets/tech-matrix.svg
 *   assets/footer.svg
 *
 * Run after editing copy:
 *
 *   node scripts/build-static-assets.mjs
 *
 * The live slices (telemetry.svg, streak.svg) are produced separately by
 * scripts/generate-telemetry.mjs and refreshed by GitHub Actions.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const W = 850;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "assets");

const MONO = "'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace";
const C = {
  bg: "#060A08",
  panel: "#0A140E",
  border: "#1E3A2A",
  grid: "#12261A",
  green: "#00FF41",
  greenBright: "#4ADE80",
  greenDim: "#4A7A5B",
  text: "#C9E5D2",
  textBright: "#E8FFF0",
};

const esc = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Continuous page frame: background, side rails, and a top rule. */
function frame(height, { bottom = false } = {}) {
  return `  <rect width="${W}" height="${height}" fill="${C.bg}" />
  <line x1="0.5" y1="0" x2="0.5" y2="${height}" stroke="${C.border}" />
  <line x1="${W - 0.5}" y1="0" x2="${W - 0.5}" y2="${height}" stroke="${C.border}" />
  <line x1="0" y1="0.5" x2="${W}" y2="0.5" stroke="${C.border}" />${
    bottom
      ? `
  <line x1="0" y1="${height - 0.5}" x2="${W}" y2="${height - 0.5}" stroke="${C.border}" />`
      : ""
  }`;
}

function svg(height, inner) {
  return `<svg width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <style>
    .mono { font-family: ${MONO}; }
    .lbl { font-size: 9.5px; letter-spacing: 2.6px; fill: ${C.greenDim}; }
    .body { font-size: 10.5px; fill: ${C.text}; }
    .chip { font-size: 9.5px; fill: ${C.text}; }
    .blink { animation: blink 1.1s steps(1) infinite; }
    @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
  </style>
${frame(height)}${inner}
</svg>
`;
}

/** Square outlined chips laid out left-to-right. */
function chips(items, startX, baseline) {
  let x = startX;
  let out = "";

  for (const item of items) {
    const width = Math.round(item.length * 5.89 + 18);
    out += `
  <rect x="${x}" y="${baseline - 13}" width="${width}" height="20" fill="${C.panel}" stroke="${C.border}" />
  <text x="${x + 9}" y="${baseline}" class="mono chip">${esc(item)}</text>`;
    x += width + 8;
  }

  return out;
}

function projectRow({ index, title, subtitle, description, bullets, tags, action }) {
  const height = 190;
  const bulletMarkup = bullets
    .map(
      (line, i) => `
  <text x="36" y="${114 + i * 18}" class="mono body"><tspan fill="${C.green}">▸</tspan>  ${esc(line)}</text>`,
    )
    .join("");

  return svg(
    height,
    `
  <text x="36" y="30" class="mono lbl">[${index}] // FEATURED_SYSTEM</text>
  <text x="814" y="30" text-anchor="end" class="mono" font-size="9.5" letter-spacing="1.6" fill="${C.green}">${esc(action)} ↗</text>
  <text x="36" y="62" class="mono"><tspan font-size="24" font-weight="700" fill="${C.textBright}">${esc(title)}</tspan><tspan dx="12" font-size="11" fill="${C.greenDim}">/ ${esc(subtitle)}</tspan></text>
  <line x1="36" y1="74" x2="814" y2="74" stroke="${C.grid}" stroke-dasharray="3 5" />
  <text x="36" y="94" class="mono body">${esc(description)}</text>${bulletMarkup}
  <text x="814" y="178" text-anchor="end" class="mono" font-size="8.5" letter-spacing="1.4" fill="${C.greenDim}">SYS_${index}</text>${chips(tags, 36, 174)}`,
  );
}

function actionBand({ url, label }) {
  const height = 36;

  return svg(
    height,
    `
  <text x="36" y="23" class="mono" font-size="9" letter-spacing="0.6" fill="${C.greenDim}">${esc(url)}</text>
  <text x="814" y="23" text-anchor="end" class="mono" font-size="9.5" letter-spacing="1.6" fill="${C.green}">${esc(label)} ↗</text>`,
  );
}

function archive() {
  const height = 128;
  const rows = [
    ["Meme Forge", "Next.js meme studio with feeds, profiles, and creator leaderboards."],
    ["MERN CRUD", "MongoDB, Express, and React task app with a live deployment."],
    ["OOP Chess", "Java chess engine built for an object-oriented design course."],
  ];

  const lines = rows
    .map(
      ([name, detail], i) => `
  <text x="36" y="${66 + i * 22}" class="mono body"><tspan font-weight="700" fill="${C.textBright}">${esc(name)}</tspan><tspan dx="8" fill="${C.greenDim}">—</tspan><tspan dx="8">${esc(detail)}</tspan></text>`,
    )
    .join("");

  return svg(
    height,
    `
  <text x="36" y="30" class="mono lbl">ARCHIVE // COURSEWORK &amp; SIDE BUILDS</text>
  <text x="814" y="30" text-anchor="end" class="mono" font-size="9.5" letter-spacing="1.6" fill="${C.green}">ALL_REPOS ↗</text>
  <line x1="36" y1="42" x2="814" y2="42" stroke="${C.grid}" stroke-dasharray="3 5" />${lines}`,
  );
}

function techMatrix() {
  const height = 300;
  const groups = [
    ["LANG", ["TypeScript", "JavaScript", "Python", "C++", "SQL", "Bash"]],
    ["FRONTEND", ["Next.js", "React", "Tailwind", "Redux Toolkit", "MUI", "Motion"]],
    ["BACKEND", ["Node.js", "Express", "REST APIs", "Prisma"]],
    ["DATA", ["PostgreSQL", "MongoDB"]],
    ["CLOUD", ["AWS", "Docker", "Vercel", "Ubuntu"]],
    ["TOOLING", ["Git", "GitHub Actions", "Playwright"]],
  ];

  const rows = groups
    .map(
      ([label, items], i) => `
  <text x="36" y="${78 + i * 40}" class="mono lbl">${label}</text>${chips(items, 150, 78 + i * 40)}`,
    )
    .join("");

  return svg(
    height,
    `
  <text x="36" y="34" class="mono lbl">TECH_MATRIX // STACK_SIGNATURE</text>
  <line x1="36" y1="46" x2="814" y2="46" stroke="${C.grid}" stroke-dasharray="3 5" />${rows}`,
  );
}

function footer() {
  const height = 64;

  return `<svg width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <style>
    .mono { font-family: ${MONO}; }
    .blink { animation: blink 1.1s steps(1) infinite; }
    @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
  </style>
${frame(height, { bottom: true })}
  <text x="36" y="38" class="mono" font-size="10" letter-spacing="2.4" fill="${C.green}">[ END OF TRANSMISSION ]</text>
  <rect x="236" y="28" width="7" height="11" fill="${C.green}" class="blink" />
  <text x="814" y="38" text-anchor="end" class="mono" font-size="8.5" letter-spacing="1.4" fill="${C.greenDim}">FULL-STACK ARCHITECTURE · AGENTIC WORKFLOWS</text>
</svg>
`;
}

const files = {
  "featured-blueprint.svg": projectRow({
    index: "01",
    title: "Blueprint",
    subtitle: "project management platform",
    description: "A workspace for projects, teams, and tasks with timeline, board, list, and table views.",
    bullets: [
      "Next.js + MUI DataGrid, Gantt timeline, board/list/table views.",
      "Redux Toolkit + RTK Query cache; Express/Prisma API on PostgreSQL.",
      "S3 media pipeline, PM2 deployment config, and global search.",
    ],
    tags: ["Next.js", "TypeScript", "MUI", "Redux Toolkit", "Express", "Prisma", "PostgreSQL", "AWS S3"],
    action: "OPEN_REPO",
  }),
  "featured-shortlist.svg": projectRow({
    index: "02",
    title: "Shortlist",
    subtitle: "AI resume diagnostic engine",
    description: "Scores a resume against role, seniority, domain, company, and job description.",
    bullets: [
      "Gemini 3 Flash ATS scoring with company-specific matching.",
      "Sentinel-delimited output parsed into score, ATS, strengths, and gaps.",
      "Recharts skill charts, PDF dropzone ingestion, and motion transitions.",
    ],
    tags: ["Next.js", "TypeScript", "Tailwind", "Gemini API", "Recharts", "pdf-parse"],
    action: "OPEN_REPO",
  }),
  "featured-sooper.svg": projectRow({
    index: "03",
    title: "Sooper",
    subtitle: "fine dining, Goa",
    description: "A production site for a fine-dining restaurant — menu, gallery, contact, and live open status.",
    bullets: [
      "GSAP sequences and Lenis smooth scroll across every section.",
      "Swiper carousels, PhotoSwipe lightbox, and an optimized WebP pipeline.",
      "Vite + PWA build, JSON-driven menu, and an EmailJS contact flow.",
    ],
    tags: ["Vite", "JavaScript", "GSAP", "Swiper", "PWA", "EmailJS"],
    action: "OPEN_REPO",
  }),
  "action-shortlist.svg": actionBand({
    url: "airesume-beta-two.vercel.app",
    label: "OPEN_LIVE_DEMO",
  }),
  "action-sooper.svg": actionBand({
    url: "sooper-restaurant.vercel.app",
    label: "OPEN_LIVE_SITE",
  }),
  "archive.svg": archive(),
  "tech-matrix.svg": techMatrix(),
  "footer.svg": footer(),
};

await mkdir(OUT, { recursive: true });
for (const [name, markup] of Object.entries(files)) {
  await writeFile(path.join(OUT, name), markup, "utf8");
  console.log(`wrote assets/${name}`);
}
