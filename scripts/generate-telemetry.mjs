#!/usr/bin/env node
/**
 * Generates the profile telemetry cards.
 *
 *   assets/telemetry.svg  — repos / followers / contributions + language mix
 *   assets/streak.svg     — current streak, longest streak, 12-month total
 *
 * Data sources:
 *   - GitHub REST API (public profile + per-repo language bytes)
 *   - github.com/users/<user>/contributions (public calendar fragment)
 *
 * No third-party badge services, so nothing can be paused or rate-limited
 * out from under the profile. Run locally with:
 *
 *   GH_USER=someone node scripts/generate-telemetry.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const USER = process.env.GH_USER || "shaun-j-barreto";
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "assets");
const API = "https://api.github.com";

const MONO = "'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace";
const C = {
  bg: "#060A08",
  border: "#1E3A2A",
  grid: "#12261A",
  green: "#00FF41",
  greenDim: "#4A7A5B",
  text: "#C9E5D2",
};
const BAR_COLORS = ["#00FF41", "#2BB65D", "#26A641", "#1F8A4C", "#165C34"];

const esc = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const dateLabel = (iso) => {
  const month = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const d = new Date(`${iso}T00:00:00Z`);
  return `${String(d.getUTCDate()).padStart(2, "0")} ${month[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

const shortDate = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${String(d.getUTCDate()).padStart(2, "0")} ${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][d.getUTCMonth()]}`;
};

async function getJSON(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": `${USER}-profile-telemetry`,
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status} for ${url}`);
  return res.json();
}

async function getText(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

/** Parses the public contribution calendar into [{date, count}]. */
function parseContributions(html) {
  const byId = new Map();

  for (const match of html.matchAll(/<td\b[^>]*class="[^"]*ContributionCalendar-day[^"]*"[^>]*>/g)) {
    const tag = match[0];
    const date = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
    const id = tag.match(/id="([^"]+)"/)?.[1];
    if (date && id) byId.set(id, { date, count: undefined });
  }

  for (const match of html.matchAll(/<tool-tip\b[^>]*for="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const day = byId.get(match[1]);
    if (!day) continue;
    const summary = match[2].match(/^(No|\d[\d,]*)\s+contributions?\b/i);
    if (!summary) continue;
    day.count = /^No$/i.test(summary[1]) ? 0 : Number(summary[1].replace(/,/g, ""));
  }

  const days = [...byId.values()]
    .filter((day) => day.count !== undefined)
    .sort((a, b) => a.date.localeCompare(b.date));

  const fallbackTotal = Number(
    html.match(/([\d,]+)\s+contributions?\s+in the last year/i)?.[1]?.replace(/,/g, "") || 0,
  );

  return { days, fallbackTotal };
}

function streakStats(days) {
  let current = 0;
  let index = days.length - 1;

  // Today may not have contributions yet; the streak is still alive if
  // yesterday (or the last recorded day) has one.
  if (index >= 0 && days[index].count === 0) index -= 1;
  for (; index >= 0 && days[index].count > 0; index -= 1) current += 1;

  let longest = 0;
  let run = 0;
  for (const day of days) {
    run = day.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }

  const total = days.reduce((sum, day) => sum + day.count, 0);
  const lastActive = [...days].reverse().find((day) => day.count > 0)?.date ?? null;

  return { current, longest, total, lastActive };
}

async function collectLanguages(repos) {
  const totals = new Map();
  let usedBytes = true;

  // Weight the signature towards work from the last two years instead of
  // letting old coursework repos dominate the byte totals.
  const cutoff = new Date();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 2);
  const recent = repos.filter((repo) => new Date(repo.pushed_at) >= cutoff);
  const considered = recent.length ? recent : repos;

  for (const repo of considered) {
    try {
      const languages = await getJSON(`${API}/repos/${USER}/${repo.name}/languages`);
      for (const [name, bytes] of Object.entries(languages)) {
        totals.set(name, (totals.get(name) || 0) + bytes);
      }
    } catch {
      // Rate-limited or unavailable: fall back to the repo's primary language.
      usedBytes = false;
      if (repo.language) totals.set(repo.language, (totals.get(repo.language) || 0) + 1);
    }
  }

  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const top = ranked.slice(0, 5);
  const topSum = top.reduce((total, [, value]) => total + value, 0) || 1;
  const exact = top.map(([name, value]) => ({ name, pct: (value / topSum) * 100 }));

  // Largest-remainder rounding keeps the displayed percentages at exactly 100%.
  const rounded = exact.map((language) => Math.floor(language.pct));
  const leftover = 100 - rounded.reduce((total, value) => total + value, 0);
  const order = exact
    .map((language, index) => ({ index, fraction: language.pct - Math.floor(language.pct) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < leftover; i += 1) rounded[order[i % order.length].index] += 1;

  return {
    usedBytes,
    total: ranked.length,
    languages: exact.map((language, index) => ({ name: language.name, pct: rounded[index] })),
  };
}

function shell(inner, height) {
  return `<svg width="850" height="${height}" viewBox="0 0 850 ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="1" fill="${C.green}" fill-opacity="0.035" />
    </pattern>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="2.6" result="blur" />
      <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
    </filter>
  </defs>
  <style>
    text { font-family: ${MONO}; }
    .lbl { font-size: 9.5px; letter-spacing: 2.4px; fill: ${C.greenDim}; }
    .val { font-size: 31px; font-weight: 700; fill: ${C.green}; }
    .bar { font-size: 10.5px; fill: ${C.text}; }
    .pct { font-size: 9.5px; fill: ${C.greenDim}; }
    .blink { animation: blink 1.1s steps(1) infinite; }
    .pulse { animation: pulse 2.4s ease-in-out infinite; }
    @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.28; } }
  </style>
  <rect x="1" y="1" width="848" height="${height - 2}" rx="10" fill="${C.bg}" stroke="${C.border}" stroke-width="1.2" />
  <rect x="1" y="1" width="848" height="${height - 2}" rx="10" fill="url(#scanlines)" />
  <path d="M1 20V1H20 M830 1H849V20 M849 ${height - 20}V${height - 1}H830 M20 ${height - 1}H1V${height - 20}" stroke="${C.green}" stroke-width="1.3" stroke-opacity="0.55" />
${inner}
</svg>
`;
}

function telemetryCard({ repos, followers, contributions, languages }) {
  const rows = languages.languages
    .map((language, index) => {
      const baseline = 102 + index * 22;
      const width = Math.max(4, Math.round((language.pct / 100) * 420));
      return `
  <text x="220" y="${baseline}" class="bar">${esc(language.name)}</text>
  <rect x="326" y="${baseline - 8}" width="420" height="7" rx="3.5" fill="${C.grid}" />
  <rect x="326" y="${baseline - 8}" width="${width}" height="7" rx="3.5" fill="${BAR_COLORS[index]}" />
  <text x="812" y="${baseline}" class="pct" text-anchor="end">${language.pct}%</text>`;
    })
    .join("");

  const inner = `  <circle cx="38" cy="30" r="3.5" fill="${C.green}" class="pulse" />
  <text x="50" y="34" font-size="10.5" letter-spacing="2.6" fill="#4ADE80">TELEMETRY // LIVE SNAPSHOT</text>
  <text x="812" y="34" font-size="9" letter-spacing="1.6" text-anchor="end" fill="${C.greenDim}">UPD ${dateLabel(new Date().toISOString().slice(0, 10))}</text>
  <line x1="36" y1="48" x2="814" y2="48" stroke="${C.border}" stroke-dasharray="3 5" />

  <text x="36" y="92" class="val">${String(repos).padStart(2, "0")}</text>
  <text x="36" y="108" class="lbl">PUBLIC_REPOS</text>
  <text x="36" y="140" class="val">${String(followers).padStart(2, "0")}</text>
  <text x="36" y="156" class="lbl">FOLLOWERS</text>
  <text x="36" y="188" class="val">${String(contributions).padStart(2, "0")}</text>
  <text x="36" y="204" class="lbl">CONTRIBUTIONS</text>

  <line x1="190" y1="62" x2="190" y2="212" stroke="${C.grid}" />
  <text x="220" y="76" font-size="10" letter-spacing="2.4" fill="${C.greenDim}">LANGUAGE_SIGNATURE // RECENT BUILDS</text>
${rows}

  <line x1="36" y1="224" x2="814" y2="224" stroke="${C.border}" stroke-dasharray="3 5" />
  <text x="36" y="243" font-size="10" fill="#6EE7B7" fill-opacity="0.85">shaun@mainframe:~$ ./telemetry --refresh</text>
  <rect x="290" y="233" width="7" height="12" fill="${C.green}" class="blink" />`;

  return shell(inner, 264);
}

function streakCard({ current, longest, total, lastActive }) {
  const groups = [
    { x: 170, value: current, label: "CURRENT_STREAK", sub: "DAYS" },
    { x: 425, value: longest, label: "LONGEST_STREAK", sub: "DAYS / 12M" },
    { x: 680, value: total, label: "CONTRIBUTIONS", sub: "LAST 12 MONTHS" },
  ];

  const stats = groups
    .map(
      (group) => `
  <text x="${group.x}" y="94" font-size="34" font-weight="700" fill="${C.green}" text-anchor="middle">${group.value}</text>
  <text x="${group.x}" y="114" font-size="9.5" letter-spacing="2.2" fill="${C.text}" text-anchor="middle">${group.label}</text>
  <text x="${group.x}" y="130" font-size="8.5" letter-spacing="1.6" fill="${C.greenDim}" text-anchor="middle">${group.sub}</text>`,
    )
    .join("");

  const inner = `  <circle cx="38" cy="30" r="3.5" fill="${C.green}" class="pulse" />
  <text x="50" y="34" font-size="10.5" letter-spacing="2.6" fill="#4ADE80">ACTIVITY // STREAK MONITOR</text>
  <text x="812" y="34" font-size="9" letter-spacing="1.6" text-anchor="end" fill="${C.greenDim}">LAST ${lastActive ? shortDate(lastActive) + " " + lastActive.slice(0, 4) : "N/A"}</text>
  <line x1="36" y1="48" x2="814" y2="48" stroke="${C.border}" stroke-dasharray="3 5" />

  <line x1="297" y1="64" x2="297" y2="132" stroke="${C.grid}" />
  <line x1="552" y1="64" x2="552" y2="132" stroke="${C.grid}" />
${stats}`;

  return shell(inner, 150);
}

async function main() {
  const [profile, repos] = await Promise.all([
    getJSON(`${API}/users/${USER}`),
    getJSON(`${API}/users/${USER}/repos?per_page=100&type=owner&sort=updated`),
  ]);

  const owned = repos.filter((repo) => !repo.fork);
  const languages = await collectLanguages(owned);

  const html = await getText(`https://github.com/users/${USER}/contributions`);
  const { days, fallbackTotal } = parseContributions(html);
  const streaks = streakStats(days);
  const contributions = days.length ? streaks.total : fallbackTotal;

  await mkdir(OUT_DIR, { recursive: true });

  await writeFile(
    path.join(OUT_DIR, "telemetry.svg"),
    telemetryCard({
      repos: profile.public_repos,
      followers: profile.followers,
      contributions,
      languages,
    }),
    "utf8",
  );

  if (days.length) {
    await writeFile(path.join(OUT_DIR, "streak.svg"), streakCard(streaks), "utf8");
  }

  console.log(
    `telemetry.svg: ${owned.length} repos, ${profile.followers} followers, ` +
      `${contributions} contributions, ${languages.total} languages` +
      (languages.usedBytes ? " (by bytes)" : " (by repo count)"),
  );
  console.log(
    days.length
      ? `streak.svg: current ${streaks.current}, longest ${streaks.longest}, last active ${streaks.lastActive}`
      : "streak.svg: skipped (calendar markup not recognised)",
  );
}

main().catch((error) => {
  console.error(`Telemetry generation failed: ${error.message}`);
  process.exit(1);
});
