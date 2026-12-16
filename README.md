# Customer Care Team Demo

A PostgreSQL-backed customer-care learning project. Its navigation, customer profiles, campaign flow, care journeys, dashboard, scoring screens, and settings follow the Care application layout. The repository contains a synthetic demo seeder and has no company database, credentials, API tokens, internal planning documents, or live email delivery.

## Requirements

- Node.js 24 or newer
- Docker Desktop
- Git

## Run locally (PowerShell)

```powershell
Copy-Item .env.example .env
notepad .env
```

Set a private local value for `POSTGRES_PASSWORD` and save the file. Keep `.env` local. Then run:

```powershell
docker compose up -d
npm install
npm run migrate
npm run seed:all
npm run dev
```

Open `http://127.0.0.1:3000`. On first use, create the local administrator account from the login page. Check the database at `http://127.0.0.1:3000/health`.

The demo seeder generates fictional customers, products, orders, leads, activities, and campaign history. Re-running `npm run seed:demo` replaces only rows marked as demo. Campaign and journey actions are simulations; the app does not send real email or connect to an external CRM. To load the team workbook `data/source/customers.xlsx` instead, run `npm run import:customers`; its rows are stored with the demo data, so real and demo records stay separate.

Lead conversion model experiments are documented in [`docs/lead-conversion-model.md`](docs/lead-conversion-model.md). They compare Logistic Regression and HistGradientBoosting on privacy-safe, time-stamped lead snapshots. The all-sheets synthetic workbook has mature 90-day outcomes for an experimental run; its metrics describe only generated data, not real customer behavior. Training inputs and artifacts belong under ignored `data/ml/` and must not be committed.

## Lead scoring (chấm điểm khách hàng tiềm năng)

Đề tài: ứng dụng chấm điểm khách hàng tiềm năng trên dữ liệu CRM. `npm run seed:crm` tạo một CRM du lịch mô phỏng (khách, lead, hoạt động, email, đơn), huấn luyện mô hình hồi quy logistic và chấm điểm các lead đang mở. Ứng dụng tên **AdenZ Care**, mỗi vai trò chỉ thấy màn hình công việc của mình (sale: Hôm nay, Khách tiềm năng, Khách hàng; quản lý thêm Tổng quan, Chỉ số vận hành, Nguồn khách; quản trị thêm Mô hình chấm điểm). Mỗi khách có ba con số tách riêng: **điểm quy tắc** (khách chưa mua), **phân khúc RFM** (khách đã mua) và **khả năng mua 90 ngày** (lead đang mở). `DEMO_MODE=true` (mặc định) bật công cụ trình diễn: "Xem như" vai trò khác và nhãn "Dữ liệu mô phỏng"; `DEMO_MODE=false` cho giao diện đúng như nhân viên dùng. Phần chứng minh cho báo cáo (quy trình, kiểm thử, KPI mục 6.2, đánh giá mô hình, so sánh quy tắc và mô hình) không nằm trong ứng dụng: `npm run report` tạo file `docs/bao-cao/bao-cao-cham-diem.html` mở được không cần máy chủ, in ra PDF được. Màn hình **Dữ liệu** (quản trị) kiểm tra chất lượng dữ liệu và nhập CSV đã ẩn danh theo từng đợt, xóa được; file thử trong `fixtures/nhap-thu/`. Cách vận hành: [docs/van-hanh.md](docs/van-hanh.md). Có thêm API `/api/v1` dùng API key (tài liệu tại `/api-docs.html`). Phương pháp, kết quả và kịch bản demo: [docs/lead-scoring.md](docs/lead-scoring.md).

```powershell
npm run seed:all   # seed:demo rồi seed:crm
npm run build:web  # giao diện React (cùng khung với AdenZ Care) vào dist/web
npm run dev        # mở http://127.0.0.1:3100
npm run check      # kiểm tra kiểu (máy chủ + giao diện) + kiểm thử
npm run test:bang  # chạy kiểm thử và ghi bảng Đạt/Không đạt vào docs/ket-qua-kiem-thu.md
```

Công thức điểm quy tắc đổi ngày 15/12/2026 (bản v2, ghi trong `src/modules/scoring/scoring.constants.ts`): cộng +10 khi có đủ số điện thoại và email, và tính trạng thái báo giá dạng chữ khi chưa có bản ghi báo giá. Điểm mới vì vậy khác số trong các hình chụp trước ngày này.

Giao diện dùng React + Ant Design, cùng theme và bố cục với ứng dụng AdenZ Care (`web/`). Khi sửa giao diện, chạy thêm `npm run dev:web` (http://127.0.0.1:5174, tự nạp lại khi sửa code). Các màn hình cũ vẫn mở được tại `/classic.html`.

### Import the all-sheets demo workbook

Place `aden z_demo_all_sheets_10000.xlsx` under `data/source/` (the directory is gitignored), start PostgreSQL, run `npm run migrate`, then run `npm run seed:snapshot`. This replaces rows imported by the `xlsx-*` demo keys and imports customers, activities, leads, orders, passengers, and products. Passport and visa columns in the workbook are currently retained in the source file but not stored because the team demo schema does not model them. To export privacy-safe lead training rows, run `npm run ml:export:lead`; the export excludes names, emails, phone numbers, and IDs.

### Demo scoring and estimates

RFM describes observed purchase recency, frequency, and spend; it is not a forecast. The in-app lead scores and purchase/churn estimates still use transparent rules. The offline ML experiment does not feed the application or trigger email. The scoring page and weight updates recompute demo records using the same scoring service as the application.

## Project structure

- `src/modules/` contains the auth, customer, campaign, journey, dashboard, scoring, settings, catalog, and care-task modules.
- `src/db/` contains PostgreSQL connection and migration runner.
- `migrations/` contains ordered SQL migrations.
- `public/` contains the web interface.
- `src/scripts/demo-seed.service.ts` builds the synthetic dataset; `src/scripts/seed-demo.ts` is its command-line entry point.

## Team workflow

Each teammate should use a feature branch and a separate local `.env`/database. Use fabricated information only. Before committing, inspect `git status --short` and make sure `.env`, workbooks, database dumps, screenshots with customer data, and other private company material are not staged. See [team-workflow.md](docs/team-workflow.md).

## Useful commands

```powershell
npm run typecheck
npm run build
npm start
docker compose down
```

`docker compose down` stops PostgreSQL and keeps its data volume. `docker compose down -v` permanently deletes this local demo database.
