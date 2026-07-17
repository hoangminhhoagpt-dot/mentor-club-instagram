# 00 — PHIẾU INPUT (điền trước khi cài)

Điền hết phiếu này rồi mới bắt tay cài — thiếu 1 dòng là tắc giữa chừng.

## A. Điều kiện BẮT BUỘC (tick đủ mới làm tiếp)
- [ ] Instagram là **Business** hoặc **Creator** (KHÔNG phải cá nhân) → xem `02-tao-app-meta-instagram.md`
- [ ] IG đã **liên kết một Facebook Page**
- [ ] Bạn là **admin** của cả Page lẫn IG
- [ ] Đã có **Meta App** (developers.facebook.com)

## B. Lark
| Mục | Giá trị | Lấy ở đâu |
|---|---|---|
| Lark App ID | `cli_______` | Developer Console → app → Credentials |
| Lark App Secret | 🔒 | Developer Console → app → Credentials |
| Base ID | | URL Base: `https://.../base/<BASE_ID>?table=...` |
| Domain | `https://open.larksuite.com` | larksuite.com → open.larksuite.com · feishu.cn → open.feishu.cn |
| App đã được thêm quyền **sửa Base**? | ☐ | Base → "..." → Thêm cộng tác viên → chọn app → "Có thể chỉnh sửa" |

## C. Meta / Instagram
| Mục | Giá trị | Lấy ở đâu |
|---|---|---|
| **Facebook App ID** | | App → **Settings → Basic → App ID** |
| **Facebook App Secret** | 🔒 | App → **Settings → Basic → App Secret** |
| IG User ID | | `discover` tự dò (xem `03-tao-bang-va-token.md`) |
| FB Page ID | | `discover` tự dò |
| Access Token (Page, dài hạn) | 🔒 | `03-tao-bang-va-token.md` |
| Graph version | `v21.0` | đổi nếu Meta báo deprecated |

> ⚠️ **BẪY SỐ 1:** "**Instagram App ID**" (ở tab Instagram) **KHÁC** "**App ID**" (ở Settings → Basic).
> Phải lấy cái ở **Settings → Basic**. Lấy nhầm → `debug_token` và đổi long-lived đều báo lỗi
> *"Cannot get application info"*.
>
> ⚠️ **BẪY SỐ 2:** token phải **sinh ra từ đúng app** khai trong `META_APP_ID`. Sinh từ app khác →
> `"The access token does not belong to application <id>"`.

## D. Bảng (chạy `setup-tables.mjs` sẽ tự tạo & in ra id)
| Bảng | Variable | table_id |
|---|---|---|
| 17.1 Data Instagram | `TABLE_MEDIA` | |
| 17.2 Đăng bài Instagram | `TABLE_POST` | |
| 17.3 Profile Instagram | `TABLE_PROFILE` | |

## E. GitHub
| Mục | Giá trị |
|---|---|
| Repo | `https://github.com/<user>/<repo>` |
| PAT classic (scope `repo`) — để gọi HTTP | 🔒 |

---
🔒 = **bí mật** → vào **GitHub Secrets**, KHÔNG commit, KHÔNG gửi qua kênh công khai.
