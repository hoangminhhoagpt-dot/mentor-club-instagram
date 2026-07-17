/**
 * hmh-AIOS-dang-instagram — thư viện dùng chung
 * Config loader + Instagram Content Publishing API (Meta Graph) + Lark Base helpers.
 * Node >= 18, zero-dependency.
 *
 * ĐĂNG lên Instagram Business/Creator:
 *   • Reel (video): Resumable Upload — đẩy BINARY thẳng từ Lark (KHÔNG cần host công khai).
 *   • Ảnh (feed):   Instagram BẮT BUỘC kéo ảnh theo URL công khai (image_url) -> cần "Link ảnh công khai".
 * Luồng chung 3 nhịp: tạo container -> (poll xử lý) -> media_publish.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONFIG = path.join(__dirname, "config.local.json");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function loadConfig(configPath = DEFAULT_CONFIG) {
  let CFG = {};
  try { CFG = JSON.parse(fs.readFileSync(configPath, "utf8")); } catch { /* dùng ENV */ }
  const E = process.env;
  CFG.__path        = configPath;
  CFG.larkDomain    = E.LARK_DOMAIN        || CFG.larkDomain || "https://open.larksuite.com";
  CFG.larkAppId     = E.LARK_APP_ID        || CFG.larkAppId;
  CFG.larkAppSecret = E.LARK_APP_SECRET    || CFG.larkAppSecret;
  CFG.appToken      = E.LARK_BASE_ID       || CFG.appToken;
  CFG.tablePost     = E.TABLE_POST         || CFG.tablePost;

  CFG.graphVersion  = E.IG_GRAPH_VERSION   || CFG.graphVersion || "v21.0";
  CFG.metaAppId     = E.META_APP_ID        || CFG.metaAppId;
  CFG.metaAppSecret = E.META_APP_SECRET    || CFG.metaAppSecret;
  CFG.igUserId      = E.IG_USER_ID         || CFG.igUserId;
  CFG.pageId        = E.FB_PAGE_ID         || CFG.pageId;
  CFG.accessToken   = E.IG_ACCESS_TOKEN    || CFG.accessToken;

  // Dùng chung token với skill sync: tokenFile trỏ về config.local.json của hmh-AIOS-sync-instagram-lark.
  CFG.__tokenPath = configPath;
  if (CFG.tokenFile) {
    const tp = path.resolve(path.dirname(configPath), CFG.tokenFile);
    try {
      const store = JSON.parse(fs.readFileSync(tp, "utf8"));
      if (store.accessToken) CFG.accessToken = E.IG_ACCESS_TOKEN || store.accessToken;
      if (store.igUserId && !CFG.igUserId) CFG.igUserId = store.igUserId;
      if (store.pageId && !CFG.pageId) CFG.pageId = store.pageId;
      CFG.__tokenPath = tp;
    } catch { console.error(`Cảnh báo: không đọc được tokenFile ${tp} — dùng token trong config.local.json.`); }
  }
  return CFG;
}

export function requireKeys(CFG, keys) {
  for (const k of keys) {
    if (!CFG[k]) { console.error(`Thiếu cấu hình "${k}" (điền config.local.json hoặc set biến môi trường).`); process.exit(1); }
  }
}

// =====================================================================================
//  META GRAPH — nền
// =====================================================================================
export const graphBase = (CFG) => `https://graph.facebook.com/${CFG.graphVersion}`;

export async function graphGet(CFG, pathOrUrl, params = {}) {
  let url = /^https?:\/\//.test(pathOrUrl) ? new URL(pathOrUrl) : new URL(`${graphBase(CFG)}/${pathOrUrl.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  if (!url.searchParams.get("access_token") && CFG.accessToken) url.searchParams.set("access_token", CFG.accessToken);
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url);
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) {
      const e = j.error || {};
      if ([1, 2, 4, 17, 32, 341, 613].includes(e.code) || r.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
      throw new Error(`Graph GET ${url.pathname} lỗi: [${e.code}/${e.error_subcode || 0}] ${e.message || r.status}`);
    }
    return j;
  }
  throw new Error(`Graph GET ${pathOrUrl}: hết lượt thử.`);
}

export async function graphPost(CFG, apiPath, form = {}) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(form)) if (v != null) body.set(k, String(v));
  if (!body.get("access_token") && CFG.accessToken) body.set("access_token", CFG.accessToken);
  const url = `${graphBase(CFG)}/${apiPath.replace(/^\//, "")}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, { method: "POST", body });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) {
      const e = j.error || {};
      if ([1, 2, 4, 17, 32, 341, 613].includes(e.code) || r.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
      throw new Error(`Graph POST ${apiPath} lỗi: [${e.code}/${e.error_subcode || 0}] ${e.message || r.status}`);
    }
    return j;
  }
  throw new Error(`Graph POST ${apiPath}: hết lượt thử.`);
}

// =====================================================================================
//  INSTAGRAM CONTENT PUBLISHING
// =====================================================================================

/** Tạo container Reel bằng RESUMABLE UPLOAD (đẩy binary sau). Trả { containerId, uploadUri }. */
export async function createReelContainerResumable(CFG, caption) {
  const j = await graphPost(CFG, `${CFG.igUserId}/media`, {
    media_type: "REELS",
    upload_type: "resumable",
    caption: caption || "",
  });
  const containerId = j.id;
  const uploadUri = j.uri || `https://rupload.facebook.com/ig-api-upload/${CFG.graphVersion}/${containerId}`;
  if (!containerId) throw new Error(`Tạo container Reel thất bại: ${JSON.stringify(j)}`);
  return { containerId, uploadUri };
}

/** Tạo container Reel từ URL video CÔNG KHAI (không upload binary). */
export async function createReelContainerUrl(CFG, videoUrl, caption) {
  const j = await graphPost(CFG, `${CFG.igUserId}/media`, {
    media_type: "REELS", video_url: videoUrl, caption: caption || "",
  });
  if (!j.id) throw new Error(`Tạo container Reel (url) thất bại: ${JSON.stringify(j)}`);
  return j.id;
}

/** Tạo container ẢNH feed từ URL ảnh CÔNG KHAI (Instagram yêu cầu image_url, không nhận binary). */
export async function createImageContainer(CFG, imageUrl, caption) {
  const j = await graphPost(CFG, `${CFG.igUserId}/media`, {
    image_url: imageUrl, caption: caption || "",
  });
  if (!j.id) throw new Error(`Tạo container ảnh thất bại: ${JSON.stringify(j)}`);
  return j.id;
}

/**
 * Đẩy binary video lên endpoint resumable (rupload). Header: Authorization: OAuth <token>, offset, file_size.
 * Gửi trọn file 1 lần (đủ cho reel < ~1GB); lỗi mạng/5xx -> retry. Tôn trọng offset server trả (nếu có).
 */
export async function uploadResumable(CFG, uploadUri, filePath, { retries = 5 } = {}) {
  const total = fs.statSync(filePath).size;
  let offset = 0, attempt = 0;
  for (;;) {
    attempt++;
    try {
      const buf = offset === 0 ? fs.readFileSync(filePath)
        : Buffer.from(fs.readFileSync(filePath)).subarray(offset);
      const r = await fetch(uploadUri, {
        method: "POST",
        headers: {
          Authorization: `OAuth ${CFG.accessToken}`,
          offset: String(offset),
          file_size: String(total),
          "Content-Type": "application/octet-stream",
        },
        body: buf,
      });
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch { j = { _raw: t }; }
      if (!r.ok || j.error) throw new Error(`rupload ${r.status}: ${JSON.stringify(j.error || j._raw || j).slice(0, 200)}`);
      if (j.success === true || j.success === "true" || r.ok) return; // Instagram trả {success:true}
      return;
    } catch (e) {
      if (attempt >= retries) throw new Error(`Upload video thất bại sau ${attempt} lần: ${String(e.message || e).slice(0, 180)}`);
      await sleep(1500 * attempt);
    }
  }
}

/**
 * Chờ container xử lý xong. status_code: IN_PROGRESS -> FINISHED (ok) | ERROR/EXPIRED (hỏng).
 * timeoutMs mặc định ~5 phút (reel xử lý có thể lâu).
 */
export async function pollContainer(CFG, containerId, { timeoutMs = 300000, intervalMs = 5000, onTick } = {}) {
  const t0 = Date.now();
  for (;;) {
    const j = await graphGet(CFG, containerId, { fields: "status_code,status" });
    const code = j.status_code || "";
    if (onTick) onTick(code, j.status || "");
    if (code === "FINISHED" || code === "PUBLISHED") return code;
    if (code === "ERROR" || code === "EXPIRED") throw new Error(`Container ${code}: ${j.status || ""}`);
    if (Date.now() - t0 > timeoutMs) throw new Error(`Chờ xử lý quá ${Math.round(timeoutMs / 1000)}s (status_code=${code}).`);
    await sleep(intervalMs);
  }
}

/** Xuất bản container đã FINISHED. Trả về ig media id. */
export async function publishContainer(CFG, containerId) {
  const j = await graphPost(CFG, `${CFG.igUserId}/media_publish`, { creation_id: containerId });
  if (!j.id) throw new Error(`media_publish thất bại: ${JSON.stringify(j)}`);
  return j.id;
}

export async function getPermalink(CFG, mediaId) {
  try { const j = await graphGet(CFG, mediaId, { fields: "permalink" }); return j.permalink || ""; }
  catch { return ""; }
}

// =====================================================================================
//  LARK BASE
// =====================================================================================
let TOKEN = null, TOKEN_EXP = 0;
export async function larkToken(CFG) {
  if (TOKEN && Date.now() < TOKEN_EXP) return TOKEN;
  const r = await fetch(`${CFG.larkDomain}/open-apis/auth/v3/tenant_access_token/internal`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: CFG.larkAppId, app_secret: CFG.larkAppSecret }),
  });
  const j = await r.json();
  if (j.code !== 0) throw new Error(`Lark token lỗi: ${j.code} ${j.msg}`);
  TOKEN = j.tenant_access_token; TOKEN_EXP = Date.now() + (j.expire - 120) * 1000;
  return TOKEN;
}

export async function larkApi(CFG, method, apiPath, body) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const token = await larkToken(CFG);
    const r = await fetch(`${CFG.larkDomain}${apiPath}`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json();
    if (j.code === 0) return j.data;
    if (j.code === 99991663 || j.code === 99991661) { TOKEN = null; continue; }
    if (r.status === 429 || j.code === 1254607 || j.code === 1254045) { await sleep(1200 * (attempt + 1)); continue; }
    throw new Error(`Lark ${apiPath} lỗi: ${j.code} ${j.msg}`);
  }
  throw new Error(`Lark ${apiPath}: hết lượt thử.`);
}

/** Tải attachment từ Lark về đĩa; trả về kích thước (bytes). */
export async function downloadAttachment(CFG, fileToken, destPath) {
  const token = await larkToken(CFG);
  const r = await fetch(`${CFG.larkDomain}/open-apis/drive/v1/medias/${fileToken}/download`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new Error(`Tải file từ Lark lỗi ${r.status}`);
  await new Promise((res, rej) => {
    const ws = fs.createWriteStream(destPath);
    Readable.fromWeb(r.body).pipe(ws); ws.on("finish", res); ws.on("error", rej);
  });
  return fs.statSync(destPath).size;
}

/**
 * Lấy LINK TẢI TẠM của 1 attachment Lark — link này mở được KHÔNG cần header auth
 * (đã kiểm chứng: HTTP 200 + trả đúng bytes ảnh), nên Instagram KÉO ĐƯỢC làm image_url.
 * Nhờ vậy đăng ảnh KHÔNG cần tự host công khai: cứ đính ảnh vào Lark là đủ.
 * Link có hạn (~24h) nhưng Instagram tải ngay lúc tạo container nên không ảnh hưởng.
 */
export async function getTmpDownloadUrl(CFG, fileToken) {
  const d = await larkApi(CFG, "GET",
    `/open-apis/drive/v1/medias/batch_get_tmp_download_url?file_tokens=${encodeURIComponent(fileToken)}`);
  const url = (d.tmp_download_urls || [])[0]?.tmp_download_url;
  if (!url) throw new Error("Lark không trả tmp_download_url cho file này (file_token sai hoặc thiếu quyền drive?).");
  return url;
}

export async function listAllRecords(CFG, tableId) {
  const out = []; let pt = null;
  do {
    const qs = new URLSearchParams({ page_size: "200" });
    if (pt) qs.set("page_token", pt);
    const d = await larkApi(CFG, "GET", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${tableId}/records?${qs}`);
    out.push(...(d.items || [])); pt = d.has_more ? d.page_token : null;
  } while (pt);
  return out;
}

export const updateRecord = (CFG, tableId, recordId, fields) =>
  larkApi(CFG, "PUT", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${tableId}/records/${recordId}`, { fields });
