#!/usr/bin/env node
/**
 * hmh-AIOS-sync-instagram-lark
 * Kéo MEDIA của tài khoản Instagram Business qua Instagram Graph API rồi đồng bộ vào
 * Lark Base "17.1 Data Instagram" theo UPSERT (khớp media_id) — chạy lại chỉ cập nhật.
 *
 * Nguồn : GET /{ig-user-id}/media  (fields cơ bản) + /{media-id}/insights (best-effort)
 * Đích  : bảng 17.1. thumbnail_url/media_url -> upload thật thành attachment Lark (URL CDN có hạn).
 *
 * Chạy: node sync-instagram-lark.mjs [--limit N] [--no-insights] [--refresh-thumbs] [--dry] [--config path]
 */
import {
  loadConfig, requireKeys, num,
  listAllMedia, getMediaInsights,
  listAllRecords, uploadThumb, createRecord, updateRecord,
} from "./lib.mjs";

function parseArgs(argv) {
  const a = { limit: 0, insights: true, refreshThumbs: false, dry: false, config: undefined };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--limit") a.limit = parseInt(argv[++i], 10) || 0;
    else if (k === "--no-insights") a.insights = false;
    else if (k === "--refresh-thumbs") a.refreshThumbs = true;
    else if (k === "--dry") a.dry = true;
    else if (k === "--config") a.config = argv[++i];
    else if (k === "--help") { console.log("Cờ: --limit N | --no-insights | --refresh-thumbs | --dry | --config path"); process.exit(0); }
  }
  return a;
}
const args = parseArgs(process.argv);
const CFG = loadConfig(args.config);
requireKeys(CFG, ["larkAppId", "larkAppSecret", "appToken", "tableMedia", "igUserId", "accessToken"]);
const log = (...m) => console.log(...m);

/** Ảnh dùng làm thumbnail: video thì lấy thumbnail_url, ảnh thì lấy media_url. */
const thumbUrlOf = (m) => m.thumbnail_url || (m.media_type === "IMAGE" ? m.media_url : "") || "";

function mapMedia(m, ins) {
  const f = {
    "media_id": String(m.id ?? ""),
    "media_type": m.media_type || "",
    "product_type": m.media_product_type || "",
    "caption": m.caption || "",
    "permalink": m.permalink || "",
    "likes": num(m.like_count),
    "comments": num(m.comments_count),
    "reach": num(ins?.reach),
    "saved": num(ins?.saved),
    "shares": num(ins?.shares),
    "views": num(ins?.views),
  };
  if (m.timestamp) { const t = Date.parse(m.timestamp); if (!Number.isNaN(t)) f["media_time"] = t; }
  for (const k of Object.keys(f)) if (f[k] === undefined) delete f[k];
  return f;
}

async function main() {
  log(`Lark base=${CFG.appToken} table=${CFG.tableMedia} | IG=${CFG.igUserId}` +
      `${args.limit ? " | limit=" + args.limit : ""}${args.insights ? "" : " | no-insights"}${args.dry ? " | DRY" : ""}`);

  const media = await listAllMedia(CFG, args.limit, (n, total) => log(`  IG: +${n} media (tổng ${total})`));
  log(`\nInstagram tổng: ${media.length} media`);
  if (!media.length) { log("Không có media nào (token/igUserId đúng chưa?)."); return; }

  if (args.dry) {
    log("== DRY RUN: 1 media mẫu ==");
    log(JSON.stringify(media[0], null, 2));
    const ins = args.insights ? await getMediaInsights(CFG, media[0].id, media[0].media_product_type) : {};
    log("== insight ==", JSON.stringify(ins));
    log("== map -> Lark ==", JSON.stringify(mapMedia(media[0], ins), null, 2));
    return;
  }

  const existing = await listAllRecords(CFG, CFG.tableMedia);
  const byId = new Map();
  for (const r of existing) {
    const raw = r.fields["media_id"];
    const id = Array.isArray(raw) ? raw.map((x) => x.text || x).join("") : raw;
    if (id) byId.set(String(id), r);
  }
  log(`Lark hiện có: ${existing.length} record`);

  let created = 0, updated = 0, i = 0;
  for (const m of media) {
    i++;
    let ins = {};
    if (args.insights) { try { ins = await getMediaInsights(CFG, m.id, m.media_product_type); } catch { /* để trống */ } }
    const fields = mapMedia(m, ins);
    const cur = byId.get(String(m.id));

    const hasThumb = cur?.fields["thumbnail"]?.length;
    const turl = thumbUrlOf(m);
    if (turl && (args.refreshThumbs || !hasThumb)) {
      try {
        const ft = await uploadThumb(CFG, turl, `${m.id}.jpg`);
        fields["thumbnail"] = [{ file_token: ft }];
      } catch (e) { log(`  ! thumb ${m.id} lỗi: ${e.message}`); }
    }

    try {
      if (cur) { await updateRecord(CFG, CFG.tableMedia, cur.record_id, fields); updated++; }
      else { await createRecord(CFG, CFG.tableMedia, fields); created++; }
    } catch (e) { log(`  ! ghi ${m.id} lỗi: ${e.message}`); }

    if (i % 20 === 0) log(`  ... ${i}/${media.length} (tạo ${created}, cập nhật ${updated})`);
  }
  log(`\n✔ XONG: tạo ${created}, cập nhật ${updated}, tổng ${media.length}.`);
  if (!args.insights) log("Bỏ qua insight (--no-insights). reach/saved/shares/views để trống.");
}
main().catch((e) => { console.error("LỖI:", e.message); process.exit(1); });
