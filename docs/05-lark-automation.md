# 05 — Nối nút bấm trong Lark Base (đăng theo record_id)

Mục tiêu: người dùng **tick ô "Đăng ngay"** trên 1 dòng bảng `17.2` → GitHub Actions đăng **đúng dòng đó**.

## Cách hoạt động
```
Lark 17.2: tick "Đăng ngay"
   │  Lark Automation bắt sự kiện, gọi HTTP kèm record_id
   ▼
GitHub repository_dispatch (event_type = dang-instagram)
   ▼
post-instagram.mjs --record-id recXXX
   │  Reel: tải video từ Lark → resumable upload → publish
   │  Ảnh : sinh link tải tạm Lark → image_url → publish
   ▼
Ghi ngược 17.2: Media ID + Link bài + Trạng thái, TỰ BỎ TICK
```
Tự bỏ tick (kể cả khi lỗi) → automation **không lặp vô hạn**.
Dòng đã có **Media ID** thì bỏ qua → **không đăng trùng**.

## Cài Automation trong Lark Base
1. Mở Base → bảng **17.2 Đăng bài Instagram** → **Automation** → *Tạo quy trình mới*.
2. **Trigger:** *Khi bản ghi được cập nhật* → chọn trường **`Đăng ngay`** → điều kiện **= đã tick (true)**.
3. **Action:** *Gửi yêu cầu HTTP*
   - **Method:** `POST`
   - **URL:** `https://api.github.com/repos/<user>/<repo>/dispatches`
   - **Headers:**
     ```
     Authorization: Bearer <PAT classic scope repo>
     Accept: application/vnd.github+json
     Content-Type: application/json
     ```
   - **Body:**
     ```json
     {
       "event_type": "dang-instagram",
       "client_payload": { "record_id": "{{record_id}}" }
     }
     ```
     > Chèn `record_id` bằng biến của Lark (chọn trường **Record ID** trong trình chèn biến).
4. Bật quy trình → tick thử 1 dòng → xem tab **Actions** trên GitHub.

## Nút "Đồng bộ ngay" (tuỳ chọn)
Tương tự nhưng:
```json
{"event_type":"sync-instagram","client_payload":{}}
```
Có thể thêm `"limit":"5"` để thử nhanh.

## Nghiệm thu
| Dấu hiệu | Ý nghĩa |
|---|---|
| Lark log HTTP trả **204** | gọi thành công |
| Actions có run mới | workflow nhận được |
| 17.2 có **Media ID** + **Link bài**, tick tự bỏ | đăng xong |
| 17.2 Trạng thái = **Lỗi** + **Ghi chú lỗi** | đọc lý do ngay tại dòng đó |

## Lỗi hay gặp
- **Không có gì xảy ra, Actions trống** → sai `event_type`, hoặc PAT thiếu scope `repo` (403), hoặc
  repo là **fork chưa bấm Enable workflows** (dispatch trả 204 nhưng **không chạy gì** — API không báo lỗi).
- **Đăng lặp** → automation trigger sai điều kiện (phải là *đã tick*), hoặc script không bỏ tick được
  (kiểm tra app Lark có quyền **sửa** bảng).
- **`{{record_id}}` ra rỗng** → chưa chèn đúng biến Record ID của Lark.
