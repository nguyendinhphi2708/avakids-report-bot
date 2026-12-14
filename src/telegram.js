require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const { answerQuery, loadDashboard, formatDailyReport } = require('./query');
const { syncDashboard } = require('./sync');
const { renderAllReportImages } = require('./renderImage');

function splitMessage(text, maxLen = 3900) {
  if (text.length <= maxLen) return [text];
  const chunks = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    let idx = remaining.lastIndexOf('\n', maxLen);
    if (idx < maxLen * 0.5) idx = maxLen;
    chunks.push(remaining.slice(0, idx));
    remaining = remaining.slice(idx).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function sendLongMessage(bot, chatId, text) {
  for (const part of splitMessage(text)) {
    await bot.sendMessage(chatId, part);
  }
}

async function sendReportPhotoOrText(bot, chatId, payload) {
  if (!payload || !payload.data) {
    await bot.sendMessage(chatId, '⚠️ Hệ thống chưa có dữ liệu. Vui lòng chạy đồng bộ Dashboard trước.');
    return;
  }
  try {
    const files = await renderAllReportImages(payload);
    const shop = payload.data.shop ? `${payload.data.shop.ma} - ${payload.data.shop.ten}` : 'Shop';
    const captions = [
      `📊 [1/4] DOANH THU THEO NHÂN VIÊN · ${shop}`,
      `📈 [2/4] CHI TIẾT DOANH THU · ${shop}`,
      `🏷️ [3/4] NGÀNH HÀNG & HÃNG 182 · ${shop}`,
      `📦 [4/4] TỒN KHO & CẬN DATE ≤ 30 NGÀY · ${shop}`,
    ];
    for (let i = 0; i < files.length; i++) {
      try {
        await bot.sendPhoto(chatId, files[i], { caption: captions[i] });
      } catch (photoErr) {
        // Nếu ảnh 3 quá dài vượt giới hạn nén ảnh của Telegram, gửi dạng file ảnh gốc (vẫn xem trực tiếp trên điện thoại)
        await bot.sendDocument(chatId, files[i], { caption: captions[i] });
      }
    }
  } catch (err) {
    console.error('[Report] Lỗi tạo ảnh, chuyển sang gửi chữ:', err.message);
    await sendLongMessage(bot, chatId, formatDailyReport(payload));
  }
}

function startTelegramBot({ onSyncRequest } = {}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || token === 'your_telegram_bot_token_here') {
    console.warn('[Telegram] Chưa cấu hình TELEGRAM_BOT_TOKEN trong .env');
    return null;
  }

  const bot = new TelegramBot(token, { polling: true });
  console.log('[Telegram] Bot đang chạy (long polling)...');

  bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = (msg.text || '').trim();
    if (!text) return;

    try {
      if (text.startsWith('/start') || text.startsWith('/id')) {
        await bot.sendMessage(
          chatId,
          `👋 Xin chào!\nChat ID của bạn là: ${chatId}\n\nHãy copy số này điền vào TELEGRAM_CHAT_ID trong file .env để nhận báo cáo tự động lúc 08:00 sáng hằng ngày.\n\n• /baocao — Xem báo cáo dạng ẢNH đẹp\n• /baocaotext — Xem báo cáo dạng CHỮ để copy\n• "help" — Xem tất cả lệnh tra cứu`
        );
        return;
      }

      if (text.startsWith('/baocaotext')) {
        const payload = loadDashboard();
        await sendLongMessage(bot, chatId, formatDailyReport(payload));
        return;
      }

      if (text === '/baocao' || text.toLowerCase() === 'baocao' || text.toLowerCase() === 'báo cáo') {
        await bot.sendMessage(chatId, '🖼️ Đang tạo ảnh báo cáo...');
        await sendReportPhotoOrText(bot, chatId, loadDashboard());
        return;
      }

      if (text.startsWith('/sync')) {
        await bot.sendMessage(chatId, '⏳ Đang đồng bộ dữ liệu mới nhất từ Dashboard, vui lòng chờ vài giây...');
        const payload = onSyncRequest ? await onSyncRequest() : await syncDashboard();
        await sendReportPhotoOrText(bot, chatId, payload);
        return;
      }

      const reply = answerQuery(text);
      await sendLongMessage(bot, chatId, reply);
    } catch (err) {
      console.error('[Telegram] Lỗi xử lý tin nhắn:', err.message);
      await bot.sendMessage(chatId, `❌ Có lỗi xảy ra: ${err.message}`).catch(() => {});
    }
  });

  bot.on('polling_error', (err) => {
    console.error('[Telegram] Polling error:', err.message);
  });

  return bot;
}

async function sendDailyReport(bot) {
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!chatId || chatId === 'your_chat_id_here') {
    console.warn('[Report] Bỏ qua gửi báo cáo 08:00 vì chưa cấu hình TELEGRAM_CHAT_ID trong .env');
    return;
  }
  await sendReportPhotoOrText(bot, chatId, loadDashboard());
  console.log(`[Report] Đã gửi báo cáo hằng ngày tới chat ${chatId}`);
}

if (require.main === module) {
  startTelegramBot();
}

module.exports = { startTelegramBot, sendDailyReport, sendLongMessage, sendReportPhotoOrText };
