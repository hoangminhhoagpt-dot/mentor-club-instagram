# mentor-club-instagram — Instagram ⇄ Lark Base

Bộ 2 chiều giữa **Instagram Business/Creator** và **Lark Base**, chạy trên **GitHub Actions**
(không cần bật máy, không cần server riêng).

| Chiều | Làm gì | Bảng Lark | Kích hoạt |
|---|---|---|---|
| **Đồng bộ** | Kéo bài + số liệu + profile về Base | `17.1 Data Instagram`, `17.3 Profile Instagram` | cron 08:00 VN · nút · HTTP |
| **Đăng** | Đăng Reel/ảnh từ Base **lên tường thật** | `17.2 Đăng bài Instagram` | tick "Đăng ngay" trên dòng |

> **Reel và ảnh đều chỉ cần ĐÍNH FILE vào Lark — KHÔNG phải host ảnh/video lên web.**
> Ảnh: script tự sinh link tải tạm của Lark cho Instagram kéo về. Reel: đẩy binary thẳng lên Meta.

---

## ⚠️ Đọc trước — 4 điều kiện BẮT BUỘC
Thiếu 1 trong 4 là **không chạy được**, không lập trình vượt qua được:

1. Instagram phải là **Business** hoặc **Creator** — tài khoản **cá nhân KHÔNG có API**.
2. IG phải **liên kết với một Facebook Page** (mọi lệnh đi qua Page).
3. Có **Meta App** (developers.facebook.com) đã thêm sản phẩm Instagram.
4. Người cấp quyền phải là **admin** của cả Page lẫn IG.

👉 Không chắc? Chạy `node .claude/skills/hmh-AIOS-sync-instagram-lark/scripts/check-setup.mjs` —
nó dò đủ 8 mắt xích và **chỉ đúng chỗ thiếu**.

---

## Cài cho khách mới (~20 phút)

| Bước | Việc | Tài liệu |
|---|---|---|
| 1 | Nhân bản Base mẫu → lấy **Base ID** | [docs/00-PHIEU-INPUT.md](docs/00-PHIEU-INPUT.md) |
| 2 | Tạo app Lark + cấp quyền **sửa Base** | [docs/01-tao-app-lark.md](docs/01-tao-app-lark.md) |
| 3 | Tạo Meta app + chuyển IG sang Business + link Page | [docs/02-tao-app-meta-instagram.md](docs/02-tao-app-meta-instagram.md) |
| 4 | Tạo 3 bảng + lấy token | [docs/03-tao-bang-va-token.md](docs/03-tao-bang-va-token.md) |
| 5 | Điền GitHub Secrets/Variables | [docs/04-github-secrets.md](docs/04-github-secrets.md) |
| 6 | Nối nút bấm trong Lark Base | [docs/05-lark-automation.md](docs/05-lark-automation.md) |
| — | Giới hạn & lỗi hay gặp | [docs/06-gioi-han-va-loi.md](docs/06-gioi-han-va-loi.md) |

**Cổng chốt trước khi chạy thật:**
```bash
node check-itto.mjs                                                      # soát hợp đồng gói
node .claude/skills/hmh-AIOS-sync-instagram-lark/scripts/check-setup.mjs # soát cấu hình thật
```

---

## Chạy

### Đồng bộ (kéo số liệu về)
- **Tự động:** cron 08:00 giờ VN mỗi ngày.
- **Bấm tay:** tab **Actions** → `sync-instagram` → *Run workflow*.
- **HTTP:**
  ```
  POST https://api.github.com/repos/<user>/<repo>/dispatches
  Authorization: Bearer <PAT classic, scope repo>
  Accept: application/vnd.github+json
  Body: {"event_type":"sync-instagram","client_payload":{"limit":"5"}}
  ```

### Đăng bài
Trong bảng `17.2`: điền **Tiêu đề**, **Caption**, chọn **Loại** (Reel/Ảnh), đính file vào cột
**Video** (Reel) hoặc **Ảnh**, rồi tick **Đăng ngay**.
```
POST https://api.github.com/repos/<user>/<repo>/dispatches
Body: {"event_type":"dang-instagram","client_payload":{"record_id":"recXXX"}}
```
Script đăng đúng dòng đó → ghi **Media ID** + **Link bài** → **tự bỏ tick** (không đăng lặp).

**Đúng = HTTP 204.** Xem kết quả ở tab **Actions**.

---

## ⚠️ Token — cái bẫy 90 ngày (đọc kỹ nếu vận hành lâu dài)

Meta có **2 đồng hồ** trên token, đừng nhầm:

| Đồng hồ | Ý nghĩa | Tự động gia hạn? |
|---|---|---|
| `expires_at` | hạn của token | ✅ có — `refresh-token.mjs` tự làm |
| `data_access_expires_at` | **~90 ngày** quyền truy cập dữ liệu | ❌ **KHÔNG** — Meta bắt buộc người authorize lại |

Page token báo "không hết hạn" (`expires_at=0`) **nhưng vẫn chết sau ~90 ngày** vì đồng hồ thứ 2.

**Thoát vĩnh viễn: dùng SYSTEM USER TOKEN** của Business Manager — không hết hạn **và** không dính
vòng 90 ngày. Làm 1 lần: xem [docs/06-gioi-han-va-loi.md](docs/06-gioi-han-va-loi.md).

Workflow `sync-instagram` đã chạy sẵn `refresh-token.mjs` mỗi lần sync → còn ≤14 ngày sẽ báo đỏ
trong log Actions, **không chết âm thầm**.

---

## Nhân bản cho nhiều khách
1 repo phục vụ nhiều khách: code dùng chung, mỗi khách **Secrets riêng**; giá trị khác nhau
(`base_id`, `table_*`, `ig_user_id`) truyền qua **`client_payload`**, KHÔNG hardcode.

## Cấu trúc
```
.claude/skills/
  hmh-AIOS-sync-instagram-lark/   # kéo số liệu + token + check-setup + refresh-token
  hmh-AIOS-dang-instagram/        # đăng Reel/ảnh theo nút bấm
.github/workflows/
  sync-instagram.yml              # cron + nút + HTTP
  dang-instagram.yml              # HTTP theo record_id (KHÔNG cron — đăng phải do người bấm)
itto.yaml                         # hợp đồng gói (soát bằng check-itto.mjs)
docs/                             # hướng dẫn cài từng bước
```

> 🔒 **KHÔNG commit `config.local.json`** — nó chứa App Secret + access token. `.gitignore` đã chặn sẵn.
