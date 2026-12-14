require('dotenv').config();
const cron = require('node-cron');
const { syncDashboard } = require('./sync');
const { loadDashboard } = require('./query');
const { startTelegramBot, sendDailyReport } = require('./telegram');
const { startLineServer, sendLineDailyPush } = require('./line');

const intervalMinutes = Math.max(1, Number(process.env.SYNC_INTERVAL_MINUTES || 30));
const reportCron = process.env.REPORT_CRON || '0 8 * * *';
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

// Lịch gửi báo cáo 08:00 sáng hằng ngày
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
