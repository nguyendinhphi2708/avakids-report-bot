require('dotenv').config();
const cron = require('node-cron');
const { syncDashboard } = require('./sync');
const { loadDashboard } = require('./query');
const { startTelegramBot, sendDailyReport } = require('./telegram');
const {
  startLineServer,
  sendLineDailyPush,
  loadLineState,
  saveLineState,
  getTodayVN,
  isPayloadFresh,
} = require('./line');

const intervalMinutes = Math.max(1, Number(process.env.SYNC_INTERVAL_MINUTES || 30));
const reportCron = process.env.REPORT_CRON || '0 8 * * *';
const lineFallbackCron = process.env.LINE_FALLBACK_CRON || '30 9 * * *';
const reportTimezone = process.env.REPORT_TIMEZONE || 'Asia/Ho_Chi_Minh';

let isSyncing = false;
let lastAlertAt = 0;

async function notifyTelegramAlert(reason, { force = false } = {}) {
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!bot || !chatId || chatId === 'your_chat_id_here') return;

  const now = Date.now();
  // Tránh spam cảnh báo mỗi 30 phút; tối đa 2 tiếng nhắc 1 lần trừ khi force=true
  if (!force && now - lastAlertAt < 2 * 3600 * 1000) return;
  lastAlertAt = now;

  const msg = [
    '🚨 CẢNH BÁO ĐỒNG BỘ DASHBOARD',
    `Lý do: ${reason}`,
    '',
    '👉 Hệ thống đã TẠM DỪNG gửi báo cáo lên LINE để tránh sai số liệu.',
    'Vui lòng chạy lại lệnh "npm.cmd run login" trên máy để đăng nhập lại Gmail.',
  ].join('\n');

  await bot.sendMessage(chatId, msg).catch((e) => {
    console.error('[Telegram Alert] Lỗi gửi cảnh báo:', e.message);
  });
}

async function runSyncSafe() {
  if (isSyncing) return null;
  isSyncing = true;
  try {
    const payload = await syncDashboard();
    saveLineState({ lastSyncOk: true, lastSyncError: null });
    return payload;
  } catch (err) {
    console.error('[Scheduler] Lỗi đồng bộ:', err.message);
    saveLineState({ lastSyncOk: false, lastSyncError: err.message });
    await notifyTelegramAlert(err.message);
    return null;
  } finally {
    isSyncing = false;
  }
}

const bot = startTelegramBot({ onSyncRequest: runSyncSafe });
startLineServer({
  onSyncRequest: runSyncSafe,
  onSyncAlert: (reason) => notifyTelegramAlert(reason, { force: true }),
});

// Đồng bộ dữ liệu nền định kỳ
runSyncSafe();
setInterval(runSyncSafe, intervalMinutes * 60 * 1000);
console.log(`[Scheduler] Tự động đồng bộ nền mỗi ${intervalMinutes} phút.`);

// Lịch gửi báo cáo 08:00 sáng hằng ngày (Telegram + LINE nếu LINE_AUTO_PUSH=true)
cron.schedule(
  reportCron,
  async () => {
    console.log('[Scheduler] Đến giờ gửi báo cáo hằng ngày, đang đồng bộ số mới nhất...');
    const freshPayload = await runSyncSafe();
    if (bot) {
      await sendDailyReport(bot);
    }
    if (process.env.LINE_AUTO_PUSH === 'true') {
      if (freshPayload && isPayloadFresh(freshPayload)) {
        await sendLineDailyPush({ payload: freshPayload });
      } else {
        console.warn('[Scheduler] Đồng bộ lỗi, hủy push LINE lúc 08:00 để tránh gửi số cũ.');
        await notifyTelegramAlert('Không lấy được số mới lúc 08:00 nên đã hủy gửi lên LINE.', { force: true });
      }
    }
  },
  { timezone: reportTimezone }
);
console.log(`[Scheduler] Đã đặt lịch gửi báo cáo (${reportCron}, múi giờ ${reportTimezone}).`);

// Lịch dự phòng 09:30 sáng cho LINE: nếu chưa ai gõ "baocao" trong ngày thì tự động push (CHỈ gửi khi số liệu mới)
cron.schedule(
  lineFallbackCron,
  async () => {
    const today = getTodayVN();
    const state = loadLineState();
    if (state.lastReportDate === today) {
      console.log(`[Scheduler] Hôm nay (${today}) đã có người gọi báo cáo trên LINE, bỏ qua tự động push 09:30.`);
      return;
    }
    console.log(`[Scheduler] 09:30 chưa có ai gõ "baocao" hôm nay (${today}), đang đồng bộ và tự động gửi LINE...`);
    const freshPayload = await runSyncSafe();
    if (!freshPayload || !isPayloadFresh(freshPayload)) {
      console.warn('[Scheduler] Không đồng bộ được số mới lúc 09:30, KHÔNG gửi lên LINE.');
      await notifyTelegramAlert('Không lấy được số mới lúc 09:30 (phiên Google có thể đã hết hạn) nên đã chặn gửi lên LINE.', { force: true });
      return;
    }
    await sendLineDailyPush({ payload: freshPayload });
  },
  { timezone: reportTimezone }
);
console.log(`[Scheduler] Đã đặt lịch dự phòng LINE (${lineFallbackCron}, múi giờ ${reportTimezone}).`);
