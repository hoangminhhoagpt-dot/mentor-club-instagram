#!/usr/bin/env node
/**
 * 🩺 Kiểm tra toàn bộ mắt xích trước khi đồng bộ / đăng Instagram.
 * Chạy đầu tiên khi có lỗi — chỉ đúng chỗ sai thay vì đoán mò.
 *
 *   node check-setup.mjs
 *
 * Kiểm 8 mục: config → Lark token → Base + 3 bảng → Meta token (hạn/scope)
 *            → IG Business account → profile đọc được → hạn mức đăng bài.
 */
import { loadConfig, larkToken, larkApi, debugToken, graphGet } from "./lib.mjs";

const CFG = loadConfig();
let pass = 0, warn = 0, fail = 0;
const ok  = (m) => { console.log(`  ✔ ${m}`); pass++; };
const wr  = (m) => { console.log(`  ⚠️ ${m}`); warn++; };
const ko  = (m) => { console.log(`  ✖ ${m}`); fail++; };

const NEED_SCOPES = ["instagram_basic", "instagram_content_publish", "instagram_manage_insights", "pages_show_list"];

async function main() {
  console.log("🩺 KIỂM TRA CẤU HÌNH hmh-AIOS-sync-instagram-lark\n");

  // 1) Config
  console.log("[1] Cấu hình local");
  for (const k of ["larkAppId", "larkAppSecret", "appToken"]) CFG[k] ? ok(`${k} có`) : ko(`thiếu ${k}`);
  for (const k of ["metaAppId", "metaAppSecret"]) CFG[k] ? ok(`${k} có`) : wr(`thiếu ${k} (cần để đổi/soi token)`);
  CFG.accessToken ? ok("accessToken có") : ko("thiếu accessToken (chạy get-instagram-token.mjs)");
  CFG.igUserId ? ok(`igUserId = ${CFG.igUserId}`) : ko("thiếu igUserId (chạy get-instagram-token.mjs use <pageId>)");
  console.log(`  · graphVersion = ${CFG.graphVersion}`);

  // 2) Lark token
  console.log("\n[2] Lark tenant token");
  let larkUp = false;
  try { await larkToken(CFG); ok("lấy tenant_access_token OK"); larkUp = true; }
  catch (e) { ko(`Lark token lỗi: ${e.message}`); }

  // 3) Base + bảng
  console.log("\n[3] Lark Base + 3 bảng");
  if (larkUp && CFG.appToken) {
    try {
      const d = await larkApi(CFG, "GET", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables?page_size=100`);
      const names = (d.items || []).map((t) => t.name);
      ok(`đọc được Base (${names.length} bảng)`);
      const norm = (s) => String(s || "").toLowerCase().replace(/[.\s]+/g, " ").trim();
      for (const [label, want] of [["media", "17.1 Data Instagram"], ["đăng bài", "17.2 Đăng bài Instagram"], ["profile", "17.3 Profile Instagram"]]) {
        const hit = (d.items || []).find((t) => norm(t.name) === norm(want));
        hit ? ok(`bảng ${label}: "${hit.name}" (${hit.table_id})`) : wr(`chưa thấy bảng "${want}" — chạy node setup-tables.mjs`);
      }
      for (const [k, label] of [["tableMedia", "17.1"], ["tablePost", "17.2"], ["tableProfile", "17.3"]])
        CFG[k] ? ok(`config.${k} = ${CFG[k]}`) : wr(`config.${k} chưa điền (${label})`);
    } catch (e) { ko(`đọc Base lỗi: ${e.message} (app Lark đã được thêm quyền sửa Base chưa?)`); }
  } else wr("bỏ qua (Lark token/appToken chưa sẵn sàng)");

  // 4) Meta token: hạn + scope
  console.log("\n[4] Meta access token (hạn & scope)");
  if (CFG.accessToken && CFG.metaAppId && CFG.metaAppSecret) {
    try {
      const info = await debugToken(CFG);
      info.is_valid ? ok("token hợp lệ (is_valid)") : ko("token KHÔNG hợp lệ — lấy lại token mới");
      if (info.app_id && String(info.app_id) !== String(CFG.metaAppId)) wr(`token thuộc app_id ${info.app_id} ≠ metaAppId ${CFG.metaAppId}`);
      if (info.type) console.log(`  · loại token: ${info.type}`);
      // expires_at = 0/absent -> token không có hạn (Page token phái sinh từ long-lived user token).
      if (!info.expires_at) ok("token KHÔNG hết hạn (expires_at=0)");
      else {
        const days = Math.round((info.expires_at * 1000 - Date.now()) / 86400000);
        days > 7 ? ok(`token còn ~${days} ngày`)
          : wr(`token sắp hết hạn (~${days} ngày) — chạy get-instagram-token.mjs để làm mới`);
      }
      // ⚠️ BẪY: Meta còn khoá thứ 2 — data access hết hiệu lực sau ~90 ngày DÙ token vẫn "valid".
      // Hết hạn này thì mọi lệnh báo lỗi 190 -> phải tạo lại token trong Graph Explorer.
      if (info.data_access_expires_at) {
        const dd = Math.round((info.data_access_expires_at * 1000 - Date.now()) / 86400000);
        const when = new Date(info.data_access_expires_at * 1000).toISOString().slice(0, 10);
        dd > 14 ? ok(`data access còn ~${dd} ngày (tới ${when})`)
          : ko(`data access SẮP HẾT (~${dd} ngày, tới ${when}) — tạo lại token trong Graph API Explorer`);
      }
      const scopes = info.scopes || [];
      for (const s of NEED_SCOPES) scopes.includes(s) ? ok(`scope ${s}`) : ko(`THIẾU scope ${s} — cấp lại quyền khi generate token`);
    } catch (e) { ko(`debug_token lỗi: ${e.message}`); }
  } else wr("bỏ qua (thiếu accessToken hoặc metaAppId/metaAppSecret)");

  // 5) IG Business account đọc được?
  console.log("\n[5] Tài khoản Instagram Business");
  if (CFG.accessToken && CFG.igUserId) {
    try {
      const p = await graphGet(CFG, CFG.igUserId, { fields: "username,followers_count,media_count" });
      ok(`IG @${p.username} — ${p.followers_count ?? "?"} follower, ${p.media_count ?? "?"} bài`);
    } catch (e) {
      ko(`không đọc được IG account: ${e.message}`);
      wr("Nguyên nhân hay gặp: IG chưa phải Business/Creator, hoặc chưa link vào Page, hoặc token sai Page.");
    }
  } else wr("bỏ qua (thiếu accessToken/igUserId)");

  // 6) Hạn mức đăng bài (content publishing) — chỉ tin cậy khi có scope content_publish
  console.log("\n[6] Hạn mức đăng bài Instagram (24h)");
  if (CFG.accessToken && CFG.igUserId) {
    try {
      const j = await graphGet(CFG, `${CFG.igUserId}/content_publishing_limit`, { fields: "quota_usage,config" });
      const row = j.data?.[0] || {};
      const quota = row.config?.quota_total ?? 50;
      ok(`đã dùng ${row.quota_usage ?? 0}/${quota} lượt đăng trong 24h`);
    } catch (e) { wr(`không đọc được hạn mức (${e.message}) — không chặn, chỉ là thông tin.`); }
  } else wr("bỏ qua");

  console.log(`\n──────── KẾT QUẢ: ${pass} ✔  ·  ${warn} ⚠️  ·  ${fail} ✖ ────────`);
  if (fail) { console.log("Còn mục ✖ → sửa trước khi chạy sync/đăng."); process.exit(1); }
  console.log("Sẵn sàng: node sync-profile-instagram.mjs • node sync-instagram-lark.mjs --limit 5");
}
main().catch((e) => { console.error("LỖI:", e.message); process.exit(1); });
