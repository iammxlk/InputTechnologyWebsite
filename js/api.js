/**
 * ============================================================================
 * js/api.js — Backend Transport Layer (Google Apps Script + Local Sandbox Mirror)
 * รองรับ:
 *   1. ย่อขนาดและครอปรูปโปรไฟล์เป็นจัตุรัส 256x256 px แปลงเป็น Base64
 *   2. ส่งข้อมูลไปยัง Code.gs แบบ CORS-Safe (Content-Type: text/plain;charset=utf-8)
 *   3. โหมดจำลองฐานข้อมูล 4 แท็บอัตโนมัติในเบราว์เซอร์เมื่อยังไม่ได้ตั้งค่า GAS_WEB_APP_URL
 * ============================================================================
 */

(function () {
  const CFG = window.APP_CONFIG;

  function isCloudConfigured() {
    const url = String(CFG.GAS_WEB_APP_URL || "").trim();
    return url.startsWith("https://script.google.com/macros/s/");
  }

  /**
   * ย่อและครอปรูปภาพกึ่งกลางให้เป็นสี่เหลี่ยมจัตุรัส แปลงเป็น Data URL (Base64)
   */
  function compressImageToBase64(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith("image/")) {
        reject(new Error("กรุณาเลือกไฟล์รูปภาพ (.JPG, .PNG หรือ .WEBP) เท่านั้น"));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error("ไฟล์รูปภาพไม่สมบูรณ์"));
        img.onload = () => {
          const targetSize = CFG.AVATAR_SIZE_PX || 256;
          const canvas = document.createElement("canvas");
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext("2d");

          // Center-crop square
          const minSide = Math.min(img.width, img.height);
          const sx = Math.floor((img.width - minSide) / 2);
          const sy = Math.floor((img.height - minSide) / 2);

          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, targetSize, targetSize);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

          const base64Url = canvas.toDataURL(
            "image/jpeg",
            CFG.AVATAR_JPEG_QUALITY || 0.84
          );
          resolve(base64Url);
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ==========================================================================
     LOCAL SANDBOX MIRROR (จำลอง Google Sheets 4 แท็บเมื่อยังไม่ได้ผูก URL จริง)
     ========================================================================== */

  async function sha256HexBrowser(text) {
    if (window.crypto && window.crypto.subtle) {
      const msgBuffer = new TextEncoder().encode(text);
      const hashBuffer = await window.crypto.subtle.digest("SHA-256", msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    // Fallback hash สำหรับสภาพแวดล้อมที่ไม่ใช่ HTTPS
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function loadLocalDb() {
    const now = new Date().toISOString();
    try {
      const raw = localStorage.getItem(CFG.STORAGE_KEYS.LOCAL_DB_MIRROR);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users)) {
          return parsed;
        }
      }
    } catch (e) {
      // ignore corrupted storage
    }

    // สร้างฐานข้อมูลเริ่มต้นพร้อมข้อมูลตัวอย่างเพื่อนร่วมชั้นเพื่อทดสอบในโหมด sandbox
    const seeded = {
      users: [
        {
          student_id: "6720101001",
          password_hash: "addf43303d1baaebaa4c046b078561ba8e687a5f4a8db3ea81093b6071fe632a",
          salt: "seed1",
          full_name: "นางสาวพิมพ์ชนก วัฒนากูล",
          avatar_url: window.AppUtils.buildInitialsAvatarDataUrl("พิมพ์ชนก วัฒนากูล"),
          passed_units_count: 10,
          progress_percent: 63,
          total_quiz_score: 92,
          total_game_score: 28,
          grand_total_score: 120,
          total_time_sec: 485,
          cert_unlocked: false,
          cert_issued_at: "",
          created_at: now,
          updated_at: now
        },
        {
          student_id: "6720101002",
          password_hash: "6cb1215605eba93b9e528e09219f2098480e68d2d78a45136a942c3fd9af9c42",
          salt: "seed2",
          full_name: "นายธนภัทร ศรีสุวรรณ",
          avatar_url: window.AppUtils.buildInitialsAvatarDataUrl("ธนภัทร ศรีสุวรรณ"),
          passed_units_count: 10,
          progress_percent: 63,
          total_quiz_score: 90,
          total_game_score: 30,
          grand_total_score: 120,
          total_time_sec: 512,
          cert_unlocked: false,
          cert_issued_at: "",
          created_at: now,
          updated_at: now
        },
        {
          student_id: "6720101003",
          password_hash: "c68cd4383638886f66044327b367f8734356b0c7c14a0659a3a180d5e028a132",
          salt: "seed3",
          full_name: "นายกิตติพงศ์ อินทร์จันทร์",
          avatar_url: window.AppUtils.buildInitialsAvatarDataUrl("กิตติพงศ์ อินทร์จันทร์"),
          passed_units_count: 7,
          progress_percent: 44,
          total_quiz_score: 64,
          total_game_score: 18,
          grand_total_score: 82,
          total_time_sec: 390,
          cert_unlocked: false,
          cert_issued_at: "",
          created_at: now,
          updated_at: now
        },
        {
          student_id: "6720101004",
          password_hash: "1a1b5e650cfe0c74f6188834820cbfe63ca16f748582b03292e298d4a95cee18",
          salt: "seed4",
          full_name: "นางสาวณัฐณิชา โพธิ์ทอง",
          avatar_url: window.AppUtils.buildInitialsAvatarDataUrl("ณัฐณิชา โพธิ์ทอง"),
          passed_units_count: 6,
          progress_percent: 38,
          total_quiz_score: 54,
          total_game_score: 16,
          grand_total_score: 70,
          total_time_sec: 342,
          cert_unlocked: false,
          cert_issued_at: "",
          created_at: now,
          updated_at: now
        },
        {
          student_id: "6720101005",
          password_hash: "1e8669c7cd73d3a533faf55abe2c2856a09a84cbce9b66dc9642168f48ad9343",
          salt: "seed5",
          full_name: "นายภูวดล วงศ์สวัสดิ์",
          avatar_url: window.AppUtils.buildInitialsAvatarDataUrl("ภูวดล วงศ์สวัสดิ์"),
          passed_units_count: 3,
          progress_percent: 19,
          total_quiz_score: 30,
          total_game_score: 0,
          grand_total_score: 30,
          total_time_sec: 228,
          cert_unlocked: false,
          cert_issued_at: "",
          created_at: now,
          updated_at: now
        },
        {
          student_id: "6720101006",
          password_hash: "1e8669c7cd73d3a533faf55abe2c2856a09a84cbce9b66dc9642168f48ad9343",
          salt: "seed6",
          full_name: "นางสาวชลธิชา แก้วมณี",
          avatar_url: window.AppUtils.buildInitialsAvatarDataUrl("ชลธิชา แก้วมณี"),
          passed_units_count: 0,
          progress_percent: 0,
          total_quiz_score: 0,
          total_game_score: 0,
          grand_total_score: 0,
          total_time_sec: 0,
          cert_unlocked: false,
          cert_issued_at: "",
          created_at: now,
          updated_at: now
        }
      ],
      unit_progress: {
        "6720101001": {
          1: { unit_no: 1, steps_completed: 6, is_content_read: true, best_quiz_score: 10, best_quiz_time_sec: 42, is_passed: true, attempts_count: 1, updated_at: now },
          2: { unit_no: 2, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 45, is_passed: true, attempts_count: 1, updated_at: now },
          3: { unit_no: 3, steps_completed: 6, is_content_read: true, best_quiz_score: 10, best_quiz_time_sec: 48, is_passed: true, attempts_count: 1, updated_at: now },
          4: { unit_no: 4, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 50, is_passed: true, attempts_count: 1, updated_at: now },
          5: { unit_no: 5, steps_completed: 7, is_content_read: true, best_quiz_score: 10, best_quiz_time_sec: 44, is_passed: true, attempts_count: 1, updated_at: now },
          6: { unit_no: 6, steps_completed: 7, is_content_read: true, best_quiz_score: 10, best_quiz_time_sec: 1, is_passed: true, attempts_count: 1, updated_at: now },
          7: { unit_no: 7, steps_completed: 7, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 52, is_passed: true, attempts_count: 2, updated_at: now },
          8: { unit_no: 8, steps_completed: 7, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 1, is_passed: true, attempts_count: 2, updated_at: now },
          11: { unit_no: 11, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 54, is_passed: true, attempts_count: 1, updated_at: now },
          12: { unit_no: 12, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 55, is_passed: true, attempts_count: 1, updated_at: now },
          13: { unit_no: 13, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 51, is_passed: true, attempts_count: 1, updated_at: now }
        },
        "6720101002": {
          1: { unit_no: 1, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 55, is_passed: true, attempts_count: 1, updated_at: now },
          2: { unit_no: 2, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 61, is_passed: true, attempts_count: 1, updated_at: now },
          3: { unit_no: 3, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 64, is_passed: true, attempts_count: 2, updated_at: now },
          4: { unit_no: 4, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 58, is_passed: true, attempts_count: 1, updated_at: now },
          5: { unit_no: 5, steps_completed: 7, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 72, is_passed: true, attempts_count: 2, updated_at: now },
          6: { unit_no: 6, steps_completed: 7, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 1, is_passed: true, attempts_count: 2, updated_at: now },
          7: { unit_no: 7, steps_completed: 7, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 68, is_passed: true, attempts_count: 1, updated_at: now },
          8: { unit_no: 8, steps_completed: 7, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 1, is_passed: true, attempts_count: 1, updated_at: now },
          11: { unit_no: 11, steps_completed: 4, is_content_read: false, best_quiz_score: 0, best_quiz_time_sec: 0, is_passed: false, attempts_count: 0, updated_at: now }
        },
        "6720101003": {
          1: { unit_no: 1, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 62, is_passed: true, attempts_count: 1, updated_at: now },
          2: { unit_no: 2, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 74, is_passed: true, attempts_count: 2, updated_at: now },
          3: { unit_no: 3, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 69, is_passed: true, attempts_count: 1, updated_at: now },
          4: { unit_no: 4, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 80, is_passed: true, attempts_count: 2, updated_at: now },
          5: { unit_no: 5, steps_completed: 7, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 77, is_passed: true, attempts_count: 2, updated_at: now },
          6: { unit_no: 6, steps_completed: 7, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 1, is_passed: true, attempts_count: 2, updated_at: now },
          7: { unit_no: 7, steps_completed: 7, is_content_read: true, best_quiz_score: 6, best_quiz_time_sec: 95, is_passed: false, attempts_count: 4, updated_at: now },
          8: { unit_no: 8, steps_completed: 7, is_content_read: true, best_quiz_score: 6, best_quiz_time_sec: 1, is_passed: false, attempts_count: 4, updated_at: now }
        },
        "6720101004": {
          1: { unit_no: 1, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 65, is_passed: true, attempts_count: 1, updated_at: now },
          2: { unit_no: 2, steps_completed: 6, is_content_read: true, best_quiz_score: 9, best_quiz_time_sec: 59, is_passed: true, attempts_count: 1, updated_at: now },
          3: { unit_no: 3, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 71, is_passed: true, attempts_count: 2, updated_at: now },
          4: { unit_no: 4, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 76, is_passed: true, attempts_count: 1, updated_at: now },
          5: { unit_no: 5, steps_completed: 5, is_content_read: false, best_quiz_score: 0, best_quiz_time_sec: 0, is_passed: false, attempts_count: 0, updated_at: now },
          6: { unit_no: 6, steps_completed: 5, is_content_read: false, best_quiz_score: 0, best_quiz_time_sec: 0, is_passed: false, attempts_count: 0, updated_at: now }
        },
        "6720101005": {
          1: { unit_no: 1, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 82, is_passed: true, attempts_count: 2, updated_at: now },
          2: { unit_no: 2, steps_completed: 6, is_content_read: true, best_quiz_score: 8, best_quiz_time_sec: 79, is_passed: true, attempts_count: 2, updated_at: now },
          3: { unit_no: 3, steps_completed: 6, is_content_read: true, best_quiz_score: 5, best_quiz_time_sec: 67, is_passed: false, attempts_count: 3, updated_at: now }
        }
      },
      activity_logs: [
        { log_id: "LOG_SEED_1", timestamp: new Date(Date.now() - 1000 * 60 * 180).toISOString(), student_id: "6720101005", action_type: "QUIZ_SUBMIT", target_id: "U03", score: 5, time_sec: 67, is_passed: false },
        { log_id: "LOG_SEED_2", timestamp: new Date(Date.now() - 1000 * 60 * 135).toISOString(), student_id: "6720101004", action_type: "QUIZ_SUBMIT", target_id: "U04", score: 8, time_sec: 76, is_passed: true },
        { log_id: "LOG_SEED_3", timestamp: new Date(Date.now() - 1000 * 60 * 95).toISOString(), student_id: "6720101003", action_type: "QUIZ_SUBMIT", target_id: "U07", score: 6, time_sec: 95, is_passed: false },
        { log_id: "LOG_SEED_4", timestamp: new Date(Date.now() - 1000 * 60 * 52).toISOString(), student_id: "6720101002", action_type: "READ_COMPLETE", target_id: "U08", score: 0, time_sec: 0, is_passed: true },
        { log_id: "LOG_SEED_5", timestamp: new Date(Date.now() - 1000 * 60 * 24).toISOString(), student_id: "6720101001", action_type: "QUIZ_SUBMIT", target_id: "U13", score: 9, time_sec: 51, is_passed: true },
        { log_id: "LOG_SEED_6", timestamp: new Date(Date.now() - 1000 * 60 * 9).toISOString(), student_id: "6720101006", action_type: "REGISTER", target_id: "ACCOUNT", score: 0, time_sec: 0, is_passed: true }
      ]
    };
    seeded.users.forEach((u) => recalculateLocalUser(seeded, u.student_id));
    saveLocalDb(seeded);
    return seeded;
  }

  function saveLocalDb(db) {
    try {
      localStorage.setItem(CFG.STORAGE_KEYS.LOCAL_DB_MIRROR, JSON.stringify(db));
    } catch (e) {
      // พื้นที่เก็บข้อมูลเต็มหรือถูกปิด: ทำงานต่อด้วยข้อมูลในหน่วยความจำ
    }
  }

  function sanitizeUser(u) {
    if (!u) return null;
    return {
      student_id: String(u.student_id || ""),
      full_name: u.full_name || "นักเรียน",
      avatar_url: u.avatar_url || (u.full_name ? window.AppUtils.buildInitialsAvatarDataUrl(u.full_name) : ""),
      passed_units_count: Number(u.passed_units_count || 0),
      progress_percent: Number(u.progress_percent || 0),
      total_quiz_score: Number(u.total_quiz_score || 0),
      total_game_score: Number(u.total_game_score || 0),
      grand_total_score: Number(u.grand_total_score || 0),
      total_time_sec: Number(u.total_time_sec || 0),
      cert_unlocked: Boolean(u.cert_unlocked),
      cert_issued_at: u.cert_issued_at || "",
      created_at: u.created_at || "",
      updated_at: u.updated_at || ""
    };
  }

  function recalculateLocalUser(db, studentId) {
    const key = String(studentId || "").trim().toLowerCase();
    if (!key) return null;
    let user = db.users.find((x) => x && x.student_id && x.student_id.toLowerCase() === key);
    if (!user) {
      const current = window.AuthManager?.getCurrentUser();
      if (current && current.student_id && current.student_id.toLowerCase() === key) {
        user = {
          student_id: current.student_id,
          full_name: current.full_name || "นักเรียน " + current.student_id,
          avatar_url: current.avatar_url || "",
          password_hash: "",
          salt: "",
          passed_units_count: Number(current.passed_units_count || 0),
          progress_percent: Number(current.progress_percent || 0),
          total_quiz_score: Number(current.total_quiz_score || 0),
          total_game_score: Number(current.total_game_score || 0),
          grand_total_score: Number(current.grand_total_score || 0),
          total_time_sec: Number(current.total_time_sec || 0),
          cert_unlocked: Boolean(current.cert_unlocked),
          cert_issued_at: current.cert_issued_at || "",
          created_at: current.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        db.users.push(user);
      } else {
        user = {
          student_id: String(studentId).trim(),
          full_name: "นักเรียน " + String(studentId).trim(),
          avatar_url: "",
          password_hash: "",
          salt: "",
          passed_units_count: 0,
          progress_percent: 0,
          total_quiz_score: 0,
          total_game_score: 0,
          grand_total_score: 0,
          total_time_sec: 0,
          cert_unlocked: false,
          cert_issued_at: "",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        db.users.push(user);
      }
    }

    if (!db.unit_progress[user.student_id]) db.unit_progress[user.student_id] = {};

    const uMap = db.unit_progress[user.student_id] || {};

    let passedCount = 0;
    let totalQuiz = 0;
    let totalTime = 0;

    Object.keys(uMap).forEach((uNo) => {
      const item = uMap[uNo];
      if (item && item.is_passed) passedCount += 1;
      totalQuiz += Number((item && item.best_quiz_score) || 0);
      if (item && item.attempts_count > 0) {
        totalTime += Number(item.best_quiz_time_sec || 0);
      }
    });

    user.passed_units_count = passedCount;
    user.progress_percent = Math.round((passedCount / CFG.TOTAL_UNITS) * 100);
    user.total_quiz_score = totalQuiz;
    user.total_game_score = 0;
    user.grand_total_score = totalQuiz;
    user.total_time_sec = totalTime;
    user.cert_unlocked = passedCount >= CFG.TOTAL_UNITS;
    if (user.cert_unlocked && !user.cert_issued_at) {
      user.cert_issued_at = new Date().toISOString();
    } else if (!user.cert_unlocked) {
      user.cert_issued_at = "";
    }
    user.updated_at = new Date().toISOString();
    return user;
  }

  async function ensureLocalAdmin(db) {
    if (!db.admin_account || !db.admin_account.username || !db.admin_account.password_hash) {
      const salt = "local_admin_salt";
      const hash = await sha256HexBrowser(`admin::${salt}`);
      db.admin_account = {
        username: "admin",
        display_name: "ครูผู้สอน (ผู้ดูแลระบบ)",
        salt,
        password_hash: hash,
        token_nonce: "nonce1",
        using_default_password: true
      };
      saveLocalDb(db);
    }
    return db.admin_account;
  }

  async function signLocalAdminToken(adminAccount) {
    const exp = Date.now() + 8 * 60 * 60 * 1000;
    const raw = `${adminAccount.username}|${adminAccount.token_nonce}|${exp}`;
    const sig = await sha256HexBrowser(raw);
    return {
      token: `local.${exp}.${sig}`,
      expiresAt: new Date(exp).toISOString()
    };
  }

  async function verifyLocalAdminToken(db, token) {
    const adminAccount = await ensureLocalAdmin(db);
    const parts = String(token || "").split(".");
    if (parts.length !== 3 || parts[0] !== "local") {
      return { ok: false, unauthorized: true, error: "กรุณาเข้าสู่ระบบผู้ดูแลระบบก่อนใช้งาน" };
    }
    const exp = Number(parts[1] || 0);
    if (!exp || Date.now() >= exp) {
      return { ok: false, unauthorized: true, error: "เซสชันผู้ดูแลระบบหมดอายุแล้ว กรุณาเข้าสู่ระบบใหม่" };
    }
    const expected = await sha256HexBrowser(`${adminAccount.username}|${adminAccount.token_nonce}|${exp}`);
    if (parts[2] !== expected) {
      return { ok: false, unauthorized: true, error: "เซสชันผู้ดูแลระบบไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" };
    }
    return {
      ok: true,
      admin: {
        username: adminAccount.username,
        display_name: adminAccount.display_name,
        using_default_password: Boolean(adminAccount.using_default_password)
      },
      expires_at: new Date(exp).toISOString()
    };
  }

  function pushLocalLog(db, studentId, actionType, targetId, score, timeSec, isPassed) {
    if (!Array.isArray(db.activity_logs)) db.activity_logs = [];
    db.activity_logs.push({
      log_id: `LOG_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      student_id: String(studentId || ""),
      action_type: String(actionType || ""),
      target_id: String(targetId || ""),
      score: Number(score || 0),
      time_sec: Number(timeSec || 0),
      is_passed: Boolean(isPassed)
    });
  }

  async function executeLocalRequest(payload) {
    const db = loadLocalDb();
    const action = payload.action;
    const now = new Date().toISOString();

    if (action === "register") {
      const studentId = String(payload.student_id || "").trim();
      const password = String(payload.password || "");
      const fullName = String(payload.full_name || "").trim();
      const avatarBase64 = String(payload.avatar_base64 || "");

      if (!studentId || !/^\d+$/.test(studentId)) {
        return { ok: false, error: "รหัสนักเรียน (Username) ต้องเป็นตัวเลขเท่านั้น" };
      }
      if (studentId.length < 3) {
        return { ok: false, error: "รหัสนักเรียนต้องมีอย่างน้อย 3 ตัวเลข" };
      }
      if (!password || password.length < 8) {
        return { ok: false, error: "รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร" };
      }
      if (!/[A-Z]/.test(password)) {
        return { ok: false, error: "รหัสผ่านต้องมีตัวอักษรพิมพ์ใหญ่ (A-Z) อย่างน้อย 1 ตัว" };
      }
      if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(password)) {
        return { ok: false, error: "รหัสผ่านต้องมีอักขระพิเศษ (เช่น !@#$%^&*) อย่างน้อย 1 ตัว" };
      }
      if (!fullName) {
        return { ok: false, error: "กรุณากรอกชื่อ-นามสกุลจริง" };
      }
      if (!avatarBase64) {
        return { ok: false, error: "กรุณาอัปโหลดรูปโปรไฟล์ก่อนสมัครสมาชิก" };
      }

      const dup = db.users.find(
        (u) => u.student_id.toLowerCase() === studentId.toLowerCase()
      );
      if (dup && dup.password_hash) {
        return { ok: false, error: `รหัสนักเรียน ${studentId} มีในระบบแล้ว กรุณาเข้าสู่ระบบ` };
      }

      const salt = (dup && dup.salt) || Math.random().toString(36).slice(2, 12);
      const passwordHash = await sha256HexBrowser(`${password}::${salt}`);

      let targetUser = dup;
      if (targetUser) {
        targetUser.password_hash = passwordHash;
        targetUser.salt = salt;
        targetUser.full_name = fullName;
        targetUser.avatar_url = avatarBase64;
        targetUser.updated_at = now;
      } else {
        targetUser = {
          student_id: studentId,
          password_hash: passwordHash,
          salt: salt,
          full_name: fullName,
          avatar_url: avatarBase64,
          passed_units_count: 0,
          progress_percent: 0,
          total_quiz_score: 0,
          total_game_score: 0,
          grand_total_score: 0,
          total_time_sec: 0,
          cert_unlocked: false,
          cert_issued_at: "",
          created_at: now,
          updated_at: now
        };
        db.users.push(targetUser);
        if (!db.unit_progress[studentId]) db.unit_progress[studentId] = {};
      }

      db.activity_logs.push({
        timestamp: now,
        student_id: studentId,
        action_type: "REGISTER",
        target_id: "ACCOUNT",
        score: 0,
        time_sec: 0,
        is_passed: true
      });
      saveLocalDb(db);

      return {
        ok: true,
        user: sanitizeUser(targetUser),
        unit_progress: db.unit_progress[studentId] || {}
      };
    }

    if (action === "login") {
      const studentId = String(payload.student_id || "").trim();
      const password = String(payload.password || "");
      const found = db.users.find(
        (u) => u.student_id.toLowerCase() === studentId.toLowerCase()
      );

      if (!found) {
        return { ok: false, error: "ไม่พบรหัสนักเรียนนี้ในระบบ กรุณาสมัครสมาชิกก่อน" };
      }

      if (!found.password_hash) {
        if (password === "1234" || password === studentId) {
          const newSalt = found.salt || Math.random().toString(36).slice(2, 12);
          found.salt = newSalt;
          found.password_hash = await sha256HexBrowser(`${password}::${newSalt}`);
          found.updated_at = now;
          saveLocalDb(db);
        } else {
          return { ok: false, error: "รหัสผ่านไม่ถูกต้อง (บัญชีจำลองเริ่มต้นใช้รหัสผ่าน 1234)" };
        }
      } else {
        const checkHash = await sha256HexBrowser(`${password}::${found.salt}`);
        if (checkHash !== found.password_hash) {
          return { ok: false, error: "รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง" };
        }
      }

      const updated = recalculateLocalUser(db, found.student_id);
      pushLocalLog(db, found.student_id, "LOGIN", "SESSION", 0, 0, true);
      saveLocalDb(db);

      return {
        ok: true,
        user: sanitizeUser(updated || found),
        unit_progress: db.unit_progress[found.student_id] || {}
      };
    }

    if (action === "get_session") {
      const studentId = String(payload.student_id || "").trim();
      const found = db.users.find(
        (u) => u.student_id.toLowerCase() === studentId.toLowerCase()
      );
      if (!found) {
        return { ok: false, error: "ไม่พบบัญชีผู้ใช้งานในระบบ" };
      }
      return {
        ok: true,
        user: sanitizeUser(found),
        unit_progress: db.unit_progress[found.student_id] || {}
      };
    }

    if (action === "change_password") {
      const studentId = String(payload.student_id || "").trim();
      const currentPwd = String(payload.current_password || "");
      const newPwd = String(payload.new_password || "");

      if (!newPwd || newPwd.length < 8) {
        return { ok: false, error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร" };
      }
      if (!/[A-Z]/.test(newPwd)) {
        return { ok: false, error: "รหัสผ่านใหม่ต้องมีตัวอักษรพิมพ์ใหญ่ (A-Z) อย่างน้อย 1 ตัว" };
      }
      if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(newPwd)) {
        return { ok: false, error: "รหัสผ่านใหม่ต้องมีอักขระพิเศษ (เช่น !@#$%^&*) อย่างน้อย 1 ตัว" };
      }

      const found = db.users.find(
        (u) => u.student_id.toLowerCase() === studentId.toLowerCase()
      );
      if (!found) return { ok: false, error: "ไม่พบบัญชีผู้ใช้งาน" };

      const currentHash = await sha256HexBrowser(`${currentPwd}::${found.salt}`);
      if (currentHash !== found.password_hash) {
        return { ok: false, error: "รหัสผ่านปัจจุบันไม่ถูกต้อง" };
      }

      const newSalt = Math.random().toString(36).slice(2, 12);
      found.salt = newSalt;
      found.password_hash = await sha256HexBrowser(`${newPwd}::${newSalt}`);
      found.updated_at = now;
      pushLocalLog(db, found.student_id, "PASS_CHANGE", "SECURITY", 0, 0, true);
      saveLocalDb(db);

      return { ok: true, message: "เปลี่ยนรหัสผ่านสำเร็จเรียบร้อยแล้ว" };
    }

    if (action === "update_profile") {
      const studentId = String(payload.student_id || "").trim();
      const found = db.users.find(
        (u) => u.student_id.toLowerCase() === studentId.toLowerCase()
      );
      if (!found) return { ok: false, error: "ไม่พบบัญชีผู้ใช้งาน" };

      if (payload.full_name && String(payload.full_name).trim()) {
        found.full_name = String(payload.full_name).trim();
      }
      if (payload.avatar_base64) {
        found.avatar_url = payload.avatar_base64;
      }
      found.updated_at = now;
      saveLocalDb(db);

      return { ok: true, user: sanitizeUser(found) };
    }

    if (action === "save_step_progress") {
      const studentId = String(payload.student_id || "").trim();
      const rawUnits = Array.isArray(payload.unit_nos) && payload.unit_nos.length ? payload.unit_nos : [payload.unit_no];
      const unitNos = rawUnits.map(Number).filter((n) => n >= 1 && n <= CFG.TOTAL_UNITS);
      if (!db.unit_progress[studentId]) db.unit_progress[studentId] = {};
      let newlyReadUnit = 0;

      unitNos.forEach((unitNo) => {
        const prev = db.unit_progress[studentId][unitNo] || {
          unit_no: unitNo,
          steps_completed: 0,
          is_content_read: false,
          best_quiz_score: 0,
          best_quiz_time_sec: 0,
          is_passed: false,
          attempts_count: 0
        };
        const wasRead = Boolean(prev.is_content_read);
        prev.steps_completed = Math.max(prev.steps_completed, Number(payload.steps_completed || 0));
        prev.is_content_read = Boolean(wasRead || payload.is_content_read);
        prev.is_passed = prev.is_content_read && prev.best_quiz_score >= CFG.PASS_SCORE_PER_UNIT;
        prev.updated_at = now;
        if (!wasRead && prev.is_content_read && !newlyReadUnit) newlyReadUnit = unitNo;
        db.unit_progress[studentId][unitNo] = prev;
      });

      if (newlyReadUnit > 0) {
        pushLocalLog(db, studentId, "READ_COMPLETE", `U${String(newlyReadUnit).padStart(2, "0")}`, 0, 0, true);
      }

      const updated = recalculateLocalUser(db, studentId);
      saveLocalDb(db);

      return {
        ok: true,
        user: sanitizeUser(updated),
        unit_progress: db.unit_progress[studentId]
      };
    }

    if (action === "submit_unit_quiz") {
      const studentId = String(payload.student_id || "").trim();
      const rawUnits = Array.isArray(payload.unit_nos) && payload.unit_nos.length ? payload.unit_nos : [payload.unit_no];
      const unitNos = rawUnits.map(Number).filter((n) => n >= 1 && n <= CFG.TOTAL_UNITS);
      const score = Math.max(0, Math.min(10, Number(payload.score || 0)));
      const timeSec = Math.max(1, Math.round(Number(payload.time_sec || 1)));

      if (!db.unit_progress[studentId]) db.unit_progress[studentId] = {};
      unitNos.forEach((unitNo, idx) => {
        const unitTime = idx === 0 ? timeSec : 1;
        const prev = db.unit_progress[studentId][unitNo] || {
          unit_no: unitNo,
          steps_completed: 1,
          is_content_read: true,
          best_quiz_score: 0,
          best_quiz_time_sec: 0,
          is_passed: false,
          attempts_count: 0
        };

        prev.is_content_read = true;
        prev.attempts_count += 1;

        if (
          prev.attempts_count === 1 ||
          score > prev.best_quiz_score ||
          (score === prev.best_quiz_score && (prev.best_quiz_time_sec === 0 || unitTime < prev.best_quiz_time_sec))
        ) {
          prev.best_quiz_score = score;
          prev.best_quiz_time_sec = unitTime;
        }
        prev.is_passed = prev.best_quiz_score >= CFG.PASS_SCORE_PER_UNIT;
        prev.updated_at = now;
        db.unit_progress[studentId][unitNo] = prev;
      });

      if (unitNos.length) {
        pushLocalLog(
          db,
          studentId,
          "QUIZ_SUBMIT",
          `U${String(unitNos[0]).padStart(2, "0")}`,
          score,
          timeSec,
          score >= CFG.PASS_SCORE_PER_UNIT
        );
      }

      const updated = recalculateLocalUser(db, studentId);
      saveLocalDb(db);

      return {
        ok: true,
        passed_attempt: score >= CFG.PASS_SCORE_PER_UNIT,
        user: sanitizeUser(updated) || { student_id: studentId },
        unit_progress: db.unit_progress[studentId]
      };
    }

    if (action === "claim_certificate") {
      const studentId = String(payload.student_id || "").trim();
      const updated = recalculateLocalUser(db, studentId);
      if (!updated || !updated.cert_unlocked) {
        return {
          ok: false,
          error: "ต้องเรียนและสอบผ่านเกณฑ์ 80% ครบทั้ง 16 หน่วย (100%) ก่อนรับเกียรติบัตร"
        };
      }
      pushLocalLog(db, studentId, "CERT_CLAIM", "CERT_21901_2017", updated.grand_total_score, updated.total_time_sec, true);
      saveLocalDb(db);
      return { ok: true, user: sanitizeUser(updated) || { student_id: studentId } };
    }

    /* ---------- LOCAL SANDBOX ADMIN HANDLERS ---------- */
    if (action === "admin_login") {
      const adminAccount = await ensureLocalAdmin(db);
      const username = String(payload.username || "").trim();
      const password = String(payload.password || "");
      if (!username || !password) {
        return { ok: false, error: "กรุณากรอกชื่อผู้ใช้และรหัสผ่านผู้ดูแลระบบ" };
      }
      const checkHash = await sha256HexBrowser(`${password}::${adminAccount.salt}`);
      if (username.toLowerCase() !== adminAccount.username.toLowerCase() || checkHash !== adminAccount.password_hash) {
        return { ok: false, error: "ชื่อผู้ใช้หรือรหัสผ่านผู้ดูแลระบบไม่ถูกต้อง" };
      }
      const signed = await signLocalAdminToken(adminAccount);
      pushLocalLog(db, `ADMIN:${adminAccount.username}`, "ADMIN_LOGIN", "CONSOLE", 0, 0, true);
      saveLocalDb(db);
      return {
        ok: true,
        admin: {
          username: adminAccount.username,
          display_name: adminAccount.display_name,
          using_default_password: Boolean(adminAccount.using_default_password)
        },
        admin_token: signed.token,
        expires_at: signed.expiresAt
      };
    }

    if (action === "admin_verify_session") {
      return verifyLocalAdminToken(db, payload.admin_token);
    }

    if (action === "admin_change_password") {
      const auth = await verifyLocalAdminToken(db, payload.admin_token);
      if (!auth.ok) return auth;
      const adminAccount = await ensureLocalAdmin(db);
      const currentPassword = String(payload.current_password || "");
      const newPassword = String(payload.new_password || "");
      if (!currentPassword || !newPassword) {
        return { ok: false, error: "กรุณากรอกรหัสผ่านปัจจุบันและรหัสผ่านใหม่ให้ครบถ้วน" };
      }
      if (newPassword.length < 4) {
        return { ok: false, error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 4 ตัวอักษร" };
      }
      const checkHash = await sha256HexBrowser(`${currentPassword}::${adminAccount.salt}`);
      if (checkHash !== adminAccount.password_hash) {
        return { ok: false, error: "รหัสผ่านผู้ดูแลระบบปัจจุบันไม่ถูกต้อง" };
      }
      const newSalt = `adm_${Date.now()}`;
      adminAccount.salt = newSalt;
      adminAccount.password_hash = await sha256HexBrowser(`${newPassword}::${newSalt}`);
      adminAccount.token_nonce = `nonce_${Date.now()}`;
      adminAccount.using_default_password = adminAccount.username.toLowerCase() === "admin" && newPassword === "admin";
      const signed = await signLocalAdminToken(adminAccount);
      pushLocalLog(db, `ADMIN:${adminAccount.username}`, "ADMIN_PASS_CHANGE", "SECURITY", 0, 0, true);
      saveLocalDb(db);
      return {
        ok: true,
        message: "เปลี่ยนรหัสผ่านผู้ดูแลระบบเรียบร้อยแล้ว",
        admin: {
          username: adminAccount.username,
          display_name: adminAccount.display_name,
          using_default_password: Boolean(adminAccount.using_default_password)
        },
        admin_token: signed.token,
        expires_at: signed.expiresAt
      };
    }

    if (action === "admin_get_overview") {
      const auth = await verifyLocalAdminToken(db, payload.admin_token);
      if (!auth.ok) return auth;

      const unitStatsMap = {};
      for (let u = 1; u <= CFG.TOTAL_UNITS; u++) {
        unitStatsMap[u] = {
          unit_no: u,
          read_count: 0,
          attempted_count: 0,
          passed_count: 0,
          score_sum: 0,
          attempts_sum: 0,
          time_sum: 0,
          time_count: 0
        };
      }

      const nameMap = {};
      db.users.forEach((u) => {
        if (u && u.student_id) nameMap[u.student_id.toLowerCase()] = u.full_name || "นักเรียน";
      });

      const lastActiveMap = {};
      const logs = Array.isArray(db.activity_logs) ? db.activity_logs.slice().reverse() : [];
      logs.forEach((lg) => {
        const key = String(lg.student_id || "").toLowerCase();
        const act = String(lg.action_type || "").toUpperCase();
        if (key && !lastActiveMap[key] && lg.timestamp && !act.startsWith("ADMIN_")) {
          lastActiveMap[key] = lg.timestamp;
        }
      });

      const nowMs = Date.now();
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      let active7dCount = 0;
      let certUnlockedCount = 0;
      let sumProgress = 0;
      let sumQuizScore = 0;

      const students = db.users
        .filter((u) => u && u.student_id)
        .map((u) => {
          const clean = sanitizeUser(u);
          const units = db.unit_progress[u.student_id] || {};
          let failedUnitsCount = 0;
          let stuckUnitNo = 0;
          let stuckAttempts = 0;

          Object.keys(units).forEach((uKey) => {
            const uNo = Number(uKey);
            const rec = units[uKey];
            if (!rec || uNo < 1 || uNo > CFG.TOTAL_UNITS) return;
            const st = unitStatsMap[uNo];
            if (rec.is_content_read || rec.is_passed) st.read_count += 1;
            if (Number(rec.attempts_count || 0) > 0) {
              st.attempted_count += 1;
              st.score_sum += Number(rec.best_quiz_score || 0);
              st.attempts_sum += Number(rec.attempts_count || 0);
              if (Number(rec.best_quiz_time_sec || 0) > 0) {
                st.time_sum += Number(rec.best_quiz_time_sec || 0);
                st.time_count += 1;
              }
            }
            if (rec.is_passed) {
              st.passed_count += 1;
            } else if (Number(rec.attempts_count || 0) > 0) {
              failedUnitsCount += 1;
              if (Number(rec.attempts_count || 0) > stuckAttempts) {
                stuckAttempts = Number(rec.attempts_count || 0);
                stuckUnitNo = uNo;
              }
            }
          });

          let maxUnitUpdatedAt = "";
          let maxUnitUpdatedMs = 0;
          Object.keys(units).forEach((uKey) => {
            const ts = units[uKey] && units[uKey].updated_at;
            const ms = ts ? Date.parse(ts) : NaN;
            if (!Number.isNaN(ms) && ms > maxUnitUpdatedMs) {
              maxUnitUpdatedMs = ms;
              maxUnitUpdatedAt = ts;
            }
          });
          const lastActive = lastActiveMap[clean.student_id.toLowerCase()] || maxUnitUpdatedAt || clean.created_at || "";
          const lastMs = lastActive ? Date.parse(lastActive) : NaN;
          if (!Number.isNaN(lastMs) && nowMs - lastMs <= sevenDaysMs) active7dCount += 1;
          if (clean.cert_unlocked) certUnlockedCount += 1;
          sumProgress += clean.progress_percent;
          sumQuizScore += clean.total_quiz_score;

          return Object.assign({}, clean, {
            units,
            last_active_at: lastActive,
            failed_units_count: failedUnitsCount,
            stuck_unit_no: stuckUnitNo,
            stuck_attempts_count: stuckAttempts
          });
        });

      const totalStudents = students.length;
      const unitAnalytics = [];
      for (let u = 1; u <= CFG.TOTAL_UNITS; u++) {
        const s = unitStatsMap[u];
        unitAnalytics.push({
          unit_no: u,
          read_count: s.read_count,
          attempted_count: s.attempted_count,
          passed_count: s.passed_count,
          pass_rate: totalStudents > 0 ? Math.round((s.passed_count / totalStudents) * 1000) / 10 : 0,
          avg_score: s.attempted_count > 0 ? Math.round((s.score_sum / s.attempted_count) * 10) / 10 : null,
          avg_attempts: s.attempted_count > 0 ? Math.round((s.attempts_sum / s.attempted_count) * 10) / 10 : 0,
          avg_time_sec: s.time_count > 0 ? Math.round(s.time_sum / s.time_count) : 0
        });
      }

      const recentLogs = logs.slice(0, 100).map((lg) => ({
        log_id: lg.log_id || "",
        timestamp: lg.timestamp || "",
        student_id: lg.student_id || "",
        full_name:
          nameMap[String(lg.student_id || "").toLowerCase()] ||
          (String(lg.student_id || "").startsWith("ADMIN:") ? auth.admin.display_name : ""),
        action_type: lg.action_type || "",
        target_id: lg.target_id || "",
        score: Number(lg.score || 0),
        time_sec: Number(lg.time_sec || 0),
        is_passed: Boolean(lg.is_passed)
      }));

      return {
        ok: true,
        admin: auth.admin,
        summary: {
          total_students: totalStudents,
          active_7d_count: active7dCount,
          cert_unlocked_count: certUnlockedCount,
          avg_progress_percent: totalStudents > 0 ? Math.round((sumProgress / totalStudents) * 10) / 10 : 0,
          avg_quiz_score: totalStudents > 0 ? Math.round((sumQuizScore / totalStudents) * 10) / 10 : 0
        },
        unit_analytics: unitAnalytics,
        students,
        recent_logs: recentLogs,
        fetched_at: new Date().toISOString()
      };
    }

    if (action === "admin_get_student_logs") {
      const auth = await verifyLocalAdminToken(db, payload.admin_token);
      if (!auth.ok) return auth;
      const target = String(payload.student_id || "").trim().toLowerCase();
      const limit = Math.max(1, Math.min(200, Number(payload.limit || 50)));
      const logs = (Array.isArray(db.activity_logs) ? db.activity_logs.slice().reverse() : [])
        .filter((lg) => String(lg.student_id || "").trim().toLowerCase() === target)
        .slice(0, limit);
      return { ok: true, logs };
    }

    if (action === "admin_get_activity_logs") {
      const auth = await verifyLocalAdminToken(db, payload.admin_token);
      if (!auth.ok) return auth;
      const actionFilter = String(payload.action_type || "all").trim().toUpperCase();
      const query = String(payload.query || "").trim().toLowerCase();
      const limit = Math.max(10, Math.min(300, Number(payload.limit || 150)));
      const nameMap = {};
      db.users.forEach((u) => {
        if (u && u.student_id) nameMap[u.student_id.toLowerCase()] = u.full_name || "นักเรียน";
      });
      const logs = (Array.isArray(db.activity_logs) ? db.activity_logs.slice().reverse() : [])
        .map((lg) => ({
          log_id: lg.log_id || "",
          timestamp: lg.timestamp || "",
          student_id: lg.student_id || "",
          full_name:
            nameMap[String(lg.student_id || "").toLowerCase()] ||
            (String(lg.student_id || "").startsWith("ADMIN:") ? auth.admin.display_name : ""),
          action_type: String(lg.action_type || "").toUpperCase(),
          target_id: lg.target_id || "",
          score: Number(lg.score || 0),
          time_sec: Number(lg.time_sec || 0),
          is_passed: Boolean(lg.is_passed)
        }))
        .filter((lg) => {
          if (actionFilter !== "ALL" && lg.action_type !== actionFilter) return false;
          if (query) {
            const hay = `${lg.student_id} ${lg.full_name} ${lg.target_id}`.toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        })
        .slice(0, limit);
      return { ok: true, logs, fetched_at: new Date().toISOString() };
    }

    if (action === "admin_reset_password") {
      const auth = await verifyLocalAdminToken(db, payload.admin_token);
      if (!auth.ok) return auth;
      const studentId = String(payload.student_id || "").trim();
      const newPassword = String(payload.new_password || "");
      if (!studentId || !newPassword) {
        return { ok: false, error: "กรุณาระบุรหัสนักเรียนและรหัสผ่านใหม่" };
      }
      if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(newPassword)) {
        return { ok: false, error: "รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัว มีตัวพิมพ์ใหญ่ และอักขระพิเศษอย่างน้อย 1 ตัว" };
      }
      const found = db.users.find((u) => u && u.student_id.toLowerCase() === studentId.toLowerCase());
      if (!found) return { ok: false, error: `ไม่พบบัญชีนักเรียนรหัส ${studentId}` };
      const newSalt = `reset_${Date.now()}`;
      found.salt = newSalt;
      found.password_hash = await sha256HexBrowser(`${newPassword}::${newSalt}`);
      found.updated_at = now;
      pushLocalLog(db, found.student_id, "ADMIN_RESET_PASS", `BY_${auth.admin.username}`, 0, 0, true);
      saveLocalDb(db);
      return { ok: true, message: `รีเซ็ตรหัสผ่านของนักเรียนรหัส ${found.student_id} เรียบร้อยแล้ว`, updated_at: now };
    }

    if (action === "admin_update_student") {
      const auth = await verifyLocalAdminToken(db, payload.admin_token);
      if (!auth.ok) return auth;
      const studentId = String(payload.student_id || "").trim();
      const fullName = String(payload.full_name || "").trim();
      if (!studentId || !fullName) {
        return { ok: false, error: "กรุณาระบุรหัสนักเรียนและชื่อ-นามสกุลใหม่" };
      }
      const found = db.users.find((u) => u && u.student_id.toLowerCase() === studentId.toLowerCase());
      if (!found) return { ok: false, error: `ไม่พบบัญชีนักเรียนรหัส ${studentId}` };
      found.full_name = fullName;
      found.updated_at = now;
      pushLocalLog(db, found.student_id, "ADMIN_UPDATE_USER", `BY_${auth.admin.username}`, 0, 0, true);
      saveLocalDb(db);
      return { ok: true, user: sanitizeUser(found), message: "อัปเดตชื่อ-นามสกุลผู้เรียนเรียบร้อยแล้ว" };
    }

    if (action === "admin_reset_student_progress") {
      const auth = await verifyLocalAdminToken(db, payload.admin_token);
      if (!auth.ok) return auth;
      const studentId = String(payload.student_id || "").trim();
      const resetAll = payload.scope === "all";
      const targetUnits = Array.isArray(payload.unit_nos)
        ? payload.unit_nos.map(Number)
        : payload.unit_no
        ? [Number(payload.unit_no)]
        : [];
      const found = db.users.find((u) => u && u.student_id.toLowerCase() === studentId.toLowerCase());
      if (!found) return { ok: false, error: `ไม่พบบัญชีนักเรียนรหัส ${studentId}` };

      if (!db.unit_progress[found.student_id]) db.unit_progress[found.student_id] = {};
      if (resetAll) {
        db.unit_progress[found.student_id] = {};
      } else {
        targetUnits.forEach((n) => {
          delete db.unit_progress[found.student_id][n];
        });
      }
      const updated = recalculateLocalUser(db, found.student_id);
      pushLocalLog(
        db,
        found.student_id,
        "ADMIN_RESET_PROGRESS",
        resetAll ? "ALL_UNITS" : `UNITS_${targetUnits.join("_")}`,
        0,
        0,
        true
      );
      saveLocalDb(db);
      return {
        ok: true,
        user: sanitizeUser(updated),
        unit_progress: db.unit_progress[found.student_id],
        message: resetAll ? "รีเซ็ตความคืบหน้าทั้งหมดของนักเรียนเรียบร้อยแล้ว" : "รีเซ็ตคะแนนรายหน่วยเรียบร้อยแล้ว"
      };
    }

    if (action === "admin_delete_student") {
      const auth = await verifyLocalAdminToken(db, payload.admin_token);
      if (!auth.ok) return auth;
      const studentId = String(payload.student_id || "").trim();
      const confirmId = String(payload.confirm_student_id || "").trim();
      if (!studentId || studentId.toLowerCase() !== confirmId.toLowerCase()) {
        return { ok: false, error: "รหัสนักเรียนยืนยันไม่ตรงกัน กรุณาระบุให้ถูกต้องก่อนลบ" };
      }
      const idx = db.users.findIndex((u) => u && u.student_id.toLowerCase() === studentId.toLowerCase());
      if (idx < 0) return { ok: false, error: `ไม่พบบัญชีนักเรียนรหัส ${studentId}` };
      const realId = db.users[idx].student_id;
      db.users.splice(idx, 1);
      delete db.unit_progress[realId];
      pushLocalLog(db, realId, "ADMIN_DELETE_USER", `BY_${auth.admin.username}`, 0, 0, true);
      saveLocalDb(db);
      return { ok: true, student_id: realId, message: `ลบบัญชีนักเรียนรหัส ${realId} ออกจากระบบเรียบร้อยแล้ว` };
    }

    return { ok: false, error: `ไม่รองรับคำสั่ง ${action}` };
  }

  /* ==========================================================================
     UNIFIED REQUEST DISPATCHER
     ========================================================================== */

  // Apps Script ตอบช้าได้เมื่อมีผู้ใช้พร้อมกันทั้งห้อง (รอคิวล็อกและอัปโหลดรูปขึ้น Drive)
  const CLOUD_TIMEOUT_MS = 20000;
  const OFFLINE_ERROR = "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง";
  const ADMIN_SANDBOX_KEY = "cdti_admin_sandbox_mode";

  function isAdminSandboxMode() {
    if (!isCloudConfigured()) return true;
    try {
      return sessionStorage.getItem(ADMIN_SANDBOX_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  function setAdminSandboxMode(enabled) {
    try {
      if (enabled) sessionStorage.setItem(ADMIN_SANDBOX_KEY, "1");
      else sessionStorage.removeItem(ADMIN_SANDBOX_KEY);
    } catch (e) {}
  }

  async function postAction(action, data = {}) {
    const payload = Object.assign({ action: action }, data);
    const isAdminAction = String(action || "").startsWith("admin_");

    // โหมดจำลอง (ไม่ได้ตั้งค่า Google Apps Script หรือผู้สอนกดเข้าโหมดทดลองในเครื่อง): ทำงานกับฐานข้อมูลในเครื่องทั้งหมด
    if (!isCloudConfigured() || (isAdminAction && isAdminSandboxMode())) {
      return executeLocalRequest(payload);
    }

    // เมื่อเชื่อมต่อคลาวด์แล้ว เซิร์ฟเวอร์เป็นผู้ตัดสินเพียงผู้เดียว
    // ห้ามใช้ฐานข้อมูลในเครื่องตรวจรหัสผ่านหรือรับคะแนนแทน เพราะจะเข้าบัญชีคนอื่นได้และคะแนนจะหายภายหลัง
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS);
    try {
      const response = await fetch(CFG.GAS_WEB_APP_URL.trim(), {
        method: "POST",
        headers: {
          "Content-Type": "text/plain;charset=utf-8"
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const resData = await response.json();

      // ตรวจจับกรณี backend Code.gs บน Google Apps Script ยังเป็นเวอร์ชันเดิมที่ยังไม่มี action ของ Admin
      if (
        isAdminAction &&
        resData &&
        !resData.ok &&
        typeof resData.error === "string" &&
        resData.error.indexOf("ไม่พบ Action") !== -1
      ) {
        resData.backend_outdated = true;
      }

      return resData;
    } catch (err) {
      console.warn(`[Cloud API] ${action} failed: ${err.message}`);
      // ตรวจเซสชันตอนเปิดหน้า: โยนข้อผิดพลาดให้ผู้เรียกใช้ข้อมูลแคชต่อ ไม่ถือว่าเซสชันหมดอายุ
      if (action === "get_session") throw err;
      // ห้ามเขียนทับเซสชันจริงด้วยฐานข้อมูลจำลองในเครื่องตอนเครือข่ายหลุด (คืนสถานะ offline ให้บันทึกใหม่รอบถัดไป)
      return { ok: false, offline: true, error: OFFLINE_ERROR };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  window.BackendAPI = {
    isCloudConfigured,
    isAdminSandboxMode,
    setAdminSandboxMode,
    compressImageToBase64,
    register: (data) => postAction("register", data),
    login: (data) => postAction("login", data),
    getSession: (studentId) => postAction("get_session", { student_id: studentId }),
    changePassword: (data) => postAction("change_password", data),
    updateProfile: (data) => postAction("update_profile", data),
    saveStepProgress: (data) => postAction("save_step_progress", data),
    submitUnitQuiz: (data) => postAction("submit_unit_quiz", data),
    claimCertificate: (studentId) => postAction("claim_certificate", { student_id: studentId }),
    adminLogin: (data) => postAction("admin_login", data),
    adminVerifySession: (adminToken) => postAction("admin_verify_session", { admin_token: adminToken }),
    adminChangePassword: (data) => postAction("admin_change_password", data),
    adminGetOverview: (adminToken) => postAction("admin_get_overview", { admin_token: adminToken }),
    adminGetStudentLogs: (data) => postAction("admin_get_student_logs", data),
    adminGetActivityLogs: (data) => postAction("admin_get_activity_logs", data),
    adminResetPassword: (data) => postAction("admin_reset_password", data),
    adminUpdateStudent: (data) => postAction("admin_update_student", data),
    adminResetStudentProgress: (data) => postAction("admin_reset_student_progress", data),
    adminDeleteStudent: (data) => postAction("admin_delete_student", data)
  };
})();
