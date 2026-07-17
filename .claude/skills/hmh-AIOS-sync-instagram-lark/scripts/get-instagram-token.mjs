#!/usr/bin/env node
/**
 * Lấy long-lived token + dò IG Business account cho Instagram Graph API.
 *
 * BƯỚC 0 (làm tay trên trình duyệt, 1 lần):
 *   Vào Graph API Explorer (https://developers.facebook.com/tools/explorer):
 *   - Chọn đúng App của bạn.
 *   - "User or Page" = User Token. Add permissions:
 *       instagram_basic, instagram_content_publish, instagram_manage_insights,
 *       pages_show_list, pages_read_engagement, business_management
 *   - Generate Access Token → Authorize (chọn Page + tài khoản IG Business).
 *   - Copy "short-lived user token" (sống ~1-2 giờ).
 *
 * Lệnh:
 *   node get-instagram-token.mjs exchange "<short_user_token>"
 *      → đổi thành long-lived user token (~60 ngày), lưu tạm rồi tự chạy discover.
 *   node get-instagram-token.mjs discover ["<token>"]
 *      → liệt kê các Page + IG Business account, IN RA Page token DÀI HẠN cho từng Page.
 *   node get-instagram-token.mjs use <pageId>
 *      → chốt 1 Page: lưu accessToken (Page token) + igUserId + pageId vào config.local.json.
 *
 * Node >= 18, zero-dependency.
 */
import { loadConfig, requireKeys, patchConfig, exchangeLongLived, discoverPages, graphGet } from "./lib.mjs";

const CFG = loadConfig();
const cmd = process.argv[2];
const arg = process.argv[3];

async function doExchange(shortToken) {
  requireKeys(CFG, ["metaAppId", "metaAppSecret"]);
  const j = await exchangeLongLived(CFG, shortToken);
  const days = Math.round((j.expires_in || 0) / 86400);
  console.log(`✔ Long-lived USER token (~${days} ngày). Đang dò Page/IG...`);
  // Lưu tạm user token để discover; Page token sẽ ghi đè khi chạy "use".
  patchConfig({ accessToken: j.access_token }, CFG.__tokenPath || CFG.__path);
  CFG.accessToken = j.access_token;
  await doDiscover(j.access_token);
}

async function doDiscover(token) {
  if (token) CFG.accessToken = token;
  requireKeys(CFG, ["accessToken"]);
  const pages = await discoverPages(CFG);
  if (!pages.length) {
    console.log("Không thấy Page nào token quản lý. Kiểm tra: token có scope pages_show_list? user có quản trị Page?");
    return;
  }
  console.log(`\nTìm thấy ${pages.length} Page:\n`);
  for (const p of pages) {
    console.log(`  Page: ${p.pageName}  (pageId=${p.pageId})`);
    if (p.igUserId) console.log(`    ✔ IG Business: @${p.igUsername}  (igUserId=${p.igUserId})`);
    else            console.log(`    ✗ Page NÀY chưa liên kết tài khoản IG Business/Creator.`);
    console.log(`    Page token (dài hạn): ${p.pageToken}\n`);
  }
  const usable = pages.filter((p) => p.igUserId);
  if (usable.length) {
    console.log("→ Chốt Page có IG Business để lưu cấu hình, ví dụ:");
    console.log(`     node get-instagram-token.mjs use ${usable[0].pageId}`);
  } else {
    console.log("→ CHƯA có Page nào liên kết IG Business. Vào Instagram (app) → Settings → Account type");
    console.log("  → chuyển sang Business/Creator, rồi Link tới đúng Facebook Page. Xong chạy lại discover.");
  }
}

async function doUse(pageId) {
  requireKeys(CFG, ["accessToken"]);
  const pages = await discoverPages(CFG);
  const p = pages.find((x) => x.pageId === pageId);
  if (!p) { console.log(`Không thấy pageId=${pageId} trong danh sách. Chạy discover để xem.`); return; }
  if (!p.igUserId) { console.log(`Page "${p.pageName}" chưa liên kết IG Business — không dùng được.`); return; }
  // Xác nhận Page token đọc được IG account.
  const test = await graphGet({ ...CFG, accessToken: p.pageToken }, p.igUserId, { fields: "username" }).catch((e) => ({ _err: e.message }));
  patchConfig({ accessToken: p.pageToken, igUserId: p.igUserId, pageId: p.pageId }, CFG.__tokenPath || CFG.__path);
  console.log(`✔ Đã lưu vào config: pageId=${p.pageId}, igUserId=${p.igUserId} (@${p.igUsername}).`);
  console.log(`  accessToken = Page token dài hạn của "${p.pageName}".`);
  if (test._err) console.log(`  ⚠️ Lưu ý: đọc thử IG account báo lỗi: ${test._err}`);
  else console.log(`  ✔ Đọc thử IG account OK (@${test.username}).`);
  console.log(`\n→ Chạy 'node check-setup.mjs' để xác minh toàn bộ trước khi đồng bộ.`);
}

async function main() {
  if (cmd === "exchange") {
    if (!arg) { console.log('Thiếu token. Dùng: node get-instagram-token.mjs exchange "<short_user_token>"'); process.exit(1); }
    await doExchange(arg);
  } else if (cmd === "discover") {
    await doDiscover(arg);
  } else if (cmd === "use") {
    if (!arg) { console.log("Thiếu pageId. Dùng: node get-instagram-token.mjs use <pageId>"); process.exit(1); }
    await doUse(arg);
  } else {
    console.log(`Lệnh:
  node get-instagram-token.mjs exchange "<short_user_token>"   # đổi long-lived + dò Page/IG
  node get-instagram-token.mjs discover ["<token>"]            # liệt kê Page + IG + Page token
  node get-instagram-token.mjs use <pageId>                    # chốt Page -> lưu config

Lấy <short_user_token> từ Graph API Explorer (xem chú thích đầu file).`);
  }
}
main().catch((e) => { console.error("LỖI:", e.message); process.exit(1); });
