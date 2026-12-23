/**
 * ============================================================================
 * js/admin-charts.js — Clean Pure-SVG Unit Analytics Chart for Admin Console
 * ปฏิบัติตามกติกา DESIGN.md และ app-screens.md:
 *   - สีทั้งหมดอ่านจาก CSS classes / css/tokens.css (ไม่ฮาร์ดโค้ดสี)
 *   - ใช้แกนสเกลจริง, เส้นกริดแนวนอน 4-5 เส้น, เส้นเกณฑ์ประ 80% (8/10)
 *   - แยกสีเฉพาะหน่วยที่ต่ำกว่าเกณฑ์ (--danger) และหน่วยที่ยังล็อกอยู่
 * ============================================================================
 */

(function () {
  function renderUnitBarChart(hostEl, rows, options = {}) {
    if (!hostEl) return;
    const esc = window.AppUtils ? window.AppUtils.escapeHtml : (s) => String(s || "");
    const metric = options.metric === "avg_score" ? "avg_score" : "pass_rate";
    const totalStudents = Number(options.totalStudents || 0);
    const onSelectUnit = typeof options.onSelectUnit === "function" ? options.onSelectUnit : null;

    const list = Array.isArray(rows) ? rows : [];
    const maxVal = metric === "avg_score" ? 10 : 100;
    const thresholdVal = metric === "avg_score" ? 8 : 80;
    const ticks = metric === "avg_score" ? [0, 2, 4, 6, 8, 10] : [0, 25, 50, 75, 100];

    const isNarrow = hostEl.clientWidth > 0 && hostEl.clientWidth < 500;
    const W = isNarrow ? 420 : 720;
    const H = isNarrow ? 228 : 264;
    const padL = isNarrow ? 38 : 44;
    const padR = 12;
    const padT = 24;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const yFor = (val) => padT + plotH - (Math.max(0, Math.min(maxVal, val)) / maxVal) * plotH;

    // 1. Horizontal gridlines & Y-axis labels
    const gridParts = ticks.map((t) => {
      const y = yFor(t).toFixed(1);
      const isBase = t === 0;
      const label = metric === "avg_score" ? String(t) : `${t}%`;
      return `
        <line class="${isBase ? "admin-chart-baseline" : "admin-chart-gridline"}" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" />
        <text class="admin-chart-axis-text" x="${padL - 8}" y="${(Number(y) + 4).toFixed(1)}" text-anchor="end">${label}</text>
      `;
    });

    // 2. Threshold dashed line (80% or 8/10)
    const threshY = yFor(thresholdVal).toFixed(1);
    const threshText = metric === "avg_score" ? "ผ่าน 8/10" : "เกณฑ์ 80%";
    const thresholdHtml = `
      <line class="admin-chart-threshold" x1="${padL}" y1="${threshY}" x2="${W - padR}" y2="${threshY}" />
      <text class="admin-chart-threshold-label" x="${W - padR}" y="${(Number(threshY) - 6).toFixed(1)}" text-anchor="end">${threshText}</text>
    `;

    // 3. Bars
    const count = Math.max(1, list.length);
    const slotW = plotW / count;
    const barW = Math.max(18, Math.min(38, Math.floor(slotW * 0.56)));

    const barParts = list.map((item, idx) => {
      const cx = padL + slotW * idx + slotW / 2;
      const x = cx - barW / 2;
      const rawVal = metric === "avg_score" ? item.avg_score : item.pass_rate;
      const hasValue = !item.locked && rawVal !== null && rawVal !== undefined && totalStudents > 0;
      const numericVal = hasValue ? Number(rawVal) : 0;

      // ช่วงความสูงจริง: ศูนย์ต้องไม่มีแท่งหลอก (no zero stub)
      const barH = hasValue && numericVal > 0 ? Math.max(2, (numericVal / maxVal) * plotH) : 0;
      const barY = padT + plotH - barH;

      let barClass = "admin-chart-bar";
      if (item.locked) {
        barClass += " is-locked";
      } else if (!hasValue || numericVal === 0) {
        barClass += " is-empty";
      } else if (numericVal < thresholdVal) {
        barClass += " is-below";
      }

      const valueLabel = item.locked
        ? "ล็อก"
        : !hasValue
        ? "-"
        : metric === "avg_score"
        ? numericVal.toFixed(1)
        : `${Math.round(numericVal)}%`;

      const valueY = barH > 0 ? Math.max(padT + 10, barY - 6) : padT + plotH - 6;
      const valCls = item.locked || !hasValue ? "admin-chart-bar-value is-muted" : "admin-chart-bar-value";

      // Invisible hit target covers full column so narrow/0 bars remain clickable & hoverable
      return `
        <g class="admin-chart-col" data-chart-unit="${item.unitNo}" tabindex="0" role="button" aria-label="หน่วยที่ ${esc(item.displayNo)} ${esc(item.title)} ${esc(valueLabel)}">
          ${barH > 0 ? `<rect class="${barClass}" x="${x.toFixed(1)}" y="${barY.toFixed(1)}" width="${barW}" height="${barH.toFixed(1)}" rx="3" />` : ""}
          ${item.locked ? `<rect class="${barClass}" x="${x.toFixed(1)}" y="${(padT + plotH - 8).toFixed(1)}" width="${barW}" height="8" rx="2" />` : ""}
          <text class="${valCls}" x="${cx.toFixed(1)}" y="${valueY.toFixed(1)}" text-anchor="middle">${esc(valueLabel)}</text>
          <text class="admin-chart-axis-text" x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle">${esc(item.displayNo)}</text>
          <rect x="${(padL + slotW * idx).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${plotH + 24}" fill="transparent" />
        </g>
      `;
    });

    const emptyNotice =
      totalStudents === 0
        ? `<text class="admin-chart-axis-text" x="${(padL + plotW / 2).toFixed(1)}" y="${(padT + plotH / 2).toFixed(1)}" text-anchor="middle">ยังไม่มีข้อมูลผู้เรียนในระบบ</text>`
        : "";

    hostEl.innerHTML = `
      <svg class="admin-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟแท่งเปรียบเทียบผลการเรียนรายหน่วย">
        ${gridParts.join("")}
        ${thresholdHtml}
        ${barParts.join("")}
        ${emptyNotice}
      </svg>
      <div class="admin-chart-tooltip" aria-hidden="true"></div>
    `;

    const tooltip = hostEl.querySelector(".admin-chart-tooltip");
    const svgEl = hostEl.querySelector(".admin-chart-svg");
    const rowByNo = new Map(list.map((r) => [String(r.unitNo), r]));
    let activeTipUnit = "";
    let cachedHostRect = null;
    let cachedTipSize = { w: 0, h: 0 };
    let moveRaf = 0;
    let lastClientX = 0;
    let lastClientY = 0;
    let lastColEl = null;

    function positionTip(clientX, clientY) {
      if (!tooltip || !cachedHostRect) return;
      let left = clientX - cachedHostRect.left + 12;
      let top = clientY - cachedHostRect.top - cachedTipSize.h - 10;
      if (left + cachedTipSize.w > cachedHostRect.width - 6) {
        left = Math.max(6, cachedHostRect.width - cachedTipSize.w - 6);
      }
      if (top < 4) {
        top = Math.min(cachedHostRect.height - cachedTipSize.h - 4, clientY - cachedHostRect.top + 14);
      }
      tooltip.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    }

    function showTip(colEl, clientX, clientY) {
      if (!tooltip || !colEl) return;
      const unitKey = colEl.getAttribute("data-chart-unit") || "";
      const item = rowByNo.get(unitKey);
      if (!item) return;

      if (!cachedHostRect) {
        cachedHostRect = hostEl.getBoundingClientRect();
      }
      if (activeTipUnit !== unitKey) {
        activeTipUnit = unitKey;
        const scoreText =
          item.avg_score !== null && item.avg_score !== undefined ? `${item.avg_score.toFixed(1)}/10` : "ยังไม่สอบ";
        const unlockLabel =
          item.locked && window.AppUtils && window.AppUtils.getUnitUnlockLabel
            ? window.AppUtils.getUnitUnlockLabel(item.meta)
            : "";
        const subText = item.locked
          ? unlockLabel
            ? `ล็อกอยู่ (${unlockLabel})`
            : "หน่วยนี้ยังล็อกอยู่ระหว่างปรับปรุงเนื้อหา"
          : `สอบผ่าน ${item.passed_count}/${totalStudents} คน (${Math.round(item.pass_rate)}%) | เฉลี่ย ${scoreText}`;

        tooltip.innerHTML = `
          <strong>หน่วยที่ ${esc(item.displayNo)}: ${esc(item.shortTitle)}</strong>
          <span class="admin-chart-tooltip-sub">${esc(subText)}</span>
        `;
        tooltip.classList.add("is-visible");
        const tipRect = tooltip.getBoundingClientRect();
        cachedTipSize = { w: tipRect.width, h: tipRect.height };
      } else {
        tooltip.classList.add("is-visible");
      }

      positionTip(clientX, clientY);
    }

    function hideTip() {
      if (moveRaf) {
        cancelAnimationFrame(moveRaf);
        moveRaf = 0;
      }
      activeTipUnit = "";
      cachedHostRect = null;
      lastColEl = null;
      if (tooltip) tooltip.classList.remove("is-visible");
    }

    if (svgEl) {
      svgEl.addEventListener("pointerenter", () => {
        cachedHostRect = hostEl.getBoundingClientRect();
      });
      svgEl.addEventListener(
        "pointermove",
        (e) => {
          const colEl = e.target.closest && e.target.closest(".admin-chart-col");
          if (!colEl) {
            hideTip();
            return;
          }
          lastColEl = colEl;
          lastClientX = e.clientX;
          lastClientY = e.clientY;
          if (moveRaf) return;
          moveRaf = requestAnimationFrame(() => {
            moveRaf = 0;
            if (lastColEl) showTip(lastColEl, lastClientX, lastClientY);
          });
        },
        { passive: true }
      );
      svgEl.addEventListener("pointerleave", hideTip);
      svgEl.addEventListener("focusin", (e) => {
        const colEl = e.target.closest && e.target.closest(".admin-chart-col");
        if (!colEl) return;
        cachedHostRect = hostEl.getBoundingClientRect();
        const r = colEl.getBoundingClientRect();
        showTip(colEl, r.left + r.width / 2, r.top + 20);
      });
      svgEl.addEventListener("focusout", hideTip);
      svgEl.addEventListener("click", (e) => {
        const colEl = e.target.closest && e.target.closest(".admin-chart-col");
        const uNo = colEl ? Number(colEl.getAttribute("data-chart-unit")) : 0;
        if (onSelectUnit && uNo) onSelectUnit(uNo);
      });
      svgEl.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const colEl = e.target.closest && e.target.closest(".admin-chart-col");
        const uNo = colEl ? Number(colEl.getAttribute("data-chart-unit")) : 0;
        if (onSelectUnit && uNo) {
          e.preventDefault();
          onSelectUnit(uNo);
        }
      });
    }

    if (typeof ResizeObserver !== "undefined") {
      if (hostEl.__chartRo) {
        hostEl.__chartRo.disconnect();
      }
      let prevNarrow = isNarrow;
      const ro = new ResizeObserver(() => {
        const nowW = hostEl.clientWidth;
        if (nowW <= 0) return;
        const nowNarrow = nowW < 500;
        if (nowNarrow !== prevNarrow) {
          prevNarrow = nowNarrow;
          renderUnitBarChart(hostEl, rows, options);
        }
      });
      ro.observe(hostEl);
      hostEl.__chartRo = ro;
    }
  }

  window.AdminCharts = {
    renderUnitBarChart
  };
})();
