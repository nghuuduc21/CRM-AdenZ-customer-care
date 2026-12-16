# Prompt cho GPT: thiết kế CRM giả lập để kết nối AdenZ Care

Dán toàn bộ phần dưới đường kẻ vào GPT. Phần hợp đồng API (mục 5) lấy từ code kết nối Tourwell đang chạy trong AdenZ Care
(`adenz-care/src/connectors/tourwell/`, `docs/tourwell-sync.md`), nên CRM giả lập làm đúng mục 5 thì Care đọc được mà không cần sửa logic đồng bộ.

---

## Vai trò

Bạn là product designer kiêm frontend engineer. Hãy thiết kế và viết code giao diện cho **một CRM du lịch giả lập** tên **"AdenZ CRM (mô phỏng)"**.
CRM này đóng vai CRM gốc của công ty du lịch AdenZ Travel: nhân viên sale nhập khách, lead, báo giá, hoạt động chăm sóc, đơn hàng, phiếu thu.
Một ứng dụng khác tên **AdenZ Care** sẽ **đọc** dữ liệu từ CRM này qua REST API để chấm điểm khách tiềm năng và chăm sóc tự động.

Đây là đồ án môn học, chỉ dùng dữ liệu giả.

## 1. Mục tiêu

1. Giao diện CRM cho sale và quản lý thao tác hằng ngày (mục 3, 4).
2. Một REST API **chỉ đọc** có đúng định dạng ở mục 5 để AdenZ Care kết nối.
3. Bộ sinh dữ liệu giả (khoảng 2.500 khách, 3.500 lead trong 24 tháng) có quy luật hợp lý để mô hình chấm điểm của Care học được (mục 6).

## 2. Ràng buộc bắt buộc

- **Thiết kế giao diện nguyên bản.** Không sao chép giao diện, logo, màu hay bố cục của một phần mềm CRM thương mại nào. Chỉ có *định dạng dữ liệu API* là theo chuẩn đã cho.
- **Chỉ dữ liệu giả:** tên ghép ngẫu nhiên; email dạng `ten.ho.123@example.com`; số điện thoại giả, ví dụ `0900 000 123`. Không có trường CCCD, hộ chiếu, ngày cấp giấy tờ.
- **Không ghi chú tự do chứa dữ liệu cá nhân** trong dữ liệu mẫu.
- **API cho Care chỉ có GET.** Xác thực bằng header `Authorization: Bearer <token>`. Token được tạo trong trang Cài đặt của CRM, chỉ hiện một lần, lưu dạng băm, thu hồi được. Không nhận token qua query string. Không trả redirect.
- **Bí mật không nằm trong code hay git.** Không dùng file `.env` mẫu có token thật.
- Toàn bộ chữ trên giao diện bằng **tiếng Việt**. Tiền là VND, định dạng `18.900.000 đ`. Ngày theo kiểu `16/12/2026`, múi giờ Asia/Ho_Chi_Minh.
- Giao diện vận hành thật: không có đoạn chữ hướng dẫn dài trên màn hình. Ô không có dữ liệu thì để trống hoặc ghi "Chưa có", không hiện số 0 giả.

## 3. Công nghệ và cấu trúc

- Frontend: React 18 + TypeScript + Vite + Ant Design 5, react-router 7. Một thư mục `crm-sim/web`.
- Backend: Node + Express 5 + TypeScript + PostgreSQL (cơ sở dữ liệu riêng, **không dùng chung** với AdenZ Care). Thư mục `crm-sim/server`, cổng 3200.
- Phân quyền trong CRM: `sale` (chỉ thấy khách và lead của mình), `manager` (thấy tất cả), `admin` (thêm cài đặt, token API).
- Trình bày code theo file nhỏ, mỗi màn hình một file. Gửi kèm migration SQL và script seed.

## 4. Màn hình cần thiết kế

Phong cách: gọn, sáng, nhiều khoảng trắng, màu chủ đạo khác hẳn AdenZ Care (Care dùng xanh lá; CRM nên dùng xanh dương đậm hoặc tím than) để người xem phân biệt hai hệ thống khi demo. Có chế độ tối.

1. **Đăng nhập.**
2. **Bảng điều khiển:**
   - lead mới hôm nay;
   - lead đang xử lý theo sale;
   - đơn chốt trong tháng;
   - doanh thu đã thu;
   - phiếu thu chờ duyệt.
3. **Khách hàng** (danh sách và hồ sơ):
   - Danh sách có tìm kiếm và lọc theo nhóm khách, hạng thành viên, nguồn, sale phụ trách.
   - Hồ sơ có thông tin liên hệ, các lead, đơn hàng, điểm đến đã đi, dòng thời gian hoạt động.
4. **Lead:**
   - Bảng và Kanban theo trạng thái: `Chưa tiếp nhận` → `Đang xử lý` → `Thành công` / `Đã hủy`.
   - Chi tiết lead gồm: nguồn, sale phụ trách, điểm đến quan tâm, số khách, ngân sách/khách, tháng dự định đi, báo giá, hoạt động.
   - Khi chuyển sang `Đã hủy` thì bắt buộc chọn lý do.
5. **Báo giá:** tạo từ lead. Trạng thái: `Xác nhận nhu cầu`, `Đã tính giá xong`, `Đã gửi khách`, `Đã hủy tính giá`. Có tổng tiền.
6. **Hoạt động chăm sóc:** ghi nhanh gọi điện, Zalo, email, gặp mặt, gửi báo giá, khách phản hồi. Có lịch nhắc.
7. **Đơn hàng:**
   - Tạo từ lead thành công.
   - Mỗi đơn có các dòng dịch vụ (tour, vé máy bay, khách sạn, visa…), ngày đi, ngày về, tổng tiền, đã thu, còn lại.
   - Trạng thái thanh toán: `Chưa thanh toán`, `Còn thiếu tiền`, `Thanh toán đủ`.
8. **Phiếu thu:** gắn với đơn, có phương thức thanh toán, trạng thái `Chưa duyệt` / `Đã duyệt`. Người quản lý bấm duyệt.
9. **Sản phẩm tour:** tên, loại (`package`, `combo`, `visa`, `ticket`), thời lượng, thị trường, giá từ.
10. **Cài đặt (admin):**
    - nhân viên;
    - danh mục nguồn khách và lý do hủy;
    - **Token API:** tạo, xem lần cuối dùng, thu hồi;
    - **Nhật ký API:** ai đọc gì, lúc nào, bao nhiêu bản ghi. Không ghi token.

Với mỗi màn hình hãy đưa ra: bố cục (wireframe dạng chữ), các thành phần AntD dùng, trạng thái rỗng, trạng thái đang tải, trạng thái lỗi, rồi đến code.

## 5. Hợp đồng API cho AdenZ Care (phải làm đúng)

Cơ sở: `https://<máy chủ>/api/v1`. Tất cả trả JSON, chỉ GET, yêu cầu Bearer token. Sai token thì trả 401. Vượt tốc độ (quá 2 yêu cầu mỗi giây trên một token) thì trả 429 kèm header `Retry-After` (giây).

### 5.1 Phân trang

- Mặc định **25 bản ghi mỗi trang**, tham số `page` bắt đầu từ 1.
- Phần lớn endpoint trả về:
  ```json
  { "data": [ ... ], "meta": { "current_page": 1, "last_page": 12, "per_page": 25, "total": 287 } }
  ```
- Riêng `GET /customer-activities` trả kiểu:
  ```json
  { "data": [ ... ], "current_page": 1, "next_page_url": "https://.../customer-activities?page=2" }
  ```
  Ở trang cuối, `next_page_url` là `null`.
- Nếu có tham số `limit=N`: **bỏ phân trang**, chỉ trả N bản ghi đầu, không có `meta`. Đây là hành vi của CRM gốc, Care đã biết và không gửi `limit`.
- Lọc thay đổi: `orders`, `leads`, `lead-quotes` nhận `updated_at=dd/mm/yyyy - dd/mm/yyyy`, theo giờ Việt Nam, tính cả hai ngày.
- Thứ tự ổn định theo `id` tăng dần, để đọc nhiều trang không trùng không sót.

### 5.2 Quy ước chung của bản ghi

- `id` là số nguyên dương. ID các bảng đánh số riêng, có thể trùng nhau giữa bảng.
- Mỗi bản ghi có `created_at` (chuỗi `dd/mm/yyyy HH:mm`), `created_at_iso`, `updated_at`, `updated_at_iso` (ISO 8601 có múi giờ), `deleted_at: null`.
- Tiền là object:
  ```json
  { "base": 18900000, "foreign": null, "currency": "VND" }
  ```
- Quan hệ là object `{ "id": 12, "name": "..." }`. Riêng `sales_person` có thể là **mảng một phần tử** `[{ "id": 7, "name": "Sale Minh Anh" }]`.

### 5.3 Endpoint và trường

**`GET /customers`**

```json
{ "id": 101, "code": "KH000101", "name": "Nguyễn Văn An",
  "phone": { "primary": { "number": "0900000101", "code": "+84" }, "secondary": null },
  "email": { "primary": "an.nguyen.101@example.com", "secondary": null },
  "sub_group": "Khách lẻ", "type": "Cá nhân", "status": "Đang chăm sóc", "medal": "Bạc",
  "source": { "id": 3, "name": "Facebook Ads" }, "sales_person": [{ "id": 7, "name": "Sale Minh Anh" }],
  "birthday": "1990-05-12", "gender": "Nam", "company": null, "address": "Quận 3, TP.HCM",
  "total_care": 6, "latest_care_timestamp": 1765843200000,
  "created_at": "12/03/2025 09:15", "created_at_timestamp": 1741745700000, "created_at_iso": "...", "updated_at_iso": "...", "deleted_at": null }
```

- `sub_group`: Khách lẻ, Gia đình, Doanh nghiệp, Đại lý.
- `medal`: Thường, Bạc, Vàng, Kim cương.

**`GET /customers/{id}/destinations`**: điểm đến khách đã đi.

```json
{ "data": { "items": [ { "order_id": 5001, "location_name": "Nhật Bản", "location_type": "country", "check_in": "2025-10-02", "check_out": "2025-10-08" } ] } }
```

**`GET /leads`**

```json
{ "id": 9001, "code": "LD009001", "customer": { "id": 101, "code": "KH000101" },
  "status_code": 3, "status_title": "Đang xử lý", "state": { "id": 3, "title": "Đang xử lý" },
  "source": { "id": 3, "name": "Facebook Ads" }, "sales_person": [{ "id": 7, "name": "Sale Minh Anh" }],
  "service": "Tour Nhật Bản", "type": "tour",
  "destination": "Nhật Bản", "pax_count": 4, "budget_per_pax": 30000000, "travel_month": "2027-03",
  "first_response_at_iso": "2026-12-10T09:40:00+07:00", "lost_reason": null,
  "quotes": [ { "id": 7001, "code": "BG007001", "status": "Đã tính giá xong", "status_code": 2,
                "currency": { "code": "VND" }, "total_revenue": { "base": 120000000 }, "pax_summary": { "adult": 4, "child": 0 } } ],
  "link_erp": "https://<máy chủ>/leads/9001",
  "created_at_timestamp": 1765333200000, "created_at_iso": "...", "updated_at_iso": "..." }
```

- `status_code` / `status_title`: `0 Chưa tiếp nhận`, `3 Đang xử lý`, `1 Thành công`, `2 Đã hủy`.
- `source.name` chỉ dùng: Khách cũ giới thiệu, Khách quay lại, Website, Facebook Ads, Google Ads, Zalo OA, Fanpage, Hội chợ du lịch, Văn phòng.
- `destination`: Nhật Bản, Hàn Quốc, Đài Loan, Trung Quốc, Thái Lan, Singapore, Bali, Úc, Châu Âu, Dubai, Phú Quốc, Đà Nẵng.
- `lost_reason` (khi Đã hủy): Giá cao hơn dự kiến, Không phản hồi, Đổi kế hoạch, Chọn công ty khác, Chưa xin được visa/nghỉ phép.
- `destination`, `pax_count`, `budget_per_pax`, `travel_month`, `first_response_at_iso`, `lost_reason` là **trường bổ sung** của bản mô phỏng. Hãy giữ đúng tên.

**`GET /lead-quotes`**

```json
{ "id": 7001, "lead": { "id": 9001 }, "code": "BG007001", "status": "Đã tính giá xong", "status_code": 2, "total_revenue": { "base": 120000000 }, "created_at_iso": "...", "updated_at_iso": "..." }
```

**`GET /customer-activities`**

```json
{ "id": 33001, "customer_id": 101, "type": "call", "action": "call", "channel": "phone", "title": "Gọi tư vấn lịch trình",
  "source_type": "lead", "source_info": { "id": 9001, "code": "LD009001", "title": "Tour Nhật Bản", "status": "Đang xử lý" },
  "is_internal": false, "replies_count": 0, "status": "done", "remind_at": null,
  "creator_id": 7, "creator_name": "Sale Minh Anh", "created_at_iso": "...", "updated_at_iso": "..." }
```

- `type`: `call`, `zalo`, `email`, `meeting`, `quote`, `reply`, `note`. `reply` là khách phản hồi.
- `customer_id = 0` khi hoạt động không gắn khách. Khi đó `source_type` (`lead`, `order`, `quotation`) và `source_info.id` cho biết nó thuộc bản ghi nào.
- Không trả nội dung mô tả tự do.

**`GET /orders`**

```json
{ "id": 5001, "code": "DH005001", "customer": { "id": 101 }, "status_code": 1, "status": "Thành công",
  "order_at": "02/09/2025 10:00", "order_at_iso": "...", "payment_state": "Thanh toán đủ", "currency": { "code": "VND" },
  "total_payment": { "base": 120000000 }, "total_paid": { "base": 120000000 }, "total_remaining": { "base": 0 },
  "source": { "id": 3, "name": "Facebook Ads" }, "sales_person": [{ "id": 7, "name": "Sale Minh Anh" }], "lead": { "id": 9001 },
  "services": [ { "id": 1, "service_info": { "code": "tour", "name": "Tour" },
                  "item_info": { "name": "Tour Nhật Bản 6N5Đ", "tour_info": { "name": "Tour Nhật Bản 6N5Đ", "departure_date": "2025-10-02", "return_date": "2025-10-08" } } } ],
  "link_erp": "https://<máy chủ>/orders/5001", "updated_at_iso": "..." }
```

- `status`: `Đang xử lý`, `Thành công`, `Hoàn tất`, `Đã hủy` (`status_code` 2 là hủy).

**`GET /billings/receipts`**

```json
{ "id": 8001, "code": "PT008001", "transaction_type": "Khách thanh toán", "total_amount": { "base": 60000000 },
  "payment_date_iso": "...", "approve_status": { "label": "Đã duyệt" }, "method": { "name": "Chuyển khoản" },
  "references": [ { "order_code": "DH005001", "order_payload": { "id": 5001 } } ], "updated_at_iso": "..." }
```

**`GET /products`**

```json
{ "id": 301, "code": "TOUR-JP-6N5D", "name": "Tour Nhật Bản 6N5Đ", "type": "package", "duration": "6 ngày 5 đêm", "market": "Nhật Bản",
  "active": 1, "pricing": { "sale_price": null, "original_price": null, "price_rules": [ { "price": 32000000 } ] }, "packages": [], "updated_at_iso": "..." }
```

**`GET /staff/search`**: chỉ có `id`, `name`, `avatar`. Không trả email nhân viên.

### 5.4 Kiểm thử hợp đồng

Viết test tự động cho các điểm sau:
- Mỗi endpoint trả đúng khóa ở trên.
- Đọc hết các trang được đúng `meta.total` bản ghi, không trùng.
- `limit` làm mất `meta`.
- Sai token trả 401.
- Gửi quá nhanh trả 429 có `Retry-After`.
- Bộ lọc `updated_at` lọc đúng.
- Mọi phương thức khác GET trên `/api/v1` trả 405.

## 6. Dữ liệu giả cần có quy luật

Care sẽ học mô hình "khả năng đặt tour trong 90 ngày" từ dữ liệu này, nên dữ liệu không được hoàn toàn ngẫu nhiên. Dùng bộ sinh có `seed` cố định để chạy lại ra cùng kết quả.

**Quy mô**
- Khoảng 2.500 khách, 3.500 lead trong 24 tháng gần nhất (lead mới đều theo tháng, nhiều hơn vào mùa cao điểm).
- 8 sale, mỗi người có tốc độ phản hồi khác nhau.
- Khoảng 400–450 lead còn đang mở (`Chưa tiếp nhận` hoặc `Đang xử lý`).

**Tỷ lệ chốt nên tăng khi**
- nguồn là giới thiệu hoặc khách quay lại (cao nhất), website (trung bình), quảng cáo trả phí (thấp nhất);
- sale phản hồi lần đầu trong vòng 1 giờ;
- đã có báo giá hoặc buổi gặp;
- khách có phản hồi (`reply`);
- khách đã từng mua;
- tháng dự định đi rơi vào mùa cao điểm của điểm đến.

Tỷ lệ chốt chung khoảng 30–35%.

**Đơn hàng**
- Lead `Thành công` sinh một đơn trong vòng 0–10 ngày.
- Giá theo điểm đến (giá tham khảo/khách):

| Điểm đến | Giá/khách | Điểm đến | Giá/khách |
|---|---:|---|---:|
| Nhật Bản | 32 triệu | Bali | 17,9 triệu |
| Hàn Quốc | 18,9 triệu | Úc | 48,9 triệu |
| Đài Loan | 15,9 triệu | Châu Âu | 75,9 triệu |
| Trung Quốc | 16,5 triệu | Dubai | 38,9 triệu |
| Thái Lan | 9,9 triệu | Phú Quốc | 6,9 triệu |
| Singapore | 12,9 triệu | Đà Nẵng | 5,9 triệu |

- Mỗi đơn có 1–3 phiếu thu.

**Thiếu sót có chủ đích (để Care kiểm tra chất lượng dữ liệu)**
- Khoảng 1% khách không có cả số điện thoại lẫn email.
- Khoảng 10% khách không có email.
- Vài lead đã hủy mà thiếu lý do.
- Vài lead thiếu điểm đến hoặc ngân sách.

## 7. Bàn giao

1. Sơ đồ màn hình và wireframe dạng chữ cho từng màn hình ở mục 4.
2. Bảng màu, kiểu chữ, khoảng cách (design tokens) dưới dạng cấu hình theme AntD.
3. Code frontend, code backend, migration SQL, script seed, test hợp đồng API.
4. README ngắn gồm:
   - cách chạy (`npm install`, `npm run migrate`, `npm run seed`, `npm run dev`);
   - cách tạo token API;
   - ví dụ `curl -H "Authorization: Bearer ..." https://.../api/v1/customers?page=1`.

Làm theo thứ tự: trước hết là mục 5 (API) và mục 6 (dữ liệu), sau đó mới đến giao diện. Hỏi lại nếu một trường trong mục 5 chưa rõ thay vì tự đặt tên khác.
