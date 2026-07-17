#!/usr/bin/env node
/**
 * Tạo SẴN 3 bảng Instagram trong một Lark Base bất kỳ (chạy 1 lần cho mỗi khách):
 *   - "17.1 Data Instagram"   : đổ số liệu media kéo về      (sync-instagram-lark.mjs)
 *   - "17.2 Đăng bài Instagram": bỏ Reel/ảnh chờ đăng lên IG (skill hmh-AIOS-dang-instagram)
 *   - "17.3 Profile Instagram" : follower/following/số bài + avatar/bio (sync-profile-instagram.mjs)
 *
 * Idempotent: bảng đã tồn tại (trùng tên, bỏ qua dấu chấm/khoảng trắng/hoa-thường) thì BỔ SUNG
 * cột còn thiếu, KHÔNG tạo trùng. In ra table_id để dán vào config / GitHub Variables.
 *
 * Chạy:  node setup-tables.mjs
 * Cần:   LARK_APP_ID, LARK_APP_SECRET, LARK_BASE_ID (hoặc điền config.local.json)
 * Node >= 18, zero-dependency.
 */
import { loadConfig, requireKeys, larkApi } from "./lib.mjs";

const CFG = loadConfig();
requireKeys(CFG, ["larkAppId", "larkAppSecret", "appToken"]);

// Mã kiểu trường Lark Bitable: 1=Text 2=Number 3=SingleSelect 5=DateTime 7=Checkbox 17=Attachment 20=Formula
const INT = { type: 2, property: { formatter: "0" } };

// ---- Bảng 17.1: Data Instagram (media) --------------------------------------
const T171_NAME = "17.1 Data Instagram";
const T171_FIELDS = [
  { field_name: "media_id", type: 1 },
  { field_name: "media_time", type: 5, property: { date_formatter: "yyyy/MM/dd", auto_fill: false } },
  // "Tháng" là cột CÔNG THỨC -> tạo sau khi đã biết field_id của media_time.
  { field_name: "thumbnail", type: 17 },
  { field_name: "media_type", type: 1 },          // IMAGE / VIDEO / CAROUSEL_ALBUM
  { field_name: "product_type", type: 1 },        // FEED / REELS / STORY / AD
  { field_name: "caption", type: 1 },
  { field_name: "permalink", type: 1 },
  { field_name: "likes", ...INT },
  { field_name: "comments", ...INT },
  { field_name: "reach", ...INT },                // insight (chỉ Business): số tài khoản tiếp cận
  { field_name: "saved", ...INT },                // insight: số lượt lưu
  { field_name: "shares", ...INT },               // insight: số lượt chia sẻ
  { field_name: "views", ...INT },                // insight (reels/video): lượt xem/plays
];

// ---- Bảng 17.2: Đăng bài Instagram ------------------------------------------
// ĐĂNG THEO NÚT BẤM: người dùng tick ô "Đăng ngay" -> Lark Automation gọi kèm record_id
// -> script đăng ĐÚNG dòng đó. "Trạng thái" chỉ là KẾT QUẢ.
const T172_NAME = "17.2 Đăng bài Instagram";
const T172_FIELDS = [
  { field_name: "Tiêu đề", type: 1 },
  { field_name: "Loại", type: 3, property: { options: [
    { name: "Reel", color: 0 },   // video 9:16 -> upload binary từ Lark (resumable)
    { name: "Ảnh", color: 1 },    // ảnh feed  -> đính file vào cột "Ảnh" là đủ (tự sinh link tải tạm)
  ] } },
  { field_name: "Video", type: 17 },                 // Reel: file mp4 đính kèm
  { field_name: "Ảnh", type: 17 },                   // Ảnh: đính file ở đây là ĐỦ (script tự sinh link tạm cho IG kéo)
  { field_name: "Link ảnh công khai", type: 1 },     // TUỲ CHỌN: dán URL để ghi đè, dùng khi muốn IG kéo từ CDN riêng
  { field_name: "Caption", type: 1 },
  { field_name: "Hashtag", type: 1 },
  { field_name: "Đăng ngay", type: 7 },              // ô tick = NÚT BẤM kích hoạt automation
  { field_name: "Trạng thái", type: 3, property: { options: [
    { name: "Chưa đăng", color: 0 },
    { name: "Đang đăng", color: 1 },
    { name: "Đã đăng", color: 2 },
    { name: "Lỗi", color: 3 },
  ] } },
  { field_name: "Link bài", type: 1 },
  { field_name: "Media ID", type: 1 },               // ig media id sau khi đăng (chống trùng)
  { field_name: "Ngày đăng", type: 5, property: { date_formatter: "yyyy/MM/dd HH:mm", auto_fill: false } },
  { field_name: "Ghi chú lỗi", type: 1 },
];

// ---- Bảng 17.3: Profile Instagram -------------------------------------------
const T173_NAME = "17.3 Profile Instagram";
const T173_FIELDS = [
  { field_name: "ig_user_id", type: 1 },
  { field_name: "username", type: 1 },
  { field_name: "name", type: 1 },
  { field_name: "avatar", type: 17 },
  { field_name: "bio", type: 1 },
  { field_name: "website", type: 1 },
  { field_name: "followers_count", ...INT },
  { field_name: "follows_count", ...INT },
  { field_name: "media_count", ...INT },
  { field_name: "Ngày cập nhật", type: 5, property: { date_formatter: "yyyy/MM/dd HH:mm", auto_fill: false } },
];

async function listTables() {
  const out = []; let pt = null;
  do {
    const qs = new URLSearchParams({ page_size: "100" });
    if (pt) qs.set("page_token", pt);
    const d = await larkApi(CFG, "GET", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables?${qs}`);
    out.push(...(d.items || [])); pt = d.has_more ? d.page_token : null;
  } while (pt);
  return out;
}

// So tên bảng KHÔNG khắt khe: bỏ qua khác biệt dấu chấm/khoảng trắng thừa/hoa-thường.
const norm = (s) => String(s || "").toLowerCase().replace(/[.\s]+/g, " ").trim();

async function ensureTable(name, fields, existing) {
  const hit = existing.find((t) => norm(t.name) === norm(name));
  if (!hit) {
    const d = await larkApi(CFG, "POST", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables`, {
      table: { name, default_view_name: "Bảng", fields },
    });
    console.log(`✔ Đã tạo "${name}" → table_id=${d.table_id}`);
    return { table_id: d.table_id, created: true };
  }
  const d = await larkApi(CFG, "GET", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${hit.table_id}/fields?page_size=100`);
  const have = new Set((d.items || []).map((f) => f.field_name));
  const missing = fields.filter((f) => !have.has(f.field_name));
  if (!missing.length) {
    console.log(`• "${name}" đã có sẵn, đủ cột → bỏ qua. table_id=${hit.table_id}`);
  } else {
    console.log(`• "${name}" đã có sẵn nhưng THIẾU ${missing.length} cột → đang bổ sung...`);
    for (const f of missing) {
      try {
        await larkApi(CFG, "POST", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${hit.table_id}/fields`, f);
        console.log(`    + thêm cột "${f.field_name}"`);
      } catch (e) { console.log(`    ! không thêm được "${f.field_name}": ${e.message}`); }
    }
  }
  return { table_id: hit.table_id, created: false };
}

/** Cột công thức "Tháng" = MONTH(media_time)&"/"&YEAR(media_time). */
async function addThangFormula(tableId) {
  const d = await larkApi(CFG, "GET", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${tableId}/fields?page_size=100`);
  const fields = d.items || [];
  if (fields.some((f) => f.field_name === "Tháng")) { console.log('  • cột "Tháng" đã có → bỏ qua.'); return; }
  const dt = fields.find((f) => f.field_name === "media_time");
  if (!dt) { console.log('  ! không thấy cột media_time → bỏ qua cột "Tháng".'); return; }
  const ref = `bitable::$table[${tableId}].$field[${dt.field_id}]`;
  try {
    await larkApi(CFG, "POST", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${tableId}/fields`, {
      field_name: "Tháng", type: 20,
      property: { formula_expression: `MONTH(${ref})&"/"&YEAR(${ref})` },
    });
    console.log('  ✔ đã thêm cột công thức "Tháng".');
  } catch (e) {
    console.log(`  ! không tạo được cột "Tháng" (${e.message}). Tự thêm tay nếu cần: MONTH(media_time)&"/"&YEAR(media_time)`);
  }
}

async function main() {
  console.log(`Base: ${CFG.appToken}\n`);
  const existing = await listTables();

  const t171 = await ensureTable(T171_NAME, T171_FIELDS, existing);
  if (t171.created) await addThangFormula(t171.table_id);

  const t172 = await ensureTable(T172_NAME, T172_FIELDS, existing);
  const t173 = await ensureTable(T173_NAME, T173_FIELDS, existing);

  console.log(`
──────────────── DÁN 3 GIÁ TRỊ NÀY VÀO CẤU HÌNH ────────────────
  TABLE_MEDIA   (17.1 Data Instagram)     = ${t171.table_id}
  TABLE_POST    (17.2 Đăng bài Instagram) = ${t172.table_id}
  TABLE_PROFILE (17.3 Profile Instagram)  = ${t173.table_id}

  • Chạy máy: điền vào scripts/config.local.json (tableMedia / tablePost / tableProfile)
────────────────────────────────────────────────────────────────`);
}

main().catch((e) => {
  console.error("LỖI:", e.message);
  if (/91403|1254302|permission|Forbidden/i.test(e.message)) {
    console.error(`
→ App Lark chưa có quyền SỬA trên Base này. Mở Base → "..." (góc trên phải)
  → "Thêm cộng tác viên" → tìm đúng TÊN APP → cấp quyền "Có thể chỉnh sửa".`);
  }
  process.exit(1);
});
