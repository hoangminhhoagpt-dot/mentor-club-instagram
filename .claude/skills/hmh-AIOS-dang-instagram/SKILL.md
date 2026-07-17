---
name: hmh-AIOS-dang-instagram
description: >
  Đăng bài lên Instagram Business/Creator TỪ bảng Lark Base "17.2 Đăng bài Instagram" qua Instagram
  Content Publishing API (Meta Graph). ĐĂNG THEO NÚT BẤM: người dùng tick ô "Đăng ngay" trên một dòng
  → Lark Automation gọi HTTP kèm record_id → script đăng ĐÚNG dòng đó. Reel (video): Resumable Upload đẩy
  binary thẳng từ Lark, LÊN TƯỜNG thật (khác TikTok chỉ vào hộp thư). Ảnh feed: tự sinh link tải tạm của Lark
  cho Instagram kéo về — chỉ cần đính file vào bảng, KHÔNG phải tự host ở đâu.
  Ghi Media ID + link bài + trạng thái ngược lại bảng, tự bỏ tick để không đăng lặp.
  Dùng khi người dùng muốn: đăng Reel/ảnh Instagram từ Lark Base, đẩy bài lên Instagram từ bảng, dựng bộ đăng
  Instagram cho học viên/khách. KHÔNG dùng để LẤY số liệu → đó là hmh-AIOS-sync-instagram-lark.
  Kích hoạt khi có từ: đăng instagram từ lark, đăng reel instagram, đăng ảnh instagram, upload instagram từ
  larkbase, bảng đăng bài instagram, đẩy bài lên instagram, nút đăng instagram, tự động đăng instagram.
---

# Skill: Đăng bài Instagram từ Lark Base (Reel + Ảnh)

Từ bảng "17.2 Đăng bài Instagram" → **đẩy lên Instagram Business** → ghi kết quả về bảng.

> Dùng CHUNG Meta app + token dài hạn với skill `hmh-AIOS-sync-instagram-lark` qua khoá `tokenFile`.
> Bảng 17.2 do `setup-tables.mjs` của skill sync tạo (gồm ô tick "Đăng ngay").

## Cách kích hoạt — NÚT BẤM
- Người dùng tick ô **`Đăng ngay`** trên một dòng bảng 17.2.
- Lark Automation bắt sự kiện → gọi HTTP kèm **`record_id`** → script đăng **đúng dòng đó**.
- Chống trùng: dòng đã có **`Media ID`** thì bỏ qua (trừ `--force`). Đăng xong (kể cả lỗi) **tự bỏ tick**.
- Không truyền `record_id` → quét bảng, đăng mọi dòng **có tick** và **chưa có Media ID**.

## Hai loại đăng (khác nhau về kỹ thuật — QUAN TRỌNG)
| Loại | Nguồn media | Cách đăng | Kết quả |
|---|---|---|---|
| **Reel** | file ở cột **`Video`** (attachment) | **Resumable Upload** — tải video từ Lark rồi đẩy binary thẳng lên IG | Reel **lên tường thật**, tự động |
| **Ảnh** | file ở cột **`Ảnh`** (attachment) | script **tự sinh link tải tạm của Lark** → truyền `image_url` để IG kéo về | Ảnh feed lên tường thật |

**Cả 2 loại đều chỉ cần đính file vào Lark — KHÔNG phải tự host ở đâu.**

Cơ chế ảnh (đã kiểm chứng thật): Instagram bắt buộc kéo ảnh theo `image_url` (không nhận binary như video), mà
Lark có API `drive/v1/medias/batch_get_tmp_download_url` trả link tải **mở được KHÔNG cần header auth**
(test: HTTP 200, `image/jpeg`, đúng bytes ảnh) → Instagram tải được. Link tạm sống ~24h nhưng IG kéo ngay lúc tạo
container nên không ảnh hưởng. Cột **`Link ảnh công khai`** giờ chỉ là **TUỲ CHỌN ghi đè** — dán URL vào đó khi
muốn IG kéo từ CDN riêng của bạn thay vì từ Lark.

## Điều kiện (giống skill sync + thêm 1 quyền)
- IG **Business/Creator** liên kết Facebook Page; Meta app có **`instagram_content_publish`** (ngoài các scope đọc).
- Đăng bài bị **giới hạn 50 bài / 24h / tài khoản** (hạn mức Instagram). `check-setup.mjs` (skill sync) xem hạn mức.

## Nguồn / chuẩn kỹ thuật
- **Reel resumable**: `POST /{ig-user-id}/media` (`media_type=REELS&upload_type=resumable`) → `{ id, uri }`;
  `POST {uri}` header `Authorization: OAuth <token>`, `offset`, `file_size` (đẩy binary);
  `GET /{container}?fields=status_code` poll đến `FINISHED`; `POST /{ig-user-id}/media_publish` (`creation_id`).
- **Ảnh**: `POST /{ig-user-id}/media` (`image_url=<public>&caption=...`) → container → `media_publish`.
- Reel xử lý có thể lâu (poll tới ~5 phút). Ảnh thường xong ngay.

## Quy trình
```bash
cd .claude/skills/hmh-AIOS-dang-instagram/scripts
cp config.example.json config.local.json      # điền larkApp*, appToken, tablePost, metaApp*, giữ tokenFile trỏ về skill sync

node post-instagram.mjs --dry-run              # xem sẽ đăng dòng nào, loại gì
node post-instagram.mjs --record-id recXXX     # đăng đúng 1 dòng (chế độ nút bấm)
node post-instagram.mjs --limit 1              # đăng 1 dòng có tick
node post-instagram.mjs                        # đăng hết dòng có tick
```
Cờ: `--record-id recXXX` · `--limit N` · `--dry-run` · `--force` (đăng lại dòng đã có Media ID)

## Gotcha
- **Loại trống** → script tự dò: có file `Video` = Reel; có file `Ảnh` / `Link ảnh công khai` = Ảnh. Không dò được → ghi "Lỗi".
- **Reel định dạng**: MP4/MOV, dọc 9:16, 3s–15 phút, < ~1GB. Sai định dạng → IG báo lỗi ở bước poll (ghi vào "Ghi chú lỗi").
- **Ảnh**: JPEG, tỉ lệ 4:5–1.91:1.
- **`content_publishing_limit`** đầy → chờ qua 24h. **`instagram_content_publish` thiếu** → cấp lại quyền token.
- **⚠️ `data_access_expires_at` ~90 ngày**: token Page KHÔNG hết hạn (`expires_at=0`) nhưng Meta khoá *data access*
  sau ~90 ngày → mọi lệnh báo lỗi 190. Khi đó vào Graph API Explorer tạo token mới (đúng app trong `metaAppId`)
  rồi chạy lại luồng lấy token. `check-setup.mjs` (skill sync) báo trước số ngày còn lại.
- Muốn đăng lại 1 bài: xoá "Media ID" rồi tick lại "Đăng ngay" (hoặc `--force`).

## Tham chiếu
- `scripts/post-instagram.mjs` — script đăng chính (Reel resumable + Ảnh URL).
- `scripts/lib.mjs` — Content Publishing API (container/upload/poll/publish) + Lark (download attachment).
- Bảng 17.2 tạo bằng `../hmh-AIOS-sync-instagram-lark/scripts/setup-tables.mjs`.
- Token/kiểm tra: dùng `../hmh-AIOS-sync-instagram-lark/scripts/get-instagram-token.mjs` và `check-setup.mjs`.
