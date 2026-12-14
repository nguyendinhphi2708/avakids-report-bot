# AVAKids Telegram Bot (Google Apps Script Dashboard)

Bot Telegram tự động đồng bộ dữ liệu từ Google Apps Script Web App (`STATE.data`) bằng Playwright (dùng Chrome Profile đã đăng nhập), tự động gửi **Báo cáo tổng hợp lúc 08:00 sáng hằng ngày** để bạn copy paste thẳng vào LINE, đồng thời cho phép tra cứu trực tiếp theo tên nhân viên.

## 1. Cài đặt

```powershell
cd d:\LINE
npm.cmd install
npx.cmd playwright install chromium
copy .env.example .env
```

## 2. Tạo Telegram Bot & Lấy Token (30 giây, miễn phí)

1. Mở Telegram, tìm `@BotFather` (có tích xanh).
2. Nhắn `/newbot` → đặt tên hiển thị (vd: `AVAKids Shop Bot`) → đặt username kết thúc bằng `bot` (vd: `avakids_shop_bot`).
3. `@BotFather` trả về một chuỗi `HTTP API token` → copy dán vào `TELEGRAM_BOT_TOKEN=` trong file `.env`.

## 3. Đăng nhập Google 1 lần (lưu phiên vào `chrome-profile/`)

```powershell
npm.cmd run login
```

Trình duyệt sẽ mở lên. Bạn đăng nhập tài khoản Gmail đã được cấp quyền xem Dashboard, chờ trang tải xong dữ liệu là cửa sổ tự đóng và lưu file `data/dashboard.json`.

## 4. Lấy `TELEGRAM_CHAT_ID` & Chạy Bot 08:00 sáng

1. Chạy `npm.cmd start`.
2. Mở Telegram, tìm bot bạn vừa tạo và bấm **Start** (hoặc nhắn `/start`).
3. Bot sẽ trả về **Chat ID** của bạn (một dãy số). Copy số đó dán vào `TELEGRAM_CHAT_ID=` trong file `.env`, rồi tắt (`Ctrl+C`) và chạy lại `npm.cmd start`.
   *(Nếu muốn gửi báo cáo vào một **nhóm Telegram**, chỉ cần thêm Bot vào nhóm rồi nhắn `/start` trong nhóm để lấy Chat ID của nhóm.)*

## 5. Các lệnh trên Telegram

- `/baocao` — Xuất ngay báo cáo tổng hợp 4 mục (Doanh thu & target, Quỹ thưởng & thưởng nóng, Số bán từng NV, Thưởng dự kiến từng NV) để copy paste vào LINE.
- `/sync` — Lấy dữ liệu mới nhất từ Dashboard ngay lập tức.
- `doanh thu`, `thuong`, `so ban` — Xem nhanh từng phần.
- `<tên hoặc mã NV>` (vd: `Minh`, `thuong Lan`) — Xem chi tiết doanh thu & thưởng của nhân viên đó.
