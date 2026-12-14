require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DASHBOARD_URL = process.env.DASHBOARD_URL ||
  'https://script.google.com/macros/s/AKfycbz6A4PpaAO3g67r86di7jJoh87n7gUBPg9N-Esj6VLvUSggrvFd3H8HbCFCWuRBc2Yd/exec';
const PROFILE_DIR = path.resolve(__dirname, '..', 'chrome-profile');
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'dashboard.json');
const AUTH_STATE_FILE = path.join(DATA_DIR, 'auth-state.json');
const AUTH_B64_FILE = path.join(DATA_DIR, 'auth-state.b64.txt');

/**
 * Tìm iframe chứa giao diện Apps Script (userCodeAppPanel) và đợi dữ liệu STATE.data tải xong.
 */
async function waitForDashboardFrame(page, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      try {
        const status = await frame.evaluate(() => {
          const app = document.getElementById('app');
          const err = document.getElementById('err');
          if (app && !app.classList.contains('hide') && window.STATE && window.STATE.data) {
            return { ok: true, resp: window.STATE.resp, data: window.STATE.data };
          }
          if (err && !err.classList.contains('hide')) {
            return { ok: false, errorText: err.innerText.trim() };
          }
          return null;
        });
        if (status) return status;
      } catch (_) {
        // Bỏ qua các frame đang chuyển hướng hoặc chưa sẵn sàng
      }
    }
    await page.waitForTimeout(1000);
  }
  throw new Error('Hết thời gian chờ dữ liệu Dashboard (chưa đăng nhập hoặc mạng chậm).');
}

async function syncDashboard({ loginMode = false, exportAuth = false } = {}) {
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const b64Env = process.env.GOOGLE_STORAGE_STATE_B64;
  const useCloudState = !loginMode && Boolean(b64Env);
  const headless = loginMode ? false : process.env.HEADLESS !== 'false';

  let browser = null;
  let context = null;

  if (useCloudState) {
    console.log('[Sync] Dùng GOOGLE_STORAGE_STATE_B64 (cloud mode)...');
    const storageState = JSON.parse(Buffer.from(b64Env, 'base64').toString('utf8'));
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      storageState,
      viewport: { width: 1280, height: 800 },
    });
  } else {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
    console.log(`[Sync] Mở trình duyệt (headless=${headless})...`);
    context = await chromium.launchPersistentContext(PROFILE_DIR, {
      headless,
      viewport: { width: 1280, height: 800 },
      args: ['--disable-blink-features=AutomationControlled'],
    });
  }

  try {
    const page = context.pages()[0] || await context.newPage();
    await page.goto(DASHBOARD_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

    if (loginMode) {
      console.log('[Sync] Vui lòng đăng nhập Gmail trên cửa sổ trình duyệt vừa mở và đợi Dashboard hiện ra...');
    }

    const timeoutMs = loginMode ? 180000 : 60000;
    const result = await waitForDashboardFrame(page, timeoutMs);

    if (!result.ok) {
      throw new Error(`Dashboard báo lỗi: ${result.errorText}`);
    }

    const shopCode = result.data?.shop?.ma || '';
    let extra = { ton: null, lo: null, dt: null };
    for (const frame of page.frames()) {
      try {
        const hasGas = await frame.evaluate(() => Boolean(window.STATE && window.STATE.data && window.google?.script?.run));
        if (hasGas) {
          extra = await frame.evaluate((shop) => {
            const callGas = (fn, arg) =>
              new Promise((resolve) => {
                try {
                  const runner = window.google.script.run
                    .withSuccessHandler((t) => {
                      try { resolve(JSON.parse(t)); } catch (_) { resolve(null); }
                    })
                    .withFailureHandler(() => resolve(null));
                  if (arg !== undefined) runner[fn](arg);
                  else runner[fn]();
                } catch (_) {
                  resolve(null);
                }
              });
            return Promise.all([
              callGas('apiTon', shop),
              callGas('apiLo', shop),
              callGas('apiDt'),
            ]).then(([ton, lo, dt]) => ({ ton, lo, dt }));
          }, shopCode);
          break;
        }
      } catch (_) {}
    }

    const payload = {
      syncedAt: new Date().toISOString(),
      resp: result.resp,
      data: result.data,
      ton: extra.ton,
      lo: extra.lo,
      dt: extra.dt,
    };

    fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`[Sync] Đã lưu dữ liệu shop ${result.data.shop?.ma || ''} (${result.data.shop?.ten || ''}) lúc ${payload.syncedAt}`);

    if (!useCloudState && (loginMode || exportAuth)) {
      const state = await context.storageState();
      const jsonStr = JSON.stringify(state);
      fs.writeFileSync(AUTH_STATE_FILE, jsonStr, 'utf8');
      fs.writeFileSync(AUTH_B64_FILE, Buffer.from(jsonStr, 'utf8').toString('base64'), 'utf8');
      console.log(`[Sync] Đã xuất phiên đăng nhập Google ra: ${AUTH_B64_FILE}`);
    }

    return payload;
  } finally {
    await context.close();
    if (browser) await browser.close();
  }
}

if (require.main === module) {
  const loginMode = process.argv.includes('--login');
  const exportAuth = process.argv.includes('--export-auth');
  syncDashboard({ loginMode, exportAuth })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Sync] Lỗi:', err.message);
      process.exit(1);
    });
}

module.exports = { syncDashboard, DATA_FILE };
