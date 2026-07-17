# 04 — GitHub Secrets & Variables

Repo → **Settings → Secrets and variables → Actions**

## 🔒 Secrets (bí mật — BẮT BUỘC)
| Tên | Lấy ở đâu |
|---|---|
| `LARK_APP_SECRET` | Lark Developer Console → app → Credentials |
| `META_APP_SECRET` | Meta app → **Settings → Basic → App Secret** |
| `IG_ACCESS_TOKEN` | Page token dài hạn (xem `03-tao-bang-va-token.md`) |

## Variables (không bí mật)
| Tên | Ví dụ | Ghi chú |
|---|---|---|
| `LARK_APP_ID` | `cli_aa8...` | |
| `LARK_DOMAIN` | `https://open.larksuite.com` | feishu.cn → `https://open.feishu.cn` |
| `LARK_BASE_ID` | `ZM8q...` | mặc định; `client_payload.base_id` ghi đè |
| `TABLE_MEDIA` | `tbl...` | 17.1 |
| `TABLE_POST` | `tbl...` | 17.2 |
| `TABLE_PROFILE` | `tbl...` | 17.3 |
| `META_APP_ID` | `1317...` | ⚠️ App ID ở **Settings → Basic**, KHÔNG phải *Instagram App ID* |
| `IG_USER_ID` | `1784...` | `instagram_business_account.id` |
| `FB_PAGE_ID` | `1703...` | Page đã link IG |
| `IG_GRAPH_VERSION` | `v21.0` | nâng nếu Meta báo deprecated |

> **Nhiều skill dùng chung 1 app Lark** → tái dùng Secret `LARK_APP_SECRET` đã có, không tạo mới.

## Nhiều khách trên 1 repo
Đừng hardcode. Giá trị khác nhau giữa các khách truyền qua **`client_payload`**:
```json
{"event_type":"sync-instagram",
 "client_payload":{"base_id":"...","table_media":"...","ig_user_id":"..."}}
```
`client_payload` **ghi đè** Variables. Còn Secrets (token) thì mỗi repo/khách một bộ.

## PAT để gọi HTTP
- GitHub → Settings → Developer settings → **Personal access tokens (classic)**
- Scope: **`repo`**
- ⚠️ Fine-grained token phải có **Contents: Read and write**, thiếu là **403**.

## Nghiệm thu
```
POST https://api.github.com/repos/<user>/<repo>/dispatches
Authorization: Bearer <PAT>
Accept: application/vnd.github+json
Content-Type: application/json

{"event_type":"sync-instagram","client_payload":{"limit":"3"}}
```
**Đúng = HTTP 204** (không có body). Xem kết quả ở tab **Actions**.

> ⚠️ **GitHub dispatch KHÔNG đọc query string** — dữ liệu phải nằm trong body `client_payload`.

## Bảo mật
Secret từng bị lộ (dán vào chat, commit nhầm, in ra log) → **rotate ngay**:
- Meta App Secret: app → Settings → Basic → Reset.
- Lark App Secret: Developer Console → Credentials → Reset.
- Access token: tạo lại rồi cập nhật Secret (không sửa code).
