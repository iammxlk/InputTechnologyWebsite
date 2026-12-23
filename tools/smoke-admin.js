/**
 * tools/smoke-admin.js
 * ทดสอบเส้นทางใช้งานระบบ Admin Web UI (admin.html) ในเบราว์เซอร์จริง (โหมด Sandbox)
 * พร้อมถ่ายภาพหน้าจอตรวจความเรียบร้อยที่ 1440 / 768 / 390 ทั้ง Light และ Dark
 *
 *   node tools/smoke-admin.js
 */
const path = require("path");
const { launch, sleep, ROOT } = require("./lib/harness");

const SHOT_DIR = path.join(ROOT, "scratch", "shots", "admin-review");

const IN_PAGE_FLOW = String.raw`
(async () => {
  const fails = [];
  const passes = [];
  const check = (name, cond, detail) => {
    if (cond) passes.push(name);
    else fails.push(name + (detail ? " :: " + detail : ""));
  };
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms = 6000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (fn()) return true; } catch (e) {}
      await sleep(40);
    }
    return false;
  };
  const shown = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && el.getClientRects().length > 0;
  };
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const submit = (id) =>
    document.getElementById(id).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

  /* 1. Initial guard */
  check("init: auth screen visible", shown($("#admin-auth-screen")));
  check("init: admin shell hidden", !shown($("#admin-shell")));
  check("init: drawer hidden", !shown($("#admin-student-drawer")));

  /* 2. Wrong password rejected */
  setVal("admin-username", "admin");
  setVal("admin-password", "wrongpass");
  submit("admin-login-form");
  await waitFor(() => shown($("#admin-login-alert")));
  check("login: wrong password shows alert", shown($("#admin-login-alert")));
  check("login: stays on auth screen", shown($("#admin-auth-screen")));

  /* 3. Login with default admin / admin */
  setVal("admin-username", "admin");
  setVal("admin-password", "admin");
  submit("admin-login-form");
  await waitFor(() => shown($("#admin-shell")) && $("#kpi-total-students").textContent.includes("6"));
  check("login: admin shell visible", shown($("#admin-shell")) && !shown($("#admin-auth-screen")));
  check("login: default pwd banner shown", shown($("#admin-default-pwd-banner")));
  check("overview: 6 seeded students loaded", $("#kpi-total-students").textContent.trim() === "6 คน", $("#kpi-total-students").textContent);
  const expectedOpenBars = window.APP_CONFIG.UNITS_METADATA.filter((m) => !window.AppUtils.isUnitLocked(m.no)).length;
  check("overview: SVG chart rendered with bars", $$("#admin-unit-chart-host .admin-chart-col").length === expectedOpenBars, "got=" + $$("#admin-unit-chart-host .admin-chart-col").length + " exp=" + expectedOpenBars);
  check("overview: attention queue rendered", $$("#admin-attention-list .admin-attention-btn").length >= 2);
  check("overview: recent logs rendered", $$("#admin-overview-logs-tbody tr").length >= 4);

  /* 4. Chart metric & lock toggle */
  $('[data-chart-metric="avg_score"]').click();
  await sleep(60);
  check("chart: avg_score threshold label shown", $("#admin-unit-chart-host").textContent.includes("8/10"));
  $("#admin-chart-hide-locked").click();
  await sleep(60);
  check("chart: shows all 13 syllabus bars when unchecked", $$("#admin-unit-chart-host .admin-chart-col").length === 13);
  $("#admin-chart-hide-locked").click();
  $('[data-chart-metric="pass_rate"]').click();

  /* 5. Students view: search, filter, matrix */
  $('[data-admin-view="students"]').click();
  await waitFor(() => shown($("#admin-view-students")));
  check("students: 6 roster rows", $$("#admin-roster-tbody tr").length === 6);

  setVal("admin-student-search", "พิมพ์ชนก");
  await sleep(40);
  check("students: search narrows to 1 row", $$("#admin-roster-tbody tr").length === 1);
  setVal("admin-student-search", "");
  await sleep(40);

  $('[data-student-filter="not_started"]').click();
  await sleep(40);
  check("students: filter not_started finds 1 student", $$("#admin-roster-tbody tr").length === 1);
  $('[data-student-filter="all"]').click();
  await sleep(40);

  $('[data-students-mode="matrix"]').click();
  await waitFor(() => shown($("#admin-matrix-panel")));
  check("matrix: 6 rows rendered", $$("#admin-matrix-tbody tr").length === 6);
  check("matrix: score cells clickable", $$("#admin-matrix-tbody .admin-matrix-cell-btn").length > 30);

  /* 6. Drawer open from matrix cell, edit name, reset password */
  const cellBtn = $('#admin-matrix-tbody [data-open-student="6720101006"]');
  cellBtn.click();
  await waitFor(() => shown($("#admin-student-drawer")) && $("#drawer-student-name").textContent.includes("ชลธิชา"));
  check("drawer: opened for selected student", $("#drawer-student-id").textContent.includes("6720101006"));

  $('[data-drawer-tab="logs"]').click();
  await sleep(120);
  check("drawer: student logs loaded", $$("#drawer-logs-list li").length >= 1);

  $('[data-drawer-tab="manage"]').click();
  await sleep(60);
  setVal("drawer-input-fullname", "นางสาวชลธิชา แก้วมณี (ตรวจแล้ว)");
  submit("drawer-edit-name-form");
  await waitFor(() => $("#drawer-student-name").textContent.includes("(ตรวจแล้ว)"));
  check("drawer: edit student full name persisted", $("#drawer-student-name").textContent.includes("(ตรวจแล้ว)"));

  $("#drawer-gen-pwd-btn").click();
  const genPwd = $("#drawer-input-new-pwd").value;
  check("drawer: generated password valid", genPwd.length >= 8 && /[A-Z]/.test(genPwd) && /@/.test(genPwd), genPwd);
  submit("drawer-reset-pwd-form");
  await waitFor(() => shown($("#drawer-manage-alert")) && $("#drawer-manage-alert").classList.contains("is-success"));
  check("drawer: reset student password succeeded", $("#drawer-manage-alert").textContent.includes("เรียบร้อย"));

  /* 7. Delete student via confirm modal */
  $("#drawer-delete-student-btn").click();
  await waitFor(() => shown($("#admin-confirm-modal")));
  const modalZ = Number(getComputedStyle($("#admin-confirm-modal")).zIndex || 0);
  const drawerZ = Number(getComputedStyle($("#admin-student-drawer")).zIndex || 0);
  const centerHit = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  check("delete: confirm modal stacks above student drawer", modalZ > drawerZ && Boolean(centerHit && $("#admin-confirm-modal").contains(centerHit)), "modalZ=" + modalZ + ", drawerZ=" + drawerZ);
  setVal("admin-confirm-input", "0000");
  $("#admin-confirm-ok-btn").click();
  await waitFor(() => shown($("#admin-confirm-alert")));
  check("delete: mismatched confirmation rejected", shown($("#admin-confirm-alert")));

  setVal("admin-confirm-input", "6720101006");
  $("#admin-confirm-ok-btn").click();
  await waitFor(() => !shown($("#admin-confirm-modal")) && !shown($("#admin-student-drawer")));
  await waitFor(() => $$("#admin-matrix-tbody tr").length === 5);
  check("delete: student removed and count updated to 5", $$("#admin-matrix-tbody tr").length === 5);

  /* 8. Unit analytics view */
  $('[data-admin-view="units"]').click();
  await waitFor(() => shown($("#admin-view-units")));
  check("units: 13 syllabus rows rendered", $$("#admin-units-tbody tr").length === 13);
  $('[data-select-unit="7"]').click();
  await sleep(40);
  check("units: pending list updated for Unit 7&8", $("#admin-unit-pending-title").textContent.includes("7&8"));

  /* 9. Activity logs view */
  $('[data-admin-view="logs"]').click();
  await waitFor(() => shown($("#admin-view-logs")));
  $("#admin-logs-type-filter").value = "ADMIN_RESET_PASS";
  $("#admin-logs-type-filter").dispatchEvent(new Event("change", { bubbles: true }));
  await sleep(40);
  check("logs: filter ADMIN_RESET_PASS shows recorded reset", $$("#admin-logs-tbody tr").length >= 1 && $("#admin-logs-tbody").textContent.includes("6720101006"));
  $("#admin-logs-type-filter").value = "ALL";
  $("#admin-logs-type-filter").dispatchEvent(new Event("change", { bubbles: true }));

  /* 10. Admin change password */
  $("#admin-account-btn").click();
  await waitFor(() => shown($("#admin-account-modal")));
  setVal("admin-cur-pwd", "admin");
  setVal("admin-new-pwd", "Teacher@2026");
  setVal("admin-confirm-pwd", "Teacher@2026");
  submit("admin-change-pwd-form");
  await waitFor(() => shown($("#admin-change-pwd-alert")) && $("#admin-change-pwd-alert").classList.contains("is-success"));
  check("admin pwd: password changed", $("#admin-change-pwd-alert").classList.contains("is-success"));
  check("admin pwd: default password banner dismissed", !shown($("#admin-default-pwd-banner")));

  return { passes, fails };
})()
`;

(async () => {
  const page = await launch({ width: 1440, height: 900 });
  const allFails = [];
  const allPasses = [];

  try {
    // 0. Verify index.html login screen stays 100% clean (no admin button shown to students)
    //    AND typing admin/admin directly into the normal login page goes straight to admin.html!
    await page.goto("/index.html", 900);
    await page.eval(`window.ThemeManager?.setTheme("light", true, true);`);
    await sleep(250);
    const studentLoginClean = await page.eval(`!document.querySelector('a[href="admin.html"]:not(.hidden)')`);
    if (studentLoginClean) allPasses.push("integration: index.html login screen stays clean without visible admin buttons");
    else allFails.push("integration: visible admin button found on student login screen");

    await page.eval(`
      (() => {
        const setVal = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
        setVal("login-student-id", "admin");
        setVal("login-password", "admin");
        document.getElementById("login-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      })()
    `);
    let handedOff = false;
    for (let i = 0; i < 60; i++) {
      await sleep(100);
      const stateCheck = await page.eval(`
        ({
          path: location.pathname,
          shellVisible: Boolean(document.getElementById("admin-shell") && !document.getElementById("admin-shell").classList.contains("hidden"))
        })
      `).catch(() => null);
      if (stateCheck && stateCheck.path.endsWith("/admin.html") && stateCheck.shellVisible) {
        handedOff = true;
        break;
      }
    }
    if (handedOff) allPasses.push("integration: typing admin/admin on normal index.html login goes straight into admin.html");
    else allFails.push("integration: smart admin handoff from index.html failed");

    // Clear token and run full admin.html flow
    await page.eval(`sessionStorage.removeItem("cdti_21901_admin_token_v1");`);

    // Shot 1: Login screen (Desktop Light)
    await page.goto("/admin.html", 900);
    await page.eval(`window.ThemeManager?.setTheme("light", true, true);`);
    await sleep(250);
    await page.screenshot(path.join(SHOT_DIR, "desktop-light-login.png"), false);

    // Run full functional flow (ends with admin password changed to Teacher@2026)
    const res = await page.eval(IN_PAGE_FLOW);
    allPasses.push(...res.passes);
    allFails.push(...res.fails);

    // Verify logout redirects cleanly back to index.html, old password rejected, new password lands in admin.html
    await page.eval(`document.getElementById("admin-logout-btn").click();`);
    let backToIndex = false;
    for (let i = 0; i < 50; i++) {
      await sleep(100);
      const p = await page.eval(`location.pathname`).catch(() => "");
      if (p.endsWith("/index.html") || p === "/") { backToIndex = true; break; }
    }
    if (backToIndex) allPasses.push("integration: admin logout returns to unified index.html login");
    else allFails.push("integration: admin logout did not return to index.html");

    await sleep(300);
    const oldPwdRejected = await page.eval(`
      (async () => {
        const setVal = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
        setVal("login-student-id", "admin");
        setVal("login-password", "admin");
        document.getElementById("login-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        for (let i = 0; i < 40; i++) {
          const al = document.getElementById("login-alert");
          if (al && !al.classList.contains("hidden")) return true;
          await new Promise((r) => setTimeout(r, 50));
        }
        return false;
      })()
    `);
    if (oldPwdRejected) allPasses.push("integration: old default admin password rejected on index.html");
    else allFails.push("integration: old default admin password was not rejected");

    await page.eval(`
      (() => {
        const setVal = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
        setVal("login-student-id", "admin");
        setVal("login-password", "Teacher@2026");
        document.getElementById("login-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      })()
    `);
    let newPwdWorked = false;
    for (let i = 0; i < 60; i++) {
      await sleep(100);
      const st = await page.eval(`
        ({
          path: location.pathname,
          shellVisible: Boolean(document.getElementById("admin-shell") && !document.getElementById("admin-shell").classList.contains("hidden"))
        })
      `).catch(() => null);
      if (st && st.path.endsWith("/admin.html") && st.shellVisible) { newPwdWorked = true; break; }
    }
    if (newPwdWorked) allPasses.push("integration: new admin password logs in from index.html directly to admin.html");
    else allFails.push("integration: new admin password failed handoff from index.html");

    // Reset sandbox DB cleanly so screenshots show full 6-student seed data
    await page.eval(`
      localStorage.removeItem("cdti_21901_local_db_v3");
      sessionStorage.removeItem("cdti_21901_admin_token_v1");
    `);
    await page.goto("/admin.html", 900);
    await page.eval(`
      (async () => {
        window.ThemeManager?.setTheme("light", true);
        const setVal = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
        setVal("admin-username", "admin");
        setVal("admin-password", "admin");
        document.getElementById("admin-login-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        for (let i = 0; i < 60; i++) {
          if (!document.getElementById("admin-shell").classList.contains("hidden") &&
              document.getElementById("kpi-total-students").textContent.includes("6")) break;
          await new Promise((r) => setTimeout(r, 50));
        }
      })()
    `);
    await sleep(300);

    // Capture Desktop Light & Dark + overflow checks
    for (const theme of ["light", "dark"]) {
      await page.eval(`window.ThemeManager?.setTheme("${theme}", true);`);
      await sleep(200);

      await page.eval(`window.AdminApp.switchView("overview")`);
      await sleep(200);
      const ovOverflow = await page.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
      if (!ovOverflow) allFails.push(`overflow desktop ${theme} overview`);
      await page.screenshot(path.join(SHOT_DIR, `desktop-${theme}-overview.png`), true);

      await page.eval(`window.AdminApp.switchView("students"); document.querySelector('[data-students-mode="roster"]').click();`);
      await sleep(200);
      await page.screenshot(path.join(SHOT_DIR, `desktop-${theme}-roster.png`), true);

      await page.eval(`document.querySelector('[data-students-mode="matrix"]').click();`);
      await sleep(200);
      const matOverflow = await page.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
      if (!matOverflow) allFails.push(`overflow desktop ${theme} matrix`);
      await page.screenshot(path.join(SHOT_DIR, `desktop-${theme}-matrix.png`), false);

      await page.eval(`window.AdminApp.switchView("units");`);
      await sleep(200);
      const unitsTableFits = await page.eval(`
        (() => {
          const wrap = document.querySelector("#admin-view-units .clean-table-wrap");
          return wrap ? wrap.scrollWidth <= wrap.clientWidth + 2 : true;
        })()
      `);
      if (!unitsTableFits) allFails.push(`units table clipped horizontally at desktop ${theme}`);
      await page.screenshot(path.join(SHOT_DIR, `desktop-${theme}-units.png`), false);

      await page.eval(`window.AdminApp.openStudentDrawer("6720101003", { highlightUnit: 7 });`);
      await sleep(320);
      await page.screenshot(path.join(SHOT_DIR, `desktop-${theme}-drawer.png`), false);
      await page.eval(`window.AdminApp.closeStudentDrawer(true);`);
      await sleep(100);
    }

    // Tablet 768x1024 Light
    await page.setViewport(768, 1024, true);
    await page.eval(`window.ThemeManager?.setTheme("light", true); window.AdminApp.switchView("overview");`);
    await sleep(250);
    const tabOverflow = await page.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
    if (!tabOverflow) allFails.push("overflow tablet light overview");
    else allPasses.push("viewport: tablet 768px zero horizontal overflow");
    await page.screenshot(path.join(SHOT_DIR, "tablet-light-overview.png"), true);

    // Mobile 390x844 Light & Dark
    await page.setViewport(390, 844, true);
    let mobileFailed = false;
    for (const theme of ["light", "dark"]) {
      await page.eval(`window.ThemeManager?.setTheme("${theme}", true); window.AdminApp.switchView("overview");`);
      await sleep(250);
      const mobOv = await page.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
      if (!mobOv) {
        mobileFailed = true;
        allFails.push(`overflow mobile ${theme} overview`);
      }
      await page.screenshot(path.join(SHOT_DIR, `mobile-${theme}-overview.png`), true);

      await page.eval(`window.AdminApp.switchView("students"); document.querySelector('[data-students-mode="roster"]').click();`);
      await sleep(200);
      const mobRos = await page.eval(`
        (() => {
          const wrap = document.getElementById("admin-roster-panel");
          return document.documentElement.scrollWidth <= window.innerWidth + 1 &&
                 (!wrap || wrap.scrollWidth <= wrap.clientWidth + 2);
        })()
      `);
      if (!mobRos) {
        mobileFailed = true;
        allFails.push(`overflow/clip mobile ${theme} roster`);
      }
      await page.screenshot(path.join(SHOT_DIR, `mobile-${theme}-roster.png`), true);
    }
    if (!mobileFailed) {
      allPasses.push("viewport: mobile 390px zero horizontal overflow and zero table clipping");
    }

    if (page.errors.length) allFails.push("browser errors: " + page.errors.join(" | "));
    if (page.failedRequests.length) allFails.push("failed requests: " + page.failedRequests.join(" | "));
    if (page.notFound.length) allFails.push("404 files: " + page.notFound.join(" | "));

    console.log(`PASS (${allPasses.length}):`);
    allPasses.forEach((p) => console.log("  OK  " + p));
    if (allFails.length) {
      console.log(`FAIL (${allFails.length}):`);
      allFails.forEach((f) => console.log("  ERR " + f));
      process.exitCode = 1;
    } else {
      console.log("ADMIN SMOKE TEST OK — screenshots saved to scratch/shots/admin-review/");
    }
  } finally {
    await page.close();
  }
})();
