require('dotenv').config();
const { syncDashboard } = require('./sync');
const { loadDashboard } = require('./query');
const { sendLineDailyPush } = require('./line');

async function main() {
  const forceSync = process.argv.includes('--sync');
  let payload = loadDashboard();
  if (forceSync || !payload) {
    console.log('[LINE Push] Đang đồng bộ dữ liệu mới nhất...');
    payload = await syncDashboard();
  }
  const ok = await sendLineDailyPush({ payload });
  if (!ok) {
    process.exitCode = 1;
  }
}

main()
  .then(() => process.exit(process.exitCode || 0))
  .catch((err) => {
    console.error('[LINE Push] Lỗi:', err.message);
    process.exit(1);
  });
