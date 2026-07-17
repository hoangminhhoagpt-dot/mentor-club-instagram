#!/usr/bin/env node
/**
 * Đăng bài lên Instagram Business TỪ Lark Base "17.2 Đăng bài Instagram".
 *   • Loại "Reel": tải Video (attachment) từ Lark -> Resumable Upload -> publish (LÊN TƯỜNG thật).
 *   • Loại "Ảnh": lấy URL ở "Link ảnh công khai" -> image_url -> publish.
 *     (Instagram BẮT BUỘC kéo ảnh theo URL công khai — KHÔNG nhận file đính kèm Lark cho ảnh.)
 *
 * ĐĂNG THEO NÚT BẤM:
 *   --record-id recXXX (hoặc env RECORD_ID) → đăng ĐÚNG dòng đó (Lark Automation gọi khi tick "Đăng ngay").
 *   không truyền → quét bảng, đăng các dòng CÓ TICK "Đăng ngay" và CHƯA có "Media ID".
 * Chống trùng: dòng đã có "Media ID" thì bỏ qua (trừ --force). Đăng xong (kể cả lỗi) tự BỎ TICK.
 *
 * Chạy: node post-instagram.mjs [--record-id recXXX] [--limit N] [--dry-run] [--force]
 * Node >= 18, zero-dependency.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  loadConfig, requireKeys, sleep,
  createReelContainerResumable, createImageContainer,
  uploadResumable, pollContainer, publishContainer, getPermalink,
  downloadAttachment, getTmpDownloadUrl, listAllRecords, updateRecord,
} from "./lib.mjs";

const CFG = loadConfig();
const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : undefined; };
const LIMIT = parseInt(arg("--limit") || "0", 10) || 0;
const DRY = process.argv.includes("--dry-run");
const FORCE = process.argv.includes("--force");
const RECORD_ID = (arg("--record-id") || process.env.RECORD_ID || "").trim();

const F_TRIGGER = "Đăng ngay";
const txt = (v, d = "") => (v == null ? d : (typeof v === "object" ? (v.text ?? v.name ?? d) : String(v)));
const attachOf = (v) => (Array.isArray(v) && v.length ? v[0] : null);
const posted = (r) => !!txt(r.fields["Media ID"]).trim();

/** Quyết định loại đăng: theo cột "Loại", nếu trống thì tự dò từ dữ liệu. */
function kindOf(r) {
  const loai = txt(r.fields["Loại"]).trim().toLowerCase();
  if (loai.startsWith("reel")) return "reel";
  if (loai.startsWith("ảnh") || loai.startsWith("anh") || loai === "image") return "image";
  if (attachOf(r.fields["Video"])) return "reel";
  if (txt(r.fields["Link ảnh công khai"]).trim()) return "image";
  return "";
}

function captionOf(f) {
  return [txt(f["Caption"]).trim(), txt(f["Hashtag"]).trim()].filter(Boolean).join("\n\n");
}

async function postReel(row) {
  const f = row.fields;
  const att = attachOf(f["Video"]);
  const caption = captionOf(f);
  if (!att || !att.file_token) throw new Error('Loại "Reel" nhưng cột "Video" chưa có file.');

  const tmp = path.join(os.tmpdir(), `ig-${row.record_id}-${att.name}`.replace(/[^\w.\-]/g, "_"));
  try {
    console.log("  ↓ tải video từ Lark...");
    await downloadAttachment(CFG, att.file_token, tmp);
    console.log("  ⊕ tạo container Reel (resumable)...");
    const { containerId, uploadUri } = await createReelContainerResumable(CFG, caption);
    console.log("  ↑ đẩy video lên Instagram...");
    await uploadResumable(CFG, uploadUri, tmp);
    console.log("  ⏳ chờ Instagram xử lý...");
    await pollContainer(CFG, containerId, { onTick: (c) => process.stdout.write(`   · ${c}\r`) });
    console.log("\n  ⇪ xuất bản...");
    const mediaId = await publishContainer(CFG, containerId);
    return { mediaId, permalink: await getPermalink(CFG, mediaId) };
  } finally { try { fs.existsSync(tmp) && fs.unlinkSync(tmp); } catch {} }
}

async function postImage(row) {
  const f = row.fields;
  const caption = captionOf(f);
  // Ưu tiên URL công khai nếu người dùng cố ý dán; không có thì tự sinh LINK TẢI TẠM từ file Lark
  // (link tạm của Lark mở được không cần auth -> Instagram kéo được). Không phải tự host gì cả.
  let url = txt(f["Link ảnh công khai"]).trim();
  if (url && !/^https?:\/\//.test(url)) throw new Error(`"Link ảnh công khai" không phải URL http(s): ${url.slice(0, 60)}`);
  if (!url) {
    const att = attachOf(f["Ảnh"]);
    if (!att?.file_token) throw new Error('Loại "Ảnh" cần file ở cột "Ảnh" (hoặc URL ở "Link ảnh công khai").');
    console.log("  ↗ sinh link tải tạm từ file Lark...");
    url = await getTmpDownloadUrl(CFG, att.file_token);
  }
  console.log("  ⊕ tạo container ảnh...");
  const containerId = await createImageContainer(CFG, url, caption);
  await pollContainer(CFG, containerId, { timeoutMs: 60000, intervalMs: 3000 }).catch(() => {}); // ảnh thường xong ngay
  console.log("  ⇪ xuất bản...");
  const mediaId = await publishContainer(CFG, containerId);
  return { mediaId, permalink: await getPermalink(CFG, mediaId) };
}

async function main() {
  const need = DRY ? ["tablePost"] : ["tablePost", "igUserId", "accessToken"];
  requireKeys(CFG, need);

  const rows = await listAllRecords(CFG, CFG.tablePost);
  let pending;

  if (RECORD_ID) {
    const row = rows.find((r) => r.record_id === RECORD_ID);
    if (!row) { console.log(`Không thấy dòng ${RECORD_ID}.`); return; }
    if (posted(row) && !FORCE) { console.log(`Dòng ${RECORD_ID} đã đăng (Media ID=${txt(row.fields["Media ID"])}). Thêm --force để đăng lại.`); return; }
    pending = [row];
    console.log(`Nút bấm → đăng 1 dòng: ${RECORD_ID}`);
  } else {
    pending = rows.filter((r) => r.fields[F_TRIGGER] === true && (FORCE || !posted(r)));
    if (LIMIT) pending = pending.slice(0, LIMIT);
    console.log(`Có ${pending.length} dòng tick "${F_TRIGGER}" chờ đăng${LIMIT ? ` (giới hạn ${LIMIT})` : ""}.`);
  }
  if (!pending.length) return;

  for (const row of pending) {
    const f = row.fields;
    const title = txt(f["Tiêu đề"]).trim() || "(không tiêu đề)";
    const kind = kindOf(row);
    console.log(`\n▶ "${title}" — loại: ${kind || "?"}`);
    if (!kind) {
      const msg = 'Không xác định được loại: đặt cột "Loại" = Reel/Ảnh, hoặc thêm file Video / Link ảnh công khai.';
      console.log(`  ✗ ${msg}`);
      if (!DRY) await updateRecord(CFG, CFG.tablePost, row.record_id, { "Trạng thái": "Lỗi", "Ghi chú lỗi": msg, [F_TRIGGER]: false }).catch(() => {});
      continue;
    }
    if (DRY) { console.log(`  [dry-run] sẽ đăng ${kind}. caption: ${captionOf(f).slice(0, 60).replace(/\n/g, " ")}`); continue; }

    try {
      await updateRecord(CFG, CFG.tablePost, row.record_id, { "Trạng thái": "Đang đăng" });
      const { mediaId, permalink } = kind === "reel" ? await postReel(row) : await postImage(row);
      await updateRecord(CFG, CFG.tablePost, row.record_id, {
        "Trạng thái": "Đã đăng",
        "Media ID": mediaId,
        "Link bài": permalink || "",
        "Ngày đăng": Date.now(),
        "Ghi chú lỗi": "",
        [F_TRIGGER]: false,
      });
      console.log(`  ✔ ĐÃ ĐĂNG: ${permalink || "(đang cập nhật link)"} — media ${mediaId}`);
    } catch (e) {
      const msg = String(e.message || e).slice(0, 800);
      console.log(`  ✗ Lỗi: ${msg}`);
      try {
        await updateRecord(CFG, CFG.tablePost, row.record_id, {
          "Trạng thái": "Lỗi", "Ghi chú lỗi": msg, [F_TRIGGER]: false,
        });
      } catch {}
    }
    await sleep(1000);
  }
  console.log("\n✔ Hoàn tất.");
}
main().catch((e) => { console.error("LỖI:", e.message); process.exit(1); });
