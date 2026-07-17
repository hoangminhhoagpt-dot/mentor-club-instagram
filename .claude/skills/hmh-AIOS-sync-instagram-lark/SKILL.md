---
name: hmh-AIOS-sync-instagram-lark
description: >
  Kéo MEDIA và PROFILE của một tài khoản Instagram BUSINESS/CREATOR về Lark Base qua Instagram Graph API (Meta).
  Bảng "17.1 Data Instagram": loại media, caption, permalink, like, comment, reach, saved, shares, views, thời
  gian đăng, thumbnail (upload thật thành attachment). Bảng "17.3 Profile Instagram": follower, following, số bài,
  avatar, bio, website. UPSERT theo media_id / ig_user_id nên chạy lại không tạo bản trùng. Kèm script TỰ TẠO 3
  bảng đúng schema, lấy token, và check-setup dò tài khoản.
  Dùng khi người dùng muốn: kéo dữ liệu bài Instagram về Lark Base, đồng bộ Instagram vào Larkbase,
  lấy follower/profile Instagram, cập nhật số liệu kênh Instagram.
  Kích hoạt khi có từ: kéo instagram về lark, sync instagram lark, dữ liệu bài instagram, profile instagram,
  follower instagram, đồng bộ instagram larkbase, media instagram vào bảng, insight instagram.
---

# Skill: Đồng bộ Instagram → Lark Base (media + profile)

Gọi **Instagram Graph API** (nền tảng Meta) lấy toàn bộ media + thông tin tài khoản, ghi vào Lark Base theo
**upsert** (media khớp `media_id`, profile khớp `ig_user_id`) — chạy lại chỉ cập nhật, không nhân bản.

Đây là chiều ĐỒNG BỘ. Chiều ĐĂNG (Lark → Instagram) là skill **`hmh-AIOS-dang-instagram`** — dùng chung
Meta app + token với skill này qua khoá `tokenFile`.

## ⚠️ BẮT BUỘC — điều kiện dùng được API (đọc trước)
- Tài khoản Instagram phải là **Business** hoặc **Creator** (KHÔNG dùng được với tài khoản cá nhân).
- IG đó phải **liên kết với một Facebook Page**.
- Có một **Meta App** (developers.facebook.com) đã thêm sản phẩm **Instagram Graph API** và các quyền:
  `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`
  (thêm `instagram_content_publish` nếu dùng luôn chiều đăng).
- **`check-setup.mjs` sẽ tự dò đủ 6 điều kiện này và chỉ đúng chỗ thiếu** — chạy đầu tiên khi chưa chắc tài khoản.

## Nguồn / chuẩn kỹ thuật
- `GET /{ig-user-id}/media?fields=id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count`
  — phân trang qua `paging.next`.
- `GET /{ig-media-id}/insights?metric=reach,saved,shares,views` — **metric đổi theo loại media & version Graph**;
  `lib.mjs` thử từ đầy đủ → giảm dần → bỏ qua (best-effort), thiếu thì để trống cột.
- `GET /{ig-user-id}?fields=username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url`.
- **Token dài hạn**: đổi short-lived user token → long-lived (~60 ngày) bằng `fb_exchange_token`, rồi lấy
  **Page access token** (Page token phái sinh từ long-lived user token thường không hết hạn).
- Ảnh CDN của Instagram (`media_url`/`thumbnail_url`/`profile_picture_url`) **có hạn** → phải upload thật vào Lark
  thành attachment (`drive/v1/medias/upload_all`, `parent_type=bitable_image`), không lưu URL.

## Quy trình
```bash
cd .claude/skills/hmh-AIOS-sync-instagram-lark/scripts
cp config.example.json config.local.json     # điền larkAppId/Secret, appToken, metaAppId/Secret

node setup-tables.mjs                         # tạo 3 bảng (17.1 / 17.2 / 17.3), in ra table_id → dán vào config
# Lấy short-lived user token ở Graph API Explorer (đủ scope), rồi:
node get-instagram-token.mjs exchange "<short_user_token>"   # đổi long-lived + liệt kê Page/IG
node get-instagram-token.mjs use <pageId>                    # chốt Page có IG Business → lưu config
node check-setup.mjs                          # 🩺 dò 8 mắt xích, chỉ đúng chỗ sai

node sync-profile-instagram.mjs               # profile -> 17.3
node sync-instagram-lark.mjs --limit 5        # thử 5 media -> 17.1
node sync-instagram-lark.mjs                  # full sync
```
Cờ (media): `--limit N` · `--no-insights` (bỏ qua reach/saved/shares/views cho nhanh) · `--refresh-thumbs` · `--dry` · `--config path`
Cờ (profile): `--append` (lưu lịch sử theo ngày thay vì ghi đè) · `--dry`

## 🔑 Token vĩnh viễn — System User (KHUYẾN NGHỊ cho máy chạy tự động)
Meta có **2 đồng hồ** trên token, phải phân biệt:
| Đồng hồ | Ý nghĩa | Tự động gia hạn được? |
|---|---|---|
| `expires_at` | hạn của bản thân token | ✅ có — `refresh-token.mjs` tự đổi (`fb_exchange_token`) |
| `data_access_expires_at` | **~90 ngày** quyền truy cập dữ liệu | ❌ **KHÔNG** — Meta bắt buộc con người authorize lại |

⚠️ Page token phái sinh từ long-lived user token có `expires_at=0` (không hết hạn) **nhưng vẫn dính vòng 90 ngày**
của `data_access_expires_at` → cứ ~3 tháng lại chết nếu không xử lý.

**Cách thoát vĩnh viễn: dùng SYSTEM USER TOKEN** (token dành cho server-to-server, **không có vòng 90 ngày**).
Làm 1 lần, không phải đụng lại:
1. Vào **business.facebook.com** → chọn Business Manager sở hữu Page → **Business Settings**.
2. **Users → System Users → Add** → đặt tên (vd `lark-instagram-bot`) → role **Admin**.
3. **Add Assets → Pages** → chọn Page đã link IG → bật **Manage Page** (toàn quyền).
   (Hoặc **Assets → Instagram accounts** → chọn IG → Manage.)
4. **Generate New Token** → chọn đúng **App** (trùng `metaAppId` trong config) → tick scope:
   `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`,
   `pages_show_list`, `pages_read_engagement`, `business_management` → **Token expiration: Never**.
5. Dán token vào `accessToken` trong `config.local.json` → chạy `node check-setup.mjs`.
   Đúng thì `debug_token` trả **`expires_at=0` VÀ không có `data_access_expires_at`** → không bao giờ phải gia hạn.

> Điều kiện: Page phải thuộc một Business Manager. Kiểm tra: `GET /{pageId}?fields=business`.

## Tự động canh token
```bash
node refresh-token.mjs           # chạy trước mỗi lần sync, hoặc cron hằng tuần
```
- Tự gia hạn `expires_at` khi còn <7 ngày (không in token ra log).
- `data_access_expires_at` còn <14 ngày → in cảnh báo + **exit code 2** để cron/GitHub Actions bắt được mà báo bạn.
- Exit 0 = ổn, không phải làm gì.

## Gotcha
- **`media_type` vs `media_product_type`**: `media_type` = IMAGE/VIDEO/CAROUSEL_ALBUM; `media_product_type` =
  FEED/REELS/STORY/AD. `views` (plays) chỉ có ở REELS/VIDEO.
- **Story** biến mất sau 24h → chỉ đồng bộ được khi còn sống.
- **reach/saved/shares/views để trống**? Tài khoản mới/ít tương tác hoặc thiếu scope `instagram_manage_insights`
  → chạy `check-setup.mjs` xem scope. Insight là best-effort, không có KHÔNG chặn sync.
- **Token hết hạn (~60 ngày)**: `check-setup.mjs` báo số ngày còn lại; chạy lại `get-instagram-token.mjs` để làm mới.
- Lark `91403` → app Lark chưa được cấp quyền sửa Base (thêm app làm cộng tác viên "Có thể chỉnh sửa").

## Tham chiếu
- `scripts/lib.mjs` — Graph API (token/discover/media/insights/profile) + Lark helpers.
- `scripts/setup-tables.mjs` — tạo / nâng cấp 3 bảng.
- `scripts/get-instagram-token.mjs` — đổi long-lived token + dò Page/IG (`exchange` · `discover` · `use`).
  ⚠️ In Page token ra màn hình → có thể bị guardrail chặn. Khi cần tự động, dùng `refresh-token.mjs` (chỉ ghi vào config).
- `scripts/refresh-token.mjs` — 🔄 canh & tự gia hạn token; exit 2 nếu cần con người.
- `scripts/check-setup.mjs` — 🩺 kiểm tra cấu hình (chạy đầu tiên khi có lỗi).
- `scripts/sync-instagram-lark.mjs` · `scripts/sync-profile-instagram.mjs`
