# 03 — Tạo 3 bảng + lấy token dài hạn

## 1. Điền config để chạy trên máy
```bash
cd .claude/skills/hmh-AIOS-sync-instagram-lark/scripts
cp config.example.json config.local.json
```
Điền: `larkAppId`, `larkAppSecret`, `appToken` (Base ID), `metaAppId`, `metaAppSecret`.

> 🔒 `config.local.json` **đã nằm trong .gitignore** — tuyệt đối không commit.

## 2. Tạo 3 bảng (idempotent — chạy lại không tạo trùng)
```bash
node setup-tables.mjs
```
In ra 3 `table_id` → dán vào `config.local.json` **và** GitHub Variables:
```
TABLE_MEDIA   (17.1 Data Instagram)
TABLE_POST    (17.2 Đăng bài Instagram)
TABLE_PROFILE (17.3 Profile Instagram)
```
Bảng đã có sẵn mà thiếu cột → script **bổ sung cột**, không đụng cột cũ.

## 3. Lấy token dài hạn
Lấy **short-lived user token** ở Graph API Explorer (xem `02-tao-app-meta-instagram.md`), rồi:

```bash
# Đổi long-lived + liệt kê Page/IG đang quản lý
node get-instagram-token.mjs exchange "<short_user_token>"

# Chốt Page có IG Business → lưu accessToken (Page token) + igUserId + pageId vào config
node get-instagram-token.mjs use <pageId>
```

Chỉ dò xem có Page/IG nào (không đổi token):
```bash
node get-instagram-token.mjs discover
```

> ⚠️ **Lệnh `discover`/`exchange` IN Page token ra màn hình.** Nếu chạy trong CI/log dùng chung,
> token sẽ lọt vào log. Chạy ở máy cá nhân, hoặc dùng `refresh-token.mjs` (chỉ ghi vào config,
> không in token).

## 4. Nghiệm thu
```bash
node check-setup.mjs
```
Phải **xanh hết**. Nó kiểm 8 mắt xích:
config → Lark token → Base + 3 bảng → hạn/scope token → IG Business → hạn mức đăng.

Mẫu kết quả đúng:
```
✔ token hợp lệ (is_valid)
· loại token: PAGE
✔ token KHÔNG hết hạn (expires_at=0)
✔ data access còn ~89 ngày (tới 2026-10-14)
✔ scope instagram_basic / instagram_content_publish / instagram_manage_insights / pages_show_list
✔ IG @xxx — N follower, M bài
✔ đã dùng 0/100 lượt đăng trong 24h
```

## 5. Chạy thử
```bash
node sync-profile-instagram.mjs        # profile -> 17.3
node sync-instagram-lark.mjs --limit 5 # thử 5 bài -> 17.1
node sync-instagram-lark.mjs           # full
```

## 💡 Mẹo test ĐĂNG mà không để lại dấu vết
Instagram tải media ở bước **tạo container**, không phải bước publish. Nên muốn kiểm tra
media/đường truyền mà **không đăng gì lên tường**: tạo container rồi **đừng gọi `media_publish`** —
container bỏ không tự hết hạn sau 24h.

Rất quan trọng vì **Instagram KHÔNG có API xoá bài** — publish nhầm là phải mở app xoá tay.
