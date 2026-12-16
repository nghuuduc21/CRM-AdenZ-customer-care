# AdenZ CRM (mô phỏng) · Sơ đồ thao tác

Đăng nhập → Bảng điều khiển → Khách hàng → Hồ sơ → Lead → Báo giá và Hoạt động → Lead thành công → Đơn hàng → Phiếu thu → Duyệt.
Sản phẩm tour hỗ trợ nhập dòng dịch vụ. Cài đặt chỉ dành cho quản trị. Mọi màn hình dùng thông báo lỗi tiếng Việt và cho phép thử lại. Cửa sổ nhập giữ dữ liệu khi lưu thất bại.

| Màn hình | Bố cục từ trên xuống, trái sang phải | Ant Design 5 | Rỗng | Tải | Lỗi |
|---|---|---|---|---|---|
| Đăng nhập | Minh họa chuyến đi · Tài khoản, mật khẩu, đăng nhập | Form, Input.Password, Button | Trường trống | Khóa nút gửi | Thông báo tại biểu mẫu |
| Bảng điều khiển | Bốn chỉ số · Lead đang xử lý theo người và lịch nhắc · Phiếu đợi duyệt | Card, Progress, Table | Chưa có giao dịch | Skeleton | Alert và tải lại |
| Khách hàng | Tìm kiếm · Nhóm, hạng, nguồn, nhân viên · Bảng → thêm khách | Input, Select, Table, Modal | Không có kết quả | Skeleton | Kiểm tra liên hệ giả |
| Hồ sơ | Tên, liên hệ · Điểm đến · Lead, đơn, hoạt động theo thời gian | Drawer, Tag, Timeline | Chưa có chuyến đi | Skeleton khi lấy dữ liệu | Thông báo khi không có quyền |
| Lead | Tìm kiếm · Danh sách hoặc bốn cột kéo thả · Thêm | Segmented, Table, Card, Select | Cột trống | Skeleton | Không chuyển nếu thiếu lý do |
| Chi tiết lead | Nhu cầu, nguồn, nhân viên · Báo giá · Hoạt động · Tạo đơn | Drawer, Descriptions, Timeline | Chưa báo giá | Skeleton | Giữ trạng thái khi lỗi |
| Báo giá | Danh sách → Chọn lead, trạng thái, tổng tiền | Modal, Form, InputNumber | Chưa có | Nút lưu bận | Số tiền không hợp lệ |
| Hoạt động | Tất cả hoặc lịch nhắc → Lead, kênh, thời gian | Segmented, Table, Form | Chưa có lịch | Skeleton | Nhắc không ở tương lai |
| Đơn hàng | Danh sách → Dịch vụ, ngày đi về, tổng và số dư | Table, Drawer, Form.List | Chưa có đơn | Nút lưu bận | Ngày đảo, lead đã có đơn |
| Phiếu thu | Chờ duyệt hoặc tất cả → Đơn, tiền, phương thức → Duyệt | Table, Popconfirm, Tag | Chưa có phiếu | Nút bận | Vượt dư nợ hoặc đã duyệt |
| Sản phẩm tour | Bảng tên, loại, thời lượng, thị trường, giá → Thêm | Table, Select, Modal | Chưa có tour | Skeleton | Thiếu tên hoặc giá |
| Cài đặt | Nhân viên · Danh mục · Khóa truy cập · Nhật ký | Tabs, Table, Modal, Popconfirm | Chưa phát hành khóa | Spin | Alert, không hiện lại khóa |

Màu thương hiệu chàm, nền sáng xám xanh, điểm nhấn cam hoàng hôn. Cấu hình cụ thể nằm tại web/theme.ts. Sidebar thu thành ngăn trên điện thoại, bảng rộng và Kanban cuộn trong khung. Trạng thái luôn có chữ.
