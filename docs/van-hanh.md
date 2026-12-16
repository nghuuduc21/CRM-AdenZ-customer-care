# AdenZ Care: vận hành hằng ngày

Tài liệu này mô tả hệ thống chạy thật như thế nào: ai dùng màn hình nào, dữ liệu đến từ đâu, phần nào tự động, phần nào
cần người làm. Số liệu chứng minh cho báo cáo nằm trong file tạo bằng `npm run report`, không nằm ở đây.

## Một ngày của từng vai trò

| Vai trò | Mở màn hình | Làm gì |
| :-- | :-- | :-- |
| Sale | **Hôm nay** | Gọi khách từ trên xuống: khách mới chưa ai gọi, rồi khách rất tiềm năng, rồi khách cần gửi báo giá. Sau mỗi cuộc gọi bấm "Đã gọi", "Đã gửi báo giá"… để ghi lại. |
| Sale | **Khách tiềm năng** | Xem toàn bộ khách mình phụ trách, chuyển sang "Theo giai đoạn" để kéo thẻ khi khách đổi tình trạng (hủy thì chọn lý do). |
| Sale | **Khách hàng** | Trước khi gọi khách cũ: xem khách thuộc phân khúc nào (VIP, Ngủ đông…) và đã đi tour gì. |
| Marketing | **Nguồn khách** | Xem nguồn nào mang khách tốt; khách "Theo dõi thêm" được nuôi bằng email, ai mở hoặc bấm email thì giao lại cho sale. |
| Marketing | **Chiến dịch** | Gửi một email cho một nhóm khách (phân khúc, mức khả năng mua, điểm đến quan tâm): xem ngay bao nhiêu khách nhận và bao nhiêu bị bỏ qua (không có email, đã từ chối, vừa nhận quảng cáo trong 7 ngày), xem trước email theo từng khách, gửi duyệt. Sau khi gửi: tỷ lệ mở, bấm link, số khách đặt tour trong 30 ngày. |
| Quản lý | **Chiến dịch** | Duyệt hoặc trả lại (kèm lý do) chiến dịch marketing gửi lên. |
| Marketing | **Chăm sóc tự động** | Dựng luồng bằng kéo thả (Chờ, Nếu, Gửi email, Việc cho sale, Giao cho sale), xem ngay bao nhiêu khách vào luồng và đi nhánh nào, rồi bấm "Chạy ngay". Việc cho sale hiện ở mục "Việc được giao" trên màn hình Hôm nay khi đến hạn; email chỉ được lên lịch, không gửi thật. |
| Marketing | **Khách hàng** | Chọn nhóm khách theo phân khúc cho chiến dịch (ví dụ khách Cần giữ chân, khách Ngủ đông). |
| Quản lý | **Tổng quan** | Doanh thu dự kiến, đơn chốt, cảnh báo cần chú ý, sale nào đang quá tải. |
| Quản lý | **Chỉ số vận hành** | Mỗi tháng một lần: tốc độ phản hồi, tỷ lệ tiếp nhận, báo giá, chuyển đổi, tác vụ quá hạn, so theo từng sale. |
| Quản trị | **Dữ liệu** | Xem chất lượng dữ liệu CRM (thiếu, sai, trùng) và ảnh hưởng tới con số nào; nhập file CSV đã ẩn danh, xóa một đợt nhập nếu nhầm. |
| Quản trị | **Mô hình chấm điểm** | Xem mô hình đang dùng có còn tốt không; học lại khi có thêm dữ liệu. |

## Dữ liệu đi qua hệ thống

```
CRM (Tourwell)  ──đọc──▶  AdenZ Care  ──▶  điểm quy tắc · phân khúc RFM · khả năng mua 90 ngày
                              ▲                         │
          sale ghi lại việc đã làm ◀──── màn hình theo vai trò
```

1. **Dữ liệu vào.** Khách, lead, hoạt động, báo giá và đơn hàng lấy từ CRM. Bản lớp học dùng CRM mô phỏng (`npm run seed:all`);
   bản thật đọc từ Tourwell, **chỉ đọc**, không ghi ngược. Có thể nhập thêm file CSV đã ẩn danh (màn hình Dữ liệu, có file mẫu):
   file có cột họ tên, số điện thoại, email, số giấy tờ, hoặc có số điện thoại/email gõ lẫn trong cột chữ, bị từ chối cả file.
   Mỗi lần nhập là một đợt: kiểm tra trước, chỉ nhập dòng hợp lệ, chấm điểm lại ngay, xóa được cả đợt.
2. **Chấm điểm.** Khi sale ghi lại một việc (gọi, báo giá, hẹn gặp, đổi giai đoạn), khả năng mua của lead đó được tính lại ngay.
   Điểm quy tắc và phân khúc RFM của toàn bộ khách được tính lại bằng nút "Chấm điểm lại" (quản trị, quản lý, marketing).
3. **Học lại mô hình.** Quản trị bấm "Học lại" ở màn hình Mô hình chấm điểm. Hệ thống học trên lead cũ, kiểm tra trên lead mới hơn,
   rồi chấm lại toàn bộ lead đang mở.

## Phần tự động và phần cần người làm

| Việc | Bản lớp học | Khi chạy thật |
| :-- | :-- | :-- |
| Tính lại khả năng mua khi có hoạt động mới | Tự động | Tự động |
| Chấm điểm quy tắc và phân khúc toàn bộ khách | Bấm nút | Tự chạy mỗi đêm |
| Học lại mô hình | Bấm nút | Mỗi tháng; chỉ thay mô hình mới khi kết quả kiểm tra không kém mô hình cũ |
| Gửi chiến dịch | Ghi lại email đã gửi, lượt mở/bấm mô phỏng; không gửi thật | Gửi qua dịch vụ gửi thư; lượt mở/bấm đo thật |
| Luồng chăm sóc tự động | Bấm "Chạy ngay", mỗi khách vào một lần | Luồng "Đang bật" tự chạy mỗi ngày cho khách mới khớp điều kiện; email gửi qua dịch vụ gửi thư của AdenZ Care |
| Đồng bộ dữ liệu CRM | Dữ liệu mô phỏng | Đọc Tourwell định kỳ |
| Xuất báo cáo | `npm run report` | Không cần |

## Ai được làm gì

| | Sale | Marketing | Quản lý | Quản trị |
| :-- | :-: | :-: | :-: | :-: |
| Xem và ghi lại việc với khách của mình | ✓ | | ✓ | ✓ |
| Xem mọi khách | | ✓ | ✓ | ✓ |
| Giao khách cho sale | | ✓ | ✓ | ✓ |
| Chấm điểm lại toàn bộ | | ✓ | ✓ | ✓ |
| Dựng và chạy luồng chăm sóc tự động | | ✓ | | ✓ |
| Soạn, gửi duyệt và gửi chiến dịch | | ✓ | | ✓ |
| Duyệt hoặc trả lại chiến dịch | | | ✓ | ✓ |
| Chỉ số vận hành | | | ✓ | ✓ |
| Học lại mô hình, đổi trọng số điểm quy tắc | | | | ✓ |
| Nhập và xóa dữ liệu CSV | | | | ✓ |

## Hai chế độ chạy

- `DEMO_MODE=true` (mặc định, dùng khi trình bày): quản trị có ô "Xem như" để xem màn hình của từng vai trò, có nhãn "Dữ liệu mô phỏng".
- `DEMO_MODE=false`: giao diện đúng như nhân viên dùng. Nút "?" trên thanh trên cùng vẫn bật được hướng dẫn trên từng trang.

## Đưa vào AdenZ Care thật

Ứng dụng AdenZ Care thật đã chạy tại công ty. Bản lớp học được làm cùng giao diện và cùng cách tổ chức code để chuyển các phần sau sang:

1. Điểm quy tắc v2 và phân khúc RFM (bảng `customer_insights`).
2. Mô hình khả năng mua 90 ngày và lý do (bảng `lead_model_runs`, `lead_scores`).
3. Màn hình Hôm nay, Khách tiềm năng, Chỉ số vận hành.

Việc cần làm trước khi chạy thật:

- Kết nối Tourwell chỉ đọc thay cho dữ liệu mô phỏng, đối chiếu tên trạng thái lead và đơn hàng.
- Lịch chạy tự động: chấm điểm mỗi đêm, học lại hằng tháng kèm điều kiện chỉ thay khi không kém hơn.
- Tài khoản theo từng nhân viên, gắn sale với người dùng.
- Sao lưu cơ sở dữ liệu hằng ngày và thử khôi phục.
- Chạy song song 1–2 tháng: sale vẫn làm như cũ, so sánh danh sách "Hôm nay" với kết quả thật trước khi dùng chính thức.
