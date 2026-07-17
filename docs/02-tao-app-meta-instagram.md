# 02 — Meta app + đưa Instagram về Business (phần dễ sai nhất)

## Bước 1 — Chuyển IG sang Business/Creator + link Facebook Page

> Tài khoản Instagram **cá nhân KHÔNG có API**. Không có cách nào lách.

Trên app Instagram (điện thoại):
1. **Settings → Account type and tools → Switch to professional account**
2. Chọn **Business** (hoặc Creator) → chọn danh mục.
3. **Settings → Account type and tools → Sharing to other apps → Facebook** → **liên kết đúng Facebook Page**.

Kiểm tra đã link chưa (không cần vào app):
```bash
node .claude/skills/hmh-AIOS-sync-instagram-lark/scripts/get-instagram-token.mjs discover
```
- Page có IG → in `✔ IG Business: @username (igUserId=...)`
- Page chưa link → in `✗ Page NÀY chưa liên kết tài khoản IG Business/Creator.`

## Bước 2 — Meta app

1. https://developers.facebook.com/apps → **Create App** (hoặc dùng app sẵn có).
2. Thêm sản phẩm **Instagram** / **Instagram Graph API**.
3. Vào **Settings → Basic** → copy **App ID** + **App Secret**.

### ⚠️ BẪY SỐ 1 — hai loại App ID
| Chỗ lấy | Tên hiển thị | Dùng cho |
|---|---|---|
| **Settings → Basic** | **App ID** | ✅ **`META_APP_ID`** — cái này |
| tab Instagram | *Instagram App ID* | ❌ KHÔNG dùng cho bộ này |

Lấy nhầm *Instagram App ID* → `debug_token` và `fb_exchange_token` báo:
```
Error validating application. Cannot get application info due to a system error.
```

## Bước 3 — Lấy token (Graph API Explorer)

1. https://developers.facebook.com/tools/explorer
2. **Meta App**: chọn **đúng app có App ID bạn khai ở `META_APP_ID`**.
3. **User or Page** = *User Token*.
4. **Add Permissions** — tick đủ:
   - `instagram_basic`
   - `instagram_content_publish`
   - `instagram_manage_insights`
   - `pages_show_list`
   - `pages_read_engagement`
   - `business_management`
5. **Generate Access Token** → đăng nhập → chọn **Page đã link IG** + **tài khoản IG**.
6. Copy token (`EAA...`).

### ⚠️ BẪY SỐ 2 — token phải sinh từ ĐÚNG app
Nếu ở Explorer bạn quên đổi app, token sẽ thuộc app khác → đổi long-lived báo:
```
The access token does not belong to application <META_APP_ID>
```
👉 Dấu hiệu nhận biết: token của **app khác nhau có tiền tố khác nhau** (vd `EAAL...` vs `EAAS...`).

### ⚠️ BẪY SỐ 3 — token Explorer chỉ sống ~1-2 giờ
Token vừa copy là **ngắn hạn**. Phải đổi sang dài hạn ngay (bước tiếp: `03-tao-bang-va-token.md`),
không là vài giờ sau chết với lỗi:
```
Error validating access token: Session has expired on ...
```

## Bước 4 — (Khuyến nghị mạnh) Đưa Page vào Business Manager
Để sau này dùng **System User token** (không bao giờ hết hạn — xem `06-gioi-han-va-loi.md`).
Kiểm tra Page đã thuộc BM chưa:
```
GET /{pageId}?fields=business
```
Có `business` → làm được System User token.
