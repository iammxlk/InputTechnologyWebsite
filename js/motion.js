/**
 * ============================================================================
 * js/motion.js — 60fps Composite Motion, Micro-Interactions & Parallax Engine
 * รายวิชา: 21901-2017 เทคโนโลยีการนำเข้าข้อมูลสู่ระบบคอมพิวเตอร์
 * รองรับระบบแอนิเมชันครบทั้ง 7 หมวดตามหลัก Animation Performance:
 *   1. Hover Animations (Composite transform & explicit color transitions)
 *   2. Loading Animations (Top progress bar, inline SVG button spinner, skeleton pulse)
 *   3. Scroll Animations (IntersectionObserver staggered reveal + scroll progress bar)
 *   4. Button Animations (Press scale, pointer-origin ripple, anti-double-click guard)
 *   5. Page Transition Animations (Directional view, step & modal transitions)
 *   6. Parallax Animations (rAF-throttled multi-layer SVG depth scenes)
 *   7. Input Field Animations (Floating placeholder labels, focus bar & error shake)
 * ============================================================================
 */

(function () {
  function isReducedMotion() {
    return document.documentElement.getAttribute("data-motion") === "reduced";
  }

  /* ==========================================================================
     1. TOP NETWORK / ROUTE LOADING BAR & INLINE BUTTON SPINNER
     ========================================================================== */

  let activeLoadCount = 0;
  let loaderTrickleTimer = null;
  let loaderHideTimer = null;
  let currentLoaderProgress = 0;
  let topLoaderEl = null;

  function setLoaderScale(value, visible) {
    if (!topLoaderEl || !topLoaderEl.isConnected) {
      topLoaderEl = document.getElementById("top-loading-bar");
    }
    if (!topLoaderEl) return;
    currentLoaderProgress = value;
    topLoaderEl.style.transform = `scaleX(${Math.max(0, Math.min(1, value)).toFixed(3)})`;
    topLoaderEl.style.opacity = visible ? "1" : "0";
  }

  function startTopLoader() {
    activeLoadCount += 1;
    if (loaderHideTimer) {
      clearTimeout(loaderHideTimer);
      loaderHideTimer = null;
    }
    if (activeLoadCount === 1) {
      setLoaderScale(0.18, true);
      if (loaderTrickleTimer) clearInterval(loaderTrickleTimer);
      loaderTrickleTimer = setInterval(() => {
        if (currentLoaderProgress < 0.86) {
          const next = currentLoaderProgress + (0.9 - currentLoaderProgress) * 0.18;
          setLoaderScale(next, true);
        }
      }, 160);
    }
  }

  function doneTopLoader() {
    activeLoadCount = Math.max(0, activeLoadCount - 1);
    if (activeLoadCount > 0) return;

    if (loaderTrickleTimer) {
      clearInterval(loaderTrickleTimer);
      loaderTrickleTimer = null;
    }
    setLoaderScale(1, true);
    loaderHideTimer = setTimeout(() => {
      setLoaderScale(0, false);
    }, 240);
  }

  function getInlineSpinnerSvg() {
    return `
      <svg class="btn-spinner-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.4" opacity="0.28"></circle>
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"></path>
      </svg>
    `;
  }

  function setButtonLoading(btn, isLoading, loadingText) {
    if (!btn) return;
    if (isLoading) {
      if (!btn.hasAttribute("data-orig-html")) {
        // ลบคลื่น ripple ชั่วคราวออกก่อนเก็บต้นฉบับ เพื่อไม่ให้ค้างและเล่นซ้ำตอนคืนค่าปุ่ม
        btn.querySelectorAll(".btn-ripple-wave").forEach((w) => w.remove());
        btn.setAttribute("data-orig-html", btn.innerHTML);
      }
      btn.disabled = true;
      btn.classList.add("is-loading");
      btn.setAttribute("aria-busy", "true");
      const safeLabel = window.AppUtils
        ? window.AppUtils.escapeHtml(loadingText || "กำลังประมวลผล...")
        : loadingText || "กำลังประมวลผล...";
      btn.innerHTML = `${getInlineSpinnerSvg()}<span>${safeLabel}</span>`;
      startTopLoader();
    } else {
      const origHtml = btn.getAttribute("data-orig-html");
      if (origHtml !== null) {
        btn.innerHTML = origHtml;
        btn.removeAttribute("data-orig-html");
      }
      btn.disabled = false;
      btn.classList.remove("is-loading");
      btn.removeAttribute("aria-busy");
      doneTopLoader();
    }
  }

  /* ==========================================================================
     2. POINTER-ORIGIN BUTTON RIPPLE & TACTILE FEEDBACK
     ========================================================================== */

  const RIPPLE_SELECTOR = [
    ".btn-primary",
    ".btn-secondary",
    ".btn-danger-outline",
    ".nav-btn",
    ".segmented-tab-btn",
    ".filter-pill-btn",
    ".quiz-option-btn",
    ".toc-item",
    ".step-rail-btn"
  ].join(", ");

  function initRippleSystem() {
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (isReducedMotion()) return;
        if (e.button && e.button !== 0) return;

        const btn = e.target.closest(RIPPLE_SELECTOR);
        if (!btn || btn.disabled || btn.classList.contains("is-loading")) return;

        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        const size = Math.max(rect.width, rect.height) * 1.15;
        const x = (e.clientX || rect.left + rect.width / 2) - rect.left - size / 2;
        const y = (e.clientY || rect.top + rect.height / 2) - rect.top - size / 2;

        const wave = document.createElement("span");
        const isDarkSurface = btn.classList.contains("btn-primary") || btn.classList.contains("is-current");
        wave.className = `btn-ripple-wave ${isDarkSurface ? "is-light" : "is-tint"}`;
        wave.style.width = `${size}px`;
        wave.style.height = `${size}px`;
        wave.style.left = `${x}px`;
        wave.style.top = `${y}px`;

        btn.appendChild(wave);
        const cleanup = () => {
          if (wave.parentNode) wave.parentNode.removeChild(wave);
        };
        wave.addEventListener("animationend", cleanup, { once: true });
        setTimeout(cleanup, 600);
      },
      { passive: true }
    );
  }

  /* ==========================================================================
     3. FLOATING INPUT PLACEHOLDERS & ERROR SHAKE ANIMATION
     ========================================================================== */

  function syncFloatingFieldState(inputEl) {
    if (!inputEl) return;
    const wrapper = inputEl.closest(".floating-field");
    if (!wrapper) return;
    const hasVal = String(inputEl.value || "").length > 0;
    wrapper.classList.toggle("has-value", hasVal);
  }

  function syncAllFloatingFields(root = document) {
    root.querySelectorAll(".floating-field .input-control").forEach(syncFloatingFieldState);
  }

  function initFloatingInputs() {
    document.addEventListener("focusin", (e) => {
      const input = e.target.closest && e.target.closest(".floating-field .input-control");
      if (!input) return;
      input.closest(".floating-field")?.classList.add("is-focused");
      syncFloatingFieldState(input);
    });

    document.addEventListener("focusout", (e) => {
      const input = e.target.closest && e.target.closest(".floating-field .input-control");
      if (!input) return;
      input.closest(".floating-field")?.classList.remove("is-focused");
      syncFloatingFieldState(input);
    });

    document.addEventListener("input", (e) => {
      const input = e.target.closest && e.target.closest(".floating-field .input-control");
      if (input) syncFloatingFieldState(input);
    });

    document.addEventListener("change", (e) => {
      const input = e.target.closest && e.target.closest(".floating-field .input-control");
      if (input) syncFloatingFieldState(input);
    });

    document.addEventListener("reset", (e) => {
      const form = e.target;
      setTimeout(() => {
        if (form && form.querySelectorAll) {
          syncAllFloatingFields(form);
        }
      }, 0);
    });

    syncAllFloatingFields();
  }

  function shakeElement(el) {
    if (!el || isReducedMotion()) return;
    el.classList.remove("is-shaking", "is-glitch-shaking");
    void el.offsetWidth;
    el.classList.add("is-glitch-shaking");
    setTimeout(() => {
      el.classList.remove("is-shaking", "is-glitch-shaking");
    }, 440);
  }

  /* ==========================================================================
     4. SCROLL REVEAL (INTERSECTION OBSERVER) & SCROLL PROGRESS BAR
     ========================================================================== */

  // ปิด scroll reveal: เนื้อหาที่วาดใหม่ทุกครั้งที่เปลี่ยนสเต็ปจะไม่ค่อย ๆ โผล่จนดูเหมือนกระพริบ
  const REVEAL_SELECTOR = ".js-scroll-reveal";

  let revealObserver = null;
  let scrollTicking = false;
  let scrollBarEl = null;

  function updateScrollProgressBar() {
    if (!scrollBarEl || !scrollBarEl.isConnected) {
      scrollBarEl = document.getElementById("scroll-progress-bar");
    }
    if (!scrollBarEl) return;
    const docEl = document.documentElement;
    const scrollTop = window.scrollY || docEl.scrollTop || 0;
    const maxScroll = Math.max(0, docEl.scrollHeight - window.innerHeight);
    const ratio = maxScroll > 24 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;
    scrollBarEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    scrollBarEl.style.opacity = ratio > 0.01 ? "1" : "0";
  }

  function refreshScrollReveal(root = document) {
    const nodes = root.querySelectorAll
      ? root.querySelectorAll(REVEAL_SELECTOR)
      : [];
    if (!nodes.length) return;

    if (isReducedMotion() || typeof IntersectionObserver === "undefined") {
      nodes.forEach((el) => {
        el.classList.add("reveal-ready", "is-revealed");
      });
      return;
    }

    if (!revealObserver) {
      revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-revealed");
              revealObserver.unobserve(entry.target);
            }
          });
        },
        {
          root: null,
          rootMargin: "0px 0px -24px 0px",
          threshold: 0.05
        }
      );
    }

    let siblingBatchIndex = 0;
    let lastParent = null;

    nodes.forEach((el) => {
      if (el.classList.contains("is-revealed")) return;
      if (el.closest(".modal-overlay")) return;

      if (el.parentElement !== lastParent) {
        lastParent = el.parentElement;
        siblingBatchIndex = 0;
      } else {
        siblingBatchIndex = Math.min(5, siblingBatchIndex + 1);
      }

      el.style.setProperty("--stagger-ms", `${siblingBatchIndex * 42}ms`);
      el.classList.add("reveal-ready");

      const rect = el.getBoundingClientRect();
      const inInitialViewport =
        rect.height > 0 && rect.top < window.innerHeight * 0.96 && rect.bottom >= 0;

      if (inInitialViewport) {
        requestAnimationFrame(() => {
          el.classList.add("is-revealed");
        });
      } else {
        revealObserver.observe(el);
      }
    });
  }

  function initScrollAnimations() {
    scrollBarEl = document.getElementById("scroll-progress-bar");
    if (scrollBarEl) {
      window.addEventListener(
        "scroll",
        () => {
          if (scrollTicking) return;
          scrollTicking = true;
          requestAnimationFrame(() => {
            updateScrollProgressBar();
            if (parallaxLayers.length > 0) scheduleParallaxRender();
            scrollTicking = false;
          });
        },
        { passive: true }
      );
      window.addEventListener("resize", () => updateScrollProgressBar(), { passive: true });
    }

    refreshScrollReveal(document);
    updateScrollProgressBar();
  }

  /* ==========================================================================
     5. MULTI-LAYER PARALLAX ENGINE (COMPOSITE TRANSLATE3D)
     ========================================================================== */

  let parallaxLayers = [];
  let pointerNormX = 0;
  let pointerNormY = 0;
  let currentParallaxX = 0;
  let currentParallaxY = 0;
  let parallaxRafId = 0;
  let parallaxBound = false;

  function cacheParallaxLayers() {
    parallaxLayers = Array.from(document.querySelectorAll("[data-parallax-depth]"));
    if (parallaxLayers.length > 0 && !parallaxBound) {
      parallaxBound = true;
      window.addEventListener(
        "pointermove",
        (e) => {
          if (isReducedMotion() || parallaxLayers.length === 0) return;
          const vw = window.innerWidth || 1;
          const vh = window.innerHeight || 1;
          pointerNormX = (e.clientX / vw - 0.5) * 2;
          pointerNormY = (e.clientY / vh - 0.5) * 2;
          scheduleParallaxRender();
        },
        { passive: true }
      );
    }
  }

  function renderParallaxFrame() {
    parallaxRafId = 0;
    if (isReducedMotion() || parallaxLayers.length === 0) return;

    currentParallaxX += (pointerNormX - currentParallaxX) * 0.18;
    currentParallaxY += (pointerNormY - currentParallaxY) * 0.18;

    const scrollOffset = window.scrollY || 0;
    const visible = [];
    for (let i = 0; i < parallaxLayers.length; i++) {
      const layer = parallaxLayers[i];
      const rect = layer.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      visible.push({
        layer,
        depth: parseFloat(layer.getAttribute("data-parallax-depth") || "0.03")
      });
    }
    for (let i = 0; i < visible.length; i++) {
      const { layer, depth } = visible[i];
      const moveX = currentParallaxX * depth * 420;
      const moveY = currentParallaxY * depth * 320 - scrollOffset * depth * 0.55;
      layer.style.transform = `translate3d(${moveX.toFixed(2)}px, ${moveY.toFixed(2)}px, 0)`;
    }

    if (
      Math.abs(pointerNormX - currentParallaxX) > 0.004 ||
      Math.abs(pointerNormY - currentParallaxY) > 0.004
    ) {
      parallaxRafId = requestAnimationFrame(renderParallaxFrame);
    }
  }

  function scheduleParallaxRender() {
    if (isReducedMotion() || parallaxLayers.length === 0) return;
    if (!parallaxRafId) {
      parallaxRafId = requestAnimationFrame(renderParallaxFrame);
    }
  }

  function initParallaxSystem() {
    cacheParallaxLayers();
  }

  /* ==========================================================================
     6. PAGE, STEP & MODAL TRANSITION ANIMATIONS
     ========================================================================== */

  function animateViewEnter(sectionEl) {
    if (!sectionEl || isReducedMotion()) return;
    sectionEl.classList.remove("is-view-entering");
    void sectionEl.offsetWidth;
    sectionEl.classList.add("is-view-entering");
    refreshScrollReveal(sectionEl);
    updateScrollProgressBar();
  }

  function animateStepSlide(cardEl, direction = "next") {
    if (!cardEl || isReducedMotion()) return;
    const cls = direction === "prev" ? "is-step-sliding-prev" : "is-step-sliding-next";
    cardEl.classList.remove("is-step-sliding-next", "is-step-sliding-prev");
    void cardEl.offsetWidth;
    cardEl.classList.add(cls);
  }

  const modalLeaveTimers = new WeakMap();
  const modalOpenerMap = new WeakMap();

  function getModalFocusables(modalEl) {
    if (!modalEl) return [];
    const dialog = modalEl.querySelector(".modal-dialog") || modalEl;
    return Array.from(
      dialog.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null && !el.classList.contains("sr-only"));
  }

  function initModalFocusTrap() {
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const openModals = Array.from(
        document.querySelectorAll(".modal-overlay:not(.hidden):not(.is-modal-leaving)")
      );
      if (!openModals.length) return;
      const topModal = openModals[openModals.length - 1];
      const items = getModalFocusables(topModal);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!topModal.contains(active)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    });
  }

  function animateModalOpen(modalEl) {
    if (!modalEl) return;
    const pendingLeave = modalLeaveTimers.get(modalEl);
    if (pendingLeave) {
      clearTimeout(pendingLeave);
      modalLeaveTimers.delete(modalEl);
    }
    if (modalEl.classList.contains("hidden") && document.activeElement && document.activeElement !== document.body) {
      modalOpenerMap.set(modalEl, document.activeElement);
    }
    modalEl.classList.remove("hidden", "is-modal-leaving");
    document.body.classList.add("is-modal-open");
    syncAllFloatingFields(modalEl);
    if (!isReducedMotion()) {
      modalEl.classList.remove("is-modal-entering");
      void modalEl.offsetWidth;
      modalEl.classList.add("is-modal-entering");
    }
    requestAnimationFrame(() => {
      if (!modalEl.classList.contains("hidden") && !modalEl.contains(document.activeElement)) {
        const items = getModalFocusables(modalEl);
        if (items.length) items[0].focus({ preventScroll: true });
      }
    });
  }

  function animateModalClose(modalEl, onClosed) {
    if (!modalEl) return;
    modalEl.classList.remove("is-modal-entering");
    const opener = modalOpenerMap.get(modalEl);
    modalOpenerMap.delete(modalEl);

    if (isReducedMotion() || modalEl.classList.contains("hidden")) {
      modalEl.classList.remove("is-modal-leaving");
      modalEl.classList.add("hidden");
    } else {
      // ออกเร็วกว่าเข้า: เล่นแอนิเมชันปิด 160ms แล้วจึงซ่อนจริง
      modalEl.classList.add("is-modal-leaving");
      const prev = modalLeaveTimers.get(modalEl);
      if (prev) clearTimeout(prev);
      modalLeaveTimers.set(
        modalEl,
        setTimeout(() => {
          modalLeaveTimers.delete(modalEl);
          modalEl.classList.remove("is-modal-leaving");
          modalEl.classList.add("hidden");
        }, 170)
      );
    }
    const anyOverlayOpen = Boolean(
      document.querySelector(
        ".modal-overlay:not(.hidden):not(.is-modal-leaving), .admin-drawer-overlay:not(.hidden):not(.is-closing)"
      )
    );
    if (!anyOverlayOpen) {
      document.body.classList.remove("is-modal-open");
    }
    if (opener && opener.isConnected && typeof opener.focus === "function") {
      opener.focus({ preventScroll: true });
    }
    if (typeof onClosed === "function") {
      onClosed();
    }
  }

  /* ==========================================================================
     7. NUMBER TICKER & GEOMETRIC CANVAS CELEBRATION (ZERO EMOJIS)
     ========================================================================== */

  const activeTickers = new WeakMap();

  function animateNumber(el, targetValue, formatter) {
    if (!el) return;
    const finalNum = Number(targetValue) || 0;
    const formatFn =
      typeof formatter === "function" ? formatter : (n) => String(Math.round(n));

    if (isReducedMotion()) {
      el.textContent = formatFn(finalNum);
      el.setAttribute("data-last-num", String(finalNum));
      return;
    }

    const prevAttr = el.getAttribute("data-last-num");
    const startNum = prevAttr !== null ? Number(prevAttr) || 0 : 0;
    el.setAttribute("data-last-num", String(finalNum));

    if (startNum === finalNum) {
      el.textContent = formatFn(finalNum);
      return;
    }

    const prevRaf = activeTickers.get(el);
    if (prevRaf) cancelAnimationFrame(prevRaf);

    const durationMs = 460;
    const startTime = performance.now();

    function step(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 4);
      const current = startNum + (finalNum - startNum) * eased;
      el.textContent = formatFn(current);
      if (t < 1) {
        activeTickers.set(el, requestAnimationFrame(step));
      } else {
        el.textContent = formatFn(finalNum);
        activeTickers.delete(el);
      }
    }

    activeTickers.set(el, requestAnimationFrame(step));
  }

  // สีพลุกระดาษอ่านจากโทเคนของธีมปัจจุบัน (ม่วงโทนเดียว + เขียวสถานะผ่าน)
  function readConfettiPalette() {
    const cs = getComputedStyle(document.documentElement);
    return ["--accent", "--accent-soft", "--accent-glow", "--accent-deep", "--sparkle", "--success"]
      .map((name) => cs.getPropertyValue(name).trim())
      .filter(Boolean);
  }

  let confettiRafId = 0;

  function launchConfettiParticles(pieceCount, durationLimitMs, originRatioY, originX, originY) {
    if (isReducedMotion()) return;
    if (confettiRafId) {
      cancelAnimationFrame(confettiRafId);
      confettiRafId = 0;
    }
    const existing = document.getElementById("celebration-fx-canvas");
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    const canvas = document.createElement("canvas");
    canvas.id = "celebration-fx-canvas";
    canvas.className = "celebration-fx-canvas";
    canvas.setAttribute("aria-hidden", "true");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    canvas.width = vw * dpr;
    canvas.height = vh * dpr;
    document.body.appendChild(canvas);

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.remove();
      return;
    }
    ctx.scale(dpr, dpr);

    const hasCustomOrigin = typeof originX === "number" && typeof originY === "number" && !Number.isNaN(originX) && !Number.isNaN(originY);
    const baseX = hasCustomOrigin ? originX : vw * 0.5;
    const baseY = hasCustomOrigin ? originY : vh * originRatioY;
    const spreadX = hasCustomOrigin ? 36 : 180;

    const palette = readConfettiPalette();
    const pieces = [];
    for (let i = 0; i < pieceCount; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
      const speed = 5.5 + Math.random() * 8.5;
      pieces.push({
        x: baseX + (Math.random() - 0.5) * spreadX,
        y: baseY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        w: 7 + Math.random() * 6,
        h: 5 + Math.random() * 5,
        isCircle: i % 4 === 0,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.24,
        color: palette[i % palette.length],
        alpha: 1
      });
    }

    const startMs = performance.now();
    function frame(now) {
      if (!canvas.isConnected) {
        confettiRafId = 0;
        return;
      }
      const elapsed = now - startMs;
      ctx.clearRect(0, 0, vw, vh);
      let alive = 0;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.25;
        p.vx *= 0.985;
        p.rot += p.vRot;
        p.alpha = Math.max(0, 1 - elapsed / durationLimitMs);
        if (p.alpha > 0.02 && p.y < vh + 24) {
          alive += 1;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          if (p.isCircle) {
            ctx.beginPath();
            ctx.arc(0, 0, p.w * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          }
          ctx.restore();
        }
      }
      if (alive > 0 && elapsed < durationLimitMs + 80) {
        confettiRafId = requestAnimationFrame(frame);
      } else {
        confettiRafId = 0;
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    }
    confettiRafId = requestAnimationFrame(frame);
  }

  function burstCelebration() {
    launchConfettiParticles(54, 1300, 0.28);
  }

  function burstQuizConfetti(originX, originY) {
    launchConfettiParticles(28, 920, 0.36, originX, originY);
  }

  /* ==========================================================================
     8. REDUCED MOTION ACCESSIBILITY TOGGLE & BOOTSTRAP
     ========================================================================== */

  function syncMotionToggleButtons() {
    const reduced = isReducedMotion();
    document.querySelectorAll(".motion-toggle-btn").forEach((btn) => {
      btn.setAttribute("aria-pressed", reduced ? "true" : "false");
      btn.setAttribute(
        "title",
        reduced ? "โหมดลดแอนิเมชัน: เปิดอยู่ (คลิกเพื่อเปิดแอนิเมชัน)" : "สลับโหมดลดแอนิเมชัน"
      );
    });
  }

  function toggleReducedMotion() {
    const nextReduced = !isReducedMotion();
    const modeVal = nextReduced ? "reduced" : "full";
    document.documentElement.setAttribute("data-motion", modeVal);
    try {
      localStorage.setItem("cdti_motion_mode", modeVal);
    } catch (e) {}
    syncMotionToggleButtons();
    window.SoundEngine?.playClick?.();
    if (window.AppUtils && typeof window.AppUtils.showToast === "function") {
      window.AppUtils.showToast(
        nextReduced ? "เปิดโหมดลดแอนิเมชันแล้ว" : "เปิดแอนิเมชันปกติแล้ว",
        "info"
      );
    }
  }

  function initMotionToggleControls() {
    syncMotionToggleButtons();
    document.addEventListener("click", (e) => {
      const btn = e.target.closest && e.target.closest(".motion-toggle-btn");
      if (!btn) return;
      toggleReducedMotion();
    });
  }

  function initMotionEngine() {
    document.documentElement.classList.add("motion-ready");
    initRippleSystem();
    initFloatingInputs();
    initScrollAnimations();
    initParallaxSystem();
    initModalFocusTrap();
    initMotionToggleControls();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMotionEngine);
  } else {
    initMotionEngine();
  }

  window.MotionEngine = {
    isReducedMotion,
    toggleReducedMotion,
    startTopLoader,
    doneTopLoader,
    setButtonLoading,
    syncAllFloatingFields,
    shakeElement,
    refreshScrollReveal,
    updateScrollProgressBar,
    cacheParallaxLayers,
    animateViewEnter,
    animateStepSlide,
    animateModalOpen,
    animateModalClose,
    animateNumber,
    burstCelebration,
    burstQuizConfetti
  };
})();
