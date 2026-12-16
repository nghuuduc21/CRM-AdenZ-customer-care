# Kết quả kiểm thử chấm điểm quy tắc và phân khúc RFM

Chạy tự động lúc 15:48:28 16/12/2026 bằng `npm run test:bang` · 36/36 ca đạt.

| Mã | Kịch bản | Kết quả kỳ vọng | Kết quả |
| :-- | :-- | :-- | :-: |
| TC01 | Lead đang xử lý, chưa có tương tác hay báo giá | Chỉ cộng +20 điểm trạng thái, mức nguội | Đạt |
| TC02 | Lead có báo giá trong quotes_source, trạng thái "Đã tính giá xong" | +20 +15 +10 = 45, mức ấm | Đạt |
| TC03 | Hoạt động CRM mới nhưng là tác vụ nội bộ | Không cộng điểm tương tác, ghi rõ lý do | Đạt |
| TC04 | Tương tác với khách cách 5 / 20 / 120 ngày | Lần lượt +20 / +10 / −20 | Đạt |
| TC05 | Lead đã hủy | Trừ 30 điểm, chặn ở 0, ghi lý do không đưa vào danh sách liên hệ | Đạt |
| TC06 | Lead có mọi tín hiệu tốt cùng lúc | Điểm bị chặn ở 100, mức nóng | Đạt |
| TC07 | Khách có đủ số điện thoại và email (lỗi báo cáo nêu ở 4.3) | Cộng +10; thiếu một trong hai thì không cộng | Đạt |
| TC08 | Chỉ có trạng thái báo giá dạng chữ, không có bản ghi báo giá (lỗi báo cáo nêu ở 4.3) | Cộng +15 như có báo giá | Đạt |
| TC09 | Có cả bản ghi báo giá và trạng thái báo giá dạng chữ | Không cộng điểm báo giá hai lần | Đạt |
| TC10 | Nguồn giới thiệu / quảng cáo / không ghi nguồn | Lần lượt +15 / +5 / 0 | Đạt |
| TC11 | Khách mở và bấm email trong 30 ngày; tương tác email đã quá 30 ngày | +5 và +15; quá 30 ngày không cộng | Đạt |
| TC12 | Mã hóa R theo số ngày từ chuyến đi gần nhất | ≤90→5, ≤180→4, ≤365→3, ≤730→2, >730→1 | Đạt |
| TC13 | Mã hóa F theo số đơn thành công | 1→1, 2→3, 3→4, từ 4 đơn→5 | Đạt |
| TC14 | Khách chi tiêu cao (M=5) nhưng hơn 2 năm chưa đi (R=1) | Xếp Ngủ đông trước khi xét VIP | Đạt |
| TC15 | M=5 và (F≥3 hoặc R≥4) | Xếp VIP | Đạt |
| TC16 | Các phân khúc còn lại theo thứ tự điều kiện | Trung thành, Khách mới, Cần giữ chân, Mua một lần | Đạt |
| TC17 | Khách đã mua thì không có điểm lead; khách chưa mua thì không có R/F/M | Hai trục tách riêng | Đạt |
| TC18 | Khả năng mua 90 ngày (Logistic Regression) | Là số riêng 0–100 có ngưỡng nóng/ấm/nguội, không thay điểm quy tắc | Đạt |
| TC19 | Mô phỏng nhóm đối chứng, mô hình xếp tốt hơn quy tắc | Nhóm theo mô hình gặp nhiều người mua hơn, khoảng tin cậy nằm trên 0 | Đạt |
| TC20 | Chạy mô phỏng hai lần cùng hạt giống | Cho cùng kết quả (báo cáo không đổi số giữa các lần tạo) | Đạt |
| TC21 | Cỡ mẫu thử nghiệm thật để phát hiện 43% → 52% | Khoảng 480 lượt gọi mỗi nhóm; chênh lệch bằng 0 thì không đo được | Đạt |
| TC22 | File có cột họ tên, số điện thoại hoặc email | Từ chối cả file, không nhập dòng nào | Đạt |
| TC23 | Số điện thoại hoặc email gõ lẫn vào cột chữ (nguồn, mã khách…) | Từ chối cả file và chỉ ra dòng, cột | Đạt |
| TC24 | Thiếu cột bắt buộc ngay_tao | Từ chối file, nêu tên cột thiếu | Đạt |
| TC25 | Dòng sai: trạng thái lạ, ngày tương lai, phản hồi trước khi tạo, mã trùng | Loại đúng dòng sai kèm lý do, giữ dòng đúng | Đạt |
| TC26 | Định dạng Việt Nam: dấu chấm phẩy, BOM, ngày DD/MM/YYYY, "có/không", số có dấu chấm nghìn | Đọc đúng; giờ tính theo giờ Việt Nam | Đạt |
| TC27 | Lead Thành công | Có ngày chốt thì dùng, không có thì lấy ngày phản hồi/ngày tạo; file mẫu đọc lại được | Đạt |
| TC28 | Luồng nuôi dưỡng, khách chưa mở email | Đi nhánh "không": email ngày 0, chờ 3+7 ngày, email thứ hai ngày 10 | Đạt |
| TC29 | Khách đã mở email | Đi nhánh "có": giao lại cho sale ở ngày 3 | Đạt |
| TC30 | Khách không có email, đã từ chối nhận, hoặc chưa có sale | Bỏ qua bước tương ứng và đếm lý do, không gửi | Đạt |
| TC31 | Điều kiện bắt đầu | Chỉ khách khớp mới vào luồng (mức Theo dõi thêm, phân khúc, lead mới trong N ngày) | Đạt |
| TC32 | Kiểm tra luồng từ trình duyệt | Từ chối bước trùng mã, chờ 0 ngày, email trống, điều kiện thiếu; chấp nhận các luồng mẫu | Đạt |
| TC33 | Chọn người nhận chiến dịch | Cùng loại điều kiện là "hoặc", khác loại là "và" | Đạt |
| TC34 | Khách không nhận email | Loại khách không có email, đã từ chối, vừa nhận quảng cáo trong 7 ngày; đếm từng lý do | Đạt |
| TC35 | Kiểm tra chiến dịch trước khi gửi duyệt | Cần tên, tiêu đề, nội dung và ít nhất một điều kiện; bỏ phân khúc không hợp lệ | Đạt |
| TC36 | Mô phỏng lượt mở/bấm (dữ liệu mô phỏng) | Không đổi giữa các lần chạy; khách hay mở email có tỷ lệ mở cao hơn | Đạt |
