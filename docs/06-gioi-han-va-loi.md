# 06 — Giới hạn & lỗi hay gặp

## 🔑 Token — cái bẫy 90 ngày (quan trọng nhất khi vận hành lâu dài)

Meta có **2 đồng hồ** trên token. Nhầm cái này là hệ thống chết giữa chừng mà không hiểu vì sao:

| Đồng hồ | Ý nghĩa | Tự động gia hạn? |
|---|---|---|
| `expires_at` | hạn của bản thân token | ✅ `refresh-token.mjs` tự đổi (`fb_exchange_token`) |
| `data_access_expires_at` | **~90 ngày** quyền truy cập dữ liệu | ❌ **KHÔNG** — Meta bắt buộc con người authorize lại |

Page token phái sinh từ long-lived user token có `expires_at = 0` → `check-setup` báo
**"token KHÔNG hết hạn"**. Đúng, nhưng **vẫn chết sau ~90 ngày** vì đồng hồ thứ 2.
`fb_exchange_token` **KHÔNG reset** được nó — đây là cơ chế quyền riêng tư, không phải giới hạn kỹ thuật.

Hết hạn → mọi lệnh báo:
```
[190/463] Error validating access token: Session has expired on ...
```

### ✅ Thoát vĩnh viễn: SYSTEM USER TOKEN (làm 1 lần, ~5 phút)
Token dành cho server-to-server — **không hết hạn VÀ không có vòng 90 ngày**.

**Điều kiện:** Page phải thuộc một Business Manager. Kiểm tra: `GET /{pageId}?fields=business`.

1. **business.facebook.com** → chọn BM sở hữu Page → **Business Settings**
2. **Users → System Users → Add** → tên (vd `lark-instagram-bot`) → role **Admin**
3. **Add Assets → Pages** → chọn Page đã link IG → bật **Manage Page** (toàn quyền)
4. **Generate New Token** → chọn **đúng app** (trùng `META_APP_ID`) → tick scope:
   `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`,
   `pages_show_list`, `pages_read_engagement`, `business_management`
   → **Token expiration: Never**
5. Dán vào Secret `IG_ACCESS_TOKEN` → chạy `check-setup.mjs`.
   Đúng thì `debug_token` trả **`expires_at=0`** VÀ **không có `data_access_expires_at`**.

> 💡 Khi bàn giao học viên/khách: **nên làm System User ngay từ đầu**. Bắt khách authorize lại mỗi
> 90 ngày là điểm gãy vận hành lớn nhất của bộ này.

### Lưới an toàn đã có sẵn
```bash
node .claude/skills/hmh-AIOS-sync-instagram-lark/scripts/refresh-token.mjs
```
Đã chạy sẵn trong workflow `sync-instagram` mỗi lần sync:
- Tự gia hạn `expires_at` khi còn <7 ngày (ghi vào config, **không in token**).
- `data_access` còn <14 ngày → cảnh báo + **exit 2** → log Actions báo đỏ, không chết âm thầm.

---

## Giới hạn nghiệp vụ (không lập trình vượt được)

| Việc | Giới hạn |
|---|---|
| Đăng bài | **50–100 bài / 24h** tuỳ tài khoản (`content_publishing_limit` xem số thật) |
| **Xoá bài** | ❌ **Instagram KHÔNG có API xoá** — đăng nhầm phải mở app xoá tay |
| Reel | MP4/MOV, dọc 9:16, 3s–15 phút, < ~1GB |
| Ảnh | JPEG, tỉ lệ 4:5 – 1.91:1 |
| Story | sống 24h → chỉ đồng bộ được khi còn |
| Insight | `views` chỉ có ở Reel/video (ảnh luôn trống — đúng logic) |

### Ảnh & Reel đều KHÔNG cần host web
- **Reel:** upload binary thẳng (resumable) từ file trong Lark.
- **Ảnh:** Instagram bắt buộc kéo theo `image_url`, nhưng script tự sinh **link tải tạm của Lark**
  (`batch_get_tmp_download_url`) — link ký sẵn, mở được không cần header auth → Meta cURL được.
  Link sống ~24h; Instagram kéo ngay lúc tạo container nên không ảnh hưởng.
- Cột `Link ảnh công khai` chỉ là **tuỳ chọn ghi đè** khi muốn kéo từ CDN riêng.

---

## Bảng lỗi → cách sửa

| Lỗi | Nguyên nhân | Sửa |
|---|---|---|
| `Cannot get application info due to a system error` | Dùng **Instagram App ID** thay vì **App ID** ở Settings → Basic | Lấy đúng App ID ở Settings → Basic |
| `The access token does not belong to application <id>` | Token sinh từ **app khác** | Vào Graph Explorer chọn **đúng app** rồi generate lại |
| `[190/463] Session has expired` | Token ngắn hạn hết hạn, hoặc **data access hết 90 ngày** | Đổi long-lived; hoặc chuyển **System User token** |
| `IG @... không đọc được` | IG chưa Business/chưa link Page/token sai Page | `get-instagram-token.mjs discover` xem Page nào có IG |
| Lark `91403` | App Lark chưa có quyền sửa Base | Base → "..." → Thêm cộng tác viên → app → **Có thể chỉnh sửa** |
| Lark `1061004` | Thiếu scope drive | Cấp quyền drive cho app Lark |
| `reach/saved/shares` trống | Thiếu `instagram_manage_insights`, hoặc tài khoản mới ít tương tác | `check-setup.mjs` xem scope. Insight là best-effort, **không chặn sync** |
| Dispatch trả 204 nhưng Actions không chạy | Repo **fork chưa bấm Enable workflows** | Vào tab Actions bấm enable (API không phát hiện được lỗi này) |
| `content_publishing_limit` đầy | Vượt hạn mức 24h | Chờ qua 24h |
