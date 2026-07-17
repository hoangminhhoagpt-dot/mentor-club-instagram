/**
 * hmh-AIOS-sync-instagram-lark — thư viện dùng chung
 * Config loader + Instagram Graph API (Meta) helpers + Lark Base helpers.
 * Node >= 18, zero-dependency.
 *
 * ⚠️ Instagram Graph API CHỈ chạy với tài khoản Instagram BUSINESS/CREATOR đã liên kết một
 *    Facebook Page. Tài khoản cá nhân KHÔNG dùng được API. Xem check-setup.mjs để tự dò.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONFIG = path.join(__dirname, "config.local.json");

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const num = (v) => (v == null || v === "" ? undefined : Number(v));

export function loadConfig(configPath = DEFAULT_CONFIG) {
  let CFG = {};
  try { CFG = JSON.parse(fs.readFileSync(configPath, "utf8")); } catch { /* dùng ENV */ }
  const E = process.env;
  CFG.__path        = configPath;
  CFG.larkDomain    = E.LARK_DOMAIN        || CFG.larkDomain || "https://open.larksuite.com";
  CFG.larkAppId     = E.LARK_APP_ID        || CFG.larkAppId;
  CFG.larkAppSecret = E.LARK_APP_SECRET    || CFG.larkAppSecret;
  CFG.appToken      = E.LARK_BASE_ID       || CFG.appToken;
  CFG.tableMedia    = E.TABLE_MEDIA        || CFG.tableMedia;
  CFG.tableProfile  = E.TABLE_PROFILE      || CFG.tableProfile;
  CFG.tablePost     = E.TABLE_POST         || CFG.tablePost;   // dùng bởi setup-tables/check-setup

  // ---- Meta / Instagram ----
  CFG.graphVersion  = E.IG_GRAPH_VERSION   || CFG.graphVersion || "v21.0";
  CFG.metaAppId     = E.META_APP_ID        || CFG.metaAppId;
  CFG.metaAppSecret = E.META_APP_SECRET    || CFG.metaAppSecret;
  CFG.igUserId      = E.IG_USER_ID         || CFG.igUserId;    // instagram_business_account.id
  CFG.pageId        = E.FB_PAGE_ID         || CFG.pageId;
  CFG.accessToken   = E.IG_ACCESS_TOKEN    || CFG.accessToken; // long-lived Page/User token

  // Kho token dùng chung: 2 skill (sync + đăng) chung 1 Meta app + 1 token dài hạn.
  // "tokenFile" trỏ về config của skill kia -> chỉ giữ token ở MỘT nơi, không lệch nhau.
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

/** Ghi vài khoá vào config.local.json (giữ nguyên phần còn lại). */
export function patchConfig(patch, configPath = DEFAULT_CONFIG) {
  let obj = {};
  try { obj = JSON.parse(fs.readFileSync(configPath, "utf8")); } catch {}
  Object.assign(obj, patch);
  fs.writeFileSync(configPath, JSON.stringify(obj, null, 2) + "\n");
}

// =====================================================================================
//  META GRAPH API
// =====================================================================================
export const graphBase = (CFG) => `https://graph.facebook.com/${CFG.graphVersion}`;

/** GET graph, ném lỗi có message rõ ràng nếu API trả error. */
export async function graphGet(CFG, pathOrUrl, params = {}) {
  const at = CFG.accessToken;
  let url;
  if (/^https?:\/\//.test(pathOrUrl)) url = new URL(pathOrUrl);
  else url = new URL(`${graphBase(CFG)}/${pathOrUrl.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  if (!url.searchParams.get("access_token") && at) url.searchParams.set("access_token", at);

  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, { method: "GET" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) {
      const e = j.error || {};
      // 4 = rate limit, 17/32/613 = user/app rate limit, 1/2 = tạm thời -> retry
      if ([1, 2, 4, 17, 32, 341, 613].includes(e.code) || r.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
      throw new Error(`Graph GET ${url.pathname} lỗi: [${e.code}/${e.error_subcode || 0}] ${e.message || r.status}`);
    }
    return j;
  }
  throw new Error(`Graph GET ${url.pathname}: hết lượt thử (rate limit?).`);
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

/** Đổi short-lived user token -> long-lived (~60 ngày). */
export async function exchangeLongLived(CFG, shortToken) {
  const u = new URL(`${graphBase(CFG)}/oauth/access_token`);
  u.searchParams.set("grant_type", "fb_exchange_token");
  u.searchParams.set("client_id", CFG.metaAppId);
  u.searchParams.set("client_secret", CFG.metaAppSecret);
  u.searchParams.set("fb_exchange_token", shortToken);
  const r = await fetch(u);
  const j = await r.json();
  if (j.error) throw new Error(`Đổi long-lived token lỗi: ${j.error.message}`);
  return j; // { access_token, token_type, expires_in }
}

/** debug_token: xem token còn hạn, scope, app đúng không. Cần app access token (app_id|app_secret). */
export async function debugToken(CFG, token = CFG.accessToken) {
  const appAt = `${CFG.metaAppId}|${CFG.metaAppSecret}`;
  const u = new URL(`${graphBase(CFG)}/debug_token`);
  u.searchParams.set("input_token", token);
  u.searchParams.set("access_token", appAt);
  const r = await fetch(u);
  const j = await r.json();
  if (j.error) throw new Error(`debug_token lỗi: ${j.error.message}`);
  return j.data || {}; // { is_valid, scopes, expires_at, data_access_expires_at, app_id, ... }
}

/**
 * Dò các Page mà token quản lý + IG Business account liên kết mỗi Page.
 * Trả về mảng { pageId, pageName, pageToken, igUserId, igUsername }.
 */
export async function discoverPages(CFG) {
  const j = await graphGet(CFG, "me/accounts", {
    fields: "id,name,access_token,instagram_business_account{id,username}",
    limit: 100,
  });
  const out = [];
  for (const p of j.data || []) {
    out.push({
      pageId: p.id,
      pageName: p.name,
      pageToken: p.access_token,
      igUserId: p.instagram_business_account?.id || "",
      igUsername: p.instagram_business_account?.username || "",
    });
  }
  return out;
}

// ---------- Instagram: profile ----------
const PROFILE_FIELDS = [
  "username", "name", "biography", "website",
  "followers_count", "follows_count", "media_count", "profile_picture_url",
];
export async function getIgProfile(CFG) {
  requireKeys(CFG, ["igUserId", "accessToken"]);
  return graphGet(CFG, CFG.igUserId, { fields: PROFILE_FIELDS.join(",") });
}

// ---------- Instagram: media list ----------
// like_count/comments_count nằm SẴN trên media node (đáng tin). Insight (reach/saved/shares/views)
// lấy riêng, best-effort (metric đổi theo loại media & version -> bọc try/catch, thiếu thì để trống).
const MEDIA_FIELDS = [
  "id", "caption", "media_type", "media_product_type", "media_url", "thumbnail_url",
  "permalink", "timestamp", "like_count", "comments_count",
];

export async function listAllMedia(CFG, limit = 0, onPage) {
  requireKeys(CFG, ["igUserId", "accessToken"]);
  const out = [];
  let url = `${CFG.igUserId}/media`;
  let params = { fields: MEDIA_FIELDS.join(","), limit: 50 };
  do {
    const j = await graphGet(CFG, url, params);
    const items = j.data || [];
    out.push(...items);
    if (onPage) onPage(items.length, out.length);
    const next = j.paging?.next;
    if (limit && out.length >= limit) break;
    if (next) { url = next; params = {}; await sleep(250); } else break;
  } while (true);
  return limit ? out.slice(0, limit) : out;
}

/**
 * Insight cho 1 media — best-effort. Trả về object phẳng { reach, saved, shares, views }.
 * Metric khác nhau theo media_product_type; nếu Graph báo lỗi metric -> giảm dần rồi bỏ qua.
 */
export async function getMediaInsights(CFG, mediaId, productType) {
  const isVideo = productType === "REELS" || productType === "VIDEO";
  // thứ tự thử: đầy đủ -> chỉ reach -> bỏ. views chỉ có ở video/reels.
  const attempts = isVideo
    ? ["reach,saved,shares,views", "reach,saved,shares,plays", "reach"]
    : ["reach,saved,shares", "reach,saved", "reach"];
  for (const metric of attempts) {
    try {
      const j = await graphGet(CFG, `${mediaId}/insights`, { metric });
      const o = {};
      for (const row of j.data || []) {
        const key = row.name === "plays" ? "views" : row.name;
        const val = row.values?.[0]?.value;
        if (val != null) o[key] = val;
      }
      return o;
    } catch { /* thử metric ít hơn */ }
  }
  return {};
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

/** Tải ảnh/thumbnail từ URL rồi upload thật vào Lark thành attachment. */
export async function uploadThumb(CFG, imgUrl, fileName) {
  const ir = await fetch(imgUrl);
  if (!ir.ok) throw new Error(`Tải ảnh lỗi ${ir.status}`);
  const buf = Buffer.from(await ir.arrayBuffer());
  const token = await larkToken(CFG);
  const form = new FormData();
  form.append("file_name", fileName);
  form.append("parent_type", "bitable_image");
  form.append("parent_node", CFG.appToken);
  form.append("size", String(buf.length));
  form.append("file", new Blob([buf]), fileName);
  const r = await fetch(`${CFG.larkDomain}/open-apis/drive/v1/medias/upload_all`, {
    method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form,
  });
  const j = await r.json();
  if (j.code !== 0) throw new Error(`Upload media lỗi: ${j.code} ${j.msg}`);
  return j.data.file_token;
}

export async function listAllRecords(CFG, tableId) {
  const out = []; let pageToken = null;
  do {
    const qs = new URLSearchParams({ page_size: "500" });
    if (pageToken) qs.set("page_token", pageToken);
    const data = await larkApi(CFG, "GET", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${tableId}/records?${qs}`);
    out.push(...(data.items || []));
    pageToken = data.has_more ? data.page_token : null;
  } while (pageToken);
  return out;
}

export const createRecord = (CFG, tableId, fields) =>
  larkApi(CFG, "POST", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${tableId}/records`, { fields });
export const updateRecord = (CFG, tableId, recordId, fields) =>
  larkApi(CFG, "PUT", `/open-apis/bitable/v1/apps/${CFG.appToken}/tables/${tableId}/records/${recordId}`, { fields });
