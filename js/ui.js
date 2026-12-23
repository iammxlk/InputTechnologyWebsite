/**
 * ============================================================================
 * js/ui.js — Shared UI helpers for the Glass Grid design system
 *   1. AppUtils.icon()            ไอคอน SVG จาก sprite ใน index.html
 *   2. AppUtils.renderLessonCard() การ์ดบทเรียนกระจกฝ้า (ใช้ทั้งหน้าแรกและหน้ารวมบทเรียน)
 *   3. GlassGrid                  กริดกระจกขอบบนขั้นบันไดแบบ seeded random
 *   4. Motion polish              เล่น intro ครั้งเดียว, แสงตามเคอร์เซอร์, แสงใต้กระจก, การ์ดเอียงตามเมาส์
 *   5. Bookmarks                  บันทึกหน่วยที่สนใจ (เก็บในเครื่อง ไม่ซิงก์ขึ้นเซิร์ฟเวอร์)
 * ============================================================================
 */

(function () {
  const CFG = window.APP_CONFIG;
  const Utils = window.AppUtils;

  /* ==========================================================================
     1. ICONS
     ========================================================================== */

  function icon(name, extraClass) {
    const cls = extraClass ? `icon ${extraClass}` : "icon";
    return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  }

  /* ==========================================================================
     2. LESSON CARD
     ========================================================================== */

  function getUnitMetaByNo(unitNo) {
    const num = Number(unitNo);
    return (
      CFG.UNITS_METADATA.find(
        (u) => u.no === num || (Array.isArray(u.mergedNos) && u.mergedNos.includes(num))
      ) || null
    );
  }

  function getCanonicalUnitNo(unitNo) {
    const meta = getUnitMetaByNo(unitNo);
    return meta ? meta.no : Math.max(1, Math.min(CFG.TOTAL_UNITS, Number(unitNo) || 1));
  }

  function getUnitDisplayNo(unitOrNo) {
    const meta =
      unitOrNo && typeof unitOrNo === "object" ? unitOrNo : getUnitMetaByNo(unitOrNo);
    if (meta && meta.displayNo) return String(meta.displayNo);
    return String(meta ? meta.no : Number(unitOrNo) || 1);
  }

  function getUnitBadgeText(unitOrNo) {
    const meta =
      unitOrNo && typeof unitOrNo === "object" ? unitOrNo : getUnitMetaByNo(unitOrNo);
    if (meta && meta.displayNo) return String(meta.displayNo);
    return String(meta ? meta.no : Number(unitOrNo) || 1).padStart(2, "0");
  }

  function getUnitSyncNos(unitOrNo) {
    const meta =
      unitOrNo && typeof unitOrNo === "object" ? unitOrNo : getUnitMetaByNo(unitOrNo);
    if (meta && Array.isArray(meta.mergedNos) && meta.mergedNos.length) {
      return meta.mergedNos.slice();
    }
    return [meta ? meta.no : Number(unitOrNo) || 1];
  }

  function getNextUnitMeta(unitNo) {
    const canonical = getCanonicalUnitNo(unitNo);
    const idx = CFG.UNITS_METADATA.findIndex((u) => u.no === canonical);
    if (idx < 0) return null;
    for (let i = idx + 1; i < CFG.UNITS_METADATA.length; i++) {
      if (!isUnitLocked(CFG.UNITS_METADATA[i].no)) {
        return CFG.UNITS_METADATA[i];
      }
    }
    return null;
  }

  const TH_DAYS_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
  const TH_MONTHS_SHORT = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
  ];

  function getUnitUnlockAt(unitOrNo) {
    const schedule = CFG.UNIT_UNLOCK_SCHEDULE;
    if (!schedule || typeof schedule !== "object") return "";
    const canonical =
      unitOrNo && typeof unitOrNo === "object"
        ? getCanonicalUnitNo(unitOrNo.no)
        : getCanonicalUnitNo(unitOrNo);
    const iso = schedule[canonical] || schedule[String(canonical)] || "";
    if (!iso || Number.isNaN(Date.parse(iso))) return "";
    return String(iso);
  }

  function getUnitUnlockLabel(unitOrNo, opts = {}) {
    const iso = getUnitUnlockAt(unitOrNo);
    if (!iso) return "";
    const ms = Date.parse(iso);
    const bkk = new Date(ms + 7 * 60 * 60 * 1000);
    const dow = TH_DAYS_SHORT[bkk.getUTCDay()];
    const day = bkk.getUTCDate();
    const mon = TH_MONTHS_SHORT[bkk.getUTCMonth()];
    const yr = bkk.getUTCFullYear() + 543;
    const hh = String(bkk.getUTCHours()).padStart(2, "0");
    const mm = String(bkk.getUTCMinutes()).padStart(2, "0");
    if (opts.compact) {
      return `เปิด ${day} ${mon}`;
    }
    return `เปิด ${dow} ${day} ${mon} ${yr} (${hh}:${mm} น.)`;
  }

  function isUnitLocked(unitNo) {
    const canonical = getCanonicalUnitNo(unitNo);
    if (Array.isArray(CFG.UNLOCKED_UNITS)) {
      return !CFG.UNLOCKED_UNITS.includes(canonical);
    }
    const maxUnlocked = Number(CFG.MAX_UNLOCKED_UNIT || CFG.TOTAL_UNITS);
    return canonical > maxUnlocked;
  }

  function getUnitState(unitNo, unitMap) {
    const canonicalNo = getCanonicalUnitNo(unitNo);
    const syncNos = getUnitSyncNos(canonicalNo);
    const recs = syncNos.map((n) => (unitMap && unitMap[n]) || null).filter(Boolean);
    const prog = recs.length ? recs[0] : {};
    const unitData = window.CURRICULUM_DATA && window.CURRICULUM_DATA[canonicalNo];
    const locked = isUnitLocked(canonicalNo);
    const available = Boolean(unitData) && !locked;
    const totalSteps = unitData ? unitData.steps.length : 0;
    // หน่วยควบรวม (5&6, 7&8, 9&10) ถือว่าผ่านเมื่อบันทึกผ่านครบทุกหน่วยย่อย
    const passed = syncNos.every((n) => Boolean(unitMap && unitMap[n] && unitMap[n].is_passed));
    const contentRead = passed || recs.some((r) => Boolean(r.is_content_read || r.is_passed));
    const attempts = recs.length ? Math.max(...recs.map((r) => Number(r.attempts_count || 0))) : 0;
    const bestScore = recs.length ? Math.max(...recs.map((r) => Number(r.best_quiz_score || 0))) : 0;
    const realTimes = recs.map((r) => Number(r.best_quiz_time_sec || 0)).filter((t) => t > 1);
    const anyTimes = recs.map((r) => Number(r.best_quiz_time_sec || 0)).filter((t) => t > 0);
    const bestTime = realTimes.length ? Math.min(...realTimes) : anyTimes.length ? Math.max(...anyTimes) : 0;
    const maxSteps = recs.length ? Math.max(...recs.map((r) => Number(r.steps_completed || 0))) : 0;
    const stepsDone = Math.min(totalSteps, contentRead ? totalSteps : maxSteps);
    const mergedProg = Object.assign({}, prog, {
      best_quiz_score: bestScore,
      best_quiz_time_sec: bestTime,
      attempts_count: attempts,
      steps_completed: maxSteps,
      is_content_read: contentRead,
      is_passed: passed
    });

    let statusClass = "is-neutral";
    let statusLabel = locked ? "ล็อกอยู่" : available ? "ยังไม่เริ่ม" : "รออัปเดตเนื้อหา";
    let statusIcon = locked ? icon("lock") : "";
    if (locked) {
      statusClass = "is-neutral";
      statusLabel = "ล็อกอยู่";
      statusIcon = icon("lock");
    } else if (passed) {
      statusClass = "is-pass";
      statusLabel = `เรียนจบ (${bestScore}/10)`;
      statusIcon = icon("check");
    } else if (attempts > 0) {
      statusClass = "is-warn";
      statusLabel = `สูงสุด ${bestScore}/10`;
    } else if (contentRead) {
      statusClass = "is-info";
      statusLabel = "เรียนครบแล้ว พร้อมทำแบบทดสอบ";
    } else if (stepsDone > 0) {
      statusClass = "is-warn";
      statusLabel = `กำลังเรียน (${stepsDone}/${totalSteps} ขั้น)`;
    }

    return {
      prog: mergedProg,
      locked,
      available,
      totalSteps,
      passed,
      contentRead,
      isRead: contentRead,
      attempts,
      bestScore,
      bestTime,
      stepsDone,
      statusClass,
      statusLabel,
      statusIcon
    };
  }

  /**
   * @param {object} unit    รายการจาก APP_CONFIG.UNITS_METADATA
   * @param {object} unitMap ความคืบหน้ารายหน่วยของผู้เรียน
   * @param {object} opts    { mode: "home" | "lessons", selected: boolean }
   */
  function renderLessonCard(unit, unitMap, opts = {}) {
    const esc = Utils.escapeHtml;
    const st = getUnitState(unit.no, unitMap);
    const openAttr = opts.mode === "lessons" ? "data-enter-unit" : "data-open-unit";
    const actionLabel = st.locked
      ? "ล็อกอยู่"
      : st.passed || st.contentRead
      ? "ทบทวน"
      : st.stepsDone > 0
      ? "เรียนต่อ"
      : "เข้าเรียน";

    const unlockLabel = st.locked ? getUnitUnlockLabel(unit) : "";
    const metaHtml = st.locked
      ? unlockLabel
        ? `${icon("clock")}<span>${esc(unlockLabel)}</span>`
        : `${icon("lock")}<span>อยู่ระหว่างปรับปรุงเนื้อหา</span>`
      : st.attempts > 0 && Number(st.prog.best_quiz_time_sec) > 0
      ? `${icon("clock")}<span>เวลาเร็วสุด ${Utils.formatDuration(st.prog.best_quiz_time_sec)}</span>`
      : st.available
      ? `${icon("book")}<span>${st.totalSteps} ขั้น</span><span class="dot-sep" aria-hidden="true"></span><span>แบบทดสอบ 10 ข้อ</span>`
      : `<span>รออัปเดตเนื้อหา</span>`;

    const quizBtn =
      opts.mode === "lessons" && st.available && st.contentRead
        ? `<button type="button" class="btn-secondary btn-sm" data-start-unit-quiz="${unit.no}">ทำแบบทดสอบ</button>`
        : "";

    const bookmarked = !st.locked && Bookmarks.has(unit.no);
    const displayNo = getUnitDisplayNo(unit);
    const badgeText = getUnitBadgeText(unit);

    return `
      <article class="lesson-card ${opts.selected ? "is-selected-unit" : ""} ${st.locked ? "is-locked" : ""}" data-unit-no="${unit.no}">
        <span class="lesson-card-number" aria-hidden="true">${esc(badgeText)}</span>
        <div class="lesson-card-top">
          <span class="unit-number-badge ${st.passed && !st.locked ? "is-done" : ""}">หมวด ${unit.moduleId}</span>
          <span class="status-pill ${st.statusClass}">${st.statusIcon}${esc(st.statusLabel)}</span>
          ${bookmarked ? `<span class="status-pill is-info" title="บันทึกไว้">${icon("bookmark", "icon-fill")}<span class="sr-only">บันทึกไว้</span></span>` : ""}
        </div>
        <h3 class="lesson-card-title">
          ${
            st.locked
              ? `<button type="button" class="lesson-card-link" disabled aria-disabled="true">
                   หน่วยที่ ${esc(displayNo)}: ${Utils.formatUnitTitleHtml(unit.title)}
                 </button>`
              : `<button type="button" class="lesson-card-link" ${openAttr}="${unit.no}">
                   หน่วยที่ ${esc(displayNo)}: ${Utils.formatUnitTitleHtml(unit.title)}
                 </button>`
          }
        </h3>
        <p class="lesson-card-desc">${esc(unit.subtitle)}</p>
        ${
          st.available
            ? `<div class="lesson-card-steps" role="img" aria-label="อ่านแล้ว ${st.stepsDone} จาก ${st.totalSteps} ขั้น${st.passed ? " และผ่านแบบทดสอบแล้ว" : ""}">
                ${Array.from({ length: st.totalSteps }, (_, i) => `<span class="lesson-card-step ${i < st.stepsDone ? "is-done" : ""}"></span>`).join("")}
                <span class="lesson-card-step is-quiz ${st.passed ? "is-done" : ""}"></span>
              </div>`
            : ""
        }
        <div class="lesson-card-foot">
          <span class="lesson-card-meta">${metaHtml}</span>
          <div class="lesson-card-actions">
            ${quizBtn}
            ${
              st.locked
                ? `<button type="button" class="btn-secondary btn-sm" disabled aria-label="หน่วยที่ ${esc(displayNo)} ล็อกอยู่">
                     ${icon("lock")}
                     <span>ล็อกอยู่</span>
                   </button>`
                : `<button type="button" class="btn-primary btn-sm" ${openAttr}="${unit.no}" aria-label="${actionLabel}หน่วยที่ ${esc(displayNo)}">
                     <span>${actionLabel}</span>
                     ${icon("arrow-right", "icon-nudge-right")}
                   </button>`
            }
          </div>
        </div>
      </article>
    `;
  }

  /* ==========================================================================
     3. GLASS GRID (SEEDED STAIRCASE)
     ========================================================================== */

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const GLASS_SEED = 21901;
  const GAP = 2;

  function tileHtml(r, cols, offsets, holes) {
    let html = "";
    for (let c = 0; c < cols; c++) {
      const isVoid = r < offsets[c] || holes.has(`${r}:${c}`);
      const isEdge = !isVoid && r <= offsets[c] + 2;
      html += `<span class="glass-tile${isVoid ? " is-void" : ""}${isEdge ? " is-edge" : ""}" style="--wave:${Math.min(14, r)}"></span>`;
    }
    return html;
  }

  /**
   * สร้างกริดครั้งเดียว ถ้าพื้นที่สูงขึ้นภายหลัง (ฟอนต์โหลดเสร็จ, เนื้อหาเพิ่ม) จะเติมแถวต่อท้ายเท่านั้น
   * ไม่ล้างของเดิม จึงไม่มีการเล่นแอนิเมชันซ้ำจนดูเหมือนหน้าจอกระพริบ
   */
  function buildGlassGrid(gridEl) {
    const zone = gridEl.parentElement;
    if (!zone) return;
    const width = zone.clientWidth;
    const height = zone.clientHeight;
    if (!width || !height) return;

    const cols = window.matchMedia("(max-width: 639px)").matches ? 6 : 10;
    const tile = (width - GAP * (cols - 1)) / cols;
    const rowsNeeded = Math.ceil(height / (tile + GAP)) + 1;
    const state = gridEl.__grid || (gridEl.__grid = { cols: 0, rows: 0, offsets: [], holes: new Set() });

    if (state.cols !== cols) {
      const rand = mulberry32(GLASS_SEED + cols);
      state.offsets = [];
      for (let c = 0; c < cols; c++) state.offsets.push(Math.floor(rand() * 4));
      state.holes = new Set();
      for (let c = 0; c < cols; c++) {
        if (rand() < 0.3) state.holes.add(`${state.offsets[c] + 1}:${c}`);
      }
      state.cols = cols;
      state.rows = 0;
      gridEl.style.setProperty("--glass-cols", String(cols));
      gridEl.innerHTML = "";
    }

    if (rowsNeeded <= state.rows) return;
    let html = "";
    for (let r = state.rows; r < rowsNeeded; r++) html += tileHtml(r, cols, state.offsets, state.holes);
    gridEl.insertAdjacentHTML("beforeend", html);
    state.rows = rowsNeeded;
  }

  function initGlassGrids() {
    const grids = document.querySelectorAll(".glass-grid");
    if (!grids.length) return;
    grids.forEach((g) => buildGlassGrid(g));

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", () => grids.forEach((g) => buildGlassGrid(g)));
      return;
    }
    let raf = 0;
    const ro = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        grids.forEach((g) => buildGlassGrid(g));
      });
    });
    grids.forEach((g) => g.parentElement && ro.observe(g.parentElement));
  }

  /* ==========================================================================
     4. MOTION POLISH: intro once, cursor glow, glass spotlight, card tilt
     ========================================================================== */

  const isReducedMotion = () => document.documentElement.getAttribute("data-motion") === "reduced";
  const canHover = () => window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  // แอนิเมชันเปิดตัวของหน้าแรกเล่นครั้งเดียวต่อการโหลดหน้า กลับมาหน้าแรกอีกครั้งจะไม่เล่นซ้ำ
  let introPlayed = false;
  function playHomeIntro() {
    if (introPlayed) return;
    introPlayed = true;
    const home = document.getElementById("view-home");
    if (!home || isReducedMotion()) return;
    home.classList.add("is-intro");
    setTimeout(() => home.classList.remove("is-intro"), 2200);
  }

  function trackPointer(el, onMove) {
    let raf = 0;
    let last = null;
    el.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType === "touch" || isReducedMotion()) return;
        last = e;
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (last) onMove(last);
        });
      },
      { passive: true }
    );
  }

  function initHeroGlow() {
    const hero = document.getElementById("home-hero");
    if (!hero) return;
    trackPointer(hero, (e) => {
      const rect = hero.getBoundingClientRect();
      hero.style.setProperty("--mx", `${(e.clientX - rect.left).toFixed(1)}px`);
      hero.style.setProperty("--my", `${(e.clientY - rect.top).toFixed(1)}px`);
    });
  }

  // แสงใต้กระจก: ช่องกระจกใกล้เคอร์เซอร์สว่างขึ้นเหมือนมีแสงส่องจากด้านหลัง
  function initGlassSpotlight() {
    document.querySelectorAll(".glass-zone").forEach((zone) => {
      trackPointer(zone, (e) => {
        const rect = zone.getBoundingClientRect();
        zone.style.setProperty("--gx", `${(e.clientX - rect.left).toFixed(1)}px`);
        zone.style.setProperty("--gy", `${(e.clientY - rect.top).toFixed(1)}px`);
        zone.classList.add("is-lit");
      });
      zone.addEventListener("pointerleave", () => zone.classList.remove("is-lit"));
    });
  }

  // การ์ดบทเรียนเอียงตามเคอร์เซอร์เล็กน้อย และมีแสงเงาวิ่งตามตำแหน่งเมาส์
  function initCardTilt() {
    if (!canHover()) return;
    let active = null;
    let raf = 0;
    let last = null;
    const reset = (card) => {
      card.style.removeProperty("--rx");
      card.style.removeProperty("--ry");
      card.classList.remove("is-tilting");
    };
    document.addEventListener(
      "pointermove",
      (e) => {
        if (isReducedMotion() || e.pointerType === "touch") return;
        const card = e.target.closest && e.target.closest(".lesson-card");
        if (active && active !== card) {
          reset(active);
          active = null;
        }
        if (!card) return;
        active = card;
        last = e;
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!active || !last || !active.isConnected) return;
          const rect = active.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const px = (last.clientX - rect.left) / rect.width;
          const py = (last.clientY - rect.top) / rect.height;
          active.style.setProperty("--rx", `${((0.5 - py) * 5).toFixed(2)}deg`);
          active.style.setProperty("--ry", `${((px - 0.5) * 6).toFixed(2)}deg`);
          active.style.setProperty("--px", `${(px * 100).toFixed(1)}%`);
          active.style.setProperty("--py", `${(py * 100).toFixed(1)}%`);
          active.classList.add("is-tilting");
        });
      },
      { passive: true }
    );
    document.addEventListener("pointerleave", () => {
      if (active) {
        reset(active);
        active = null;
      }
    });
  }

  function initHeaderScrollState() {
    let ticking = false;
    const apply = () => {
      ticking = false;
      document.documentElement.classList.toggle("is-scrolled", (window.scrollY || 0) > 8);
    };
    window.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(apply);
      },
      { passive: true }
    );
    apply();
  }

  /* ==========================================================================
     5. BOOKMARKS (LOCAL ONLY)
     ========================================================================== */

  const Bookmarks = {
    _cacheKey: "",
    _cacheSet: null,
    _key() {
      const user = window.AuthManager && window.AuthManager.getCurrentUser && window.AuthManager.getCurrentUser();
      return `cdti_21901_bookmarks_${user && user.student_id ? user.student_id : "guest"}`;
    },
    _loadSet() {
      const key = this._key();
      if (this._cacheKey === key && this._cacheSet) return this._cacheSet;
      let list = [];
      try {
        const raw = localStorage.getItem(key);
        const arr = raw ? JSON.parse(raw) : [];
        if (Array.isArray(arr)) list = arr.map(Number).filter((n) => n >= 1 && n <= CFG.TOTAL_UNITS);
      } catch (e) {}
      this._cacheKey = key;
      this._cacheSet = new Set(list);
      return this._cacheSet;
    },
    has(unitNo) {
      return this._loadSet().has(Number(unitNo));
    },
    toggle(unitNo) {
      const no = Number(unitNo);
      const set = this._loadSet();
      const added = !set.has(no);
      if (added) set.add(no);
      else set.delete(no);
      try {
        localStorage.setItem(this._cacheKey, JSON.stringify(Array.from(set)));
      } catch (e) {}
      return added;
    }
  };

  Utils.icon = icon;
  Utils.getUnitMetaByNo = getUnitMetaByNo;
  Utils.getCanonicalUnitNo = getCanonicalUnitNo;
  Utils.getUnitDisplayNo = getUnitDisplayNo;
  Utils.getUnitBadgeText = getUnitBadgeText;
  Utils.getUnitSyncNos = getUnitSyncNos;
  Utils.getNextUnitMeta = getNextUnitMeta;
  Utils.getUnitUnlockAt = getUnitUnlockAt;
  Utils.getUnitUnlockLabel = getUnitUnlockLabel;
  Utils.isUnitLocked = isUnitLocked;
  Utils.getUnitState = getUnitState;
  Utils.renderLessonCard = renderLessonCard;
  window.Bookmarks = Bookmarks;
  window.GlassGrid = { refresh: () => document.querySelectorAll(".glass-grid").forEach((g) => buildGlassGrid(g)) };
  window.UiFx = { playHomeIntro };

  function init() {
    initGlassGrids();
    initHeroGlow();
    initGlassSpotlight();
    initCardTilt();
    initHeaderScrollState();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
