/**
 * tools/apply-unlock-schedule.js
 * อ่าน UNIT_UNLOCK_SCHEDULE ใน js/config.js และปลดล็อกหน่วยที่ถึงกำหนดเวลาแล้วโดยอัตโนมัติ
 *
 * การใช้งาน:
 *   node tools/apply-unlock-schedule.js
 *   node tools/apply-unlock-schedule.js --dry-run
 *   node tools/apply-unlock-schedule.js --now 2026-12-28T08:00:00+07:00 --dry-run
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT, "js", "config.js");
const HTML_TARGETS = [path.join(ROOT, "index.html"), path.join(ROOT, "admin.html")];

function parseArgs(argv) {
  let dryRun = false;
  let nowIso = new Date().toISOString();
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--dry-run") {
      dryRun = true;
    } else if (argv[i] === "--now") {
      if (!argv[i + 1] || argv[i + 1].startsWith("--")) {
        throw new Error("Missing timestamp value after --now");
      }
      nowIso = argv[i + 1];
      i += 1;
    }
  }
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(nowMs)) {
    throw new Error(`Invalid --now timestamp: ${nowIso}`);
  }
  return { dryRun, nowIso, nowMs };
}

function loadConfig(src) {
  const win = {};
  win.window = win;
  vm.runInNewContext(src, { window: win, console, document: undefined }, { filename: "js/config.js" });
  return win.APP_CONFIG;
}

function bumpQueryVersion(htmlSrc) {
  return htmlSrc.replace(/(js\/config\.js\?v=)(\d+)\.(\d+)/g, (_, prefix, maj, min) => {
    return `${prefix}${maj}.${Number(min) + 1}`;
  });
}

function main() {
  const { dryRun, nowIso, nowMs } = parseArgs(process.argv);
  const src = fs.readFileSync(CONFIG_PATH, "utf8");
  const eol = src.includes("\r\n") ? "\r\n" : "\n";
  const cfg = loadConfig(src);

  const schedule = cfg.UNIT_UNLOCK_SCHEDULE || {};
  const unlockedSet = new Set(Array.isArray(cfg.UNLOCKED_UNITS) ? cfg.UNLOCKED_UNITS.map(Number) : []);
  const dueKeys = [];
  const remainingSchedule = {};

  for (const key of Object.keys(schedule).sort((a, b) => Number(a) - Number(b))) {
    const unitNo = Number(key);
    const iso = String(schedule[key] || "").trim();
    const ts = Date.parse(iso);
    if (!Number.isFinite(unitNo) || Number.isNaN(ts)) {
      remainingSchedule[key] = iso;
      continue;
    }
    if (ts <= nowMs) {
      dueKeys.push(unitNo);
      const meta = (cfg.UNITS_METADATA || []).find(
        (u) => u.no === unitNo || (Array.isArray(u.mergedNos) && u.mergedNos.includes(unitNo))
      );
      const expandNos = meta && Array.isArray(meta.mergedNos) && meta.mergedNos.length ? meta.mergedNos : [unitNo];
      expandNos.forEach((n) => unlockedSet.add(Number(n)));
    } else {
      remainingSchedule[unitNo] = iso;
    }
  }

  if (dueKeys.length === 0) {
    console.log(`No units due for unlock at ${nowIso}.`);
    process.exit(0);
  }

  const nextUnlocked = Array.from(unlockedSet).sort((a, b) => a - b);
  let contiguousMax = 0;
  while (unlockedSet.has(contiguousMax + 1)) {
    contiguousMax += 1;
  }

  const remainingKeys = Object.keys(remainingSchedule).sort((a, b) => Number(a) - Number(b));
  const scheduleBlock =
    remainingKeys.length === 0
      ? `UNIT_UNLOCK_SCHEDULE: {},`
      : [
          `UNIT_UNLOCK_SCHEDULE: {`,
          `    // ปลดล็อกอัตโนมัติทุกวันจันทร์ เวลา 08:00 น. (+07:00) โดย GitHub Actions (.github/workflows/weekly-unlock.yml)`,
          ...remainingKeys.map((k, idx) => {
            const comma = idx < remainingKeys.length - 1 ? "," : "";
            return `    ${k}: "${remainingSchedule[k]}"${comma}`;
          }),
          `  },`
        ].join(eol);

  const lockedNos = [];
  for (let i = 1; i <= Number(cfg.TOTAL_UNITS || 16); i++) {
    if (!unlockedSet.has(i)) lockedNos.push(i);
  }
  const lockedNote = lockedNos.length ? `ล็อก ${lockedNos.join(", ")}` : "เปิดครบทุกหน่วย";

  let nextSrc = src;
  nextSrc = nextSrc.replace(
    /MAX_UNLOCKED_UNIT:\s*\d+,[^\r\n]*/,
    `MAX_UNLOCKED_UNIT: ${contiguousMax}, // หน่วยหลักที่เปิดต่อเนื่อง (1–${contiguousMax})`
  );
  nextSrc = nextSrc.replace(
    /UNLOCKED_UNITS:\s*\[[^\]]*\],[^\r\n]*/,
    `UNLOCKED_UNITS: [${nextUnlocked.join(", ")}], // อัปเดตอัตโนมัติตามกำหนดการ (${lockedNote})`
  );
  nextSrc = nextSrc.replace(/UNIT_UNLOCK_SCHEDULE:\s*\{[\s\S]*?\},/, scheduleBlock);

  // Verify generated config parses cleanly before touching disk
  const verified = loadConfig(nextSrc);
  if (JSON.stringify(verified.UNLOCKED_UNITS) !== JSON.stringify(nextUnlocked)) {
    throw new Error("Verification failed: updated UNLOCKED_UNITS mismatch.");
  }
  if (Number(verified.MAX_UNLOCKED_UNIT) !== contiguousMax) {
    throw new Error("Verification failed: updated MAX_UNLOCKED_UNIT mismatch.");
  }
  if (JSON.stringify(verified.UNIT_UNLOCK_SCHEDULE || {}) !== JSON.stringify(remainingSchedule)) {
    throw new Error("Verification failed: updated UNIT_UNLOCK_SCHEDULE mismatch.");
  }

  console.log(
    `${dryRun ? "[DRY RUN] " : ""}Unlocked due unit(s): [${dueKeys.join(", ")}] -> UNLOCKED_UNITS=[${nextUnlocked.join(", ")}], remaining schedule=[${remainingKeys.join(", ")}]`
  );

  if (dryRun) return;

  fs.writeFileSync(CONFIG_PATH, nextSrc, "utf8");
  for (const htmlPath of HTML_TARGETS) {
    if (!fs.existsSync(htmlPath)) continue;
    const htmlSrc = fs.readFileSync(htmlPath, "utf8");
    const bumped = bumpQueryVersion(htmlSrc);
    if (bumped !== htmlSrc) {
      fs.writeFileSync(htmlPath, bumped, "utf8");
    }
  }
}

main();
