/**
 * ============================================================================
 * js/config.js — Application Constants & Official 16-Unit Syllabus Metadata
 * อ้างอิงจากแผนการจัดการเรียนรู้ทั้ง 16 หน่วย (โฟลเดอร์ edu-plan)
 * รายวิชา: 21901-2017 เทคโนโลยีการนำเข้าข้อมูลสู่ระบบคอมพิวเตอร์
 * สถานศึกษา: โรงเรียนจิตรลดาวิชาชีพ สถาบันเทคโนโลยีจิตรลดา
 * ============================================================================
 */

window.APP_CONFIG = {
  COURSE_CODE: "21901-2017",
  COURSE_NAME_TH: "เทคโนโลยีการนำเข้าข้อมูลสู่ระบบคอมพิวเตอร์",
  COURSE_CREDITS_TH: "2 หน่วยกิต (3 ชั่วโมง/สัปดาห์)",
  LEVEL_PROGRAM_TH: "ระดับ ปวช.1 สาขาวิชาเทคโนโลยีสารสนเทศ",
  SCHOOL_NAME_TH: "โรงเรียนจิตรลดาวิชาชีพ สถาบันเทคโนโลยีจิตรลดา",
  INSTITUTE_NAME_TH: "สถาบันเทคโนโลยีจิตรลดา",
  INSTITUTE_NAME_EN: "Chitralada Technology Institute",
  INSTRUCTOR_NAME_TH: "นายอนุพงศ์ พลายรักษา",
  ACADEMIC_YEAR_TH: "2569",

  // วาง URL ที่ได้จากการ Deploy Google Apps Script (Web App -> Anyone) ลงในช่องด้านล่าง
  // หากเว้นว่าง ระบบจะจำลองฐานข้อมูล 4 แท็บในเบราว์เซอร์ให้อัตโนมัติเพื่อทดสอบทุกฟีเจอร์ได้ทันที
  GAS_WEB_APP_URL: "https://script.google.com/macros/s/AKfycbxTWYDzJ_lKa2n4RIt9yFDZep4qzXs6WxESuinSPIpylmobNDjwAxO8Zgfo3dUEJWHn/exec",

  TOTAL_UNITS: 16,
  MAX_UNLOCKED_UNIT: 10, // หน่วยหลักที่เปิดต่อเนื่อง (1–10)
  UNLOCKED_UNITS: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], // เปิดให้เรียนหน่วยที่ 1–4, 5&6, 7&8 และ 9&10 (ล็อก 11–16)
  UNIT_UNLOCK_SCHEDULE: {
    // ปลดล็อกอัตโนมัติทุกวันจันทร์ เวลา 08:00 น. (+07:00) โดย GitHub Actions (.github/workflows/weekly-unlock.yml)
    11: "2026-12-28T08:00:00+07:00",
    12: "2027-01-04T08:00:00+07:00",
    13: "2027-01-11T08:00:00+07:00"
  },
  QUESTIONS_PER_UNIT: 10,
  PASS_SCORE_PER_UNIT: 8, // เกณฑ์ผ่าน 80% (8 จาก 10 ข้อ)
  PASS_PERCENTAGE: 80,

  AVATAR_SIZE_PX: 256,
  AVATAR_JPEG_QUALITY: 0.84,

  STORAGE_KEYS: {
    SESSION_USER: "cdti_21901_session_v3",
    LOCAL_DB_MIRROR: "cdti_21901_local_db_v3"
  },

  MODULES_SYLLABUS: [
    {
      id: 1,
      title: "หมวดที่ 1: พื้นฐานข้อมูลดิบ สารสนเทศ และอุปกรณ์นำเข้าข้อมูล",
      unitRange: "หน่วยที่ 1 – 4",
      description:
        "ความแตกต่างระหว่างข้อมูลดิบกับสารสนเทศ วงจร IPO การนำเข้าข้อมูลแบบ Manual กับ Automatic และการทำงานของแป้นพิมพ์ เมาส์ สแกนเนอร์ กล้องดิจิทัล และไมโครโฟน"
    },
    {
      id: 2,
      title: "หมวดที่ 2: เทคโนโลยีบาร์โค้ด 1 มิติ และรหัสภาพ 2 มิติ (QR Code)",
      unitRange: "หน่วยที่ 5 – 8",
      description:
        "หัวอ่านบาร์โค้ด CCD และ Image-based เครื่องอ่านไร้สายและฝังตัว โครงสร้าง QR Code การกู้คืนข้อมูล ตระกูล QR ของ Denso Wave และการใช้งาน Static / Dynamic QR"
    },
    {
      id: 3,
      title: "หมวดที่ 3: ความปลอดภัย การเข้ารหัสข้อมูล RFID และชีวมิติ",
      unitRange: "หน่วยที่ 9 – 12",
      description:
        "ความเสี่ยงในการนำเข้าข้อมูล 4 กลุ่ม แนวทางป้องกัน การเข้ารหัสเบื้องต้นและสมัยใหม่ (Symmetric / Asymmetric) มาตรฐาน SHA-256 Hashing ระบบคลื่นความถี่วิทยุ RFID และระบบชีวมิติ Biometric Input"
    },
    {
      id: 4,
      title: "หมวดที่ 4: ซอฟต์แวร์ฐานข้อมูล การแปลงรหัส การบีบอัด และการประยุกต์ใช้งาน",
      unitRange: "หน่วยที่ 13 – 16",
      description:
        "การจัดการฐานข้อมูล DBMS การทำความสะอาดข้อมูลด้วย Power Query มาตรฐานรหัสอักขระ UTF-8 / TIS-620 / Base64 การบีบอัดข้อมูล RLE / Lossless / Lossy และการประยุกต์ใช้งานจริง"
    }
  ],

  UNITS_METADATA: [
    {
      no: 1,
      moduleId: 1,
      code: "Unit 1",
      title: "ข้อมูลดิบและสารสนเทศ",
      subtitle: "ความแตกต่างข้อมูลดิบกับสารสนเทศ วงจร IPO และ Storage ประเภทข้อมูล 5 ประเภท คุณสมบัติของสารสนเทศที่ดี อุปกรณ์ I/O และการจัดการข้อมูลในตารางคำนวณ"
    },
    {
      no: 2,
      moduleId: 1,
      code: "Unit 2",
      title: "เทคโนโลยีการนำข้อมูลเข้าคอมพิวเตอร์",
      subtitle: "องค์ประกอบระบบนำเข้าและ Digitization หลักการ GIGO และ Data Validation 5 รูปแบบ Manual vs Automated หลักการตรวจจับ 4 กลุ่ม และปัจจัยเลือกใช้ 5 ด้าน"
    },
    {
      no: 3,
      moduleId: 1,
      code: "Unit 3",
      title: "อุปกรณ์นำเข้าข้อมูล (Basic Input Device)",
      subtitle: "กลไกแป้นพิมพ์ (Key Matrix & Scan Code) เมาส์ (DPI & Optical DSP) เครื่องสแกนเนอร์ (CIS/CCD) การสแกนด้วยสมาร์ตโฟน และสรีรศาสตร์"
    },
    {
      no: 4,
      moduleId: 1,
      code: "Unit 4",
      title: "กล้องดิจิทัลกับไมโครโฟน (Digital Camera and Microphone)",
      subtitle: "กล้องดิจิทัล 4 ประเภท พิกเซล RGB และเมกะพิกเซล ไมโครโฟน 6 ประเภท ไดอะแฟรม วงจร ADC ค่า Sampling Rate และการเลือกใช้งานจริง"
    },
    {
      no: 5,
      mergedNos: [5, 6],
      displayNo: "5&6",
      moduleId: 2,
      code: "Unit 5&6",
      title: "อุปกรณ์อ่านบาร์โค้ด (CCD กับ Image-based และแบบไร้สายกับแบบฝังตัว)",
      subtitle: "บาร์โค้ด 1D/2D และ EAN-13 หลักการสะท้อนแสง หัวอ่าน CCD กับ Image-based การเชื่อมต่อ USB-HID เครื่องอ่านไร้สาย (โหมดส่งทันที/เก็บข้อมูล) และแบบฝังตัว 4 ประเภท"
    },
    {
      no: 7,
      mergedNos: [7, 8],
      displayNo: "7&8",
      moduleId: 2,
      code: "Unit 7&8",
      title: "รหัสภาพ 2 มิติ (QR Code คืออะไร โครงสร้าง ประเภท และอุปกรณ์อ่าน)",
      subtitle: "ความหมาย ที่มาและความจุ QR Code โครงสร้าง 6 ส่วนและ Error Correction (L/M/Q/H) ตระกูล QR (Model 2/Micro/rMQR) Static vs Dynamic อุปกรณ์อ่าน 5 ชนิด การแก้ปัญหา และภัย Quishing"
    },
    {
      no: 9,
      mergedNos: [9, 10],
      displayNo: "9&10",
      moduleId: 3,
      code: "Unit 9&10",
      title: "ความปลอดภัยในการนำเข้าข้อมูล (ความเสี่ยง การเข้ารหัสเบื้องต้น และ SHA-256)",
      subtitle: "ความเสี่ยงขาเข้า 4 กลุ่ม (Keylogger/Quishing/Invalid Input/Tampering) แนวทางป้องกัน 2FA การเข้ารหัสเบื้องต้น 4 แบบ (Mapping/Caesar/Leetspeak/Transposition) Symmetric vs Asymmetric และมาตรฐาน SHA-256 + File Checksum"
    },
    {
      no: 11,
      moduleId: 3,
      code: "Unit 11",
      title: "เทคโนโลยี RFID (Radio Frequency Identification)",
      subtitle: "ความหมายและพัฒนาการ RFID โครงสร้างแท็ก (IC/Antenna) เส้นทางข้อมูล 4 องค์ประกอบ Inductive/Backscatter และ Anti-collision แท็ก Passive/Active/BAP ย่าน LF/HF/NFC/UHF ปัญหาอ่านขาด-อ่านเกิน-อ่านซ้ำ และความปลอดภัย"
    },
    {
      no: 12,
      moduleId: 3,
      code: "Unit 12",
      title: "การนำเข้าอัตลักษณ์บุคคล (Biometric Input)",
      subtitle: "ความหมายและพัฒนาการชีวมิติ ลายนิ้วมือ ใบหน้า ม่านตา และเสียงพูด เส้นทาง Enrolment และ Comparison โหมด 1:1 กับ 1:N คะแนนความคล้าย เกณฑ์ตัดสิน วิธีสำรอง และความปลอดภัย"
    },
    {
      no: 13,
      moduleId: 4,
      code: "Unit 13",
      title: "ซอฟต์แวร์และโปรโตคอล (DBMS และระบบอัตโนมัติ)",
      subtitle: "ซอฟต์แวร์ 3 ด่านและ DBMS โครงสร้างตาราง (Field/Record/Primary Key) ตาราง Master vs Transaction โปรโตคอล USB-HID/USB-COM/HTTP สูตร VLOOKUP + IFERROR และ Data Validation"
    },
    {
      no: 14,
      moduleId: 4,
      code: "Unit 14",
      title: "การแปลงรหัสข้อมูล (Encoding & Decoding)",
      subtitle: "ความแตกต่าง Encoding กับ Encryption มาตรฐาน ASCII, TIS-620, Unicode UTF-8 ปัญหาอักขระเพี้ยน Mojibake และ Base64"
    },
    {
      no: 15,
      moduleId: 4,
      code: "Unit 15",
      title: "การบีบอัดข้อมูล (Data Compression)",
      subtitle: "การวัดอัตราส่วนการบีบอัด Lossless vs Lossy วิธี Run-Length Encoding (RLE) พจนานุกรม LZ และ Huffman Coding"
    },
    {
      no: 16,
      moduleId: 4,
      code: "Unit 16",
      title: "การประยุกต์ใช้งานเทคโนโลยีการนำเข้าข้อมูล",
      subtitle: "แผนที่เปรียบเทียบเทคโนโลยีทั้งรายวิชา สี่คำถามก่อนเลือกเทคโนโลยี และการออกแบบระบบนำเข้าข้อมูลในสถานการณ์จริง"
    }
  ]
};

window.AppUtils = {
  /**
   * แปลงวินาทีเป็นข้อความเวลา MM:SS เช่น 125 -> "02:05"
   */
  formatDuration(totalSec) {
    const sec = Math.max(0, Math.round(Number(totalSec || 0)));
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(rem).padStart(2, "0");
    return `${mm}:${ss}`;
  },

  /**
   * แปลงวันที่ ISO เป็นรูปแบบวันที่ภาษาไทยที่อ่านสวยงาม
   */
  formatThaiDate(isoStr) {
    const d = isoStr ? new Date(isoStr) : new Date();
    const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
    return safeDate.toLocaleDateString("th-TH", {
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  },

  /**
   * สร้างรูป SVG ตัวอักษรย่อกรณีรูปจาก Drive โหลดไม่ได้ชั่วคราว
   */
  buildInitialsAvatarDataUrl(fullName) {
    const clean = String(fullName || "ผู้เรียน").trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    let initials = "ST";
    if (parts.length >= 2) {
      initials = (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    } else if (parts.length === 1 && parts[0].length > 0) {
      initials = parts[0].slice(0, 2).toUpperCase();
    }

    const safeInitials = window.AppUtils && window.AppUtils.escapeHtml
      ? window.AppUtils.escapeHtml(initials)
      : String(initials).replace(/[&<>"']/g, "");

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
      <rect width="128" height="128" rx="64" fill="#E9DDFB"/>
      <text x="64" y="74" text-anchor="middle" font-family="'IBM Plex Sans Thai', sans-serif" font-size="40" font-weight="600" fill="#5B1FC4">${safeInitials}</text>
    </svg>`;
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  },

  escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  /**
   * จัดรูปแบบชื่อหน่วยการเรียนรู้ให้ตัดคำและขึ้นบรรทัดใหม่อย่างสวยงาม
   * แยกส่วนหัวข้อหลักและข้อความในวงเล็บ (เช่น QR Code / ภาษาอังกฤษ) 
   * เพื่อไม่ให้คำในวงเล็บขาดตอนกลางคำเมื่อความกว้างหน้าจอไม่พอ
   */
  formatUnitTitleHtml(title) {
    if (!title) return "";
    const clean = String(title).trim();
    const esc = this.escapeHtml ? this.escapeHtml.bind(this) : ((s) => s);
    const m = clean.match(/^(.*?)\s*(\([^)]*\))$/);
    if (m) {
      return `<span class="unit-title-main">${esc(m[1])}</span> <span class="unit-title-paren">${esc(m[2])}</span>`;
    }
    return `<span class="unit-title-main">${esc(clean)}</span>`;
  },

  showToast(message, type = "info") {
    const stack = document.getElementById("toast-stack");
    if (!stack) return;

    const item = document.createElement("div");
    item.className = "toast-item";
    const dotClass =
      type === "success" ? "is-success" : (type === "error" || type === "danger") ? "is-error" : (type === "warn" || type === "warning") ? "is-warn" : "is-info";

    item.innerHTML = `
      <span class="toast-dot ${dotClass}"></span>
      <span>${window.AppUtils.escapeHtml(message)}</span>
    `;
    stack.appendChild(item);

    setTimeout(() => {
      item.style.opacity = "0";
      item.style.transform = "translateY(6px)";
      setTimeout(() => item.remove(), 220);
    }, 3400);
  },

  copyText(text) {
    const str = String(text == null ? "" : text);
    if (!str) return Promise.resolve(false);
    const fallback = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = str;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return Boolean(ok);
      } catch (e) {
        return false;
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(str).then(() => true).catch(() => fallback());
    }
    return Promise.resolve(fallback());
  }
};
