/**
 * ============================================================================
 * js/admin.js — Instructor Admin Console Controller
 * รายวิชา: 21901-2017 เทคโนโลยีการนำเข้าข้อมูลสู่ระบบคอมพิวเตอร์ (CDTI)
 * ============================================================================
 */

(function () {
  const CFG = window.APP_CONFIG;
  const API = window.BackendAPI;
  const Utils = window.AppUtils;

  const TOKEN_KEY = "cdti_21901_admin_token_v1";
  const VALID_VIEWS = ["overview", "students", "units", "logs"];

  const state = {
    token: "",
    admin: null,
    activeView: "overview",
    studentsMode: "roster",
    chartMetric: "pass_rate",
    chartHideLocked: true,
    matrixHideLocked: true,
    unitsHideLocked: false,
    studentSearch: "",
    studentFilter: "all",
    studentSort: "id_asc",
    selectedUnitNo: null,
    logsSearch: "",
    logsType: "ALL",
    students: [],
    unitAnalytics: [],
    recentLogs: [],
    allLogs: [],
    summary: null,
    fetchedAt: "",
    isLoading: false,
    pwdBannerDismissed: false,
    drawerStudentId: "",
    drawerTab: "progress",
    drawerHighlightUnit: null,
    drawerOpener: null,
    studentLogsCache: {},
    pendingConfirm: null,
    isConfirmBusy: false,
    overviewReqSeq: 0,
    drawerCloseTimer: 0,
    studentClassCache: new Map(),
    unlockedPassCache: new Map()
  };

  /* ==========================================================================
     1. HELPERS & DATA CALCULATIONS (SINGLE SOURCE OF TRUTH)
     ========================================================================== */

  const esc = (s) => (Utils && Utils.escapeHtml ? Utils.escapeHtml(s) : String(s == null ? "" : s));
  const UNLOCKED_UNIT_NOS = Array.isArray(CFG.UNLOCKED_UNITS)
    ? CFG.UNLOCKED_UNITS.slice()
    : Array.from({ length: CFG.TOTAL_UNITS }, (_, i) => i + 1);
  const UNLOCKED_UNIT_SET = new Set(UNLOCKED_UNIT_NOS);

  function getUnlockedUnitNos() {
    return UNLOCKED_UNIT_NOS;
  }

  function getTotalUnlockedCount() {
    return UNLOCKED_UNIT_NOS.length;
  }

  function getStudentUnitRec(student, unitMeta) {
    const units = (student && student.units) || {};
    const nos = Utils.getUnitSyncNos(unitMeta);
    const recs = nos.map((n) => units[n]).filter(Boolean);
    if (!recs.length) return null;
    if (recs.length === 1) return recs[0];

    // สำหรับหน่วยควบรวม (5&6, 7&8, 9&10) รวมสถานะให้แม่นยำ: ผ่านเมื่อผ่านครบทุกหน่วยย่อย
    const allPassed = nos.every((n) => Boolean(units[n] && units[n].is_passed));
    const anyRead = recs.some((r) => Boolean(r.is_content_read || r.is_passed));
    const maxSteps = Math.max(...recs.map((r) => Number(r.steps_completed || 0)));
    const maxAttempts = Math.max(...recs.map((r) => Number(r.attempts_count || 0)));
    const bestScore = Math.max(...recs.map((r) => Number(r.best_quiz_score || 0)));
    const realTimes = recs
      .map((r) => Number(r.best_quiz_time_sec || 0))
      .filter((t) => t > 1);
    const fallbackTimes = recs.map((r) => Number(r.best_quiz_time_sec || 0)).filter((t) => t > 0);
    const bestTime = realTimes.length ? Math.min(...realTimes) : fallbackTimes.length ? Math.max(...fallbackTimes) : 0;

    return {
      unit_no: unitMeta.no,
      steps_completed: maxSteps,
      is_content_read: anyRead,
      best_quiz_score: bestScore,
      best_quiz_time_sec: bestTime,
      is_passed: allPassed,
      attempts_count: maxAttempts,
      updated_at: recs[0].updated_at || ""
    };
  }

  function countStudentUnlockedPassed(student) {
    if (!student) return 0;
    if (state.unlockedPassCache.has(student.student_id)) {
      return state.unlockedPassCache.get(student.student_id);
    }
    const units = student.units || {};
    let count = 0;
    UNLOCKED_UNIT_SET.forEach((uNo) => {
      if (units[uNo] && units[uNo].is_passed) count += 1;
    });
    state.unlockedPassCache.set(student.student_id, count);
    return count;
  }

  function rebuildStudentCaches() {
    state.unlockedPassCache.clear();
    state.studentClassCache.clear();
    state.students.forEach((st) => {
      countStudentUnlockedPassed(st);
      state.studentClassCache.set(st.student_id, computeStudentClassification(st));
    });
  }

  function classifyStudent(student) {
    if (!student) return { key: "not_started", label: "ยังไม่เริ่ม", pillClass: "is-neutral", priority: 2 };
    if (state.studentClassCache.has(student.student_id)) {
      return state.studentClassCache.get(student.student_id);
    }
    const res = computeStudentClassification(student);
    state.studentClassCache.set(student.student_id, res);
    return res;
  }

  function hasAnyProgress(student) {
    const units = (student && student.units) || {};
    return Object.keys(units).some((k) => {
      const r = units[k];
      return r && (r.steps_completed > 0 || r.is_content_read || r.attempts_count > 0 || r.is_passed);
    });
  }

  function isInactiveOver7Days(student) {
    const ts = student && student.last_active_at;
    if (!ts) return true;
    const ms = Date.parse(ts);
    if (Number.isNaN(ms)) return false;
    return Date.now() - ms > 7 * 24 * 60 * 60 * 1000;
  }

  function computeStudentClassification(student) {
    const unlockedTotal = getTotalUnlockedCount();
    const unlockedPassed = countStudentUnlockedPassed(student);
    const anyProg = hasAnyProgress(student);

    if (student.cert_unlocked || Number(student.passed_units_count || 0) >= CFG.TOTAL_UNITS) {
      return { key: "certified", label: "ได้เกียรติบัตร", pillClass: "is-pass", priority: 5 };
    }
    if (unlockedTotal > 0 && unlockedPassed >= unlockedTotal) {
      return { key: "unlocked_done", label: "ผ่านหน่วยที่เปิดแล้ว", pillClass: "is-pass", priority: 4 };
    }
    if (Number(student.stuck_attempts_count || 0) >= 2) {
      const disp = Utils.getUnitDisplayNo(student.stuck_unit_no);
      return {
        key: "attention",
        label: "ควรติดตาม",
        pillClass: "is-fail",
        reason: `ลองสอบหน่วย ${disp} แล้ว ${student.stuck_attempts_count} ครั้งยังไม่ผ่าน`,
        priority: 1
      };
    }
    if (!anyProg && Number(student.passed_units_count || 0) === 0) {
      return {
        key: "not_started",
        label: "ยังไม่เริ่ม",
        pillClass: "is-neutral",
        reason: "ยังไม่ได้เริ่มเข้าเรียนบทเรียนใดเลย",
        priority: 2
      };
    }
    if (isInactiveOver7Days(student) && unlockedPassed < unlockedTotal) {
      return {
        key: "attention",
        label: "ควรติดตาม",
        pillClass: "is-warn",
        reason: `ขาดการเข้าเรียนเกิน 7 วัน (ผ่าน ${unlockedPassed}/${unlockedTotal} หน่วยที่เปิด)`,
        priority: 3
      };
    }
    return { key: "in_progress", label: "กำลังเรียน", pillClass: "is-info", priority: 4 };
  }

  function buildLessonAnalyticsRows() {
    const students = state.students || [];
    const totalStudents = students.length;

    return CFG.UNITS_METADATA.map((meta) => {
      const canonical = meta.no;
      const locked = Utils.isUnitLocked(canonical);
      const displayNo = Utils.getUnitDisplayNo(meta);
      const shortTitle = meta.title.replace(/\s*\([^)]*\)\s*/g, "").trim();

      let readCount = 0;
      let attemptedCount = 0;
      let passedCount = 0;
      let scoreSum = 0;
      let attemptsSum = 0;
      let timeSum = 0;
      let timeCount = 0;

      students.forEach((st) => {
        const rec = getStudentUnitRec(st, meta);
        if (!rec) return;
        if (rec.is_content_read || rec.is_passed) readCount += 1;
        if (Number(rec.attempts_count || 0) > 0) {
          attemptedCount += 1;
          scoreSum += Number(rec.best_quiz_score || 0);
          attemptsSum += Number(rec.attempts_count || 0);
          if (Number(rec.best_quiz_time_sec || 0) > 0) {
            timeSum += Number(rec.best_quiz_time_sec || 0);
            timeCount += 1;
          }
        }
        if (rec.is_passed) passedCount += 1;
      });

      return {
        unitNo: canonical,
        meta,
        displayNo,
        title: meta.title,
        shortTitle,
        locked,
        read_count: readCount,
        attempted_count: attemptedCount,
        passed_count: passedCount,
        pass_rate: totalStudents > 0 ? Math.round((passedCount / totalStudents) * 1000) / 10 : 0,
        avg_score: attemptedCount > 0 ? Math.round((scoreSum / attemptedCount) * 10) / 10 : null,
        avg_attempts: attemptedCount > 0 ? Math.round((attemptsSum / attemptedCount) * 10) / 10 : 0,
        avg_time_sec: timeCount > 0 ? Math.round(timeSum / timeCount) : 0
      };
    });
  }

  function formatRelativeTime(isoStr) {
    if (!isoStr) return "-";
    const ms = Date.parse(isoStr);
    if (Number.isNaN(ms)) return "-";
    const diffMin = Math.floor((Date.now() - ms) / 60000);
    if (diffMin < 1) return "เมื่อสักครู่";
    if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} ชม. ที่แล้ว`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 14) return `${diffDay} วันที่แล้ว`;
    return new Date(ms).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
  }

  function formatShortDateTime(isoStr) {
    if (!isoStr) return "-";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "-";
    const datePart = d.toLocaleDateString("th-TH", { day: "2-digit", month: "short" });
    const timePart = d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false });
    return `${datePart} ${timePart}`;
  }

  function formatFreshnessTime(isoStr) {
    if (!isoStr) return "รอซิงก์ข้อมูล";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "อัปเดตแล้ว";
    const t = d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false });
    return `อัปเดตล่าสุด ${t} น.`;
  }

  function describeAction(actionType) {
    const map = {
      QUIZ_SUBMIT: "ส่งแบบทดสอบท้ายหน่วย",
      READ_COMPLETE: "อ่านเนื้อหาครบหน่วย",
      LOGIN: "เข้าสู่ระบบผู้เรียน",
      REGISTER: "ลงทะเบียนผู้เรียนใหม่",
      CERT_CLAIM: "ดาวน์โหลดเกียรติบัตร",
      PASS_CHANGE: "ผู้เรียนเปลี่ยนรหัสผ่าน",
      ADMIN_LOGIN: "ผู้สอนเข้าสู่ระบบ",
      ADMIN_PASS_CHANGE: "ผู้สอนเปลี่ยนรหัสผ่าน",
      ADMIN_RESET_PASS: "ผู้สอนรีเซ็ตรหัสผ่านนักเรียน",
      ADMIN_UPDATE_USER: "ผู้สอนแก้ไขชื่อนักเรียน",
      ADMIN_RESET_PROGRESS: "ผู้สอนรีเซ็ตความคืบหน้า",
      ADMIN_DELETE_USER: "ผู้สอนลบบัญชีนักเรียน"
    };
    return map[String(actionType || "").toUpperCase()] || String(actionType || "-");
  }

  function formatLogTarget(targetId) {
    const raw = String(targetId || "").trim();
    const singleMatch = raw.match(/^(?:UNIT_|U)(\d+)$/i);
    if (singleMatch) {
      const no = Number(singleMatch[1]);
      return `หน่วยที่ ${Utils.getUnitDisplayNo(no)}`;
    }
    const multiMatch = raw.match(/^UNITS_([\d_]+)$/i);
    if (multiMatch) {
      const labels = [];
      multiMatch[1].split("_").forEach((part) => {
        const n = Number(part);
        if (!n) return;
        const disp = Utils.getUnitDisplayNo(n);
        if (!labels.includes(disp)) labels.push(disp);
      });
      if (labels.length) return `หน่วยที่ ${labels.join(", ")}`;
    }
    const byMatch = raw.match(/^BY_(.+)$/i);
    if (byMatch) return `โดย ${byMatch[1]}`;
    if (raw === "ACCOUNT") return "บัญชีผู้เรียน";
    if (raw === "SESSION") return "เซสชัน";
    if (raw === "SECURITY") return "ความปลอดภัย";
    if (raw === "CONSOLE") return "หน้าผู้ดูแลระบบ";
    if (raw === "ALL_UNITS") return "ทุกหน่วย (1-16)";
    if (raw.startsWith("CERT")) return "เกียรติบัตร 21901-2017";
    return raw || "-";
  }

  function updateLockedFilterLabels() {
    const lockedLabels = CFG.UNITS_METADATA
      .filter((m) => Utils.isUnitLocked(m.no))
      .map((m) => Utils.getUnitDisplayNo(m));
    const matWrap = document.getElementById("admin-matrix-hide-locked-wrap");
    const matLabel = document.getElementById("admin-matrix-hide-locked-label");
    if (matWrap) {
      matWrap.classList.toggle("hidden", lockedLabels.length === 0);
    }
    if (matLabel && lockedLabels.length) {
      matLabel.textContent = `ซ่อนหน่วยที่ล็อก (${lockedLabels.join(", ")})`;
    }
  }

  function setAlertBox(id, message, type = "error") {
    const el = document.getElementById(id);
    if (!el) return;
    if (!message) {
      el.classList.add("hidden");
      el.textContent = "";
      return;
    }
    el.className = `form-alert ${type === "success" ? "is-success" : "is-error"}`;
    el.textContent = message;
    if (type !== "success") {
      window.MotionEngine?.shakeElement(el);
      window.SoundEngine?.playError?.();
    }
  }

  /* ==========================================================================
     2. SESSION & ROUTE GUARD
     ========================================================================== */

  function saveToken(token) {
    state.token = String(token || "");
    try {
      if (state.token) sessionStorage.setItem(TOKEN_KEY, state.token);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }

  function loadStoredToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch (e) {
      return "";
    }
  }

  function updateConnectionCaption() {
    const el = document.getElementById("admin-connection-caption");
    if (!el) return;
    if (API.isAdminSandboxMode()) {
      el.textContent = "โหมดการทำงานปัจจุบัน: Sandbox ในเครื่อง (บัญชีทดสอบ admin / admin)";
    } else {
      el.textContent = "โหมดการทำงานปัจจุบัน: เชื่อมต่อ Google Sheets ผ่าน Google Apps Script";
    }
  }

  function showAuthScreen(message) {
    document.getElementById("admin-auth-screen")?.classList.remove("hidden");
    document.getElementById("admin-shell")?.classList.add("hidden");
    closeStudentDrawer(true);
    closeModal("admin-account-modal");
    closeModal("admin-confirm-modal");
    updateConnectionCaption();
    if (message) setAlertBox("admin-login-alert", message, "error");
  }

  function showAdminShell() {
    document.getElementById("admin-auth-screen")?.classList.add("hidden");
    document.getElementById("admin-shell")?.classList.remove("hidden");

    const navName = document.getElementById("admin-nav-name");
    const navUser = document.getElementById("admin-nav-user");
    if (navName && state.admin) navName.textContent = state.admin.display_name || "ครูผู้สอน";
    if (navUser && state.admin) navUser.textContent = state.admin.username || "admin";

    const sandboxBanner = document.getElementById("admin-sandbox-banner");
    if (sandboxBanner) {
      const showSandbox = API.isAdminSandboxMode() && API.isCloudConfigured();
      sandboxBanner.classList.toggle("hidden", !showSandbox);
    }

    const pwdBanner = document.getElementById("admin-default-pwd-banner");
    if (pwdBanner) {
      const showWarn = Boolean(state.admin && state.admin.using_default_password && !state.pwdBannerDismissed);
      pwdBanner.classList.toggle("hidden", !showWarn);
    }
  }

  function handleUnauthorized(res) {
    if (res && res.unauthorized) {
      saveToken("");
      state.admin = null;
      showAuthScreen(res.error || "เซสชันผู้ดูแลระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่");
      return true;
    }
    return false;
  }

  /* ==========================================================================
     3. DATA LOADING & VIEW ROUTING
     ========================================================================== */

  function renderLoadingSkeletons() {
    const tbodyIds = ["admin-overview-logs-tbody", "admin-roster-tbody", "admin-units-tbody", "admin-logs-tbody"];
    tbodyIds.forEach((id) => {
      const el = document.getElementById(id);
      if (!el || el.children.length > 0) return;
      el.innerHTML = Array.from({ length: 4 })
        .map(
          () => `
          <tr>
            <td colspan="7"><span class="admin-skeleton-bar"></span></td>
          </tr>`
        )
        .join("");
    });
  }

  async function refreshOverview(options = {}) {
    if (!state.token) return;
    const reqSeq = ++state.overviewReqSeq;
    state.isLoading = true;
    const refreshBtn = document.getElementById("admin-refresh-btn");
    const errorPanel = document.getElementById("admin-overview-error");
    if (errorPanel) errorPanel.classList.add("hidden");
    if (!state.students.length) renderLoadingSkeletons();
    if (options.showButtonLoading && refreshBtn) {
      window.MotionEngine?.setButtonLoading(refreshBtn, true, "กำลังโหลด...");
    } else {
      window.MotionEngine?.startTopLoader();
    }

    try {
      const res = await API.adminGetOverview(state.token);
      if (reqSeq !== state.overviewReqSeq) return;
      if (handleUnauthorized(res)) return;
      if (!res || !res.ok) {
        if (errorPanel) {
          errorPanel.classList.remove("hidden");
          const txt = document.getElementById("admin-overview-error-text");
          if (txt) {
            const stamp = state.fetchedAt ? ` (${formatFreshnessTime(state.fetchedAt)})` : "";
            txt.textContent = `${(res && res.error) || "ไม่สามารถโหลดข้อมูลจากเซิร์ฟเวอร์ได้"}${stamp}`;
          }
        }
        return;
      }

      state.admin = res.admin || state.admin;
      state.summary = res.summary || null;
      state.students = Array.isArray(res.students) ? res.students : [];
      state.unitAnalytics = Array.isArray(res.unit_analytics) ? res.unit_analytics : [];
      state.recentLogs = Array.isArray(res.recent_logs) ? res.recent_logs : [];
      state.allLogs = state.recentLogs.slice();
      state.fetchedAt = res.fetched_at || new Date().toISOString();
      state.studentLogsCache = {};
      rebuildStudentCaches();
      updateLockedFilterLabels();

      showAdminShell();
      renderActiveView();

      if (state.drawerStudentId) {
        const stillExists = state.students.find((s) => s.student_id === state.drawerStudentId);
        if (stillExists) renderDrawerContent();
        else closeStudentDrawer();
      }
      if (options.toast) {
        Utils.showToast("อัปเดตข้อมูลล่าสุดจากระบบเรียบร้อยแล้ว", "success");
      }
    } finally {
      if (reqSeq === state.overviewReqSeq) {
        state.isLoading = false;
      }
      if (options.showButtonLoading && refreshBtn) {
        window.MotionEngine?.setButtonLoading(refreshBtn, false);
      } else {
        window.MotionEngine?.doneTopLoader();
      }
    }
  }

  function switchView(viewName, opts = {}) {
    const target = VALID_VIEWS.includes(viewName) ? viewName : "overview";
    state.activeView = target;

    VALID_VIEWS.forEach((v) => {
      document.getElementById(`admin-view-${v}`)?.classList.toggle("hidden", v !== target);
    });

    document.querySelectorAll("[data-admin-view]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-admin-view") === target);
    });

    if (target === "overview") renderOverviewView();
    else if (target === "students") renderStudentsView();
    else if (target === "units") renderUnitsView();
    else if (target === "logs") renderLogsView();

    if (opts.scrollTop !== false) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function renderActiveView() {
    if (state.activeView === "overview") renderOverviewView();
    else if (state.activeView === "students") renderStudentsView();
    else if (state.activeView === "units") renderUnitsView();
    else if (state.activeView === "logs") renderLogsView();
  }

  function renderOverviewChart(precomputedLessons) {
    const lessons = precomputedLessons || buildLessonAnalyticsRows();
    const unlockedLessons = lessons.filter((l) => !l.locked);
    const chartRows = state.chartHideLocked ? unlockedLessons : lessons;
    const chartSub = document.getElementById("admin-chart-subtitle");
    if (chartSub) {
      chartSub.textContent =
        state.chartMetric === "avg_score"
          ? "แสดงคะแนนเฉลี่ยของผู้ที่เข้าทำแบบทดสอบในแต่ละบทเรียน (เส้นประคือเกณฑ์ผ่าน 8/10)"
          : "แสดงร้อยละของผู้เรียนที่สอบผ่านเกณฑ์ 8/10 ในแต่ละบทเรียน (เส้นประคือเกณฑ์เป้าหมาย 80%)";
    }
    const chartHost = document.getElementById("admin-unit-chart-host");
    if (chartHost && window.AdminCharts) {
      window.AdminCharts.renderUnitBarChart(chartHost, chartRows, {
        metric: state.chartMetric,
        totalStudents: state.students.length,
        onSelectUnit: (unitNo) => {
          state.selectedUnitNo = unitNo;
          switchView("units");
        }
      });
    }
  }

  /* ==========================================================================
     4. VIEW 1: OVERVIEW (KPIs, SVG CHART, ATTENTION QUEUE, RECENT LOGS)
     ========================================================================== */

  function renderOverviewView() {
    const students = state.students;
    const total = students.length;
    const unlockedTotal = getTotalUnlockedCount();
    const lessons = buildLessonAnalyticsRows();

    // คำนวณตัวเลขทั้งหมดจาก state.students เดียวกันเพื่อให้ตรงกันทุกจุด 100%
    let sumUnlockedRatio = 0;
    let sumPassed16 = 0;
    let sumQuizScore = 0;
    let unlockedDoneCount = 0;
    let certCount = 0;
    let notStartedCount = 0;
    let active7d = 0;
    const attentionList = [];

    students.forEach((st) => {
      const uPassed = countStudentUnlockedPassed(st);
      if (unlockedTotal > 0) sumUnlockedRatio += uPassed / unlockedTotal;
      sumPassed16 += Number(st.passed_units_count || 0);
      sumQuizScore += Number(st.total_quiz_score || 0);
      if (unlockedTotal > 0 && uPassed >= unlockedTotal) unlockedDoneCount += 1;
      if (st.cert_unlocked || Number(st.passed_units_count || 0) >= CFG.TOTAL_UNITS) certCount += 1;
      if (!isInactiveOver7Days(st)) active7d += 1;

      const cls = classifyStudent(st);
      if (cls.key === "not_started") notStartedCount += 1;
      if (cls.key === "attention" || cls.key === "not_started") {
        attentionList.push({ student: st, cls });
      }
    });

    attentionList.sort((a, b) => {
      if (a.cls.priority !== b.cls.priority) return a.cls.priority - b.cls.priority;
      return Number(b.student.stuck_attempts_count || 0) - Number(a.student.stuck_attempts_count || 0);
    });

    const avgUnlockedPct = total > 0 ? Math.round((sumUnlockedRatio / total) * 1000) / 10 : 0;
    const avgPassed16 = total > 0 ? Math.round((sumPassed16 / total) * 10) / 10 : 0;
    const avgScore = total > 0 ? Math.round((sumQuizScore / total) * 10) / 10 : 0;

    // หาหน่วยที่เปิดสอนซึ่งมีอัตราผ่านต่ำสุดเพื่อเขียน Finding 1 บรรทัด
    const unlockedLessons = lessons.filter((l) => !l.locked);
    const bottleneck =
      total > 0 && unlockedLessons.length
        ? unlockedLessons.slice().sort((a, b) => a.pass_rate - b.pass_rate)[0]
        : null;

    const findingEl = document.getElementById("admin-overview-finding");
    if (findingEl) {
      if (total === 0) {
        findingEl.textContent = "ยังไม่มีผู้เรียนลงทะเบียนในระบบ เมื่อนักเรียนสมัครและเริ่มเรียน ข้อมูลสรุปจะปรากฏที่นี่อัตโนมัติ";
      } else {
        const parts = [
          `ผู้เรียนทั้งหมด ${total} คน ผ่านครบ ${unlockedTotal} หน่วยที่เปิดสอนแล้ว ${unlockedDoneCount} คน`
        ];
        if (bottleneck && bottleneck.pass_rate < 80) {
          parts.push(`หน่วยที่ ${bottleneck.displayNo} มีอัตราผ่านต่ำสุด (${Math.round(bottleneck.pass_rate)}%)`);
        }
        if (notStartedCount > 0) {
          parts.push(`ยังไม่เริ่มเรียน ${notStartedCount} คน`);
        }
        findingEl.textContent = parts.join(" | ");
      }
    }

    const freshEl = document.getElementById("admin-freshness-stamp");
    if (freshEl) freshEl.textContent = formatFreshnessTime(state.fetchedAt);

    // KPI Strip
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setText("kpi-avg-progress", `${avgUnlockedPct}%`);
    setText("kpi-avg-progress-sub", `เฉลี่ย ${avgPassed16} / ${CFG.TOTAL_UNITS} หน่วยทั้งหมด`);
    setText("kpi-total-students", `${total} คน`);
    setText("kpi-active-sub", `ใช้งานใน 7 วันล่าสุด ${active7d} คน`);
    setText("kpi-avg-score", `${avgScore}`);
    setText("kpi-avg-score-sub", `จากคะแนนเต็มรวม ${CFG.TOTAL_UNITS * 10} คะแนน`);
    setText("kpi-cert-count", `${certCount} คน`);
    setText("kpi-cert-sub", `ผ่านหน่วยที่เปิดแล้ว ${unlockedDoneCount} คน`);

    // SVG Unit Chart
    renderOverviewChart(lessons);

    // Attention Queue (capped at 5 rows)
    const countPill = document.getElementById("admin-attention-count-pill");
    if (countPill) {
      countPill.textContent = `${attentionList.length} คน`;
      countPill.className = `status-pill ${attentionList.length > 0 ? "is-warn" : "is-pass"}`;
    }

    const attListEl = document.getElementById("admin-attention-list");
    if (attListEl) {
      if (!attentionList.length) {
        attListEl.innerHTML = `<li class="admin-attention-empty">ผู้เรียนทุกคนมีความคืบหน้าปกติ ไม่มีกลุ่มเสี่ยงที่ต้องติดตามเร่งด่วน</li>`;
      } else {
        attListEl.innerHTML = attentionList
          .slice(0, 5)
          .map(({ student, cls }) => {
            const avatar = student.avatar_url || Utils.buildInitialsAvatarDataUrl(student.full_name);
            return `
              <li class="admin-attention-item">
                <button type="button" class="admin-attention-btn" data-open-student="${esc(student.student_id)}">
                  <span class="admin-attention-main">
                    <img src="${esc(avatar)}" alt="" class="avatar-circle" data-fallback-name="${esc(student.full_name)}" loading="lazy" decoding="async" />
                    <span class="admin-attention-info">
                      <span class="admin-attention-name">${esc(student.full_name)}</span>
                      <span class="admin-attention-reason">${esc(cls.reason || cls.label)}</span>
                    </span>
                  </span>
                  <span class="status-pill ${cls.pillClass}">${esc(cls.label)}</span>
                </button>
              </li>
            `;
          })
          .join("");
      }
    }

    // Recent Activity Logs (capped at 6 rows)
    renderLogsTableRows("admin-overview-logs-tbody", state.recentLogs.slice(0, 6));
  }

  /* ==========================================================================
     5. VIEW 2: STUDENTS ROSTER & 16-UNIT SCORE MATRIX
     ========================================================================== */

  function getFilteredStudents() {
    const q = state.studentSearch.trim().toLowerCase();
    const filter = state.studentFilter;
    const sort = state.studentSort;

    const filtered = state.students.filter((st) => {
      if (q) {
        const hay = `${st.student_id} ${st.full_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter !== "all") {
        const cls = classifyStudent(st);
        if (filter === "attention") {
          if (cls.key !== "attention" && cls.key !== "not_started") return false;
        } else if (cls.key !== filter) {
          return false;
        }
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === "progress_desc") {
        return Number(b.passed_units_count || 0) - Number(a.passed_units_count || 0) || Number(b.total_quiz_score || 0) - Number(a.total_quiz_score || 0);
      }
      if (sort === "progress_asc") {
        return Number(a.passed_units_count || 0) - Number(b.passed_units_count || 0) || Number(a.total_quiz_score || 0) - Number(b.total_quiz_score || 0);
      }
      if (sort === "score_desc") {
        return Number(b.total_quiz_score || 0) - Number(a.total_quiz_score || 0);
      }
      if (sort === "active_desc") {
        return (Date.parse(b.last_active_at || 0) || 0) - (Date.parse(a.last_active_at || 0) || 0);
      }
      return String(a.student_id).localeCompare(String(b.student_id), undefined, { numeric: true });
    });

    return filtered;
  }

  function renderStudentsView() {
    const allCount = state.students.length;
    const counts = { all: allCount, not_started: 0, in_progress: 0, attention: 0, unlocked_done: 0, certified: 0 };
    state.students.forEach((st) => {
      const k = classifyStudent(st).key;
      if (counts[k] !== undefined) counts[k] += 1;
      if (k === "not_started") counts.attention += 1;
    });

    const filterLabels = {
      all: `ทั้งหมด (${counts.all})`,
      not_started: `ยังไม่เริ่ม (${counts.not_started})`,
      in_progress: `กำลังเรียน (${counts.in_progress})`,
      attention: `ควรติดตาม (${counts.attention})`,
      unlocked_done: `ผ่านหน่วยที่เปิดแล้ว (${counts.unlocked_done})`,
      certified: `ได้เกียรติบัตร (${counts.certified})`
    };
    document.querySelectorAll("[data-student-filter]").forEach((btn) => {
      const k = btn.getAttribute("data-student-filter");
      if (filterLabels[k]) btn.textContent = filterLabels[k];
      btn.classList.toggle("is-active", k === state.studentFilter);
    });

    const list = getFilteredStudents();
    const summaryLine = document.getElementById("admin-students-summary-line");
    if (summaryLine) {
      summaryLine.textContent = `กำลังแสดง ${list.length} จากผู้เรียนทั้งหมด ${allCount} คน คลิกชื่อหรือช่องคะแนนเพื่อเปิดรายละเอียดรายบุคคล`;
    }

    const isMatrix = state.studentsMode === "matrix";
    document.getElementById("admin-roster-panel")?.classList.toggle("hidden", isMatrix);
    document.getElementById("admin-matrix-panel")?.classList.toggle("hidden", !isMatrix);
    document.getElementById("admin-matrix-options")?.classList.toggle("hidden", !isMatrix);

    document.querySelectorAll("[data-students-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-students-mode") === state.studentsMode);
    });

    if (isMatrix) renderMatrixTable(list);
    else renderRosterTable(list);
  }

  function renderRosterTable(list) {
    const tbody = document.getElementById("admin-roster-tbody");
    if (!tbody) return;
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="table-empty">ไม่พบผู้เรียนที่ตรงกับเงื่อนไขการค้นหาหรือตัวกรอง</td></tr>`;
      return;
    }

    const unlockedTotal = getTotalUnlockedCount();
    tbody.innerHTML = list
      .map((st) => {
        const cls = classifyStudent(st);
        const avatar = st.avatar_url || Utils.buildInitialsAvatarDataUrl(st.full_name);
        const passed = Number(st.passed_units_count || 0);
        const unlockedPassed = countStudentUnlockedPassed(st);
        const pct = Math.min(100, Math.max(0, Number(st.progress_percent || 0)));

        return `
          <tr>
            <td>
              <div class="admin-student-cell">
                <img src="${esc(avatar)}" alt="" class="avatar-circle" data-fallback-name="${esc(st.full_name)}" loading="lazy" decoding="async" />
                <div class="admin-student-meta">
                  <button type="button" class="admin-student-name-btn" data-open-student="${esc(st.student_id)}">${esc(st.full_name)}</button>
                  <span class="admin-student-id-sub font-mono">${esc(st.student_id)}</span>
                </div>
              </div>
            </td>
            <td>
              <div class="admin-progress-cell">
                <div class="admin-progress-top">
                  <strong>${passed}/${CFG.TOTAL_UNITS} หน่วย (${pct}%)</strong>
                  <span class="text-muted">เปิดแล้ว ${unlockedPassed}/${unlockedTotal}</span>
                </div>
                <div class="progress-track is-thin">
                  <div class="progress-fill" style="width:${pct}%"></div>
                </div>
              </div>
            </td>
            <td class="num">
              <span class="admin-score-main">${Number(st.total_quiz_score || 0)}</span>
              <span class="admin-score-denom"> / ${CFG.TOTAL_UNITS * 10}</span>
            </td>
            <td class="num">${Utils.formatDuration(st.total_time_sec)}</td>
            <td class="text-muted">${esc(formatRelativeTime(st.last_active_at))}</td>
            <td><span class="status-pill ${cls.pillClass}">${esc(cls.label)}</span></td>
            <td class="num">
              <button type="button" class="btn-secondary admin-row-action-btn" data-open-student="${esc(st.student_id)}">รายละเอียด</button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function renderMatrixTable(list) {
    const thead = document.getElementById("admin-matrix-thead");
    const tbody = document.getElementById("admin-matrix-tbody");
    if (!thead || !tbody) return;

    const unitMetas = CFG.UNITS_METADATA.filter((m) => !state.matrixHideLocked || !Utils.isUnitLocked(m.no));

    thead.innerHTML = `
      <tr>
        <th scope="col" class="admin-matrix-sticky">ผู้เรียน</th>
        ${unitMetas
          .map((m) => {
            const locked = Utils.isUnitLocked(m.no);
            const disp = Utils.getUnitDisplayNo(m);
            return `
              <th scope="col" title="หน่วยที่ ${esc(disp)}: ${esc(m.title)}">
                <span class="admin-matrix-unit-head">
                  <span class="admin-matrix-unit-code">${esc(disp)}</span>
                  ${locked ? `<span class="admin-matrix-unit-lock">ล็อก</span>` : ""}
                </span>
              </th>
            `;
          })
          .join("")}
        <th scope="col" class="num">รวม</th>
      </tr>
    `;

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="${unitMetas.length + 2}" class="table-empty">ไม่พบผู้เรียนที่ตรงกับเงื่อนไขการค้นหา</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map((st) => {
        const cells = unitMetas
          .map((m) => {
            const locked = Utils.isUnitLocked(m.no);
            const rec = getStudentUnitRec(st, m);
            let cls = "admin-matrix-cell-btn";
            let text = "-";
            let title = `หน่วยที่ ${Utils.getUnitDisplayNo(m)}: ยังไม่เริ่ม`;

            if (locked && !rec) {
              cls += " is-locked";
              text = "-";
              const unlockLabel = Utils.getUnitUnlockLabel ? Utils.getUnitUnlockLabel(m) : "";
              title = unlockLabel
                ? `หน่วยที่ ${Utils.getUnitDisplayNo(m)}: ล็อกอยู่ (${unlockLabel})`
                : `หน่วยที่ ${Utils.getUnitDisplayNo(m)}: ยังล็อกอยู่`;
            } else if (rec && rec.is_passed) {
              cls += " is-pass";
              text = String(rec.best_quiz_score);
              title = `หน่วยที่ ${Utils.getUnitDisplayNo(m)}: ผ่าน ${rec.best_quiz_score}/10 (สอบ ${rec.attempts_count} ครั้ง)`;
            } else if (rec && Number(rec.attempts_count || 0) > 0) {
              cls += " is-fail";
              text = String(rec.best_quiz_score);
              title = `หน่วยที่ ${Utils.getUnitDisplayNo(m)}: ยังไม่ผ่าน สูงสุด ${rec.best_quiz_score}/10 (สอบ ${rec.attempts_count} ครั้ง)`;
            } else if (rec && (rec.is_content_read || Number(rec.steps_completed || 0) > 0)) {
              cls += " is-reading";
              text = rec.is_content_read ? "อ่าน" : `ขั้น ${rec.steps_completed}`;
              title = `หน่วยที่ ${Utils.getUnitDisplayNo(m)}: ${rec.is_content_read ? "อ่านจบแล้ว รอทำแบบทดสอบ" : `กำลังอ่าน (${rec.steps_completed} ขั้น)`}`;
            }

            return `
              <td>
                <button type="button" class="${cls}" data-open-student="${esc(st.student_id)}" data-highlight-unit="${m.no}" title="${esc(title)}" aria-label="${esc(st.full_name)} ${esc(title)}">
                  ${esc(text)}
                </button>
              </td>
            `;
          })
          .join("");

        return `
          <tr>
            <td class="admin-matrix-sticky">
              <div class="admin-student-meta">
                <button type="button" class="admin-student-name-btn" data-open-student="${esc(st.student_id)}">${esc(st.full_name)}</button>
                <span class="admin-student-id-sub font-mono">${esc(st.student_id)}</span>
              </div>
            </td>
            ${cells}
            <td class="num">
              <span class="admin-score-main">${Number(st.total_quiz_score || 0)}</span>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  /* ==========================================================================
     6. VIEW 3: UNIT ANALYTICS & PENDING STUDENTS LIST
     ========================================================================== */

  function renderUnitsView() {
    const allRows = buildLessonAnalyticsRows();
    const rows = state.unitsHideLocked ? allRows.filter((r) => !r.locked) : allRows;
    const totalStudents = state.students.length;

    if (!state.selectedUnitNo || !rows.some((r) => r.unitNo === state.selectedUnitNo)) {
      const firstUnlocked = rows.find((r) => !r.locked) || rows[0];
      state.selectedUnitNo = firstUnlocked ? firstUnlocked.unitNo : 1;
    }

    const tbody = document.getElementById("admin-units-tbody");
    if (tbody) {
      tbody.innerHTML = rows
        .map((r) => {
          const isSelected = r.unitNo === state.selectedUnitNo;
          const scoreText = r.avg_score !== null && r.avg_score !== undefined ? `${r.avg_score.toFixed(1)}/10` : "-";
          const attText = r.attempted_count > 0 ? `${r.avg_attempts.toFixed(1)}` : "-";
          const timeText = r.avg_time_sec > 0 ? Utils.formatDuration(r.avg_time_sec) : "-";
          const passPct = Math.round(r.pass_rate);
          const isDanger = !r.locked && totalStudents > 0 && passPct < 80;

          return `
            <tr class="${isSelected ? "is-selected" : ""}" data-select-unit="${r.unitNo}">
              <td>
                <button type="button" class="admin-unit-select-btn" data-select-unit="${r.unitNo}">
                  <span class="admin-unit-code-label">หน่วยที่ ${esc(r.displayNo)}</span>
                  <span class="admin-unit-name-text">${esc(r.shortTitle)}</span>
                </button>
              </td>
              <td>
                ${(() => {
                  if (!r.locked) {
                    return `<span class="status-pill is-info">เปิดสอน</span>`;
                  }
                  const fullSched = Utils.getUnitUnlockLabel ? Utils.getUnitUnlockLabel(r.meta) : "";
                  const compactSched = Utils.getUnitUnlockLabel ? Utils.getUnitUnlockLabel(r.meta, { compact: true }) : "";
                  return `<span class="status-pill is-neutral"${fullSched ? ` title="${esc(fullSched)}"` : ""}>${esc(compactSched || "ล็อกอยู่")}</span>`;
                })()}
              </td>
              <td class="num">${r.read_count} / ${totalStudents}</td>
              <td class="num">
                <div class="admin-pass-bar-cell">
                  <span><strong>${r.passed_count}</strong> (${passPct}%)</span>
                  <span class="admin-pass-bar-track">
                    <span class="admin-pass-bar-fill ${isDanger ? "is-danger" : ""}" style="width:${passPct}%"></span>
                  </span>
                </div>
              </td>
              <td class="num">${esc(scoreText)}</td>
              <td class="num">${esc(attText)}</td>
              <td class="num">${esc(timeText)}</td>
            </tr>
          `;
        })
        .join("");
    }

    renderPendingStudentsForUnit(state.selectedUnitNo);
  }

  function getPendingStudentsForUnit(unitNo) {
    const meta = Utils.getUnitMetaByNo(unitNo) || CFG.UNITS_METADATA[0];
    return state.students
      .map((st) => {
        const rec = getStudentUnitRec(st, meta);
        if (rec && rec.is_passed) return null;
        let stateLabel = "ยังไม่เริ่ม";
        let pillClass = "is-neutral";
        if (rec && Number(rec.attempts_count || 0) > 0) {
          stateLabel = `สูงสุด ${rec.best_quiz_score}/10 (${rec.attempts_count} ครั้ง)`;
          pillClass = "is-fail";
        } else if (rec && rec.is_content_read) {
          stateLabel = "อ่านจบแล้ว รอสอบ";
          pillClass = "is-info";
        } else if (rec && Number(rec.steps_completed || 0) > 0) {
          stateLabel = `กำลังอ่าน (${rec.steps_completed} ขั้น)`;
          pillClass = "is-warn";
        }
        return { student: st, stateLabel, pillClass };
      })
      .filter(Boolean);
  }

  function renderPendingStudentsForUnit(unitNo) {
    const meta = Utils.getUnitMetaByNo(unitNo) || CFG.UNITS_METADATA[0];
    const disp = Utils.getUnitDisplayNo(meta);
    const pending = getPendingStudentsForUnit(meta.no);

    const titleEl = document.getElementById("admin-unit-pending-title");
    const descEl = document.getElementById("admin-unit-pending-desc");
    const listEl = document.getElementById("admin-unit-pending-list");
    const copyBtn = document.getElementById("admin-copy-pending-btn");

    if (titleEl) titleEl.textContent = `ยังไม่ผ่านหน่วยที่ ${disp} (${pending.length} คน)`;
    if (descEl) descEl.textContent = meta.title;
    if (copyBtn) copyBtn.disabled = pending.length === 0;

    if (!listEl) return;
    if (!pending.length) {
      listEl.innerHTML = `<li class="admin-attention-empty">ผู้เรียนทุกคนในระบบสอบผ่านหน่วยที่ ${esc(disp)} ครบแล้ว</li>`;
      return;
    }

    listEl.innerHTML = pending
      .map(({ student, stateLabel, pillClass }) => {
        return `
          <li class="admin-pending-row">
            <div class="admin-student-meta">
              <button type="button" class="admin-student-name-btn" data-open-student="${esc(student.student_id)}" data-highlight-unit="${meta.no}">${esc(student.full_name)}</button>
              <span class="admin-student-id-sub font-mono">${esc(student.student_id)}</span>
            </div>
            <span class="status-pill ${pillClass}">${esc(stateLabel)}</span>
          </li>
        `;
      })
      .join("");
  }

  /* ==========================================================================
     7. VIEW 4: ACTIVITY LOGS
     ========================================================================== */

  function renderLogsTableRows(tbodyId, logs) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    if (!logs || !logs.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="table-empty">ยังไม่มีบันทึกกิจกรรมที่ตรงกับเงื่อนไข</td></tr>`;
      return;
    }

    tbody.innerHTML = logs
      .map((lg) => {
        const isQuiz = String(lg.action_type || "").toUpperCase() === "QUIZ_SUBMIT";
        const scoreCell = isQuiz ? `${Number(lg.score || 0)}/10` : "-";
        const timeCell = Number(lg.time_sec || 0) > 0 ? Utils.formatDuration(lg.time_sec) : "-";
        const resultLabel = isQuiz ? (lg.is_passed ? "ผ่านเกณฑ์" : "ยังไม่ผ่าน") : lg.is_passed ? "สำเร็จ" : "ไม่สำเร็จ";
        const pillCls = isQuiz ? (lg.is_passed ? "is-pass" : "is-fail") : lg.is_passed ? "is-info" : "is-fail";
        const studentDisplay = lg.full_name ? `${lg.full_name}` : lg.student_id;

        return `
          <tr>
            <td class="num-font text-muted">${esc(formatShortDateTime(lg.timestamp))}</td>
            <td>
              <div class="admin-student-meta">
                <span>${esc(studentDisplay)}</span>
                <span class="admin-student-id-sub font-mono">${esc(lg.student_id)}</span>
              </div>
            </td>
            <td>${esc(describeAction(lg.action_type))}</td>
            <td>${esc(formatLogTarget(lg.target_id))}</td>
            <td class="num">${esc(scoreCell)}</td>
            <td class="num">${esc(timeCell)}</td>
            <td><span class="status-pill ${pillCls}">${esc(resultLabel)}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  function renderLogsView() {
    const q = state.logsSearch.trim().toLowerCase();
    const type = state.logsType;
    const filtered = (state.allLogs || []).filter((lg) => {
      if (type !== "ALL" && String(lg.action_type || "").toUpperCase() !== type) return false;
      if (q) {
        const hay = `${lg.student_id} ${lg.full_name} ${lg.target_id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const findingEl = document.getElementById("admin-logs-finding");
    if (findingEl) {
      findingEl.textContent = `แสดง ${filtered.length} รายการล่าสุดจากบันทึกกิจกรรมของระบบ`;
    }
    renderLogsTableRows("admin-logs-tbody", filtered);
  }

  async function reloadActivityLogs() {
    const btn = document.getElementById("admin-logs-refresh-btn");
    window.MotionEngine?.setButtonLoading(btn, true, "กำลังโหลด...");
    try {
      // โหลดรายการล่าสุดแบบไม่กรอง เพื่อให้การสลับตัวกรองฝั่งผู้ใช้ครบถ้วนเสมอ
      const res = await API.adminGetActivityLogs({
        admin_token: state.token,
        action_type: "ALL",
        query: "",
        limit: 250
      });
      if (handleUnauthorized(res)) return;
      if (res && res.ok) {
        state.allLogs = Array.isArray(res.logs) ? res.logs : [];
        renderLogsView();
        Utils.showToast("อัปเดตประวัติกิจกรรมเรียบร้อยแล้ว", "success");
      } else {
        Utils.showToast((res && res.error) || "โหลดประวัติกิจกรรมไม่สำเร็จ", "error");
      }
    } finally {
      window.MotionEngine?.setButtonLoading(btn, false);
    }
  }

  /* ==========================================================================
     8. STUDENT DETAIL SLIDE-OVER DRAWER & INSTRUCTOR ACTIONS
     ========================================================================== */

  function getActiveDrawerStudent() {
    return state.students.find((s) => s.student_id === state.drawerStudentId) || null;
  }

  function openStudentDrawer(studentId, opts = {}) {
    const st = state.students.find((s) => s.student_id === studentId);
    if (!st) return;

    if (state.drawerCloseTimer) {
      clearTimeout(state.drawerCloseTimer);
      state.drawerCloseTimer = 0;
    }

    state.drawerStudentId = studentId;
    state.drawerTab = opts.tab || "progress";
    state.drawerHighlightUnit = opts.highlightUnit ? Number(opts.highlightUnit) : null;
    state.drawerOpener = document.activeElement;

    setAlertBox("drawer-manage-alert", "");
    const pwdInput = document.getElementById("drawer-input-new-pwd");
    if (pwdInput) pwdInput.value = "";

    renderDrawerContent();

    const overlay = document.getElementById("admin-student-drawer");
    if (overlay) {
      overlay.classList.remove("hidden", "is-closing");
      document.body.classList.add("is-modal-open");
      requestAnimationFrame(() => overlay.classList.add("is-open"));
      document.getElementById("drawer-close-btn")?.focus();
    }
  }

  function closeStudentDrawer(immediate = false) {
    const overlay = document.getElementById("admin-student-drawer");
    if (!overlay || overlay.classList.contains("hidden")) return;

    if (state.drawerCloseTimer) {
      clearTimeout(state.drawerCloseTimer);
      state.drawerCloseTimer = 0;
    }

    state.drawerStudentId = "";
    state.drawerHighlightUnit = null;
    const anyModalOpen = Boolean(document.querySelector(".modal-overlay:not(.hidden):not(.is-modal-leaving)"));
    if (!anyModalOpen) {
      document.body.classList.remove("is-modal-open");
    }

    const finish = () => {
      state.drawerCloseTimer = 0;
      overlay.classList.add("hidden");
      overlay.classList.remove("is-open", "is-closing");
      if (state.drawerOpener && typeof state.drawerOpener.focus === "function" && state.drawerOpener.isConnected) {
        state.drawerOpener.focus();
      }
      state.drawerOpener = null;
    };

    if (immediate || document.documentElement.getAttribute("data-motion") === "reduced") {
      finish();
    } else {
      overlay.classList.add("is-closing");
      overlay.classList.remove("is-open");
      state.drawerCloseTimer = setTimeout(finish, 180);
    }
  }

  function switchDrawerTab(tabName) {
    state.drawerTab = tabName;
    document.querySelectorAll("[data-drawer-tab]").forEach((btn) => {
      const isAct = btn.getAttribute("data-drawer-tab") === tabName;
      btn.classList.toggle("is-active", isAct);
      btn.setAttribute("aria-selected", String(isAct));
    });
    ["progress", "logs", "manage"].forEach((t) => {
      document.getElementById(`drawer-pane-${t}`)?.classList.toggle("hidden", t !== tabName);
    });
    if (tabName === "logs") {
      loadStudentDrawerLogs(state.drawerStudentId);
    }
  }

  function renderDrawerContent() {
    const st = getActiveDrawerStudent();
    if (!st) return;

    const cls = classifyStudent(st);
    const avatar = st.avatar_url || Utils.buildInitialsAvatarDataUrl(st.full_name);

    const avEl = document.getElementById("drawer-student-avatar");
    if (avEl) {
      avEl.src = avatar;
      avEl.onerror = () => {
        avEl.onerror = null;
        avEl.src = Utils.buildInitialsAvatarDataUrl(st.full_name);
      };
    }
    const nameEl = document.getElementById("drawer-student-name");
    const idEl = document.getElementById("drawer-student-id");
    const badgesEl = document.getElementById("drawer-student-badges");
    if (nameEl) nameEl.textContent = st.full_name;
    if (idEl) idEl.textContent = `รหัสนักเรียน ${st.student_id}`;
    if (badgesEl) {
      badgesEl.innerHTML = `<span class="status-pill ${cls.pillClass}">${esc(cls.label)}</span>`;
    }

    const setT = (id, v) => {
      const e = document.getElementById(id);
      if (e) e.textContent = v;
    };
    setT("drawer-stat-units", `${Number(st.passed_units_count || 0)} / ${CFG.TOTAL_UNITS}`);
    setT("drawer-stat-score", `${Number(st.total_quiz_score || 0)} / ${CFG.TOTAL_UNITS * 10}`);
    setT("drawer-stat-time", Utils.formatDuration(st.total_time_sec));

    // Edit full name input value
    const nameInput = document.getElementById("drawer-input-fullname");
    if (nameInput) nameInput.value = st.full_name;

    // 16-unit map
    const mapEl = document.getElementById("drawer-unit-map");
    if (mapEl) {
      const units = st.units || {};
      mapEl.innerHTML = Array.from({ length: CFG.TOTAL_UNITS }, (_, i) => {
        const uNo = i + 1;
        const rec = units[uNo];
        let cellCls = "unit-map-cell";
        if (rec && rec.is_passed) cellCls += " is-pass";
        else if (rec && (rec.is_content_read || Number(rec.steps_completed || 0) > 0 || Number(rec.attempts_count || 0) > 0)) {
          cellCls += " is-progress";
        }
        return `<button type="button" class="${cellCls}" data-drawer-focus-unit="${Utils.getCanonicalUnitNo(uNo)}" title="หน่วยที่ ${uNo}">${String(uNo).padStart(2, "0")}</button>`;
      }).join("");
    }

    // Per-lesson table inside drawer
    const tbody = document.getElementById("drawer-units-tbody");
    if (tbody) {
      tbody.innerHTML = CFG.UNITS_METADATA.map((meta) => {
        const rec = getStudentUnitRec(st, meta);
        const disp = Utils.getUnitDisplayNo(meta);
        const locked = Utils.isUnitLocked(meta.no);
        const highlight = state.drawerHighlightUnit === meta.no;
        const readText = rec && rec.is_content_read ? "อ่านจบ" : rec && rec.steps_completed > 0 ? `${rec.steps_completed} ขั้น` : "-";
        const scoreText = rec && rec.attempts_count > 0 ? `${rec.best_quiz_score}/10` : "-";
        const attText = rec && rec.attempts_count > 0 ? `${rec.attempts_count}` : "-";
        const hasRec = Boolean(rec && (rec.steps_completed > 0 || rec.is_content_read || rec.attempts_count > 0));

        return `
          <tr class="${highlight ? "is-highlighted" : ""}" data-drawer-unit-row="${meta.no}">
            <td>
              <strong>หน่วย ${esc(disp)}</strong>
              ${locked ? `<span class="text-muted" title="${esc(Utils.getUnitUnlockLabel ? Utils.getUnitUnlockLabel(meta) : "")}"> (ล็อก)</span>` : ""}
            </td>
            <td class="${rec && rec.is_content_read ? "text-success" : "text-muted"}">${esc(readText)}</td>
            <td class="num ${rec && rec.is_passed ? "text-success" : ""}">${esc(scoreText)}</td>
            <td class="num text-muted">${esc(attText)}</td>
            <td class="num">
              <button type="button" class="admin-unit-reset-btn" data-reset-unit="${meta.no}" ${hasRec ? "" : "disabled"}>ล้างค่า</button>
            </td>
          </tr>
        `;
      }).join("");
    }

    switchDrawerTab(state.drawerTab);
  }

  async function loadStudentDrawerLogs(studentId) {
    const listEl = document.getElementById("drawer-logs-list");
    if (!listEl || !studentId) return;

    if (state.studentLogsCache[studentId]) {
      renderStudentLogsList(listEl, state.studentLogsCache[studentId]);
      return;
    }

    listEl.innerHTML = `<li class="admin-drawer-log-item"><span class="admin-skeleton-bar"></span></li>`;
    const res = await API.adminGetStudentLogs({
      admin_token: state.token,
      student_id: studentId,
      limit: 60
    });
    if (handleUnauthorized(res)) return;
    if (res && res.ok) {
      state.studentLogsCache[studentId] = Array.isArray(res.logs) ? res.logs : [];
      if (state.drawerStudentId === studentId) {
        renderStudentLogsList(listEl, state.studentLogsCache[studentId]);
      }
    } else if (state.drawerStudentId === studentId) {
      listEl.innerHTML = `<li class="admin-attention-empty">${esc((res && res.error) || "โหลดประวัติกิจกรรมไม่สำเร็จ")}</li>`;
    }
  }

  function renderStudentLogsList(listEl, logs) {
    if (!logs || !logs.length) {
      listEl.innerHTML = `<li class="admin-attention-empty">ยังไม่มีประวัติกิจกรรมของผู้เรียนคนนี้</li>`;
      return;
    }
    listEl.innerHTML = logs
      .map((lg) => {
        const isQuiz = String(lg.action_type || "").toUpperCase() === "QUIZ_SUBMIT";
        const detail = isQuiz
          ? `${formatLogTarget(lg.target_id)} | คะแนน ${lg.score}/10 | เวลา ${Utils.formatDuration(lg.time_sec)}`
          : formatLogTarget(lg.target_id);
        const pillCls = isQuiz ? (lg.is_passed ? "is-pass" : "is-fail") : "is-info";
        const pillText = isQuiz ? (lg.is_passed ? "ผ่าน" : "ไม่ผ่าน") : "บันทึกแล้ว";
        return `
          <li class="admin-drawer-log-item">
            <div>
              <div class="admin-drawer-log-title">${esc(describeAction(lg.action_type))}</div>
              <div class="admin-drawer-log-meta">${esc(detail)} | ${esc(formatShortDateTime(lg.timestamp))}</div>
            </div>
            <span class="status-pill ${pillCls}">${esc(pillText)}</span>
          </li>
        `;
      })
      .join("");
  }

  function generateStrongStudentPassword() {
    const digits = String(Math.floor(1000 + Math.random() * 9000));
    return `Cdti@${digits}`;
  }

  /* ==========================================================================
     9. MODALS & CONFIRMATION DIALOGS
     ========================================================================== */

  function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    if (window.MotionEngine) window.MotionEngine.animateModalOpen(modal);
    else {
      modal.classList.remove("hidden");
      document.body.classList.add("is-modal-open");
    }
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal || modal.classList.contains("hidden")) return;
    if (window.MotionEngine) {
      window.MotionEngine.animateModalClose(modal);
      if (state.drawerStudentId) {
        setTimeout(() => {
          if (state.drawerStudentId) document.body.classList.add("is-modal-open");
        }, 200);
      }
    } else {
      modal.classList.add("hidden");
      if (!state.drawerStudentId) document.body.classList.remove("is-modal-open");
    }
  }

  function openConfirmModal(opts) {
    state.pendingConfirm = opts;
    const titleEl = document.getElementById("admin-confirm-title");
    const descEl = document.getElementById("admin-confirm-desc");
    const inputWrap = document.getElementById("admin-confirm-input-wrap");
    const inputLabel = document.getElementById("admin-confirm-input-label");
    const inputEl = document.getElementById("admin-confirm-input");
    const okBtn = document.getElementById("admin-confirm-ok-btn");

    if (titleEl) titleEl.textContent = opts.title || "ยืนยันการดำเนินการ";
    if (descEl) descEl.textContent = opts.description || "";
    if (okBtn) okBtn.textContent = opts.confirmLabel || "ยืนยัน";
    setAlertBox("admin-confirm-alert", "");

    if (opts.requireText) {
      inputWrap?.classList.remove("hidden");
      if (inputLabel) inputLabel.textContent = opts.inputLabel || `พิมพ์ ${opts.requireText} เพื่อยืนยัน`;
      if (inputEl) {
        inputEl.value = "";
        inputEl.placeholder = opts.requireText;
      }
    } else {
      inputWrap?.classList.add("hidden");
    }

    openModal("admin-confirm-modal");
    if (opts.requireText) inputEl?.focus();
    else okBtn?.focus();
  }

  /* ==========================================================================
     10. CSV EXPORT (UTF-8 BOM FOR THAI EXCEL)
     ========================================================================== */

  function csvEscape(val) {
    if (typeof val === "number") return String(val);
    let s = String(val == null ? "" : val);
    // ป้องกัน CSV Formula Injection (Excel DDE/Formula execution) โดยไม่กระทบเครื่องหมายขีด "-" เดี่ยว
    if (/^[\s]*[=+@\t\r]/.test(s) || (/^[\s]*-/.test(s) && s.trim() !== "-")) {
      s = "'" + s;
    }
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function triggerCsvDownload(filename, rows) {
    const csv = "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function getDateStamp() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}${m}${day}`;
  }

  function exportSummaryCsv(opts = {}) {
    const list = opts.useAll ? state.students.slice() : getFilteredStudents();
    const unlockedTotal = getTotalUnlockedCount();
    const header = [
      "รหัสนักเรียน",
      "ชื่อ-นามสกุล",
      "หน่วยที่ผ่าน (เต็ม 16)",
      "ความคืบหน้า (%)",
      `ผ่านหน่วยที่เปิดสอน (เต็ม ${unlockedTotal})`,
      "คะแนนแบบทดสอบรวม (เต็ม 160)",
      "เวลารวม (MM:SS)",
      "สถานะเกียรติบัตร",
      "สถานะการเรียน",
      "ใช้งานล่าสุด"
    ];
    const rows = [header].concat(
      list.map((st) => {
        const cls = classifyStudent(st);
        return [
          st.student_id,
          st.full_name,
          Number(st.passed_units_count || 0),
          Number(st.progress_percent || 0),
          countStudentUnlockedPassed(st),
          Number(st.total_quiz_score || 0),
          Utils.formatDuration(st.total_time_sec),
          st.cert_unlocked ? "ปลดล็อกแล้ว" : "ยังไม่ปลดล็อก",
          cls.label,
          st.last_active_at ? formatShortDateTime(st.last_active_at) : ""
        ];
      })
    );
    triggerCsvDownload(`CDTI_21901-2017_Summary_${getDateStamp()}.csv`, rows);
    Utils.showToast(`ส่งออกไฟล์สรุปคะแนน ${list.length} คนเรียบร้อยแล้ว`, "success");
  }

  function exportMatrixCsv() {
    const list = getFilteredStudents();
    const unitCols = CFG.UNITS_METADATA.map((m) => {
      const weight = Utils.getUnitSyncNos(m).length;
      const disp = Utils.getUnitDisplayNo(m);
      return weight > 1 ? `หน่วยที่ ${disp} (x${weight})` : `หน่วยที่ ${disp}`;
    });
    const header = ["รหัสนักเรียน", "ชื่อ-นามสกุล", "หน่วยที่ผ่าน (/16)", "คะแนนรวม (/160)"].concat(unitCols);

    const rows = [header].concat(
      list.map((st) => {
        const base = [
          st.student_id,
          st.full_name,
          Number(st.passed_units_count || 0),
          Number(st.total_quiz_score || 0)
        ];
        const unitVals = CFG.UNITS_METADATA.map((m) => {
          const rec = getStudentUnitRec(st, m);
          if (rec && Number(rec.attempts_count || 0) > 0) return Number(rec.best_quiz_score || 0);
          if (rec && rec.is_content_read) return "อ่านจบยังไม่สอบ";
          if (rec && Number(rec.steps_completed || 0) > 0) return `กำลังอ่าน (${rec.steps_completed} ขั้น)`;
          return Utils.isUnitLocked(m.no) ? "ล็อก" : "-";
        });
        return base.concat(unitVals);
      })
    );
    triggerCsvDownload(`CDTI_21901-2017_Matrix16Units_${getDateStamp()}.csv`, rows);
    Utils.showToast(`ส่งออกตารางคะแนน 16 หน่วย (${list.length} คน) เรียบร้อยแล้ว`, "success");
  }

  /* ==========================================================================
     11. EVENT BINDINGS
     ========================================================================== */

  function bindEvents() {
    // Password eye toggle
    document.querySelectorAll("[data-toggle-pwd]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = document.getElementById(btn.getAttribute("data-toggle-pwd"));
        if (!input) return;
        const isPwd = input.type === "password";
        input.type = isPwd ? "text" : "password";
        btn.setAttribute("aria-label", isPwd ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน");
      });
    });

    // Admin Login Form
    const loginForm = document.getElementById("admin-login-form");
    loginForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      setAlertBox("admin-login-alert", "");
      document.getElementById("admin-backend-outdated-box")?.classList.add("hidden");

      const username = String(document.getElementById("admin-username")?.value || "").trim();
      const password = String(document.getElementById("admin-password")?.value || "");
      const submitBtn = document.getElementById("admin-login-submit-btn");

      window.MotionEngine?.setButtonLoading(submitBtn, true, "กำลังตรวจสอบสิทธิ์...");
      try {
        const res = await API.adminLogin({ username, password });
        if (!res || !res.ok) {
          if (res && res.backend_outdated) {
            document.getElementById("admin-backend-outdated-box")?.classList.remove("hidden");
            setAlertBox("admin-login-alert", "Google Apps Script ปัจจุบันยังไม่ได้อัปเดตโค้ดฝั่ง Admin (ดูคำแนะนำด้านล่าง)");
          } else {
            setAlertBox("admin-login-alert", (res && res.error) || "เข้าสู่ระบบไม่สำเร็จ");
          }
          return;
        }
        saveToken(res.admin_token);
        state.admin = res.admin;
        state.pwdBannerDismissed = false;
        loginForm.reset();
        showAdminShell();
        await refreshOverview();
        window.SoundEngine?.playSuccess?.();
      } finally {
        window.MotionEngine?.setButtonLoading(submitBtn, false);
      }
    });

    // Enter Demo Sandbox explicitly when Cloud Code.gs isn't deployed yet
    document.getElementById("admin-enter-sandbox-btn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      window.MotionEngine?.setButtonLoading(btn, true, "กำลังเข้าโหมดทดลอง...");
      try {
        API.setAdminSandboxMode(true);
        updateConnectionCaption();
        document.getElementById("admin-backend-outdated-box")?.classList.add("hidden");
        setAlertBox("admin-login-alert", "");
        const res = await API.adminLogin({ username: "admin", password: "admin" });
        if (res && res.ok) {
          saveToken(res.admin_token);
          state.admin = res.admin;
          loginForm?.reset();
          showAdminShell();
          await refreshOverview();
          Utils.showToast("เข้าสู่โหมดทดลองในเครื่อง (Sandbox) เรียบร้อยแล้ว", "info");
        } else {
          setAlertBox("admin-login-alert", (res && res.error) || "ใช้ชื่อผู้ใช้ admin และรหัสผ่าน admin สำหรับโหมดทดลอง");
        }
      } finally {
        window.MotionEngine?.setButtonLoading(btn, false);
      }
    });

    document.getElementById("admin-exit-sandbox-btn")?.addEventListener("click", () => {
      API.setAdminSandboxMode(false);
      saveToken("");
      state.admin = null;
      showAuthScreen("");
      Utils.showToast("สลับกลับไปโหมดเชื่อมต่อ Google Sheets Cloud แล้ว", "info");
    });

    // Navigation
    document.querySelectorAll("[data-admin-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.getAttribute("data-admin-view")));
    });
    document.getElementById("admin-brand-home")?.addEventListener("click", (e) => {
      e.preventDefault();
      switchView("overview");
    });

    // Overview buttons & chart controls
    document.getElementById("admin-refresh-btn")?.addEventListener("click", () => {
      refreshOverview({ showButtonLoading: true, toast: true });
    });
    document.getElementById("admin-overview-retry-btn")?.addEventListener("click", () => {
      refreshOverview({ showButtonLoading: true });
    });
    document.getElementById("admin-export-summary-btn")?.addEventListener("click", () => {
      exportSummaryCsv({ useAll: true });
    });
    document.getElementById("admin-export-matrix-btn")?.addEventListener("click", exportMatrixCsv);

    document.querySelectorAll("[data-chart-metric]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.chartMetric = btn.getAttribute("data-chart-metric");
        document.querySelectorAll("[data-chart-metric]").forEach((b) => {
          b.classList.toggle("is-active", b === btn);
        });
        renderOverviewChart();
      });
    });

    document.getElementById("admin-chart-hide-locked")?.addEventListener("change", (e) => {
      state.chartHideLocked = Boolean(e.target.checked);
      renderOverviewChart();
    });

    document.getElementById("admin-attention-view-all-btn")?.addEventListener("click", () => {
      state.studentFilter = "attention";
      state.studentsMode = "roster";
      switchView("students");
    });

    document.getElementById("admin-recent-logs-all-btn")?.addEventListener("click", () => {
      switchView("logs");
    });

    // Students view toolbar & filters
    document.getElementById("admin-student-search")?.addEventListener("input", (e) => {
      state.studentSearch = e.target.value;
      renderStudentsView();
    });
    document.getElementById("admin-student-sort")?.addEventListener("change", (e) => {
      state.studentSort = e.target.value;
      renderStudentsView();
    });
    document.querySelectorAll("[data-student-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.studentFilter = btn.getAttribute("data-student-filter");
        renderStudentsView();
      });
    });
    document.querySelectorAll("[data-students-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.studentsMode = btn.getAttribute("data-students-mode");
        renderStudentsView();
      });
    });
    document.getElementById("admin-matrix-hide-locked")?.addEventListener("change", (e) => {
      state.matrixHideLocked = Boolean(e.target.checked);
      renderStudentsView();
    });

    // Units view controls
    document.getElementById("admin-units-hide-locked")?.addEventListener("change", (e) => {
      state.unitsHideLocked = Boolean(e.target.checked);
      renderUnitsView();
    });

    document.getElementById("admin-copy-pending-btn")?.addEventListener("click", async () => {
      const meta = Utils.getUnitMetaByNo(state.selectedUnitNo) || CFG.UNITS_METADATA[0];
      const disp = Utils.getUnitDisplayNo(meta);
      const pending = getPendingStudentsForUnit(meta.no);
      if (!pending.length) return;
      const lines = [
        `รายชื่อผู้เรียนที่ยังไม่ผ่านหน่วยที่ ${disp}: ${meta.title}`,
        ...pending.map((p, idx) => `${idx + 1}. ${p.student.student_id} ${p.student.full_name} (${p.stateLabel})`)
      ];
      const copied = await Utils.copyText(lines.join("\n"));
      if (copied) {
        Utils.showToast(`คัดลอกรายชื่อ ${pending.length} คนเรียบร้อยแล้ว`, "success");
      } else {
        Utils.showToast("ไม่สามารถคัดลอกอัตโนมัติได้ในเบราว์เซอร์นี้", "warn");
      }
    });

    // Logs view controls
    document.getElementById("admin-logs-search")?.addEventListener("input", (e) => {
      state.logsSearch = e.target.value;
      renderLogsView();
    });
    document.getElementById("admin-logs-type-filter")?.addEventListener("change", (e) => {
      state.logsType = e.target.value;
      renderLogsView();
    });
    document.getElementById("admin-logs-refresh-btn")?.addEventListener("click", reloadActivityLogs);

    // Delegated clicks: open student drawer, select unit, reset single unit
    document.addEventListener("click", (e) => {
      const openBtn = e.target.closest && e.target.closest("[data-open-student]");
      if (openBtn) {
        const sid = openBtn.getAttribute("data-open-student");
        const hi = openBtn.getAttribute("data-highlight-unit");
        openStudentDrawer(sid, { highlightUnit: hi ? Number(hi) : null });
        return;
      }

      const unitBtn = e.target.closest && e.target.closest("[data-select-unit]");
      if (unitBtn) {
        const nextUnit = Number(unitBtn.getAttribute("data-select-unit"));
        state.selectedUnitNo = nextUnit;
        document.querySelectorAll("#admin-units-tbody tr[data-select-unit]").forEach((tr) => {
          tr.classList.toggle("is-selected", Number(tr.getAttribute("data-select-unit")) === nextUnit);
        });
        renderPendingStudentsForUnit(nextUnit);
        return;
      }

      const focusUnitBtn = e.target.closest && e.target.closest("[data-drawer-focus-unit]");
      if (focusUnitBtn) {
        const targetUnit = Number(focusUnitBtn.getAttribute("data-drawer-focus-unit"));
        state.drawerHighlightUnit = targetUnit;
        let highlightedRow = null;
        document.querySelectorAll("#drawer-units-tbody tr[data-drawer-unit-row]").forEach((tr) => {
          const match = Number(tr.getAttribute("data-drawer-unit-row")) === targetUnit;
          tr.classList.toggle("is-highlighted", match);
          if (match) highlightedRow = tr;
        });
        highlightedRow?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }

      const resetUnitBtn = e.target.closest && e.target.closest("[data-reset-unit]");
      if (resetUnitBtn && !resetUnitBtn.disabled) {
        const st = getActiveDrawerStudent();
        const uNo = Number(resetUnitBtn.getAttribute("data-reset-unit"));
        if (!st || !uNo) return;
        const meta = Utils.getUnitMetaByNo(uNo);
        const disp = Utils.getUnitDisplayNo(meta || uNo);
        const syncNos = Utils.getUnitSyncNos(meta || uNo);
        openConfirmModal({
          title: `รีเซ็ตคะแนนหน่วยที่ ${disp}`,
          description: `ต้องการล้างคะแนนสอบและความคืบหน้าหน่วยที่ ${disp} ของ ${st.full_name} (${st.student_id}) ใช่หรือไม่?`,
          confirmLabel: "ยืนยันล้างคะแนนหน่วยนี้",
          onConfirm: async () => {
            const res = await API.adminResetStudentProgress({
              admin_token: state.token,
              student_id: st.student_id,
              scope: "units",
              unit_nos: syncNos
            });
            if (handleUnauthorized(res)) return false;
            if (!res || !res.ok) return { error: (res && res.error) || "รีเซ็ตไม่สำเร็จ" };
            Utils.showToast(res.message || "รีเซ็ตคะแนนรายหน่วยเรียบร้อยแล้ว", "success");
            await refreshOverview();
            return true;
          }
        });
      }
    });

    // Drawer controls
    document.getElementById("drawer-close-btn")?.addEventListener("click", () => closeStudentDrawer());
    document.getElementById("admin-drawer-backdrop")?.addEventListener("click", () => closeStudentDrawer());
    document.querySelectorAll("[data-drawer-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchDrawerTab(btn.getAttribute("data-drawer-tab")));
    });

    // Fallback สำหรับรูปโปรไฟล์ Google Drive ที่โหลดไม่ได้ชั่วคราว (Attention + Roster)
    document.addEventListener(
      "error",
      (e) => {
        const img = e.target;
        if (!img || img.tagName !== "IMG") return;
        const name = img.getAttribute("data-fallback-name");
        if (!name || img.dataset.fallbackApplied === "1") return;
        img.dataset.fallbackApplied = "1";
        img.src = Utils.buildInitialsAvatarDataUrl(name);
      },
      true
    );

    // Drawer: Edit student full name
    document.getElementById("drawer-edit-name-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const st = getActiveDrawerStudent();
      if (!st) return;
      const targetStudentId = st.student_id;
      const newName = String(document.getElementById("drawer-input-fullname")?.value || "").trim();
      if (!newName) {
        setAlertBox("drawer-manage-alert", "กรุณากรอกชื่อ-นามสกุลผู้เรียน");
        return;
      }
      const btn = document.getElementById("drawer-save-name-btn");
      window.MotionEngine?.setButtonLoading(btn, true, "กำลังบันทึก...");
      try {
        const res = await API.adminUpdateStudent({
          admin_token: state.token,
          student_id: targetStudentId,
          full_name: newName
        });
        if (handleUnauthorized(res)) return;
        if (state.drawerStudentId !== targetStudentId) {
          if (res && res.ok) await refreshOverview();
          return;
        }
        if (!res || !res.ok) {
          setAlertBox("drawer-manage-alert", (res && res.error) || "ไม่สามารถบันทึกชื่อใหม่ได้");
          return;
        }
        setAlertBox("drawer-manage-alert", res.message || "อัปเดตชื่อ-นามสกุลเรียบร้อยแล้ว", "success");
        Utils.showToast("อัปเดตชื่อ-นามสกุลผู้เรียนแล้ว", "success");
        await refreshOverview();
      } finally {
        window.MotionEngine?.setButtonLoading(btn, false);
      }
    });

    // Drawer: Generate & copy student password
    document.getElementById("drawer-gen-pwd-btn")?.addEventListener("click", () => {
      const input = document.getElementById("drawer-input-new-pwd");
      if (input) input.value = generateStrongStudentPassword();
    });
    document.getElementById("drawer-copy-pwd-btn")?.addEventListener("click", async () => {
      const val = String(document.getElementById("drawer-input-new-pwd")?.value || "").trim();
      if (!val) {
        Utils.showToast("ยังไม่มีรหัสผ่านในช่อง กรุณากรอกหรือกดสุ่มรหัสก่อน", "warn");
        return;
      }
      const copied = await Utils.copyText(val);
      if (copied) {
        Utils.showToast("คัดลอกรหัสผ่านใหม่แล้ว", "success");
      } else {
        Utils.showToast("ไม่สามารถคัดลอกได้", "warn");
      }
    });

    // Drawer: Reset student password
    document.getElementById("drawer-reset-pwd-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const st = getActiveDrawerStudent();
      if (!st) return;
      const targetStudentId = st.student_id;
      const newPassword = String(document.getElementById("drawer-input-new-pwd")?.value || "");
      setAlertBox("drawer-manage-alert", "");

      const btn = document.getElementById("drawer-reset-pwd-btn");
      window.MotionEngine?.setButtonLoading(btn, true, "กำลังรีเซ็ต...");
      try {
        const res = await API.adminResetPassword({
          admin_token: state.token,
          student_id: targetStudentId,
          new_password: newPassword
        });
        if (handleUnauthorized(res)) return;
        if (state.drawerStudentId !== targetStudentId) {
          if (res && res.ok) await refreshOverview();
          return;
        }
        if (!res || !res.ok) {
          setAlertBox("drawer-manage-alert", (res && res.error) || "รีเซ็ตรหัสผ่านไม่สำเร็จ");
          return;
        }
        setAlertBox("drawer-manage-alert", res.message || "รีเซ็ตรหัสผ่านเรียบร้อยแล้ว", "success");
        Utils.showToast("บันทึกรหัสผ่านใหม่ให้นักเรียนเรียบร้อยแล้ว", "success");
        await refreshOverview();
      } finally {
        window.MotionEngine?.setButtonLoading(btn, false);
      }
    });

    // Drawer Danger Zone: Reset all progress
    document.getElementById("drawer-reset-all-btn")?.addEventListener("click", () => {
      const st = getActiveDrawerStudent();
      if (!st) return;
      openConfirmModal({
        title: "รีเซ็ตความคืบหน้าทั้งหมด (16 หน่วย)",
        description: `ต้องการล้างคะแนนสอบและการอ่านทุกหน่วยของ ${st.full_name} (${st.student_id}) กลับเป็น 0 ใช่หรือไม่?`,
        confirmLabel: "ยืนยันรีเซ็ตทั้งหมด",
        onConfirm: async () => {
          const res = await API.adminResetStudentProgress({
            admin_token: state.token,
            student_id: st.student_id,
            scope: "all"
          });
          if (handleUnauthorized(res)) return false;
          if (!res || !res.ok) return { error: (res && res.error) || "รีเซ็ตไม่สำเร็จ" };
          Utils.showToast(res.message || "รีเซ็ตความคืบหน้าทั้งหมดเรียบร้อยแล้ว", "success");
          await refreshOverview();
          return true;
        }
      });
    });

    // Drawer Danger Zone: Delete student account
    document.getElementById("drawer-delete-student-btn")?.addEventListener("click", () => {
      const st = getActiveDrawerStudent();
      if (!st) return;
      openConfirmModal({
        title: "ลบบัญชีผู้เรียนออกจากระบบ",
        description: `การลบนี้จะลบบัญชีและคะแนนของ ${st.full_name} (${st.student_id}) ออกจาก Google Sheets ถาวร`,
        confirmLabel: "ยืนยันลบบัญชีถาวร",
        requireText: st.student_id,
        inputLabel: `พิมพ์รหัสนักเรียน ${st.student_id} เพื่อยืนยันการลบ`,
        onConfirm: async (typed) => {
          const res = await API.adminDeleteStudent({
            admin_token: state.token,
            student_id: st.student_id,
            confirm_student_id: typed
          });
          if (handleUnauthorized(res)) return false;
          if (!res || !res.ok) return { error: (res && res.error) || "ลบบัญชีไม่สำเร็จ" };
          closeStudentDrawer(true);
          Utils.showToast(res.message || "ลบบัญชีผู้เรียนเรียบร้อยแล้ว", "success");
          await refreshOverview();
          return true;
        }
      });
    });

    // Admin Account & Change Password Modal
    const openAccountModal = () => {
      const uEl = document.getElementById("modal-admin-username");
      const mEl = document.getElementById("modal-admin-mode");
      if (uEl && state.admin) uEl.textContent = state.admin.username || "admin";
      if (mEl) mEl.textContent = API.isAdminSandboxMode() ? "โหมดทดลองในเครื่อง (Sandbox)" : "Google Sheets Cloud";
      document.getElementById("admin-change-pwd-form")?.reset();
      setAlertBox("admin-change-pwd-alert", "");
      openModal("admin-account-modal");
    };

    document.getElementById("admin-account-btn")?.addEventListener("click", openAccountModal);
    document.getElementById("admin-banner-change-pwd-btn")?.addEventListener("click", openAccountModal);
    document.getElementById("admin-dismiss-pwd-banner-btn")?.addEventListener("click", () => {
      state.pwdBannerDismissed = true;
      document.getElementById("admin-default-pwd-banner")?.classList.add("hidden");
    });
    document.getElementById("admin-account-close-btn")?.addEventListener("click", () => closeModal("admin-account-modal"));
    document.getElementById("admin-account-modal")?.addEventListener("click", (e) => {
      if (e.target && e.target.id === "admin-account-modal") {
        closeModal("admin-account-modal");
      }
    });

    document.getElementById("admin-change-pwd-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      setAlertBox("admin-change-pwd-alert", "");
      const cur = String(document.getElementById("admin-cur-pwd")?.value || "");
      const next = String(document.getElementById("admin-new-pwd")?.value || "");
      const confirm = String(document.getElementById("admin-confirm-pwd")?.value || "");
      if (next !== confirm) {
        setAlertBox("admin-change-pwd-alert", "รหัสผ่านใหม่และการยืนยันรหัสผ่านไม่ตรงกัน");
        return;
      }
      const btn = document.getElementById("admin-save-pwd-btn");
      window.MotionEngine?.setButtonLoading(btn, true, "กำลังบันทึก...");
      try {
        const res = await API.adminChangePassword({
          admin_token: state.token,
          current_password: cur,
          new_password: next
        });
        if (handleUnauthorized(res)) return;
        if (!res || !res.ok) {
          setAlertBox("admin-change-pwd-alert", (res && res.error) || "เปลี่ยนรหัสผ่านไม่สำเร็จ");
          return;
        }
        saveToken(res.admin_token);
        state.admin = res.admin || state.admin;
        showAdminShell();
        document.getElementById("admin-change-pwd-form")?.reset();
        setAlertBox("admin-change-pwd-alert", res.message || "เปลี่ยนรหัสผ่านเรียบร้อยแล้ว", "success");
        Utils.showToast("เปลี่ยนรหัสผ่านผู้ดูแลระบบเรียบร้อยแล้ว", "success");
      } finally {
        window.MotionEngine?.setButtonLoading(btn, false);
      }
    });

    document.getElementById("admin-logout-btn")?.addEventListener("click", () => {
      saveToken("");
      state.admin = null;
      state.students = [];
      window.location.href = "index.html";
    });

    // Confirm Modal controls
    const closeConfirm = () => {
      if (state.isConfirmBusy) return;
      state.pendingConfirm = null;
      closeModal("admin-confirm-modal");
    };
    document.getElementById("admin-confirm-close-btn")?.addEventListener("click", closeConfirm);
    document.getElementById("admin-confirm-cancel-btn")?.addEventListener("click", closeConfirm);
    document.getElementById("admin-confirm-modal")?.addEventListener("click", (e) => {
      if (e.target && e.target.id === "admin-confirm-modal") {
        closeConfirm();
      }
    });
    document.getElementById("admin-confirm-ok-btn")?.addEventListener("click", async () => {
      const pending = state.pendingConfirm;
      if (!pending || state.isConfirmBusy) return;
      const typed = String(document.getElementById("admin-confirm-input")?.value || "").trim();
      if (pending.requireText && typed.toLowerCase() !== String(pending.requireText).toLowerCase()) {
        setAlertBox("admin-confirm-alert", `กรุณาพิมพ์ ${pending.requireText} ให้ตรงกันก่อนกดยืนยัน`);
        return;
      }
      state.isConfirmBusy = true;
      const btn = document.getElementById("admin-confirm-ok-btn");
      window.MotionEngine?.setButtonLoading(btn, true, "กำลังดำเนินการ...");
      try {
        const out = await pending.onConfirm(typed);
        if (out && out.error) {
          setAlertBox("admin-confirm-alert", out.error);
          return;
        }
        state.isConfirmBusy = false;
        closeConfirm();
      } finally {
        state.isConfirmBusy = false;
        window.MotionEngine?.setButtonLoading(btn, false);
      }
    });

    // Keyboard Esc closes top-most overlay
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!document.getElementById("admin-confirm-modal")?.classList.contains("hidden")) {
        closeConfirm();
      } else if (!document.getElementById("admin-account-modal")?.classList.contains("hidden")) {
        closeModal("admin-account-modal");
      } else if (!document.getElementById("admin-student-drawer")?.classList.contains("hidden")) {
        closeStudentDrawer();
      }
    });
  }

  /* ==========================================================================
     12. BOOTSTRAP
     ========================================================================== */

  async function init() {
    bindEvents();
    updateConnectionCaption();

    const storedToken = loadStoredToken();
    if (!storedToken) {
      showAuthScreen("");
      return;
    }

    state.token = storedToken;
    window.MotionEngine?.startTopLoader();
    try {
      const res = await API.adminVerifySession(storedToken);
      if (res && res.ok) {
        state.admin = res.admin;
        showAdminShell();
        await refreshOverview();
      } else if (res && res.offline) {
        // เครือข่ายสะดุดชั่วคราว: เก็บโทเคนไว้และแสดงหน้าหลักพร้อมแถบลองโหลดใหม่
        state.admin = { username: "admin", display_name: "ครูผู้สอน", using_default_password: false };
        showAdminShell();
        await refreshOverview();
      } else {
        saveToken("");
        showAuthScreen("");
      }
    } catch (e) {
      saveToken("");
      showAuthScreen("");
    } finally {
      window.MotionEngine?.doneTopLoader();
    }
  }

  window.AdminApp = {
    switchView,
    refreshOverview,
    openStudentDrawer,
    closeStudentDrawer,
    exportSummaryCsv,
    exportMatrixCsv
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
