# Dự đoán lead chuyển đổi (giai đoạn đầu)

Mục tiêu là dự đoán một lead có phát sinh đơn thành công trong 90 ngày sau ngày chốt hay không. Đây là bài toán phân loại nhị phân có giám sát. RFM không phải mục tiêu của mô hình này.

## Trạng thái dữ liệu hiện tại

Workbook demo tổng hợp `aden z_demo_all_sheets_10000.xlsx` có 10.000 khách, lead, đơn, hoạt động và sản phẩm cùng 24.797 hành khách. Theo mốc 18/11/2026 và quy tắc nhãn 90 ngày, workbook có khoảng 8.511 lead trưởng thành, gồm 1.107 nhãn mua và 7.404 nhãn không mua. Có 144 lead mang `updated_at` sau mốc quan sát nên không được dùng làm snapshot trưởng thành. Đây là dữ liệu giả lập, phù hợp để thử pipeline và giao diện báo cáo, không đại diện kết quả kinh doanh.

Schema chỉ lưu trạng thái lead mới nhất, không có lịch sử thay đổi trạng thái. Vì vậy mỗi lead trong workbook chỉ tạo một snapshot xấp xỉ tại `updated_at`; kết quả huấn luyện trên workbook chỉ là thử nghiệm theo dữ liệu mô phỏng. Không coi lead chưa đủ 90 ngày là nhãn âm.

Đã thêm pipeline so sánh Logistic Regression với HistGradientBoostingClassifier. Pipeline chỉ đọc CSV snapshot đã chuẩn bị, không kết nối database. Pipeline yêu cầu ít nhất 100 nhãn trưởng thành và tối thiểu 10 nhãn dương/âm trong cả phần train và test theo thời gian; nếu thiếu, nó chỉ ghi báo cáo kiểm tra dữ liệu và không tạo model.

## Dữ liệu mỗi dòng

Mỗi dòng là một lead tại `snapshot_at`; mọi đặc trưng phải được biết tại hoặc trước thời điểm đó. `outcome_window_end` phải cách snapshot ít nhất 90 ngày. Nhãn là 1 nếu khách liên kết phát sinh đơn thành công trong 90 ngày sau snapshot, nếu không thì 0.

Các trường được phép gồm tuổi lead, số lead/đơn/chi tiêu trước đó, báo giá, hoạt động chăm sóc và tương tác email trước snapshot, có email/số điện thoại, trạng thái/nguồn/dịch vụ/báo giá. Không đưa tên, email, số điện thoại, mã khách, đơn tương lai hay trường cập nhật sau snapshot vào đặc trưng. Template CSV nằm tại `ml/lead_training_template.csv`.

Khi một lead được chụp nhiều lần, các snapshot có liên quan. Báo cáo hiện chia theo thời gian; khi đủ dữ liệu cần thêm đánh giá giữ riêng nhóm khách để đo khả năng tổng quát hóa sang khách mới.

## Chạy cục bộ

```powershell
python -m pip install -r ml/requirements.txt
# Import toàn bộ workbook demo vào PostgreSQL (đường dẫn mặc định của npm run seed:snapshot).
npm run seed:snapshot
# Xuất snapshot trưởng thành từ dữ liệu demo trong PostgreSQL.
npm run ml:export:lead
# Smoke-test kỹ thuật với 10.000 dòng synthetic riêng biệt.
npm run ml:generate:synthetic -- --input data/ml/lead_training.csv --rows 10000
npm run ml:lead -- --input data/ml/smoke/lead_training_synthetic.csv --output data/ml/smoke/artifacts
# Chạy thí nghiệm offline trên workbook tổng hợp (các metric vẫn chỉ là synthetic).
npm run ml:lead -- --input data/ml/lead_training.csv --output data/ml/workbook-artifacts --observation-cutoff 2026-11-18
```

Generator bootstrap nhóm trạng thái/nguồn/dịch vụ từ workbook demo rồi tạo biến thiên và nhãn theo một công thức mô phỏng đã mã hóa trong script. Nó không tạo thêm khách/đơn trong PostgreSQL. Metric trong `data/ml/smoke/artifacts/lead_model_report.json` chỉ xác nhận pipeline chạy và học được tín hiệu mô phỏng; không dùng để tuyên bố mô hình có độ chính xác nghiệp vụ. Báo cáo ghi `dataset_origin=synthetic_smoke_only` để phân biệt.

Lệnh export chỉ đọc các bản ghi demo (`is_demo=true`) và dùng thời điểm cập nhật lead làm mốc snapshot. Đặc trưng lịch sử được giới hạn trước mốc đó; nhãn dựa vào đơn thành công trong 90 ngày tiếp theo. Workbook chỉ lưu trạng thái cuối nên đây là snapshot xấp xỉ; để đánh giá production cần ghi snapshot theo thời gian thực từ nay trở đi. CSV ghi `dataset_origin` để báo cáo nhận diện rõ nguồn workbook mô phỏng. Workbook không có lịch sử mở/nhấp email nên hai đặc trưng email sẽ không có tín hiệu từ file này.

Pipeline dùng 80% thời gian đầu để train, 20% cuối để test. Khi đủ dữ liệu, JSON sẽ có các chỉ số:

| Chỉ số | Cách đọc |
|---|---|
| ROC-AUC | Khả năng xếp khách mua cao hơn khách không mua trên nhiều ngưỡng; 0.5 gần mức ngẫu nhiên, 1.0 là phân tách hoàn hảo. |
| PR-AUC | Chất lượng tìm nhóm mua; nên xem cùng tỷ lệ lead mua vì hữu ích khi nhãn mua ít. |
| Precision / Recall / F1 tại 0.5 | Chất lượng phân loại ở ngưỡng 50%; ngưỡng này chỉ là mặc định kỹ thuật, không phải ngưỡng nghiệp vụ đã tối ưu. |
| Confusion matrix | TP: dự đoán mua và thực sự mua; FP: dự đoán mua nhưng không mua; FN: bỏ sót lead sẽ mua; TN: dự đoán không mua và không mua. |
| Precision / Recall top 20% | Trong nhóm 20% lead điểm cao nhất, bao nhiêu lead mua và bao nhiêu lead mua được tìm thấy. Hữu ích khi sale chỉ có thời gian gọi một phần danh sách. |
| Brier score | Sai số xác suất; càng thấp càng tốt, nhưng phải đọc cùng phân bố nhãn và kiểm tra hiệu chỉnh. |
| Majority-class baseline | Accuracy nếu luôn đoán lớp phổ biến nhất; model cần so với baseline này vì accuracy đơn lẻ có thể gây hiểu nhầm. |

Audit dữ liệu hiển thị tổng mẫu, mẫu trưởng thành, mẫu bị loại, số nhãn dương/âm và tỷ lệ mua. Hãy tạo lại CSV từ workbook mới trước khi chạy model; CSV cũ có thể phản ánh một snapshot dataset trước đó.

### Cách kiểm thử

1. **Kiểm tra pipeline kỹ thuật:** dùng bộ CSV giả lập cân bằng chỉ để xác nhận lệnh chạy, báo cáo và artifact được tạo. Không dùng metric từ dữ liệu giả này để kết luận mô hình nghiệp vụ tốt.
2. **Kiểm tra chất lượng dữ liệu:** xác nhận snapshot chưa đủ 90 ngày bị loại; nhãn mua chỉ tính từ đơn thành công sau snapshot; không có thông tin phát sinh sau snapshot trong feature.
3. **Kiểm định offline:** giữ 20% giai đoạn mới nhất làm test. Kiểm tra cả confusion matrix, PR-AUC, precision/recall, Brier và baseline; xác nhận tập test có đủ cả hai nhãn.
4. **Shadow mode:** chạy model song song với điểm quy tắc, không tự gửi email. Sale xử lý lead như bình thường; sau 90 ngày so sánh nhóm dự đoán cao với kết quả đơn thực tế rồi mới cân nhắc dùng điểm model.

Báo cáo và model được lưu dưới `data/ml/`, vốn đã được gitignore.

Kết quả hiện chỉ là thử nghiệm. Chưa đưa xác suất vào giao diện hoặc chăm sóc tự động trước khi đánh giá hiệu chỉnh xác suất, kiểm định trên giai đoạn mới hơn và so sánh với quy tắc hiện hành. Không commit CSV, báo cáo dữ liệu, hoặc model artifact.
