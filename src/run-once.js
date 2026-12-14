require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const { syncDashboard } = require('./sync');
const { sendReportPhotoOrText } = require('./telegram');
const { sendLineDailyPush } = require('./line');

async function main() {
  const tgToken = process.env.TELEGRAM_BOT_TOKEN;
  const tgChatId = process.env.TELEGRAM_CHAT_ID;
  const hasTelegram = Boolean(
    tgToken && tgToken !== 'your_telegram_bot_token_here' &&
    tgChatId && tgChatId !== 'your_chat_id_here'
  );
  const hasLine = Boolean(
    process.env.LINE_CHANNEL_ACCESS_TOKEN &&
    process.env.LINE_CHANNEL_SECRET &&
    process.env.LINE_GROUP_ID
  );

  if (!hasTelegram && !hasLine) {
    throw new Error('Chưa cấu hình Telegram hoặc LINE để gửi báo cáo.');
  }

  console.log('[Daily] Bắt đầu đồng bộ Dashboard...');
  const payload = await syncDashboard();

  if (hasTelegram) {
    console.log('[Daily] Đang tạo 4 ảnh và gửi qua Telegram...');
    const bot = new TelegramBot(tgToken, { polling: false });
    await sendReportPhotoOrText(bot, tgChatId, payload);
  }

  if (hasLine) {
    console.log('[Daily] Đang gửi 4 ảnh + 1 bài phân tích qua LINE...');
    await sendLineDailyPush({ payload });
  }

  console.log('[Daily] Hoàn tất gửi báo cáo!');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Daily] Lỗi:', err.message);
    process.exit(1);
  });
