require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const { syncDashboard } = require('./sync');
const { sendReportPhotoOrText } = require('./telegram');

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || token === 'your_telegram_bot_token_here') {
    throw new Error('Thiếu TELEGRAM_BOT_TOKEN');
  }
  if (!chatId || chatId === 'your_chat_id_here') {
    throw new Error('Thiếu TELEGRAM_CHAT_ID');
  }

  console.log('[Daily] Bắt đầu đồng bộ Dashboard...');
  const payload = await syncDashboard();

  console.log('[Daily] Đang tạo 4 ảnh và gửi qua Telegram...');
  const bot = new TelegramBot(token, { polling: false });
  await sendReportPhotoOrText(bot, chatId, payload);
  console.log('[Daily] Hoàn tất gửi báo cáo!');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Daily] Lỗi:', err.message);
    process.exit(1);
  });
