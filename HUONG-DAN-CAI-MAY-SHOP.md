# Hướng dẫn cài Bot lên máy tính cửa hàng (Tự động 100%, không cần gõ lại lệnh)

## Bước 1: Cài phần mềm nền trên máy cửa hàng (1 lần)
1. Tải và cài **Node.js (bản LTS)** tại `https://nodejs.org`.
2. Cài **ngrok** (để có 1 đường link HTTPS cố định vĩnh viễn, không bao giờ phải đổi Webhook LINE):
   Mở PowerShell chạy:
   ```powershell
   winget install ngrok.ngrok --source winget
   ```
   *(Hoặc tải file cài đặt tại `https://ngrok.com/download`.)*

## Bước 2: Lấy tên miền cố định miễn phí của ngrok (1 phút)
1. Đăng ký tài khoản miễn phí tại `https://dashboard.ngrok.com`.
2. Vào mục **Your Authtoken** → copy lệnh `ngrok config add-authtoken ...` chạy 1 lần trong PowerShell trên máy cửa hàng.
3. Vào mục **Domains** → bấm **New Domain** (ngrok tặng miễn phí 1 domain cố định dạng `abc-xyz.ngrok-free.app`).
4. Mở file `.env` điền 2 dòng:
   ```dotenv
   NGROK_DOMAIN=abc-xyz.ngrok-free.app
   PUBLIC_BASE_URL=https://abc-xyz.ngrok-free.app
   ```
5. Dán `https://abc-xyz.ngrok-free.app/webhook` vào **LINE Developers Console → Messaging API → Webhook URL** → bấm **Update** → **Verify** *(làm 1 lần duy nhất này, về sau không bao giờ đổi nữa)*.

## Bước 3: Chép dự án sang máy cửa hàng & Đăng nhập Dashboard
1. Copy thư mục dự án sang máy cửa hàng (vd `D:\AVAKids-Bot\`) **kèm theo file `.env`**.
   *(Không cần copy 2 mục `AVAKids · Dashboard QLST.html` và `AVAKids · Dashboard QLST_files`.)*
2. Mở PowerShell trong thư mục đó chạy 1 lần:
   ```powershell
   npm.cmd install
   npx.cmd playwright install chromium
   npm.cmd run login
   ```
   *(Khi trình duyệt mở ra, đăng nhập Gmail xem Dashboard 1 lần rồi đóng.)*

## Bước 4: Cài tự khởi động ẩn hoàn toàn cùng Windows
1. Chuột phải vào file `khoi-dong-bot-an.vbs` *(chạy ẩn hoàn toàn, không hiện cửa sổ đen)* → chọn **Create shortcut** (Tạo lối tắt).
2. Bấm tổ hợp phím **`Win + R`**, gõ **`shell:startup`** rồi nhấn `Enter`.
3. Kéo file Shortcut vừa tạo thả vào thư mục Startup đó.

**Hoàn tất!** Từ giờ mỗi sáng nhân viên mở máy tính cửa hàng lên là Bot + ngrok tự chạy ngầm:
- Gõ **`baocao`** trong nhóm LINE bất kỳ lúc nào → trả lời ngay 4 ảnh + 1 bài phân tích (**0 quota**).
- Quá **09:30 sáng** chưa ai gõ `baocao` → tự động đẩy báo cáo vào nhóm LINE.
- Nếu phiên Google có sự cố → tự động báo ngay về **Telegram** của bạn và tạm dừng gửi LINE để tránh sai số.
