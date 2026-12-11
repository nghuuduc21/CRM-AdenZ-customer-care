# Ứng dụng chấm điểm khách hàng tiềm năng trên dữ liệu CRM — AdenZ Travel (bản học tập)

> Toàn bộ dữ liệu trong tài liệu và ứng dụng là **dữ liệu mô phỏng**, sinh bằng `npm run seed:crm`. Không có dữ liệu khách hàng thật, không kết nối CRM thật, không gửi email thật. Các con số dưới đây mô tả dữ liệu mô phỏng, không phải kết quả kinh doanh của công ty.

## 1. Bài toán nghiệp vụ

Mỗi tháng công ty du lịch nhận hàng trăm yêu cầu tư vấn (lead) từ quảng cáo, website, Zalo, khách giới thiệu, văn phòng. Đội sale có thời gian giới hạn nên câu hỏi hằng ngày là: **hôm nay nên gọi ai trước, và làm gì với từng người?**

Ứng dụng trả lời bằng cách ước lượng, cho mỗi lead đang mở:

| Đầu ra | Ý nghĩa nghiệp vụ |
|---|---|
| Xác suất chốt | Khả năng khách đặt tour trong **90 ngày** kể từ khi nhận lead |
| Điểm 0–100 | Xác suất × 100, để sale đọc nhanh |
| Nhóm Nóng / Ấm / Nguội | Nóng = 20% lead có xác suất cao nhất (≥ 35%), Ấm = 30% tiếp theo (≥ 18%), còn lại là Nguội |
| Lý do | 3–5 yếu tố làm điểm cao/thấp hơn lead trung bình |
| Việc nên làm | Gợi ý hành động: gọi ngay, gửi báo giá, chốt đơn, nuôi dưỡng bằng email |
| Doanh thu kỳ vọng | Xác suất × số khách × ngân sách/khách, để ưu tiên lead giá trị lớn |

Điểm được tính lại **ngay khi sale ghi nhận hoạt động** (gọi, nhắn Zalo, gửi báo giá, hẹn gặp, khách phản hồi), nên sale thấy tác động của việc mình làm.

## 2. Dữ liệu

### 2.1 Nguồn dữ liệu CRM (mô phỏng)

`src/scripts/crm-simulator.ts` tạo một CRM du lịch giả lập trong 24 tháng:

| Bảng | Nội dung | Số dòng (seed mặc định) |
|---|---|---|
| `customers` | Khách hàng (tên, email `@example.com`, số điện thoại giả) | 2.600 |
| `leads` | Yêu cầu tư vấn: nguồn, điểm đến, số khách, ngân sách/khách, tháng dự định đi, thời điểm sale phản hồi đầu tiên, trạng thái, lý do mất | 3.685 |
| `activities` | Gọi điện, Zalo, email, báo giá, hẹn gặp, khách phản hồi, ghi chú nội bộ | ≈ 14.700 |
| `messages` | Email tư vấn và trạng thái mở/bấm | ≈ 4.700 |
| `orders` | Đơn tour (gồm lịch sử mua trước giai đoạn CRM) | ≈ 2.000 |

Sự kiện có ngày sau "hôm nay" không được ghi, nên lead gần đây vẫn đang mở như trong CRM thật.

### 2.2 Vì sao cần dữ liệu mô phỏng có quy luật

Workbook demo trước đó gán nhãn mua/không mua ngẫu nhiên, nên mô hình chỉ đạt AUC ≈ 0,5 (không hơn đoán mò). Bộ mô phỏng mới gán cho mỗi lead một **ý định mua ẩn** và một xác suất chốt tính từ các quy luật nghiệp vụ ghi rõ trong `GROUND_TRUTH`. Nhờ vậy:

1. mô hình có tín hiệu thật để học;
2. có thể **kiểm chứng** mô hình học đúng hay sai bằng cách so với quy luật đã biết (mục 4.3).

Quy luật mô phỏng (tác động lên log-odds chốt đơn):

| Yếu tố | Tác động | Yếu tố | Tác động |
|---|---|---|---|
| Khách cũ quay lại | +1,1 | Phản hồi trong 15 phút | +0,55 |
| Được giới thiệu | +1,0 | Phản hồi trong 1 giờ | +0,3 |
| Văn phòng / hội chợ | +0,6 | Phản hồi sau 1 ngày | −0,6 |
| Website | +0,25 | Không được liên hệ | −1,3 |
| Quảng cáo trả phí | −0,45 | Đã gửi báo giá | +0,8 |
| Ngân sách < 70% giá tour | −0,9 | Khách phản hồi lại | +0,5 |
| Ngân sách > 120% giá tour | +0,25 | Đã từng đặt tour | +0,45 |
| Đi trong 1–3 tháng tới | +0,45 | Mùa cao điểm của điểm đến | +0,3 |
| Đi sau hơn 6 tháng | −0,55 | Đoàn từ 10 khách | +0,25 |
| Năng lực từng sale | −0,3 … +0,35 (mô hình **không** được thấy) | Ý định mua ẩn | ×1,0 (chỉ lộ qua hành vi) |

### 2.3 Chống rò rỉ thông tin (data leakage)

Sai lầm phổ biến nhất trong lead scoring là cho mô hình nhìn thấy thông tin chỉ có **sau** khi biết kết quả, ví dụ trạng thái "Thành công". Ứng dụng xử lý như sau:

- Mỗi lead được "chụp" tại các mốc **1, 3, 7, 14, 30, 60 ngày** sau khi nhận (`lead-scoring.features.ts`). Mỗi mốc chỉ dùng hoạt động, email, đơn cũ có trước mốc đó.
- Trạng thái lead, lý do mất, đơn sau mốc **không** là đặc trưng.
- Mốc mà khách đã đặt tour thì bị loại (không dự đoán điều đã xảy ra).
- Chỉ lead đã đủ 90 ngày mới có nhãn; lead chưa đủ 90 ngày không bị coi là "không mua".
- Tách tập huấn luyện/kiểm tra **theo thời gian và theo lead**: 80% lead cũ để học, 20% lead mới nhất để kiểm tra; mọi mốc của một lead nằm cùng một phía.

### 2.4 Đặc trưng (29 biến)

Nguồn lead (6 nhóm) · tuổi lead (≤ 3 ngày, 15–30 ngày, > 30 ngày) · tốc độ phản hồi đầu tiên (≤ 15 phút, 15–60 phút, > 1 ngày, chưa liên hệ) · số lần chăm sóc · khách phản hồi · báo giá · hẹn gặp · mở/bấm email · đã từng đặt tour · ngân sách so với giá tour · thời gian đến chuyến đi · mùa cao điểm · đoàn ≥ 10 khách · tuyến xa / nội địa · có số điện thoại.

## 3. Phương pháp

| | Quy tắc cũ (baseline) | Mô hình mới |
|---|---|---|
| Cách tính | Cộng điểm theo trọng số đặt tay trong **Cài đặt** (báo giá +25, chăm sóc +20, giới thiệu +15…) | **Hồi quy logistic** có điều chuẩn L2, khớp bằng Newton (IRLS) trên đặc trưng chuẩn hóa |
| Đầu ra | Điểm 0–100 không phải xác suất | Xác suất thật, kiểm tra được độ hiệu chỉnh |
| Giải thích | Danh sách điểm cộng | Đóng góp từng yếu tố + tỷ số odds |
| Cập nhật | Sửa tay | Nút **Huấn luyện lại** hoặc `npm run seed:crm` |

Lý do chọn hồi quy logistic: dễ giải thích cho sale và quản lý (mỗi yếu tố có một tỷ số odds), ổn định với vài nghìn lead, cho xác suất có thể dùng để tính doanh thu kỳ vọng. Mô hình viết bằng TypeScript (`lead-scoring.model.ts`) nên huấn luyện được ngay trong ứng dụng, không cần Python khi chạy. Pipeline Python cũ (`ml/`) vẫn dùng được để so sánh thêm với HistGradientBoosting.

## 4. Kết quả (tập kiểm tra 646 lead nhận từ 10/05/2026 đến 12/09/2026)

### 4.1 So sánh với quy tắc cũ

| Chỉ số | Mô hình | Quy tắc cũ | Ngẫu nhiên |
|---|---|---|---|
| ROC-AUC | **0,785** | 0,683 | 0,500 |
| PR-AUC | **0,582** | 0,431 | 0,246 (tỷ lệ chốt) |
| Gọi 20% lead điểm cao nhất thì bắt được | **47% số đơn** | 34% | 20% |
| Tỷ lệ chốt trong 20% lead điểm cao nhất | **57%** | 41% | 25% |
| Brier score (sai số xác suất, càng thấp càng tốt) | 0,143 | — | — |

**Diễn giải cho quản lý:** nếu đội sale chỉ đủ thời gian gọi 1/5 số lead, theo thứ tự điểm của mô hình họ gặp gần một nửa số khách sẽ đặt tour, so với 1/3 nếu theo quy tắc cũ.

### 4.2 Tỷ lệ chốt theo nhóm điểm (10 nhóm, mỗi nhóm 10% lead)

| Nhóm | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Tỷ lệ chốt | 70% | 43% | 33% | 28% | 18% | 17% | 14% | 9% | 5% | 3% |
| Cộng dồn số đơn bắt được | 29% | 47% | 61% | 72% | 80% | 87% | 93% | 97% | 99% | 100% |

Nhóm điểm cao nhất chốt gấp 2,8 lần trung bình; nhóm thấp nhất gần như không chốt, có thể chuyển sang chăm sóc bằng email tự động.

Ma trận nhầm lẫn ở ngưỡng Nóng: 80 lead xếp Nóng và chốt thật, 68 lead xếp Nóng nhưng không chốt, 75 lead bị bỏ sót, 423 lead đúng là không ưu tiên. Precision 54%, recall 52%.

Độ hiệu chỉnh: 5 nhóm dự đoán 5,3% / 12,5% / 19,9% / 30,0% / 54,5% so với thực tế 3,9% / 11,6% / 17,8% / 30,2% / 56,2%, nên có thể dùng xác suất để tính doanh thu kỳ vọng.

### 4.3 Mô hình có học đúng quy luật không?

| Yếu tố | Quy luật mô phỏng | Mô hình học được |
|---|---|---|
| Phản hồi trong 15 phút | +0,55 | +0,56 |
| Quảng cáo trả phí | −0,45 | −0,49 |
| Phản hồi sau 1 ngày | −0,60 | −0,44 |
| Ngân sách < 70% giá tour | −0,90 | −0,60 |
| Đi trong 1–3 tháng tới | +0,45 | +0,36 |
| Mùa cao điểm | +0,30 | +0,42 |
| Đã từng đặt tour | +0,45 | +0,58 |
| Không được liên hệ | −1,30 | −0,92 |
| Tour nội địa (không có tác động) | 0 | −0,12 |
| Có số điện thoại (không có tác động) | 0 | −0,13 |

Mô hình khôi phục đúng **chiều** của mọi yếu tố có thật và gần đúng **độ lớn** của đa số. Các yếu tố không có tác động đều nhận hệ số gần 0. Hai điểm đáng thảo luận khi báo cáo:

- **Nguồn giới thiệu** chỉ học được +0,48 (quy luật +1,0) vì khách được giới thiệu cũng phản hồi và nhận báo giá nhiều hơn. Một phần tác động đi qua các hành vi đó (hiệu ứng trung gian), nên mô hình chia điểm cho chúng.
- **Tuổi lead > 30 ngày** có tác động âm mạnh nhất (×0,11 odds): lead càng để lâu không chốt thì càng ít khả năng chốt. Đây không phải quy luật được cài sẵn mà là hệ quả của cách đặt nhãn 90 ngày, và là thông tin nghiệp vụ hữu ích.

## 5. Chức năng ứng dụng

| Màn hình | Dùng để |
|---|---|
| **Chấm điểm tiềm năng** | Danh sách lead đang mở xếp theo điểm; ô Nóng/Ấm/Nguội kèm doanh thu kỳ vọng; bấm vào lead để xem lý do, thông tin, dòng thời gian và ghi nhận chăm sóc (điểm cập nhật ngay) |
| **Pipeline lead** | Bảng Kanban Chưa tiếp nhận → Đang xử lý → Thành công / Đã hủy; kéo thả để đổi trạng thái, bắt buộc chọn lý do khi mất lead; ghi nhật ký và audit |
| **Mô hình dự đoán** | Chỉ số đánh giá, đường thu gom đơn (mô hình / quy tắc / ngẫu nhiên), tỷ lệ chốt theo nhóm điểm, biểu đồ yếu tố ảnh hưởng, ma trận nhầm lẫn, độ hiệu chỉnh, lịch sử huấn luyện, nút huấn luyện lại, form thử chấm điểm lead mới, quản lý API key |
| **Tài liệu API** (`/api-docs.html`) | Đặc tả và gửi thử từng endpoint ngay trên trình duyệt |

Phân quyền: Sale chỉ thấy và thao tác lead của mình; Marketing, Sếp, Quản trị thấy tất cả và được huấn luyện lại; chỉ Quản trị tạo/thu hồi API key.

## 6. API tích hợp

Hệ thống khác (form website, chatbot, CRM) gọi `/api/v1` bằng header `X-API-Key`. Key được tạo trong **Mô hình dự đoán → Tích hợp API**, chỉ hiện một lần, cơ sở dữ liệu chỉ lưu mã băm SHA-256, có thể thu hồi, giới hạn 60 yêu cầu/phút.

| Endpoint | Quyền | Mô tả |
|---|---|---|
| `GET /api/v1/leads?tier=hot&limit=50` | `leads:read` | Lead đang mở, xếp theo điểm |
| `GET /api/v1/leads/{id}/score` | `leads:read` | Điểm, nhóm, lý do của một lead |
| `POST /api/v1/score` | `leads:score` | Chấm điểm lead mới (không lưu) |
| `GET /api/v1/model` | `leads:read` | Mô hình đang dùng, AUC, ngưỡng, yếu tố chính |
| `GET /api/v1/openapi.json` | công khai | Đặc tả OpenAPI 3.1 |

```powershell
$h = @{ 'X-API-Key' = '<API_KEY>' }
$body = '{"source_name":"Khách cũ giới thiệu","destination":"Nhật Bản","pax_count":4,"response_minutes":10,"quote_sent":true}'
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3100/api/v1/score -Headers $h -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
```

## 7. Kịch bản demo trên lớp (khoảng 7 phút)

1. **Vấn đề (1 phút).** Mở *Chấm điểm tiềm năng*: 410 lead đang mở, sale không gọi hết được. Chỉ vào 3 ô Nóng/Ấm/Nguội và doanh thu kỳ vọng.
2. **Một lead cụ thể (1,5 phút).** Bấm lead Ấm đầu danh sách: xác suất, lý do (thanh xanh tăng / cam giảm), việc nên làm.
3. **Hành động thay đổi điểm (1 phút).** Bấm *Hẹn gặp tư vấn* hoặc *Gửi báo giá*: điểm tăng ngay (ví dụ 34 → 48), lead chuyển sang Nóng, gợi ý đổi thành "Chốt đơn".
4. **Mô hình có đáng tin không (2 phút).** Mở *Mô hình dự đoán*: AUC 0,785 so với 0,683 của quy tắc cũ; đường thu gom đơn, gọi 20% lead đầu bắt được 47% số đơn; bảng hiệu chỉnh dự đoán ≈ thực tế; biểu đồ yếu tố khớp kinh nghiệm nghề (phản hồi nhanh, báo giá, khách giới thiệu…).
5. **Pipeline (0,5 phút).** Kéo một lead sang Đang xử lý.
6. **Tích hợp (1 phút).** Mở `/api-docs.html`, dán API key, gửi thử `POST /score`: form đăng ký trên website có thể nhận điểm ngay khi khách vừa để lại thông tin.

## 8. Hạn chế và hướng phát triển

- Dữ liệu là mô phỏng nên chỉ số chứng minh **phương pháp và pipeline đúng**, không chứng minh độ chính xác trên khách thật. Với dữ liệu thật cần ghi snapshot hằng ngày từ CRM và chạy **shadow mode** 90 ngày (chấm điểm song song, chưa dùng để ra quyết định) trước khi áp dụng.
- Năng lực từng sale ảnh hưởng đến kết quả nhưng không đưa vào mô hình, để điểm phản ánh lead chứ không phản ánh người phụ trách.
- Hồi quy logistic giả định tác động cộng dồn; có thể thử HistGradientBoosting (`ml/train_lead_conversion.py`) khi dữ liệu lớn hơn, đánh đổi bằng khả năng giải thích.
- Ngưỡng Nóng/Ấm theo phân vị; khi có chi phí gọi và giá trị đơn thật, nên chọn ngưỡng tối đa hóa lợi nhuận kỳ vọng.

## 9. Chạy lại từ đầu

```powershell
docker compose up -d
npm install
npm run migrate
npm run seed:all     # dữ liệu demo cũ + CRM mô phỏng, rồi huấn luyện mô hình
npm run dev          # mở http://127.0.0.1:3100 (cổng theo PORT trong .env)
npm run check        # kiểm tra kiểu và kiểm thử
```

`npm run seed:crm -- --customers 4000 --seed 42` tạo bộ dữ liệu lớn hơn hoặc khác đi; cùng `--seed` luôn cho cùng kết quả.

Mã nguồn chính: `src/modules/lead-scoring/` (constants, features, model, service, input, routes), `src/modules/public-api/`, `src/scripts/crm-simulator.ts`, `public/lead-scoring.js`, `public/api-docs.html`, `migrations/011_lead_scoring_model.sql`, `test/lead-scoring.test.ts`.
