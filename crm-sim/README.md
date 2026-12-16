# AdenZ CRM (mô phỏng)

Ứng dụng học tập độc lập. Chỉ nhập thông tin giả. Không ghi thông tin định danh thật vào tên, tên sản phẩm hay nhãn kết nối. Không dùng cơ sở dữ liệu của Care.

## Khởi động trên PowerShell

Cần Node 24.16+, Docker Compose và OpenSSL (có trong Git for Windows). Từ thư mục crm-sim:

```powershell
npm install
npm run init
docker compose up -d --wait
npm run migrate
npm run seed
npm run dev
```

Mở [AdenZ CRM](https://localhost:3200). Lần sau chỉ cần Docker đang chạy và `npm start` nếu bản build không đổi. `npm run dev` biên dịch rồi phục vụ cùng cổng HTTPS. Chạy lại sau khi sửa giao diện. Dừng máy chủ bằng Ctrl+C, dừng PostgreSQL bằng `docker compose stop`.

- PostgreSQL riêng tại 127.0.0.1:5440, database adenz_crm_sim. Mật khẩu DB sinh trong .env. HTTPS dùng .local/key.pem và .local/cert.pem. Chứng chỉ tự ký chỉ cho localhost, trình duyệt chưa tin cậy có thể cảnh báo. Có thể thay cặp PEM bằng chứng chỉ localhost được máy tin cậy. Không tắt xác minh TLS.
- Xem tài khoản admin, manager, sale1–sale8 trong `.local/accounts.txt` sau khi seed. Mật khẩu ngẫu nhiên dành riêng cho demo. Không chia sẻ .env hay .local. Tài khoản quản trị vào Cài đặt để quản lý nhân viên và bật/tắt các giá trị danh mục cố định.
- Seed chỉ chạy trên DB trống, không ghi đè. Mặc định mốc là ngày chạy ở Việt Nam. Để tái lập cùng dữ liệu nghiệp vụ đặt `$env:CRM_DATE='2026-12-16'` trước khi seed trên DB riêng mới. Mốc này có 2.500 khách, 3.490 lead, 425 đang mở, 1.151 thành công, 1.926 báo giá, 7.576 hoạt động, 2.311 phiếu thu. Lỗi thiếu dữ liệu chỉ dành cho mô phỏng. Khi thao tác thủ công, hủy lead bắt buộc có lý do.
- Luồng thử gồm tạo khách → tạo lead → bấm mã lead để ghi hoạt động, báo giá → chuyển Thành công → lập đơn → lập phiếu → quản lý duyệt. Nhân viên chỉ xem khách mình phụ trách. Số đã thu chỉ tính phiếu được duyệt.

## Kết nối Care

Vào **Cài đặt → Token API**, đặt tên kết nối và chọn **Tạo token**. Sao chép ngay, lưu trong kho bí mật của bên đọc. CRM chỉ giữ mã băm. Có thể thu hồi tại đây và xem 200 lượt gần nhất ở Nhật ký API. API công khai cho Care chỉ nhận GET, 25 dòng/trang, hai lượt/giây/token. Các thao tác nhập liệu dùng phiên riêng dưới /internal.

Ví dụ PowerShell 7, nhập token tại lời nhắc:

```powershell
$token = Read-Host 'Token CRM' -MaskInput
curl.exe --cacert .local/cert.pem -H "Authorization: Bearer $token" "https://localhost:3200/api/v1/customers?page=1"
Remove-Variable token
```

Địa chỉ cơ sở cho TourwellClient là `https://localhost:3200/api/v1`. Trong phiên PowerShell khởi động tiến trình Node đọc CRM, đặt `$env:NODE_EXTRA_CA_CERTS=(Resolve-Path .local/cert.pem).Path` từ thư mục crm-sim trước khi chuyển thư mục. Chỉ dùng bản Care và DB thử nghiệm tách biệt vì ID giả có thể trùng ID của nguồn khác.

## Kiểm tra

```powershell
npm test
npm run build
$env:NODE_EXTRA_CA_CERTS=(Resolve-Path .local/cert.pem).Path
npm run test:ui
npm run test:care
```

Các bài kiểm thử cần DB mô phỏng đã seed. Kiểm thử UI dùng jsdom với bundle đã build và tài khoản cục bộ. Bài cuối là tùy chọn, cần bản build connector bên cạnh ở ../../adenz-care/dist/connectors/tourwell hoặc đặt CARE_CONNECTOR trỏ tới thư mục đó. Client đọc sản phẩm, nhân viên và điểm đến qua HTTPS. Với sáu danh sách lớn, bài thử lấy từng tập bằng limit để kiểm tra mapper. Bộ test API riêng đối chiếu hết các trang qua hàm truy vấn. Không chạy đồng bộ ghi vào Care.

**Giới hạn tích hợp** — mapLead trong bản Care được đối chiếu chưa ánh xạ destination, pax_count, budget_per_pax, travel_month, first_response_at_iso, lost_reason. CRM có trả đủ sáu trường. Cần bổ sung ánh xạ và lưu trữ phía Care nếu muốn dùng các trường này để học. Việc đọc thành công chưa chứng minh mô hình đã học từ dữ liệu CRM.

Xem [wireframe](WIREFRAMES.md) và [cấu hình giao diện](web/theme.ts). Bản demo tải một ảnh chụp dữ liệu theo quyền mỗi lần làm mới. Cách này dành cho quy mô đồ án trên máy cục bộ.
