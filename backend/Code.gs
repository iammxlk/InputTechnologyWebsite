/**
 * ============================================================================
 * Code.gs — Backend Server for Course 21901-2017 E-Learning Platform
 * รายวิชา: เทคโนโลยีการนำเข้าข้อมูลสู่ระบบคอมพิวเตอร์ (21901-2017)
 * สถาบันเทคโนโลยีจิตรลดา (Chitralada Technology Institute)
 *
 * หน้าที่หลัก:
 *   1. จัดการฐานข้อมูล Google Sheets ทั้ง 4 แท็บอัตโนมัติ:
 *      - Users
 *      - Unit_Progress
 *      - MiniGame_Records
 *      - Activity_Logs
 *   2. รับไฟล์รูปโปรไฟล์ Base64 แปลงเป็นไฟล์ภาพบันทึกลง Google Drive
 *      พร้อมตั้งค่าสิทธิ์การเข้าถึงและคืนค่า Direct URL ลง Google Sheets
 *   3. ระบบสมัครสมาชิก (Register), เข้าสู่ระบบ (Login), เปลี่ยนรหัสผ่าน (SHA-256 + Salt)
 *   4. บันทึกความคืบหน้า 16 หน่วย, คะแนนสอบ (เกณฑ์ผ่าน 8/10 = 80%) และเวลา (วินาที)
 *   5. ดึงข้อมูลจัดอันดับ Real-time Leaderboard Top 10 (เรียงตาม Score DESC, Time ASC)
 * ============================================================================
 */

const CONFIG = {
  // หากวางสคริปต์นี้แบบ Container-bound ใน Google Sheets สามารถเว้นว่าง SPREADSHEET_ID ได้
  // หากแยกไฟล์สคริปต์ ให้วาง Spreadsheet ID ลงในเครื่องหมายคำพูดด้านล่าง
  SPREADSHEET_ID: "",

  // โฟลเดอร์ Google Drive สำหรับเก็บรูปโปรไฟล์นักเรียน
  // หากเว้นว่าง ระบบจะสร้างโฟลเดอร์ชื่อ DRIVE_FOLDER_NAME ให้อัตโนมัติใน Google Drive ของคุณ
  DRIVE_FOLDER_ID: "",
  DRIVE_FOLDER_NAME: "CDTI_21901_2017_Profile_Pictures",

  TOTAL_UNITS: 16,
  QUIZ_PASS_SCORE: 8,

  // บัญชีผู้ดูแลระบบเริ่มต้น (บันทึกเป็น SHA-256 + Salt ลง ScriptProperties อัตโนมัติในครั้งแรก)
  // ผู้สอนสามารถเปลี่ยนรหัสผ่านได้ทันทีจากหน้า Admin Web UI หรือเรียก setupAdminAccount()
  DEFAULT_ADMIN_USERNAME: "admin",
  DEFAULT_ADMIN_PASSWORD: "admin",
  DEFAULT_ADMIN_DISPLAY_NAME: "ครูผู้สอน (ผู้ดูแลระบบ)",
  ADMIN_TOKEN_TTL_SEC: 8 * 60 * 60, // 8 ชั่วโมง
  ADMIN_MAX_LOGIN_ATTEMPTS: 5,
  ADMIN_LOCKOUT_SEC: 600, // ล็อกชั่วคราว 10 นาทีเมื่อใส่ผิดเกินกำหนด

  SHEETS: {
    USERS: "Users",
    UNIT_PROGRESS: "Unit_Progress",
    MINIGAME_RECORDS: "MiniGame_Records",
    ACTIVITY_LOGS: "Activity_Logs"
  }
};

/* ============================================================================
   1. HTTP ENTRY POINTS (GET / POST — CORS SAFE)
   ============================================================================ */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || "ping";

    if (action === "ping") {
      return jsonResponse_({
        ok: true,
        service: "CDTI-21901-2017-Backend",
        timestamp: new Date().toISOString()
      });
    }

    ensureAllSheetsInitializedCached_();

    if (action === "leaderboard") {
      const studentId = (e && e.parameter && e.parameter.student_id) || "";
      return jsonResponse_(handleGetLeaderboard_({ student_id: studentId }));
    }

    return jsonResponse_({ ok: false, error: "ไม่รู้จักคำสั่ง GET ที่ร้องขอ" });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let hasLock = false;

  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const payload = JSON.parse(rawBody);
    const action = String(payload.action || "").trim();

    // ใช้ ScriptLock เฉพาะคำสั่งที่มีการเขียนข้อมูลหรืออัปเดตตัวนับสิทธิ์ เพื่อรองรับการส่งพร้อมกันทั้งห้องเรียน
    const writeActions = [
      "register",
      "change_password",
      "update_profile",
      "save_step_progress",
      "submit_unit_quiz",
      "submit_minigame",
      "claim_certificate",
      "admin_login",
      "admin_change_password",
      "admin_reset_password",
      "admin_update_student",
      "admin_reset_student_progress",
      "admin_delete_student"
    ];

    if (writeActions.indexOf(action) !== -1) {
      lock.waitLock(15000);
      hasLock = true;
    }

    if (action !== "admin_verify_session") {
      ensureAllSheetsInitializedCached_(hasLock);
    }

    let result;
    switch (action) {
      case "register":
        result = handleRegister_(payload);
        break;
      case "login":
        result = handleLogin_(payload);
        break;
      case "get_session":
        result = handleGetSession_(payload);
        break;
      case "change_password":
        result = handleChangePassword_(payload);
        break;
      case "update_profile":
        result = handleUpdateProfile_(payload);
        break;
      case "save_step_progress":
        result = handleSaveStepProgress_(payload);
        break;
      case "submit_unit_quiz":
        result = handleSubmitUnitQuiz_(payload);
        break;
      case "submit_minigame":
        result = handleSubmitMiniGame_(payload);
        break;
      case "claim_certificate":
        result = handleClaimCertificate_(payload);
        break;
      case "get_leaderboard":
        result = handleGetLeaderboard_(payload);
        break;
      case "admin_login":
        result = handleAdminLogin_(payload);
        break;
      case "admin_verify_session":
        result = handleAdminVerifySession_(payload);
        break;
      case "admin_change_password":
        result = handleAdminChangePassword_(payload);
        break;
      case "admin_get_overview":
        result = handleAdminGetOverview_(payload);
        break;
      case "admin_get_student_logs":
        result = handleAdminGetStudentLogs_(payload);
        break;
      case "admin_reset_password":
        result = handleAdminResetPassword_(payload);
        break;
      case "admin_update_student":
        result = handleAdminUpdateStudent_(payload);
        break;
      case "admin_reset_student_progress":
        result = handleAdminResetStudentProgress_(payload);
        break;
      case "admin_delete_student":
        result = handleAdminDeleteStudent_(payload);
        break;
      case "admin_get_activity_logs":
        result = handleAdminGetActivityLogs_(payload);
        break;
      default:
        result = { ok: false, error: "ไม่พบ Action ที่ระบุ: " + action };
    }

    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: String(err && err.message ? err.message : err)
    });
  } finally {
    if (hasLock) {
      lock.releaseLock();
    }
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/* ============================================================================
   2. DATABASE INITIALIZATION (4 GOOGLE SHEETS TABS)
   ============================================================================ */

/**
 * สามารถกดรันฟังก์ชัน setupDatabase() ครั้งแรกในหน้า Editor ของ Apps Script
 * เพื่ออนุมัติสิทธิ์ Google Sheets + Google Drive และสร้างตารางทั้ง 4 แท็บล่วงหน้า
 */
function setupDatabase() {
  ensureAllSheetsInitialized_();
  getOrCreateAvatarFolder_();
  ensureAdminAccountInitialized_();
  return "สร้างฐานข้อมูลทั้ง 4 แท็บ โฟลเดอร์ Google Drive และบัญชีผู้ดูแลระบบสำเร็จเรียบร้อย";
}

function getSpreadsheet_() {
  if (CONFIG.SPREADSHEET_ID && CONFIG.SPREADSHEET_ID.trim() !== "") {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID.trim());
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureAllSheetsInitializedCached_(alreadyLocked) {
  const cache = CacheService.getScriptCache();
  if (cache.get("cdti_sheets_init_v1") === "1") {
    return;
  }
  let localLock = null;
  if (!alreadyLocked) {
    localLock = LockService.getScriptLock();
    localLock.waitLock(10000);
  }
  try {
    if (cache.get("cdti_sheets_init_v1") !== "1") {
      ensureAllSheetsInitialized_();
      cache.put("cdti_sheets_init_v1", "1", 21600);
    }
  } finally {
    if (localLock) localLock.releaseLock();
  }
}

function ensureAllSheetsInitialized_() {
  const ss = getSpreadsheet_();

  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.USERS, [
    "student_id",
    "password_hash",
    "salt",
    "full_name",
    "avatar_url",
    "avatar_file_id",
    "passed_units_count",
    "progress_percent",
    "total_quiz_score",
    "total_game_score",
    "grand_total_score",
    "total_time_sec",
    "cert_unlocked",
    "cert_issued_at",
    "created_at",
    "updated_at"
  ]);

  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.UNIT_PROGRESS, [
    "record_id",
    "student_id",
    "unit_no",
    "steps_completed",
    "is_content_read",
    "best_quiz_score",
    "best_quiz_time_sec",
    "is_passed",
    "attempts_count",
    "updated_at"
  ]);

  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.MINIGAME_RECORDS, [
    "record_id",
    "student_id",
    "game_id",
    "best_score",
    "best_time_sec",
    "play_count",
    "updated_at"
  ]);

  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.ACTIVITY_LOGS, [
    "log_id",
    "timestamp",
    "student_id",
    "action_type",
    "target_id",
    "score",
    "time_sec",
    "is_passed"
  ]);
}

function ensureSheetWithHeaders_(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setFontWeight("bold");
    headerRange.setBackground("#EFF6FF");
    headerRange.setFontColor("#1E3A8A");
  }
  return sheet;
}

/* ============================================================================
   3. GOOGLE DRIVE PROFILE PICTURE STORAGE
   ============================================================================ */

function getOrCreateAvatarFolder_() {
  if (CONFIG.DRIVE_FOLDER_ID && CONFIG.DRIVE_FOLDER_ID.trim() !== "") {
    return DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID.trim());
  }
  const folders = DriveApp.getFoldersByName(CONFIG.DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  const created = DriveApp.createFolder(CONFIG.DRIVE_FOLDER_NAME);
  created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return created;
}

function saveBase64AvatarToDrive_(studentId, base64DataUrl, oldFileId) {
  if (!base64DataUrl || typeof base64DataUrl !== "string") {
    return { avatarUrl: "", fileId: "" };
  }

  const matches = base64DataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (!matches) {
    throw new Error("รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WEBP เท่านั้น");
  }
  const mimeType = matches[1].toLowerCase() === "image/jpg" ? "image/jpeg" : matches[1].toLowerCase();
  const rawBase64 = matches[2];
  if (rawBase64.length > 850000) {
    throw new Error("ขนาดไฟล์รูปโปรไฟล์ใหญ่เกินกำหนด (ไม่เกิน 600 KB)");
  }

  const bytes = Utilities.base64Decode(rawBase64);
  if (bytes.length > 614400) {
    throw new Error("ขนาดไฟล์รูปโปรไฟล์ใหญ่เกินกำหนด (ไม่เกิน 600 KB)");
  }
  const ext = mimeType.indexOf("png") !== -1 ? "png" : mimeType.indexOf("webp") !== -1 ? "webp" : "jpg";
  const safeId = String(studentId).replace(/[^a-zA-Z0-9_-]/g, "");
  const fileName = "avatar_" + safeId + "_" + new Date().getTime() + "." + ext;

  const folder = getOrCreateAvatarFolder_();
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // ลบไฟล์รูปเก่าออกเพื่อประหยัดพื้นที่ Google Drive
  if (oldFileId && String(oldFileId).trim() !== "") {
    try {
      DriveApp.getFileById(String(oldFileId).trim()).setTrashed(true);
    } catch (ignoreErr) {
      // ข้ามได้หากไฟล์ถูกลบไปแล้ว
    }
  }

  const fileId = file.getId();
  const avatarUrl = "https://drive.google.com/thumbnail?id=" + fileId + "&sz=w400";
  return { avatarUrl: avatarUrl, fileId: fileId };
}

/* ============================================================================
   4. CRYPTOGRAPHY & AUTHENTICATION HANDLERS
   ============================================================================ */

function generateSalt_() {
  return Utilities.getUuid().replace(/-/g, "").slice(0, 16);
}

function hashPassword_(plainPassword, salt) {
  const raw = String(plainPassword) + "::" + String(salt);
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    raw,
    Utilities.Charset.UTF_8
  );
  return digest
    .map(function (byte) {
      const v = byte < 0 ? byte + 256 : byte;
      return ("0" + v.toString(16)).slice(-2);
    })
    .join("");
}

function findUserRowByStudentId_(usersSheet, studentId) {
  const lastRow = usersSheet.getLastRow();
  if (lastRow < 2) return null;

  const values = usersSheet.getRange(2, 1, lastRow - 1, 16).getValues();
  const target = String(studentId || "").trim().toLowerCase();

  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim().toLowerCase() === target) {
      return {
        rowIndex: i + 2,
        row: values[i]
      };
    }
  }
  return null;
}

function mapUserRowToPublicProfile_(row) {
  return {
    student_id: String(row[0] || ""),
    full_name: String(row[3] || ""),
    avatar_url: String(row[4] || ""),
    passed_units_count: Number(row[6] || 0),
    progress_percent: Number(row[7] || 0),
    total_quiz_score: Number(row[8] || 0),
    total_game_score: Number(row[9] || 0),
    grand_total_score: Number(row[10] || 0),
    total_time_sec: Number(row[11] || 0),
    cert_unlocked: row[12] === true || String(row[12]).toUpperCase() === "TRUE",
    cert_issued_at: String(row[13] || ""),
    created_at: String(row[14] || ""),
    updated_at: String(row[15] || "")
  };
}

function handleRegister_(payload) {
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

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);

  const existing = findUserRowByStudentId_(usersSheet, studentId);
  if (existing) {
    return { ok: false, error: "รหัสนักเรียน " + studentId + " มีในระบบแล้ว กรุณาเข้าสู่ระบบ" };
  }

  const salt = generateSalt_();
  const passwordHash = hashPassword_(password, salt);
  const uploaded = saveBase64AvatarToDrive_(studentId, avatarBase64, "");
  const nowIso = new Date().toISOString();

  const newRow = [
    studentId,
    passwordHash,
    salt,
    fullName,
    uploaded.avatarUrl,
    uploaded.fileId,
    0,
    0,
    0,
    0,
    0,
    0,
    false,
    "",
    nowIso,
    nowIso
  ];

  usersSheet.appendRow(newRow);
  appendActivityLog_(ss, studentId, "REGISTER", "ACCOUNT", 0, 0, true);

  return {
    ok: true,
    user: mapUserRowToPublicProfile_(newRow),
    unit_progress: {},
    minigame_records: {}
  };
}

function handleLogin_(payload) {
  const studentId = String(payload.student_id || "").trim();
  const password = String(payload.password || "");

  if (!studentId || !password) {
    return { ok: false, error: "กรุณากรอกรหัสนักเรียนและรหัสผ่านให้ครบถ้วน" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = findUserRowByStudentId_(usersSheet, studentId);

  if (!found) {
    return { ok: false, error: "ไม่พบรหัสนักเรียนนี้ในระบบ กรุณาสมัครสมาชิกก่อน" };
  }

  const storedHash = String(found.row[1] || "");
  const salt = String(found.row[2] || "");
  const checkHash = hashPassword_(password, salt);

  if (!constantTimeEqual_(checkHash, storedHash)) {
    return { ok: false, error: "รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง" };
  }

  const realId = String(found.row[0]);
  appendActivityLog_(ss, realId, "LOGIN", "SESSION", 0, 0, true);

  return {
    ok: true,
    user: mapUserRowToPublicProfile_(found.row),
    unit_progress: getUserUnitProgressMap_(ss, realId),
    minigame_records: getUserMiniGameMap_(ss, realId)
  };
}

function handleGetSession_(payload) {
  const studentId = String(payload.student_id || "").trim();
  if (!studentId) {
    return { ok: false, error: "ไม่พบรหัสนักเรียนในเซสชัน" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = findUserRowByStudentId_(usersSheet, studentId);
  if (!found) {
    return { ok: false, error: "ไม่พบบัญชีผู้ใช้นี้ในระบบ" };
  }

  const realId = String(found.row[0]);
  return {
    ok: true,
    user: mapUserRowToPublicProfile_(found.row),
    unit_progress: getUserUnitProgressMap_(ss, realId),
    minigame_records: getUserMiniGameMap_(ss, realId)
  };
}

function handleChangePassword_(payload) {
  const studentId = String(payload.student_id || "").trim();
  const currentPassword = String(payload.current_password || "");
  const newPassword = String(payload.new_password || "");

  if (!studentId || !currentPassword || !newPassword) {
    return { ok: false, error: "กรุณากรอกข้อมูลรหัสผ่านให้ครบทุกช่อง" };
  }
  if (!newPassword || newPassword.length < 8) {
    return { ok: false, error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร" };
  }
  if (!/[A-Z]/.test(newPassword)) {
    return { ok: false, error: "รหัสผ่านใหม่ต้องมีตัวอักษรพิมพ์ใหญ่ (A-Z) อย่างน้อย 1 ตัว" };
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(newPassword)) {
    return { ok: false, error: "รหัสผ่านใหม่ต้องมีอักขระพิเศษ (เช่น !@#$%^&*) อย่างน้อย 1 ตัว" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = findUserRowByStudentId_(usersSheet, studentId);

  if (!found) {
    return { ok: false, error: "ไม่พบบัญชีผู้ใช้งาน" };
  }

  const storedHash = String(found.row[1] || "");
  const storedSalt = String(found.row[2] || "");
  if (!constantTimeEqual_(hashPassword_(currentPassword, storedSalt), storedHash)) {
    return { ok: false, error: "รหัสผ่านปัจจุบันไม่ถูกต้อง" };
  }

  const newSalt = generateSalt_();
  const newHash = hashPassword_(newPassword, newSalt);
  const nowIso = new Date().toISOString();

  usersSheet.getRange(found.rowIndex, 2, 1, 2).setValues([[newHash, newSalt]]);
  usersSheet.getRange(found.rowIndex, 16).setValue(nowIso);

  appendActivityLog_(ss, String(found.row[0]), "PASS_CHANGE", "SECURITY", 0, 0, true);
  return { ok: true, message: "เปลี่ยนรหัสผ่านเรียบร้อยแล้ว" };
}

function handleUpdateProfile_(payload) {
  const studentId = String(payload.student_id || "").trim();
  const fullName = String(payload.full_name || "").trim();
  const avatarBase64 = String(payload.avatar_base64 || "");

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = findUserRowByStudentId_(usersSheet, studentId);

  if (!found) {
    return { ok: false, error: "ไม่พบบัญชีผู้ใช้งาน" };
  }

  const row = found.row.slice();
  if (fullName) {
    row[3] = fullName;
  }
  if (avatarBase64) {
    const uploaded = saveBase64AvatarToDrive_(row[0], avatarBase64, row[5]);
    row[4] = uploaded.avatarUrl;
    row[5] = uploaded.fileId;
  }
  row[15] = new Date().toISOString();

  usersSheet.getRange(found.rowIndex, 1, 1, 16).setValues([row]);
  return {
    ok: true,
    user: mapUserRowToPublicProfile_(row)
  };
}

/* ============================================================================
   5. LEARNING PROGRESS, QUIZ & TIME-ATTACK MINIGAME HANDLERS
   ============================================================================ */

function getUserUnitProgressMap_(ss, studentId) {
  const sheet = ss.getSheetByName(CONFIG.SHEETS.UNIT_PROGRESS);
  const lastRow = sheet.getLastRow();
  const map = {};
  if (lastRow < 2) return map;

  const rows = sheet.getRange(2, 1, lastRow - 1, 10).getValues();
  const target = String(studentId).trim().toLowerCase();

  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][1]).trim().toLowerCase() === target) {
      const unitNo = Number(rows[i][2]);
      map[unitNo] = {
        unit_no: unitNo,
        steps_completed: Number(rows[i][3] || 0),
        is_content_read: rows[i][4] === true || String(rows[i][4]).toUpperCase() === "TRUE",
        best_quiz_score: Number(rows[i][5] || 0),
        best_quiz_time_sec: Number(rows[i][6] || 0),
        is_passed: rows[i][7] === true || String(rows[i][7]).toUpperCase() === "TRUE",
        attempts_count: Number(rows[i][8] || 0),
        updated_at: String(rows[i][9] || "")
      };
    }
  }
  return map;
}

function getUserMiniGameMap_(ss, studentId) {
  const sheet = ss.getSheetByName(CONFIG.SHEETS.MINIGAME_RECORDS);
  const lastRow = sheet.getLastRow();
  const map = {};
  if (lastRow < 2) return map;

  const rows = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
  const target = String(studentId).trim().toLowerCase();

  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][1]).trim().toLowerCase() === target) {
      const gameId = String(rows[i][2]);
      map[gameId] = {
        game_id: gameId,
        best_score: Number(rows[i][3] || 0),
        best_time_sec: Number(rows[i][4] || 0),
        play_count: Number(rows[i][5] || 0),
        updated_at: String(rows[i][6] || "")
      };
    }
  }
  return map;
}

function loadStudentUnitProgressWithRows_(ss, studentId) {
  const sheet = ss.getSheetByName(CONFIG.SHEETS.UNIT_PROGRESS);
  const lastRow = sheet.getLastRow();
  const map = {};
  const rowIndexByUnit = {};
  if (lastRow < 2) return { sheet: sheet, map: map, rowIndexByUnit: rowIndexByUnit };

  const rows = sheet.getRange(2, 1, lastRow - 1, 10).getValues();
  const target = String(studentId).trim().toLowerCase();

  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][1]).trim().toLowerCase() === target) {
      const unitNo = Number(rows[i][2]);
      rowIndexByUnit[unitNo] = i + 2;
      map[unitNo] = {
        unit_no: unitNo,
        steps_completed: Number(rows[i][3] || 0),
        is_content_read: rows[i][4] === true || String(rows[i][4]).toUpperCase() === "TRUE",
        best_quiz_score: Number(rows[i][5] || 0),
        best_quiz_time_sec: Number(rows[i][6] || 0),
        is_passed: rows[i][7] === true || String(rows[i][7]).toUpperCase() === "TRUE",
        attempts_count: Number(rows[i][8] || 0),
        updated_at: String(rows[i][9] || "")
      };
    }
  }
  return { sheet: sheet, map: map, rowIndexByUnit: rowIndexByUnit };
}

function handleSaveStepProgress_(payload) {
  const studentId = String(payload.student_id || "").trim();
  const rawUnits = Array.isArray(payload.unit_nos) && payload.unit_nos.length
    ? payload.unit_nos
    : [payload.unit_no];
  const unitNos = rawUnits
    .map(function (n) { return Number(n || 0); })
    .filter(function (n) { return n >= 1 && n <= CONFIG.TOTAL_UNITS; });
  const stepsCompleted = Math.max(0, Number(payload.steps_completed || 0));
  const isContentRead = Boolean(payload.is_content_read);

  if (!studentId || !unitNos.length) {
    return { ok: false, error: "ข้อมูลหน่วยการเรียนไม่ถูกต้อง" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const foundUser = findUserRowByStudentId_(usersSheet, studentId);
  if (!foundUser) {
    return { ok: false, error: "ไม่พบบัญชีผู้เรียนในระบบ" };
  }
  const realId = String(foundUser.row[0]);
  const loaded = loadStudentUnitProgressWithRows_(ss, realId);
  const sheet = loaded.sheet;
  const unitMap = loaded.map;
  const rowIndexByUnit = loaded.rowIndexByUnit;
  const nowIso = new Date().toISOString();

  let newlyCompletedReadUnit = 0;

  unitNos.forEach(function (unitNo) {
    const recordId = realId + "_U" + ("0" + unitNo).slice(-2);
    const prev = unitMap[unitNo];
    const rowIndex = rowIndexByUnit[unitNo];

    if (prev && rowIndex) {
      const wasRead = Boolean(prev.is_content_read);
      const mergedSteps = Math.max(Number(prev.steps_completed || 0), stepsCompleted);
      const mergedRead = wasRead || isContentRead;
      const bestScore = Number(prev.best_quiz_score || 0);
      const isPassed = mergedRead && bestScore >= CONFIG.QUIZ_PASS_SCORE;
      if (!wasRead && mergedRead && !newlyCompletedReadUnit) {
        newlyCompletedReadUnit = unitNo;
      }

      const updatedRow = [
        recordId,
        realId,
        unitNo,
        mergedSteps,
        mergedRead,
        bestScore,
        Number(prev.best_quiz_time_sec || 0),
        isPassed,
        Number(prev.attempts_count || 0),
        nowIso
      ];
      sheet.getRange(rowIndex, 1, 1, 10).setValues([updatedRow]);
      unitMap[unitNo] = {
        unit_no: unitNo,
        steps_completed: mergedSteps,
        is_content_read: mergedRead,
        best_quiz_score: bestScore,
        best_quiz_time_sec: Number(prev.best_quiz_time_sec || 0),
        is_passed: isPassed,
        attempts_count: Number(prev.attempts_count || 0),
        updated_at: nowIso
      };
    } else {
      if (isContentRead && !newlyCompletedReadUnit) {
        newlyCompletedReadUnit = unitNo;
      }
      sheet.appendRow([
        recordId,
        realId,
        unitNo,
        stepsCompleted,
        isContentRead,
        0,
        0,
        false,
        0,
        nowIso
      ]);
      unitMap[unitNo] = {
        unit_no: unitNo,
        steps_completed: stepsCompleted,
        is_content_read: isContentRead,
        best_quiz_score: 0,
        best_quiz_time_sec: 0,
        is_passed: false,
        attempts_count: 0,
        updated_at: nowIso
      };
    }
  });

  if (newlyCompletedReadUnit > 0) {
    appendActivityLog_(
      ss,
      realId,
      "READ_COMPLETE",
      "U" + ("0" + newlyCompletedReadUnit).slice(-2),
      0,
      0,
      true
    );
  }

  const updatedUser = recalculateUserSummary_(ss, realId, unitMap, foundUser);
  return {
    ok: true,
    user: updatedUser,
    unit_progress: unitMap
  };
}

function handleSubmitUnitQuiz_(payload) {
  const studentId = String(payload.student_id || "").trim();
  const rawUnits = Array.isArray(payload.unit_nos) && payload.unit_nos.length
    ? payload.unit_nos
    : [payload.unit_no];
  const unitNos = rawUnits
    .map(function (n) { return Number(n || 0); })
    .filter(function (n) { return n >= 1 && n <= CONFIG.TOTAL_UNITS; });
  const score = Math.max(0, Math.min(10, Number(payload.score || 0)));
  const timeSec = Math.max(1, Math.round(Number(payload.time_sec || 1)));

  if (!studentId || !unitNos.length) {
    return { ok: false, error: "ข้อมูลการส่งแบบทดสอบไม่ถูกต้อง" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const foundUser = findUserRowByStudentId_(usersSheet, studentId);
  if (!foundUser) {
    return { ok: false, error: "ไม่พบบัญชีผู้เรียนในระบบ" };
  }
  const realId = String(foundUser.row[0]);
  const loaded = loadStudentUnitProgressWithRows_(ss, realId);
  const sheet = loaded.sheet;
  const unitMap = loaded.map;
  const rowIndexByUnit = loaded.rowIndexByUnit;
  const nowIso = new Date().toISOString();
  const passedThisAttempt = score >= CONFIG.QUIZ_PASS_SCORE;

  unitNos.forEach(function (unitNo, idx) {
    const unitTime = idx === 0 ? timeSec : 1;
    const recordId = realId + "_U" + ("0" + unitNo).slice(-2);
    const prev = unitMap[unitNo];
    const rowIndex = rowIndexByUnit[unitNo];

    if (prev && rowIndex) {
      const prevBestScore = Number(prev.best_quiz_score || 0);
      const prevBestTime = Number(prev.best_quiz_time_sec || 0);
      const attempts = Number(prev.attempts_count || 0) + 1;

      let newBestScore = prevBestScore;
      let newBestTime = prevBestTime;

      if (
        attempts === 1 ||
        score > prevBestScore ||
        (score === prevBestScore && (prevBestTime === 0 || unitTime < prevBestTime))
      ) {
        newBestScore = score;
        newBestTime = unitTime;
      }

      const isPassed = newBestScore >= CONFIG.QUIZ_PASS_SCORE;
      const mergedSteps = Math.max(Number(prev.steps_completed || 0), 1);
      const updatedRow = [
        recordId,
        realId,
        unitNo,
        mergedSteps,
        true,
        newBestScore,
        newBestTime,
        isPassed,
        attempts,
        nowIso
      ];
      sheet.getRange(rowIndex, 1, 1, 10).setValues([updatedRow]);
      unitMap[unitNo] = {
        unit_no: unitNo,
        steps_completed: mergedSteps,
        is_content_read: true,
        best_quiz_score: newBestScore,
        best_quiz_time_sec: newBestTime,
        is_passed: isPassed,
        attempts_count: attempts,
        updated_at: nowIso
      };
    } else {
      sheet.appendRow([
        recordId,
        realId,
        unitNo,
        1,
        true,
        score,
        unitTime,
        passedThisAttempt,
        1,
        nowIso
      ]);
      unitMap[unitNo] = {
        unit_no: unitNo,
        steps_completed: 1,
        is_content_read: true,
        best_quiz_score: score,
        best_quiz_time_sec: unitTime,
        is_passed: passedThisAttempt,
        attempts_count: 1,
        updated_at: nowIso
      };
    }
  });

  appendActivityLog_(
    ss,
    realId,
    "QUIZ_SUBMIT",
    "U" + ("0" + unitNos[0]).slice(-2),
    score,
    timeSec,
    passedThisAttempt
  );

  const updatedUser = recalculateUserSummary_(ss, realId, unitMap, foundUser);
  return {
    ok: true,
    passed_attempt: passedThisAttempt,
    user: updatedUser,
    unit_progress: unitMap
  };
}

function handleSubmitMiniGame_(payload) {
  const studentId = String(payload.student_id || "").trim();
  const gameId = String(payload.game_id || "").trim();
  const score = Math.max(0, Number(payload.score || 0));
  const timeSec = Math.max(1, Math.round(Number(payload.time_sec || 1)));

  if (!studentId || !gameId) {
    return { ok: false, error: "ข้อมูลมินิเกมไม่ครบถ้วน" };
  }

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(CONFIG.SHEETS.MINIGAME_RECORDS);
  const recordId = studentId + "_" + gameId;
  const nowIso = new Date().toISOString();

  const existing = findRecordRowById_(sheet, recordId, 7);
  if (existing) {
    const r = existing.row;
    const prevScore = Number(r[3] || 0);
    const prevTime = Number(r[4] || 0);
    const playCount = Number(r[5] || 0) + 1;

    let bestScore = prevScore;
    let bestTime = prevTime;

    if (
      playCount === 1 ||
      score > prevScore ||
      (score === prevScore && (prevTime === 0 || timeSec < prevTime))
    ) {
      bestScore = score;
      bestTime = timeSec;
    }

    sheet
      .getRange(existing.rowIndex, 1, 1, 7)
      .setValues([[recordId, studentId, gameId, bestScore, bestTime, playCount, nowIso]]);
  } else {
    sheet.appendRow([recordId, studentId, gameId, score, timeSec, 1, nowIso]);
  }

  appendActivityLog_(ss, studentId, "GAME_SUBMIT", gameId, score, timeSec, score > 0);
  const updatedUser = recalculateUserSummary_(ss, studentId);

  return {
    ok: true,
    user: updatedUser,
    minigame_records: getUserMiniGameMap_(ss, studentId)
  };
}

function handleClaimCertificate_(payload) {
  const studentId = String(payload.student_id || "").trim();
  if (!studentId) return { ok: false, error: "ไม่พบรหัสนักเรียน" };

  const ss = getSpreadsheet_();
  const updatedUser = recalculateUserSummary_(ss, studentId);
  if (!updatedUser || !updatedUser.cert_unlocked) {
    return {
      ok: false,
      error: "ต้องเรียนและสอบผ่านเกณฑ์ 80% ครบทั้ง 16 หน่วย (100%) ก่อนรับเกียรติบัตร"
    };
  }

  appendActivityLog_(ss, studentId, "CERT_CLAIM", "CERT_21901_2017", updatedUser.grand_total_score, updatedUser.total_time_sec, true);
  return { ok: true, user: updatedUser };
}

function recalculateUserSummary_(ss, studentId, preloadedUnitMap, preloadedFoundUser) {
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = preloadedFoundUser || findUserRowByStudentId_(usersSheet, studentId);
  if (!found) return null;

  const unitMap = preloadedUnitMap || getUserUnitProgressMap_(ss, found.row[0]);
  const gameMap = getUserMiniGameMap_(ss, found.row[0]);

  let passedCount = 0;
  let totalQuizScore = 0;
  let totalTimeSec = 0;

  Object.keys(unitMap).forEach(function (k) {
    const u = unitMap[k];
    if (u.is_passed) {
      passedCount += 1;
    }
    totalQuizScore += Number(u.best_quiz_score || 0);
    if (u.attempts_count > 0) {
      totalTimeSec += Number(u.best_quiz_time_sec || 0);
    }
  });

  let totalGameScore = 0;
  Object.keys(gameMap).forEach(function (k) {
    const g = gameMap[k];
    totalGameScore += Number(g.best_score || 0);
    if (g.play_count > 0) {
      totalTimeSec += Number(g.best_time_sec || 0);
    }
  });

  const progressPercent = Math.round((passedCount / CONFIG.TOTAL_UNITS) * 100);
  const grandTotalScore = totalQuizScore + totalGameScore;
  const certUnlocked = passedCount >= CONFIG.TOTAL_UNITS;
  const nowIso = new Date().toISOString();

  const row = found.row.slice();
  row[6] = passedCount;
  row[7] = progressPercent;
  row[8] = totalQuizScore;
  row[9] = totalGameScore;
  row[10] = grandTotalScore;
  row[11] = totalTimeSec;
  row[12] = certUnlocked;
  if (certUnlocked && !row[13]) {
    row[13] = nowIso;
  } else if (!certUnlocked) {
    row[13] = "";
  }
  row[15] = nowIso;

  usersSheet.getRange(found.rowIndex, 1, 1, 16).setValues([row]);
  return mapUserRowToPublicProfile_(row);
}

/* ============================================================================
   6. REAL-TIME LEADERBOARD TOP 10 (1. SCORE DESC, 2. TIME ASC)
   ============================================================================ */

function handleGetLeaderboard_(payload) {
  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const gamesSheet = ss.getSheetByName(CONFIG.SHEETS.MINIGAME_RECORDS);
  const requesterId = String((payload && payload.student_id) || "").trim().toLowerCase();
  const requestedGameId = String((payload && payload.game_id) || "G01").trim().toUpperCase();

  const userLastRow = usersSheet ? usersSheet.getLastRow() : 0;
  const userMap = {};

  if (userLastRow >= 2) {
    const userRows = usersSheet.getRange(2, 1, userLastRow - 1, 5).getValues();
    userRows.forEach(function (r) {
      const sId = String(r[0] || "").trim();
      if (!sId) return;
      userMap[sId.toLowerCase()] = {
        student_id: sId,
        full_name: String(r[3] || ""),
        avatar_url: String(r[4] || ""),
        classroom: "ปวช.1"
      };
    });
  }

  const GAME_DEFS = [
    {
      id: "G01",
      title: "Input Device Speed Match",
      thai_title: "เกมจับคู่และวิเคราะห์อุปกรณ์นำเข้าข้อมูล",
      checkpoint_label: "หมวดที่ 1 (หน่วยที่ 1-4)"
    },
    {
      id: "G02",
      title: "Barcode & QR Rapid Decoder",
      thai_title: "เกมถอดรหัสบาร์โค้ดและคิวอาร์โค้ดสปีดรัน",
      checkpoint_label: "หมวดที่ 2 (หน่วยที่ 5-8)"
    },
    {
      id: "G03",
      title: "Cyber & Biometric Shield",
      thai_title: "เกมป้องกันภัยไซเบอร์และตรวจสอบชีวมิติ",
      checkpoint_label: "หมวดที่ 3 (หน่วยที่ 9-12)"
    },
    {
      id: "G04",
      title: "Data Encoding & RLE Sprint",
      thai_title: "เกมคำนวณและเข้ารหัสบิตข้อมูล",
      checkpoint_label: "หมวดที่ 4 (หน่วยที่ 13-16)"
    }
  ];

  // รวบรวมสถิติมินิเกมจากแท็บ MiniGame_Records แยกตาม Game ID
  const gamesLastRow = gamesSheet ? gamesSheet.getLastRow() : 0;
  const recordsByGame = { G01: [], G02: [], G03: [], G04: [] };

  if (gamesLastRow >= 2) {
    const gameRows = gamesSheet.getRange(2, 1, gamesLastRow - 1, 7).getValues();
    gameRows.forEach(function (r) {
      const sId = String(r[1] || "").trim();
      const gId = String(r[2] || "").trim().toUpperCase();
      const score = Number(r[3] || 0);
      const timeSec = Number(r[4] || 0);
      const playCount = Number(r[5] || 0);
      const updatedAt = String(r[6] || "");

      if (!sId || !recordsByGame[gId]) return;
      const uInfo = userMap[sId.toLowerCase()] || {
        student_id: sId,
        full_name: "ผู้เรียน (" + sId + ")",
        avatar_url: "",
        classroom: "-"
      };

      recordsByGame[gId].push({
        student_id: uInfo.student_id,
        full_name: uInfo.full_name,
        avatar_url: uInfo.avatar_url,
        classroom: uInfo.classroom,
        game_id: gId,
        best_score: score,
        best_time_sec: timeSec,
        play_count: playCount,
        updated_at: updatedAt
      });
    });
  }

  // สร้างตารางจัดอันดับเฉพาะมินิเกมแยกรายหมวดหมู่ (ไม่เปิดเผยคะแนนสอบควิซท้ายหน่วย)
  const gamesResult = {};

  GAME_DEFS.forEach(function (def) {
    const list = recordsByGame[def.id] || [];

    // เรียงลำดับ: 1. คะแนนสูงสุด (DESC), 2. เวลาเอาชีวิตรอดนานกว่า (DESC), 3. จำนวนรอบที่เล่น (DESC)
    list.sort(function (a, b) {
      if (b.best_score !== a.best_score) {
        return b.best_score - a.best_score;
      }
      if (b.best_time_sec !== a.best_time_sec) {
        return b.best_time_sec - a.best_time_sec;
      }
      return b.play_count - a.play_count;
    });

    const ranked = list.map(function (item, idx) {
      const score = item.best_score;
      let rankBadge = "C-RANK";
      if (score >= 600) rankBadge = "S-RANK";
      else if (score >= 400) rankBadge = "A-RANK";
      else if (score >= 200) rankBadge = "B-RANK";

      return Object.assign({ rank: idx + 1, rank_badge: rankBadge }, item);
    });

    let myRankObj = null;
    if (requesterId) {
      for (let i = 0; i < ranked.length; i++) {
        if (ranked[i].student_id.toLowerCase() === requesterId) {
          myRankObj = ranked[i];
          break;
        }
      }
    }

    gamesResult[def.id] = {
      game_id: def.id,
      title: def.title,
      thai_title: def.thai_title,
      checkpoint_label: def.checkpoint_label,
      top10: ranked.slice(0, 10),
      my_rank: myRankObj,
      total_players: ranked.length
    };
  });

  const activeGame = gamesResult[requestedGameId] || gamesResult["G01"];

  return {
    ok: true,
    active_game_id: activeGame.game_id,
    games: gamesResult,
    top10: activeGame.top10,
    my_rank: activeGame.my_rank,
    total_students: activeGame.total_players,
    fetched_at: new Date().toISOString()
  };
}

/* ============================================================================
   7. UTILITY HELPERS
   ============================================================================ */

function findRecordRowById_(sheet, recordId, colCount) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const rows = sheet.getRange(2, 1, lastRow - 1, colCount).getValues();
  const target = String(recordId).trim().toLowerCase();

  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === target) {
      return {
        rowIndex: i + 2,
        row: rows[i]
      };
    }
  }
  return null;
}

function appendActivityLog_(ss, studentId, actionType, targetId, score, timeSec, isPassed) {
  const sheet = ss.getSheetByName(CONFIG.SHEETS.ACTIVITY_LOGS);
  const nowIso = new Date().toISOString();
  const logId = "LOG_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000);
  sheet.appendRow([
    logId,
    nowIso,
    studentId,
    actionType,
    targetId,
    Number(score || 0),
    Number(timeSec || 0),
    Boolean(isPassed)
  ]);
}

/* ============================================================================
   8. ADMIN CONSOLE AUTHENTICATION, ANALYTICS & STUDENT MANAGEMENT
   ============================================================================ */

/**
 * ตั้งค่าหรือรีเซ็ตบัญชีผู้ดูแลระบบใน ScriptProperties โดยตรงจาก Apps Script Editor
 * หากไม่ส่งอาร์กิวเมนต์ จะใช้ค่าเริ่มต้น (User: admin / Pass: admin)
 */
function setupAdminAccount(username, plainPassword, displayName) {
  const props = PropertiesService.getScriptProperties();
  const user = String(username || CONFIG.DEFAULT_ADMIN_USERNAME).trim();
  const pass = String(plainPassword != null && plainPassword !== "" ? plainPassword : CONFIG.DEFAULT_ADMIN_PASSWORD);
  const name = String(displayName || CONFIG.DEFAULT_ADMIN_DISPLAY_NAME).trim();

  if (!user || user.length < 3) {
    throw new Error("ชื่อผู้ใช้แอดมินต้องมีอย่างน้อย 3 ตัวอักษร");
  }
  if (!pass || pass.length < 4) {
    throw new Error("รหัสผ่านแอดมินต้องมีอย่างน้อย 4 ตัวอักษร");
  }

  const salt = generateSalt_();
  const passHash = hashPassword_(pass, salt);
  // หมุนเวียน token secret เสมอเมื่อตั้งค่าบัญชีแอดมินใหม่ เพื่อตัดเซสชันเก่าทันที
  const tokenSecret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
  const isDefault = user.toLowerCase() === CONFIG.DEFAULT_ADMIN_USERNAME && pass === CONFIG.DEFAULT_ADMIN_PASSWORD;

  props.setProperties({
    ADMIN_USERNAME: user,
    ADMIN_PASSWORD_HASH: passHash,
    ADMIN_PASSWORD_SALT: salt,
    ADMIN_DISPLAY_NAME: name,
    ADMIN_TOKEN_SECRET: tokenSecret,
    ADMIN_USING_DEFAULT_PASSWORD: isDefault ? "true" : "false"
  });

  return "ตั้งค่าบัญชีผู้ดูแลระบบ (" + user + ") เรียบร้อยแล้ว";
}

function ensureAdminAccountInitialized_() {
  const props = PropertiesService.getScriptProperties();
  const username = props.getProperty("ADMIN_USERNAME");
  const hash = props.getProperty("ADMIN_PASSWORD_HASH");
  const salt = props.getProperty("ADMIN_PASSWORD_SALT");
  const secret = props.getProperty("ADMIN_TOKEN_SECRET");

  if (!username || !hash || !salt || !secret) {
    setupAdminAccount(
      CONFIG.DEFAULT_ADMIN_USERNAME,
      CONFIG.DEFAULT_ADMIN_PASSWORD,
      CONFIG.DEFAULT_ADMIN_DISPLAY_NAME
    );
  }
  return PropertiesService.getScriptProperties();
}

function base64UrlEncodeBytes_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, "");
}

function base64UrlEncodeString_(text) {
  return Utilities.base64EncodeWebSafe(text, Utilities.Charset.UTF_8).replace(/=+$/g, "");
}

function base64UrlDecodeString_(b64url) {
  const bytes = Utilities.base64DecodeWebSafe(String(b64url || ""));
  return Utilities.newBlob(bytes).getDataAsString("UTF-8");
}

function constantTimeEqual_(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function signAdminToken_(username, displayName, secret) {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + Number(CONFIG.ADMIN_TOKEN_TTL_SEC || 28800);
  const payloadObj = {
    sub: String(username),
    name: String(displayName || CONFIG.DEFAULT_ADMIN_DISPLAY_NAME),
    role: "admin",
    iat: nowSec,
    exp: expSec
  };
  const encodedPayload = base64UrlEncodeString_(JSON.stringify(payloadObj));
  const sigBytes = Utilities.computeHmacSha256Signature(
    encodedPayload,
    String(secret),
    Utilities.Charset.UTF_8
  );
  const encodedSig = base64UrlEncodeBytes_(sigBytes);

  return {
    token: encodedPayload + "." + encodedSig,
    expiresAt: new Date(expSec * 1000).toISOString()
  };
}

function verifyAdminToken_(token) {
  const props = ensureAdminAccountInitialized_();
  const raw = String(token || "").trim();
  if (!raw || raw.indexOf(".") === -1) {
    return { ok: false, unauthorized: true, error: "กรุณาเข้าสู่ระบบผู้ดูแลระบบก่อนใช้งาน" };
  }

  const parts = raw.split(".");
  if (parts.length !== 2) {
    return { ok: false, unauthorized: true, error: "รูปแบบโทเคนผู้ดูแลระบบไม่ถูกต้อง" };
  }

  const secret = props.getProperty("ADMIN_TOKEN_SECRET") || "";
  if (!secret) {
    return { ok: false, unauthorized: true, error: "ระบบยืนยันตัวตนผู้ดูแลระบบยังไม่พร้อมใช้งาน" };
  }
  const expectedBytes = Utilities.computeHmacSha256Signature(
    parts[0],
    secret,
    Utilities.Charset.UTF_8
  );
  const expectedSig = base64UrlEncodeBytes_(expectedBytes);
  if (!constantTimeEqual_(parts[1], expectedSig)) {
    return { ok: false, unauthorized: true, error: "เซสชันผู้ดูแลระบบไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" };
  }

  try {
    const payload = JSON.parse(base64UrlDecodeString_(parts[0]));
    const nowSec = Math.floor(Date.now() / 1000);
    const activeAdmin = String(props.getProperty("ADMIN_USERNAME") || "").trim().toLowerCase();

    if (!payload || payload.role !== "admin") {
      return { ok: false, unauthorized: true, error: "ไม่มีสิทธิ์ผู้ดูแลระบบ" };
    }
    if (String(payload.sub || "").trim().toLowerCase() !== activeAdmin) {
      return { ok: false, unauthorized: true, error: "บัญชีผู้ดูแลระบบถูกเปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่" };
    }
    if (!payload.exp || nowSec >= Number(payload.exp)) {
      return { ok: false, unauthorized: true, error: "เซสชันผู้ดูแลระบบหมดอายุแล้ว กรุณาเข้าสู่ระบบใหม่" };
    }
    return {
      ok: true,
      admin: {
        username: String(payload.sub),
        display_name: String(props.getProperty("ADMIN_DISPLAY_NAME") || payload.name || CONFIG.DEFAULT_ADMIN_DISPLAY_NAME),
        using_default_password: props.getProperty("ADMIN_USING_DEFAULT_PASSWORD") === "true"
      },
      expires_at: new Date(Number(payload.exp) * 1000).toISOString()
    };
  } catch (err) {
    return { ok: false, unauthorized: true, error: "ไม่สามารถตรวจสอบเซสชันผู้ดูแลระบบได้" };
  }
}

function handleAdminLogin_(payload) {
  const props = ensureAdminAccountInitialized_();
  const username = String(payload.username || "").trim();
  const password = String(payload.password || "");
  if (!username || !password) {
    return { ok: false, error: "กรุณากรอกชื่อผู้ใช้และรหัสผ่านผู้ดูแลระบบ" };
  }

  // แยกตัวนับการล็อกตามชื่อผู้ใช้ ป้องกันนักเรียนพิมพ์ชื่อผิดแล้วล็อกบัญชีผู้สอนจริง
  const cache = CacheService.getScriptCache();
  const safeUserKey = username.toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 48);
  const rateKey = "admin_login_fail_" + safeUserKey;
  const failCount = Number(cache.get(rateKey) || 0);

  if (failCount >= Number(CONFIG.ADMIN_MAX_LOGIN_ATTEMPTS || 5)) {
    return {
      ok: false,
      error: "กรอกรหัสผ่านผู้ดูแลระบบผิดเกินกำหนด กรุณารอสักครู่ (ประมาณ 10 นาที) แล้วลองใหม่"
    };
  }

  const storedUser = String(props.getProperty("ADMIN_USERNAME") || "").trim();
  const storedHash = String(props.getProperty("ADMIN_PASSWORD_HASH") || "");
  const storedSalt = String(props.getProperty("ADMIN_PASSWORD_SALT") || "");
  const displayName = String(props.getProperty("ADMIN_DISPLAY_NAME") || CONFIG.DEFAULT_ADMIN_DISPLAY_NAME);
  const secret = String(props.getProperty("ADMIN_TOKEN_SECRET") || "");

  const userMatches = username.toLowerCase() === storedUser.toLowerCase();
  const passMatches = constantTimeEqual_(hashPassword_(password, storedSalt), storedHash);

  if (!userMatches || !passMatches) {
    cache.put(rateKey, String(failCount + 1), Number(CONFIG.ADMIN_LOCKOUT_SEC || 600));
    return { ok: false, error: "ชื่อผู้ใช้หรือรหัสผ่านผู้ดูแลระบบไม่ถูกต้อง" };
  }

  cache.remove(rateKey);
  const signed = signAdminToken_(storedUser, displayName, secret);
  const ss = getSpreadsheet_();
  appendActivityLog_(ss, "ADMIN:" + storedUser, "ADMIN_LOGIN", "CONSOLE", 0, 0, true);

  return {
    ok: true,
    admin: {
      username: storedUser,
      display_name: displayName,
      using_default_password: props.getProperty("ADMIN_USING_DEFAULT_PASSWORD") === "true"
    },
    admin_token: signed.token,
    expires_at: signed.expiresAt
  };
}

function handleAdminVerifySession_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;
  return {
    ok: true,
    admin: auth.admin,
    expires_at: auth.expires_at
  };
}

function handleAdminChangePassword_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;

  const props = ensureAdminAccountInitialized_();
  const currentPassword = String(payload.current_password || "");
  const newPassword = String(payload.new_password || "");

  if (!currentPassword || !newPassword) {
    return { ok: false, error: "กรุณากรอกรหัสผ่านปัจจุบันและรหัสผ่านใหม่ให้ครบถ้วน" };
  }
  if (newPassword.length < 4) {
    return { ok: false, error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 4 ตัวอักษร" };
  }

  const storedHash = String(props.getProperty("ADMIN_PASSWORD_HASH") || "");
  const storedSalt = String(props.getProperty("ADMIN_PASSWORD_SALT") || "");
  if (!constantTimeEqual_(hashPassword_(currentPassword, storedSalt), storedHash)) {
    return { ok: false, error: "รหัสผ่านผู้ดูแลระบบปัจจุบันไม่ถูกต้อง" };
  }

  const newSalt = generateSalt_();
  const newHash = hashPassword_(newPassword, newSalt);
  const newSecret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
  const storedUser = String(props.getProperty("ADMIN_USERNAME") || CONFIG.DEFAULT_ADMIN_USERNAME);
  const displayName = String(props.getProperty("ADMIN_DISPLAY_NAME") || CONFIG.DEFAULT_ADMIN_DISPLAY_NAME);
  const isDefault = storedUser.toLowerCase() === CONFIG.DEFAULT_ADMIN_USERNAME && newPassword === CONFIG.DEFAULT_ADMIN_PASSWORD;

  props.setProperties({
    ADMIN_PASSWORD_HASH: newHash,
    ADMIN_PASSWORD_SALT: newSalt,
    ADMIN_TOKEN_SECRET: newSecret,
    ADMIN_USING_DEFAULT_PASSWORD: isDefault ? "true" : "false"
  });

  const signed = signAdminToken_(storedUser, displayName, newSecret);
  const ss = getSpreadsheet_();
  appendActivityLog_(ss, "ADMIN:" + storedUser, "ADMIN_PASS_CHANGE", "SECURITY", 0, 0, true);

  return {
    ok: true,
    message: "เปลี่ยนรหัสผ่านผู้ดูแลระบบเรียบร้อยแล้ว",
    admin: {
      username: storedUser,
      display_name: displayName,
      using_default_password: isDefault
    },
    admin_token: signed.token,
    expires_at: signed.expiresAt
  };
}

function handleAdminGetOverview_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const progressSheet = ss.getSheetByName(CONFIG.SHEETS.UNIT_PROGRESS);
  const logsSheet = ss.getSheetByName(CONFIG.SHEETS.ACTIVITY_LOGS);

  // 1. Bulk read Users
  const studentsList = [];
  const nameByStudent = {};
  const userLastRow = usersSheet ? usersSheet.getLastRow() : 0;
  if (userLastRow >= 2) {
    const userRows = usersSheet.getRange(2, 1, userLastRow - 1, 16).getValues();
    for (let i = 0; i < userRows.length; i++) {
      const r = userRows[i];
      const sid = String(r[0] || "").trim();
      if (!sid) continue;
      const profile = mapUserRowToPublicProfile_(r);
      nameByStudent[sid.toLowerCase()] = profile.full_name;
      studentsList.push(profile);
    }
  }

  // 2. Bulk read Unit_Progress & group in memory
  const progressByStudent = {};
  const unitStatsMap = {};
  for (let u = 1; u <= CONFIG.TOTAL_UNITS; u++) {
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

  const progLastRow = progressSheet ? progressSheet.getLastRow() : 0;
  if (progLastRow >= 2) {
    const progRows = progressSheet.getRange(2, 1, progLastRow - 1, 10).getValues();
    for (let i = 0; i < progRows.length; i++) {
      const r = progRows[i];
      const sid = String(r[1] || "").trim().toLowerCase();
      const unitNo = Number(r[2] || 0);
      if (!sid || unitNo < 1 || unitNo > CONFIG.TOTAL_UNITS) continue;

      const rec = {
        unit_no: unitNo,
        steps_completed: Number(r[3] || 0),
        is_content_read: r[4] === true || String(r[4]).toUpperCase() === "TRUE",
        best_quiz_score: Number(r[5] || 0),
        best_quiz_time_sec: Number(r[6] || 0),
        is_passed: r[7] === true || String(r[7]).toUpperCase() === "TRUE",
        attempts_count: Number(r[8] || 0),
        updated_at: String(r[9] || "")
      };

      if (!progressByStudent[sid]) progressByStudent[sid] = {};
      progressByStudent[sid][unitNo] = rec;
    }
  }

  // สะสมสถิติรายหน่วยจากชุดข้อมูลที่ตัดแถวซ้ำแล้ว (เฉพาะผู้เรียนที่ยังมีบัญชีอยู่ในชีท Users)
  Object.keys(progressByStudent).forEach(function (sid) {
    if (nameByStudent[sid] === undefined) return;
    const uObj = progressByStudent[sid];
    Object.keys(uObj).forEach(function (uKey) {
      const uNo = Number(uKey);
      const rec = uObj[uKey];
      const st = unitStatsMap[uNo];
      if (!st || !rec) return;
      if (rec.is_content_read || rec.is_passed) st.read_count += 1;
      if (rec.attempts_count > 0) {
        st.attempted_count += 1;
        st.score_sum += rec.best_quiz_score;
        st.attempts_sum += rec.attempts_count;
        if (rec.best_quiz_time_sec > 0) {
          st.time_sum += rec.best_quiz_time_sec;
          st.time_count += 1;
        }
      }
      if (rec.is_passed) st.passed_count += 1;
    });
  });

  // 3. Bulk read latest 400 rows of Activity_Logs
  const lastActiveByStudent = {};
  const recentLogs = [];
  const logLastRow = logsSheet ? logsSheet.getLastRow() : 0;
  if (logLastRow >= 2) {
    const maxRead = 400;
    const startRow = Math.max(2, logLastRow - maxRead + 1);
    const numRows = logLastRow - startRow + 1;
    const logRows = logsSheet.getRange(startRow, 1, numRows, 8).getValues();
    for (let i = logRows.length - 1; i >= 0; i--) {
      const r = logRows[i];
      const ts = String(r[1] || "");
      const sid = String(r[2] || "").trim();
      const sidLower = sid.toLowerCase();
      const actType = String(r[3] || "").trim().toUpperCase();
      // ไม่นับการจัดการของแอดมินเป็นกิจกรรมเข้าเรียนของนักเรียน
      if (sid && !lastActiveByStudent[sidLower] && ts && actType.indexOf("ADMIN_") !== 0) {
        lastActiveByStudent[sidLower] = ts;
      }
      if (recentLogs.length < 100) {
        recentLogs.push({
          log_id: String(r[0] || ""),
          timestamp: ts,
          student_id: sid,
          full_name: nameByStudent[sidLower] || (sid.indexOf("ADMIN:") === 0 ? auth.admin.display_name : ""),
          action_type: actType,
          target_id: String(r[4] || ""),
          score: Number(r[5] || 0),
          time_sec: Number(r[6] || 0),
          is_passed: r[7] === true || String(r[7]).toUpperCase() === "TRUE"
        });
      }
    }
  }

  // 4. Assemble enriched student rows & summary aggregates
  const nowMs = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  let active7dCount = 0;
  let certUnlockedCount = 0;
  let sumProgress = 0;
  let sumQuizScore = 0;

  const students = studentsList.map(function (st) {
    const key = st.student_id.toLowerCase();
    const units = progressByStudent[key] || {};
    let maxUnitUpdatedAt = "";
    let maxUnitUpdatedMs = 0;
    Object.keys(units).forEach(function (uNo) {
      const ts = units[uNo] && units[uNo].updated_at;
      const ms = ts ? Date.parse(ts) : NaN;
      if (!isNaN(ms) && ms > maxUnitUpdatedMs) {
        maxUnitUpdatedMs = ms;
        maxUnitUpdatedAt = ts;
      }
    });
    const lastActive = lastActiveByStudent[key] || maxUnitUpdatedAt || st.created_at || "";

    let maxAttemptsUnit = 0;
    let maxAttemptsCount = 0;
    let failedAttemptsUnits = 0;
    Object.keys(units).forEach(function (uNo) {
      const u = units[uNo];
      if (!u.is_passed && u.attempts_count > 0) {
        failedAttemptsUnits += 1;
        if (u.attempts_count > maxAttemptsCount) {
          maxAttemptsCount = u.attempts_count;
          maxAttemptsUnit = Number(uNo);
        }
      }
    });

    const lastMs = lastActive ? Date.parse(lastActive) : NaN;
    if (!isNaN(lastMs) && nowMs - lastMs <= sevenDaysMs) {
      active7dCount += 1;
    }
    if (st.cert_unlocked) certUnlockedCount += 1;
    sumProgress += Number(st.progress_percent || 0);
    sumQuizScore += Number(st.total_quiz_score || 0);

    return Object.assign({}, st, {
      units: units,
      last_active_at: lastActive,
      failed_units_count: failedAttemptsUnits,
      stuck_unit_no: maxAttemptsUnit,
      stuck_attempts_count: maxAttemptsCount
    });
  });

  const totalStudents = students.length;
  const unitAnalytics = [];
  for (let u = 1; u <= CONFIG.TOTAL_UNITS; u++) {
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
    students: students,
    recent_logs: recentLogs,
    fetched_at: new Date().toISOString()
  };
}

function handleAdminGetStudentLogs_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;

  const studentId = String(payload.student_id || "").trim();
  const limit = Math.max(1, Math.min(200, Number(payload.limit || 50)));
  if (!studentId) return { ok: false, error: "กรุณาระบุรหัสนักเรียน" };

  const ss = getSpreadsheet_();
  const logsSheet = ss.getSheetByName(CONFIG.SHEETS.ACTIVITY_LOGS);
  const lastRow = logsSheet ? logsSheet.getLastRow() : 0;
  const logs = [];
  if (lastRow >= 2) {
    const maxScan = 2000;
    const startRow = Math.max(2, lastRow - maxScan + 1);
    const rows = logsSheet.getRange(startRow, 1, lastRow - startRow + 1, 8).getValues();
    const target = studentId.toLowerCase();
    for (let i = rows.length - 1; i >= 0 && logs.length < limit; i--) {
      if (String(rows[i][2] || "").trim().toLowerCase() === target) {
        logs.push({
          log_id: String(rows[i][0] || ""),
          timestamp: String(rows[i][1] || ""),
          student_id: String(rows[i][2] || ""),
          action_type: String(rows[i][3] || ""),
          target_id: String(rows[i][4] || ""),
          score: Number(rows[i][5] || 0),
          time_sec: Number(rows[i][6] || 0),
          is_passed: rows[i][7] === true || String(rows[i][7]).toUpperCase() === "TRUE"
        });
      }
    }
  }
  return { ok: true, logs: logs };
}

function handleAdminGetActivityLogs_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;

  const actionFilter = String(payload.action_type || "all").trim().toUpperCase();
  const query = String(payload.query || "").trim().toLowerCase();
  const limit = Math.max(10, Math.min(300, Number(payload.limit || 150)));

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const logsSheet = ss.getSheetByName(CONFIG.SHEETS.ACTIVITY_LOGS);

  const nameMap = {};
  const userLastRow = usersSheet ? usersSheet.getLastRow() : 0;
  if (userLastRow >= 2) {
    const uRows = usersSheet.getRange(2, 1, userLastRow - 1, 4).getValues();
    for (let i = 0; i < uRows.length; i++) {
      const sid = String(uRows[i][0] || "").trim().toLowerCase();
      if (sid) nameMap[sid] = String(uRows[i][3] || "");
    }
  }

  const logs = [];
  const logLastRow = logsSheet ? logsSheet.getLastRow() : 0;
  if (logLastRow >= 2) {
    const maxScan = 1000;
    const startRow = Math.max(2, logLastRow - maxScan + 1);
    const rows = logsSheet.getRange(startRow, 1, logLastRow - startRow + 1, 8).getValues();
    for (let i = rows.length - 1; i >= 0 && logs.length < limit; i--) {
      const r = rows[i];
      const sid = String(r[2] || "").trim();
      const sidLower = sid.toLowerCase();
      const act = String(r[3] || "").trim().toUpperCase();
      const fullName = nameMap[sidLower] || (sid.indexOf("ADMIN:") === 0 ? auth.admin.display_name : "");

      const targetText = String(r[4] || "");
      if (actionFilter !== "ALL" && act !== actionFilter) continue;
      if (
        query &&
        sidLower.indexOf(query) === -1 &&
        fullName.toLowerCase().indexOf(query) === -1 &&
        targetText.toLowerCase().indexOf(query) === -1
      ) {
        continue;
      }

      logs.push({
        log_id: String(r[0] || ""),
        timestamp: String(r[1] || ""),
        student_id: sid,
        full_name: fullName,
        action_type: act,
        target_id: String(r[4] || ""),
        score: Number(r[5] || 0),
        time_sec: Number(r[6] || 0),
        is_passed: r[7] === true || String(r[7]).toUpperCase() === "TRUE"
      });
    }
  }

  return { ok: true, logs: logs, fetched_at: new Date().toISOString() };
}

function handleAdminResetPassword_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;

  const studentId = String(payload.student_id || "").trim();
  const newPassword = String(payload.new_password || "");
  if (!studentId || !newPassword) {
    return { ok: false, error: "กรุณาระบุรหัสนักเรียนและรหัสผ่านใหม่" };
  }
  if (newPassword.length < 8) {
    return { ok: false, error: "รหัสผ่านใหม่ของนักเรียนต้องมีอย่างน้อย 8 ตัวอักษร" };
  }
  if (!/[A-Z]/.test(newPassword)) {
    return { ok: false, error: "รหัสผ่านใหม่ต้องมีตัวอักษรพิมพ์ใหญ่ (A-Z) อย่างน้อย 1 ตัว" };
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(newPassword)) {
    return { ok: false, error: "รหัสผ่านใหม่ต้องมีอักขระพิเศษอย่างน้อย 1 ตัว" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = findUserRowByStudentId_(usersSheet, studentId);
  if (!found) {
    return { ok: false, error: "ไม่พบบัญชีนักเรียนรหัส " + studentId };
  }

  const newSalt = generateSalt_();
  const newHash = hashPassword_(newPassword, newSalt);
  const nowIso = new Date().toISOString();

  usersSheet.getRange(found.rowIndex, 2, 1, 2).setValues([[newHash, newSalt]]);
  usersSheet.getRange(found.rowIndex, 16).setValue(nowIso);
  appendActivityLog_(ss, String(found.row[0]), "ADMIN_RESET_PASS", "BY_" + auth.admin.username, 0, 0, true);

  return {
    ok: true,
    message: "รีเซ็ตรหัสผ่านของนักเรียนรหัส " + found.row[0] + " เรียบร้อยแล้ว",
    updated_at: nowIso
  };
}

function handleAdminUpdateStudent_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;

  const studentId = String(payload.student_id || "").trim();
  const fullName = String(payload.full_name || "").trim();
  if (!studentId || !fullName) {
    return { ok: false, error: "กรุณาระบุรหัสนักเรียนและชื่อ-นามสกุลใหม่" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = findUserRowByStudentId_(usersSheet, studentId);
  if (!found) {
    return { ok: false, error: "ไม่พบบัญชีนักเรียนรหัส " + studentId };
  }

  const nowIso = new Date().toISOString();
  const row = found.row.slice();
  row[3] = fullName;
  row[15] = nowIso;
  usersSheet.getRange(found.rowIndex, 1, 1, 16).setValues([row]);
  appendActivityLog_(ss, String(found.row[0]), "ADMIN_UPDATE_USER", "BY_" + auth.admin.username, 0, 0, true);

  return {
    ok: true,
    user: mapUserRowToPublicProfile_(row),
    message: "อัปเดตชื่อ-นามสกุลผู้เรียนเรียบร้อยแล้ว"
  };
}

function handleAdminResetStudentProgress_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;

  const studentId = String(payload.student_id || "").trim();
  if (!studentId) return { ok: false, error: "กรุณาระบุรหัสนักเรียน" };

  const resetAll = payload.scope === "all";
  const targetUnits = Array.isArray(payload.unit_nos)
    ? payload.unit_nos.map(Number).filter(function (n) { return n >= 1 && n <= CONFIG.TOTAL_UNITS; })
    : payload.unit_no
    ? [Number(payload.unit_no)]
    : [];

  if (!resetAll && !targetUnits.length) {
    return { ok: false, error: "กรุณาระบุหน่วยการเรียนรู้ที่ต้องการรีเซ็ต" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = findUserRowByStudentId_(usersSheet, studentId);
  if (!found) {
    return { ok: false, error: "ไม่พบบัญชีนักเรียนรหัส " + studentId };
  }

  const realId = String(found.row[0]);
  const targetLower = realId.toLowerCase();
  const progressSheet = ss.getSheetByName(CONFIG.SHEETS.UNIT_PROGRESS);
  const lastRow = progressSheet ? progressSheet.getLastRow() : 0;

  if (lastRow >= 2) {
    const rows = progressSheet.getRange(2, 1, lastRow - 1, 3).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][1] || "").trim().toLowerCase() !== targetLower) continue;
      const uNo = Number(rows[i][2] || 0);
      if (resetAll || targetUnits.indexOf(uNo) !== -1) {
        progressSheet.deleteRow(i + 2);
      }
    }
  }

  if (resetAll) {
    const gamesSheet = ss.getSheetByName(CONFIG.SHEETS.MINIGAME_RECORDS);
    const gLastRow = gamesSheet ? gamesSheet.getLastRow() : 0;
    if (gLastRow >= 2) {
      const gRows = gamesSheet.getRange(2, 1, gLastRow - 1, 2).getValues();
      for (let i = gRows.length - 1; i >= 0; i--) {
        if (String(gRows[i][1] || "").trim().toLowerCase() === targetLower) {
          gamesSheet.deleteRow(i + 2);
        }
      }
    }
  }

  const updatedUser = recalculateUserSummary_(ss, realId);
  const unitMap = getUserUnitProgressMap_(ss, realId);
  const targetLabel = resetAll ? "ALL_UNITS" : "UNITS_" + targetUnits.join("_");
  appendActivityLog_(ss, realId, "ADMIN_RESET_PROGRESS", targetLabel, 0, 0, true);

  return {
    ok: true,
    user: updatedUser,
    unit_progress: unitMap,
    message: resetAll ? "รีเซ็ตความคืบหน้าทั้งหมดของนักเรียนเรียบร้อยแล้ว" : "รีเซ็ตคะแนนรายหน่วยเรียบร้อยแล้ว"
  };
}

function handleAdminDeleteStudent_(payload) {
  const auth = verifyAdminToken_(payload.admin_token);
  if (!auth.ok) return auth;

  const studentId = String(payload.student_id || "").trim();
  const confirmId = String(payload.confirm_student_id || "").trim();
  if (!studentId || studentId.toLowerCase() !== confirmId.toLowerCase()) {
    return { ok: false, error: "รหัสนักเรียนยืนยันไม่ตรงกัน กรุณาระบุให้ถูกต้องก่อนลบ" };
  }

  const ss = getSpreadsheet_();
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  const found = findUserRowByStudentId_(usersSheet, studentId);
  if (!found) {
    return { ok: false, error: "ไม่พบบัญชีนักเรียนรหัส " + studentId };
  }

  const realId = String(found.row[0]);
  const avatarFileId = String(found.row[5] || "");
  const targetLower = realId.toLowerCase();

  // ลบแถวใน Users
  usersSheet.deleteRow(found.rowIndex);

  // ลบความคืบหน้าใน Unit_Progress และ MiniGame_Records
  [CONFIG.SHEETS.UNIT_PROGRESS, CONFIG.SHEETS.MINIGAME_RECORDS].forEach(function (sheetName) {
    const sh = ss.getSheetByName(sheetName);
    const lr = sh ? sh.getLastRow() : 0;
    if (lr >= 2) {
      const vals = sh.getRange(2, 1, lr - 1, 2).getValues();
      for (let i = vals.length - 1; i >= 0; i--) {
        if (String(vals[i][1] || "").trim().toLowerCase() === targetLower) {
          sh.deleteRow(i + 2);
        }
      }
    }
  });

  if (avatarFileId) {
    try {
      DriveApp.getFileById(avatarFileId).setTrashed(true);
    } catch (e) {}
  }

  appendActivityLog_(ss, realId, "ADMIN_DELETE_USER", "BY_" + auth.admin.username, 0, 0, true);
  return {
    ok: true,
    student_id: realId,
    message: "ลบบัญชีนักเรียนรหัส " + realId + " ออกจากระบบเรียบร้อยแล้ว"
  };
}
