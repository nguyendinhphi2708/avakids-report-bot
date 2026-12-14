require('dotenv').config();
const cron = require('node-cron');
const { syncDashboard } = require('./sync');
const { loadDashboard } = require('./query');
const { startTelegramBot, sendDailyReport } = require('./telegram');
const { startLineServer, sendLineDailyPush, loadLineState, getTodayVN } = require('./line');

const intervalMinutes = Math.max(1, Number(process.env.SYNC_INTERVAL_MINUTES || 30));
const reportCron = process.env.REPORT_CRON || '0 8 * * *';
const lineFallbackCron = process.env.LINE_FALLBACK_CRON || '30 9 * * *';
const reportTimezone = process.env.REPORT_TIMEZONE || 'Asia/Ho_Chi_Minh';

let isSyncing = false;

async function runSyncSafe() {
  if (isSyncing) return null;
  isSyncing = true;
  try {
    return await syncDashboard();
  } catch (err) {
    console.error('[Scheduler] Lỗi đồng bộ:', err.message);
    return null;
  } finally {
    isSyncing = false;
  }
}

const bot = startTelegramBot({ onSyncRequest: runSyncSafe });
startLineServer({ onSyncRequest: runSyncSafe });

// Đồng bộ dữ liệu nền định kỳ
runSyncSafe();
setInterval(runSyncSafe, intervalMinutes * 60 * 1000);
console.log(`[Scheduler] Tự động đồng bộ nền mỗi ${intervalMinutes} phút.`);

// Lịch gửi báo cáo 08:00 sáng hằng ngày (Telegram + LINE nếu LINE_AUTO_PUSH=true)
cron.schedule(
  reportCron,
  async () => {
    console.log('[Scheduler] Đến giờ gửi báo cáo hằng ngày, đang đồng bộ số mới nhất...');
    const payload = (await runSyncSafe()) || loadDashboard();
    if (bot) {
      await sendDailyReport(bot);
    }
    if (process.env.LINE_AUTO_PUSH === 'true') {
      await sendLineDailyPush({ payload });
    }
  },
  { timezone: reportTimezone }
);
console.log(`[Scheduler] Đã đặt lịch gửi báo cáo (${reportCron}, múi giờ ${reportTimezone}).`);

// Lịch dự phòng 09:30 sáng cho LINE: nếu chưa ai gõ "baocao" trong ngày thì tự động push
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
    const payload = (await runSyncSafe()) || loadDashboard();
    await sendLineDailyPush({ payload });
  },
  { timezone: reportTimezone }
);
console.log(`[Scheduler] Đã đặt lịch dự phòng LINE (${lineFallbackCron}, múi giờ ${reportTimezone}).`);
