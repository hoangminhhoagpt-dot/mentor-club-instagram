#!/usr/bin/env node
/**
 * Kéo PROFILE tài khoản Instagram Business (follower/following/số bài + avatar/bio/website)
 * vào Lark Base "17.3 Profile Instagram". UPSERT theo ig_user_id (mặc định), hoặc --append
 * để lưu MỚI mỗi lần (theo dõi lịch sử follower theo ngày).
 *
 * Chạy: node sync-profile-instagram.mjs [--append] [--dry] [--config path]
 */
import {
  loadConfig, requireKeys, num,
  getIgProfile, listAllRecords, uploadThumb, createRecord, updateRecord,
} from "./lib.mjs";

const args = { append: process.argv.includes("--append"), dry: process.argv.includes("--dry") };
const ci = process.argv.indexOf("--config");
const CFG = loadConfig(ci > -1 ? process.argv[ci + 1] : undefined);
requireKeys(CFG, ["larkAppId", "larkAppSecret", "appToken", "tableProfile", "igUserId", "accessToken"]);
const log = (...m) => console.log(...m);

function mapProfile(p) {
  const f = {
    "ig_user_id": String(CFG.igUserId),
    "username": p.username || "",
    "name": p.name || "",
    "bio": p.biography || "",
    "website": p.website || "",
    "followers_count": num(p.followers_count),
    "follows_count": num(p.follows_count),
    "media_count": num(p.media_count),
    "Ngày cập nhật": Date.now(),
  };
  for (const k of Object.keys(f)) if (f[k] === undefined) delete f[k];
  return f;
}

async function main() {
  const p = await getIgProfile(CFG);
  log(`IG @${p.username}: ${p.followers_count} follower, ${p.follows_count} following, ${p.media_count} bài.`);
  const fields = mapProfile(p);

  if (args.dry) { log("== DRY ==", JSON.stringify(fields, null, 2)); return; }

  // avatar (profile_picture_url là CDN có hạn -> upload thật vào Lark)
  if (p.profile_picture_url) {
    try { fields["avatar"] = [{ file_token: await uploadThumb(CFG, p.profile_picture_url, `${p.username || "ig"}.jpg`) }]; }
    catch (e) { log(`  ! avatar lỗi: ${e.message}`); }
  }

  if (args.append) {
    await createRecord(CFG, CFG.tableProfile, fields);
    log("✔ Đã THÊM 1 dòng profile (chế độ --append lưu lịch sử theo ngày).");
    return;
  }
  const existing = await listAllRecords(CFG, CFG.tableProfile);
  const found = existing.find((r) => {
    const raw = r.fields["ig_user_id"];
    const id = Array.isArray(raw) ? raw.map((x) => x.text || x).join("") : raw;
    return String(id) === String(CFG.igUserId);
  });
  if (found) { await updateRecord(CFG, CFG.tableProfile, found.record_id, fields); log("✔ Đã CẬP NHẬT dòng profile."); }
  else { await createRecord(CFG, CFG.tableProfile, fields); log("✔ Đã TẠO dòng profile."); }
}
main().catch((e) => { console.error("LỖI:", e.message); process.exit(1); });
