#!/usr/bin/env node
/**
 * Tự động canh & gia hạn token Instagram. Chạy định kỳ (cron/Task Scheduler/GitHub Actions)
 * TRƯỚC mỗi lần sync, hoặc hằng tuần.
 *
 *   node refresh-token.mjs            # kiểm tra + tự gia hạn nếu gia hạn được
 *   node refresh-token.mjs --quiet    # chỉ in khi có việc cần làm
 *
 * LÀM ĐƯỢC (tự động):
 *   • Token USER sắp hết hạn  -> tự đổi long-lived mới + lấy lại Page token + lưu config.
 *   • Page token expires_at=0 -> không cần làm gì.
 * KHÔNG LÀM ĐƯỢC (Meta bắt buộc con người):
 *   • data_access_expires_at (~90 ngày) — đây là khoá QUYỀN RIÊNG TƯ, fb_exchange_token KHÔNG reset nó.
 *     Hết hạn -> mọi lệnh lỗi 190. Cách thoát vĩnh viễn: dùng SYSTEM USER TOKEN (Business Manager),
 *     loại token đó không dính vòng 90 ngày. Xem SKILL.md mục "Token vĩnh viễn".
 *
 * Exit code: 0 = ổn | 2 = CẦN CON NGƯỜI xử lý (data access sắp/đã hết) | 1 = lỗi.
 * KHÔNG in token ra stdout (tránh lộ credential vào log/transcript).
 */
import { loadConfig, requireKeys, patchConfig, debugToken, graphGet, exchangeLongLived } from "./lib.mjs";

const QUIET = process.argv.includes("--quiet");
const say = (...m) => { if (!QUIET) console.log(...m); };
const warn = (...m) => console.log(...m);

const CFG = loadConfig();
requireKeys(CFG, ["metaAppId", "metaAppSecret", "accessToken"]);

const DAYS = (ts) => Math.round((ts * 1000 - Date.now()) / 86400000);
const WARN_EXPIRY_DAYS = 7;      // token expires_at còn dưới ngần này -> tự gia hạn
const WARN_DATA_DAYS = 14;       // data access còn dưới ngần này -> báo động

async function main() {
  const info = await debugToken(CFG);
  if (!info.is_valid) {
    warn("✖ Token KHÔNG còn hợp lệ → phải tạo lại token trong Graph API Explorer (hoặc chuyển System User token).");
    process.exit(2);
  }
  say(`Token: type=${info.type} | app_id=${info.app_id}`);

  // --- 1) expires_at: gia hạn được thì tự làm ---
  if (!info.expires_at) {
    say("✔ expires_at=0 → token không hết hạn, không cần gia hạn.");
  } else {
    const d = DAYS(info.expires_at);
    if (d > WARN_EXPIRY_DAYS) say(`✔ token còn ~${d} ngày → chưa cần gia hạn.`);
    else {
      say(`… token còn ~${d} ngày → đang tự gia hạn...`);
      try {
        const j = await exchangeLongLived(CFG, CFG.accessToken);
        let newToken = j.access_token;
        // Nếu đang dùng Page token thì lấy lại Page token từ user token mới.
        if (info.type === "PAGE" && CFG.pageId) {
          const acc = await graphGet({ ...CFG, accessToken: newToken }, "me/accounts", { fields: "id,access_token", limit: 100 });
          const p = (acc.data || []).find((x) => x.id === CFG.pageId);
          if (p?.access_token) newToken = p.access_token;
        }
        patchConfig({ accessToken: newToken }, CFG.__tokenPath || CFG.__path);
        say("✔ Đã gia hạn & lưu token mới vào config (không in ra).");
      } catch (e) {
        warn(`✖ Gia hạn thất bại: ${e.message}`);
        warn("  → Token có thể sinh từ app khác metaAppId. Tạo lại token trong Graph Explorer đúng app.");
        process.exit(2);
      }
    }
  }

  // --- 2) data_access_expires_at: KHÔNG tự động được ---
  if (info.data_access_expires_at) {
    const dd = DAYS(info.data_access_expires_at);
    const when = new Date(info.data_access_expires_at * 1000).toISOString().slice(0, 10);
    if (dd > WARN_DATA_DAYS) say(`✔ data access còn ~${dd} ngày (tới ${when}).`);
    else {
      warn(`\n⚠️  CẦN BẠN XỬ LÝ: data access còn ~${dd} ngày (tới ${when}).`);
      warn("   Meta bắt buộc con người authorize lại — script KHÔNG tự làm được.");
      warn("   Cách 1 (2 phút): Graph API Explorer → chọn đúng app → Generate Access Token → gửi token mới.");
      warn("   Cách 2 (làm 1 lần, hết lo mãi): chuyển sang SYSTEM USER TOKEN của Business Manager");
      warn("            → token không hết hạn VÀ không có vòng 90 ngày. Xem SKILL.md mục 'Token vĩnh viễn'.");
      process.exit(2);
    }
  } else {
    say("✔ Không có data_access_expires_at → token dạng vĩnh viễn (System User). Không phải gia hạn bao giờ.");
  }
  say("\n✔ Token ổn, không cần làm gì.");
}
main().catch((e) => { console.error("LỖI:", e.message); process.exit(1); });
