require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const line = require('@line/bot-sdk');
const { answerQuery, loadDashboard, formatLineAnalysis, noAccent } = require('./query');
const { renderAllReportImages } = require('./renderImage');

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const STATE_FILE = path.join(DATA_DIR, 'line-state.json');
const ENV_FILE = path.resolve(__dirname, '..', '.env');

function isPayloadFresh(payload) {
  if (!payload || !payload.data || !payload.syncedAt) return false;
  const maxAgeHours = Math.max(1, Number(process.env.MAX_DATA_AGE_HOURS || 4));
  const ageMs = Date.now() - new Date(payload.syncedAt).getTime();
  return Number.isFinite(ageMs) && ageMs <= maxAgeHours * 3600 * 1000;
}

function getTodayVN() {
  return new Date().toLocaleDateString('en-CA', { timeZone: process.env.REPORT_TIMEZONE || 'Asia/Ho_Chi_Minh' });
}

function loadLineState() {
  if (!fs.existsSync(STATE_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (_) {
    return {};
  }
}

function saveLineState(patch) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const next = { ...loadLineState(), ...patch, updatedAt: new Date().toISOString() };
  fs.writeFileSync(STATE_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function maybePersistGroupIdToEnv(groupId) {
  if (!groupId || !fs.existsSync(ENV_FILE)) return;
  try {
    const raw = fs.readFileSync(ENV_FILE, 'utf8');
    if (/^LINE_GROUP_ID=\s*$/m.test(raw)) {
      const updated = raw.replace(/^LINE_GROUP_ID=\s*$/m, `LINE_GROUP_ID=${groupId}`);
      fs.writeFileSync(ENV_FILE, updated, 'utf8');
      process.env.LINE_GROUP_ID = groupId;
      console.log(`[LINE] Đã tự lưu LINE_GROUP_ID=${groupId} vào .env`);
    }
  } catch (_) {}
}

function getLineConfig() {
  return {
    channelAccessToken: (process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim(),
    channelSecret: (process.env.LINE_CHANNEL_SECRET || '').trim(),
  };
}

function hasLineCredentials(cfg = getLineConfig()) {
  return Boolean(cfg.channelAccessToken && cfg.channelSecret);
}

async function uploadToImgbb(filePath, apiKey) {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('image', new Blob([buf], { type: 'image/png' }), path.basename(filePath));
  const res = await fetch(`https://api.imgbb.com/1/upload?expiration=86400&key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    body: form,
  });
  const json = await res.json();
  if (!res.ok || !json?.success || !json?.data?.url) {
    throw new Error(`ImgBB upload lỗi: ${json?.error?.message || res.status}`);
  }
  return json.data.url;
}

async function resolveImageUrls(files, detectedBaseUrl) {
  const imgbbKey = (process.env.IMGBB_API_KEY || '').trim();
  if (imgbbKey) {
    return Promise.all(files.map((f) => uploadToImgbb(f, imgbbKey)));
  }

  const state = loadLineState();
  const base = (process.env.PUBLIC_BASE_URL || detectedBaseUrl || state.publicBaseUrl || '').trim().replace(/\/$/, '');
  if (base.startsWith('https://')) {
    const ver = Date.now();
    return files.map((f) => `${base}/images/${path.basename(f)}?v=${ver}`);
  }
  return null;
}

async function buildLineReportMessages(payload, detectedBaseUrl) {
  if (!payload || !payload.data) {
    return [{ type: 'text', text: '⚠️ Hệ thống chưa có dữ liệu. Vui lòng chạy đồng bộ Dashboard trước.' }];
  }

  const analysis = formatLineAnalysis(payload);
  let urls = null;
  try {
    const files = await renderAllReportImages(payload);
    urls = await resolveImageUrls(files, detectedBaseUrl);
  } catch (err) {
    console.error('[LINE] Lỗi chuẩn bị ảnh:', err.message);
  }

  if (urls && urls.length === 4) {
    return [
      ...urls.map((u) => ({ type: 'image', originalContentUrl: u, previewImageUrl: u })),
      { type: 'text', text: analysis.slice(0, 4990) },
    ];
  }

  console.warn('[LINE] Chưa có HTTPS URL công khai cho ảnh (cần Cloudflare Tunnel / PUBLIC_BASE_URL hoặc IMGBB_API_KEY). Tạm gửi bản phân tích chữ.');
  const note = '\n\n(⚠️ Chưa có HTTPS URL công khai để LINE tải 4 ảnh — kiểm tra lại Cloudflare Tunnel hoặc IMGBB_API_KEY)';
  return [{ type: 'text', text: (analysis + note).slice(0, 4990) }];
}

function getHelpTextLine() {
  return [
    '🤖 BOT BÁO CÁO AVAKIDS (LINE)',
    '• "baocao" hoặc "/baocao" — Gửi 4 ảnh báo cáo + 1 bài phân tích (0 quota)',
    '• "/sync" — Kéo số mới nhất từ Dashboard rồi gửi báo cáo',
    '• "/id" — Xem Group ID hiện tại',
    '• "bot doanh thu" / "bot thuong" / "bot <tên NV>" — Tra cứu nhanh',
  ].join('\n');
}

function startLineServer({ onSyncRequest, onSyncAlert } = {}) {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.get('/', (_req, res) => {
    res.status(200).send('AVAKids LINE Bot Webhook is running');
  });

  app.get('/health', (_req, res) => {
    const data = loadDashboard();
    const state = loadLineState();
    res.json({
      ok: true,
      hasData: Boolean(data),
      syncedAt: data?.syncedAt || null,
      shop: data?.data?.shop || null,
      lineConfigured: hasLineCredentials(),
      groupId: process.env.LINE_GROUP_ID || state.groupId || null,
      publicBaseUrl: process.env.PUBLIC_BASE_URL || state.publicBaseUrl || null,
    });
  });

  app.use('/images', express.static(DATA_DIR));

  const cfg = getLineConfig();
  if (!hasLineCredentials(cfg)) {
    console.log('[LINE] Chưa điền LINE_CHANNEL_ACCESS_TOKEN / LINE_CHANNEL_SECRET trong .env — tạm chạy server /health & /images.');
    app.post(['/webhook', '/webhooks', '/'], (_req, res) => res.status(503).send('LINE credentials not configured'));
  } else {
    const client = new line.messagingApi.MessagingApiClient({
      channelAccessToken: cfg.channelAccessToken,
    });

    app.post(['/webhook', '/webhooks', '/'], line.middleware(cfg), async (req, res) => {
      const proto = req.headers['x-forwarded-proto'] || req.protocol;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      let detectedBaseUrl = '';
      if (proto === 'https' && host && !String(host).startsWith('localhost')) {
        detectedBaseUrl = `https://${host}`;
        if (loadLineState().publicBaseUrl !== detectedBaseUrl) {
          saveLineState({ publicBaseUrl: detectedBaseUrl });
        }
      }

      try {
        await Promise.all(
          (req.body.events || []).map(async (event) => {
            const sourceId = event.source?.groupId || event.source?.roomId || event.source?.userId || '';
            const isGroup = event.source?.type && event.source.type !== 'user';
            if (isGroup && sourceId) {
              if (loadLineState().groupId !== sourceId) {
                saveLineState({ groupId: sourceId });
              }
              maybePersistGroupIdToEnv(sourceId);
            }

            if (event.type === 'join') {
              await client.replyMessage({
                replyToken: event.replyToken,
                messages: [{
                  type: 'text',
                  text: `👋 Bot AVAKids đã vào nhóm!\nGroup ID: ${sourceId}\n\nGõ "baocao" bất kỳ lúc nào để nhận 4 ảnh báo cáo + 1 bài phân tích (miễn phí 0 quota).`,
                }],
              });
              return;
            }

            if (event.type !== 'message' || event.message?.type !== 'text') return;

            const raw = (event.message.text || '').trim();
            const norm = noAccent(raw);

            const isIdCmd = norm === '/id' || norm === 'id bot';
            const isReportCmd = norm === '/baocao' || norm === 'baocao' || norm === 'bao cao' || norm === '/report';
            const isSyncCmd = norm === '/sync';
            const isHelpCmd = norm === '/help' || norm === 'bot help' || (!isGroup && (norm === 'help' || norm === '?'));
            const isBotQuery = norm.startsWith('bot ') && norm.length > 4;

            if (isGroup && !isIdCmd && !isReportCmd && !isSyncCmd && !isHelpCmd && !isBotQuery) {
              return;
            }

            if (isIdCmd) {
              await client.replyMessage({
                replyToken: event.replyToken,
                messages: [{ type: 'text', text: `🆔 ID hiện tại: ${sourceId}` }],
              });
              return;
            }

            if (isHelpCmd) {
              await client.replyMessage({
                replyToken: event.replyToken,
                messages: [{ type: 'text', text: getHelpTextLine() }],
              });
              return;
            }

            if (isReportCmd || isSyncCmd) {
              let payload = isSyncCmd ? null : loadDashboard();
              const state = loadLineState();
              if (isSyncCmd || state.lastSyncOk === false || !isPayloadFresh(payload)) {
                payload = onSyncRequest ? await onSyncRequest() : null;
              }
              if (!payload || !payload.data || !isPayloadFresh(payload)) {
                if (onSyncAlert) {
                  await onSyncAlert('Có người gọi báo cáo trên LINE nhưng dữ liệu đã cũ hoặc phiên Google bị đăng xuất. Đã chặn gửi để tránh sai số.');
                }
                await client.replyMessage({
                  replyToken: event.replyToken,
                  messages: [{
                    type: 'text',
                    text: '⚠️ Số liệu hiện chưa cập nhật mới nhất (hệ thống đang chờ làm mới phiên đăng nhập). Đã tạm dừng gửi báo cáo để đảm bảo chính xác.',
                  }],
                });
                return;
              }
              const messages = await buildLineReportMessages(payload, detectedBaseUrl);
              await client.replyMessage({ replyToken: event.replyToken, messages });
              if (isGroup) saveLineState({ lastReportDate: getTodayVN() });
              return;
            }

            const queryText = isBotQuery ? raw.replace(/^bot\s+/i, '').trim() : raw;
            const replyText = answerQuery(queryText);
            await client.replyMessage({
              replyToken: event.replyToken,
              messages: [{ type: 'text', text: replyText.slice(0, 4990) }],
            });
          })
        );
        res.status(200).json({ ok: true });
      } catch (err) {
        console.error('[LINE] Lỗi xử lý webhook:', err.message);
        res.status(500).end();
      }
    });
  }

  return app.listen(port, () => {
    console.log(`[LINE] Webhook server đang chạy tại http://localhost:${port}/webhook`);
  });
}

async function sendLineDailyPush({ payload } = {}) {
  const cfg = getLineConfig();
  if (!hasLineCredentials(cfg)) {
    console.warn('[LINE] Bỏ qua push vì chưa cấu hình LINE_CHANNEL_ACCESS_TOKEN / LINE_CHANNEL_SECRET.');
    return false;
  }

  const targetId = (process.env.LINE_GROUP_ID || loadLineState().groupId || '').trim();
  if (!targetId) {
    console.warn('[LINE] Chưa có LINE_GROUP_ID (hãy nhắn "/id" hoặc "baocao" trong group để bot tự lưu).');
    return false;
  }

  const dataPayload = payload || loadDashboard();
  const messages = await buildLineReportMessages(dataPayload);
  const client = new line.messagingApi.MessagingApiClient({
    channelAccessToken: cfg.channelAccessToken,
  });

  await client.pushMessage({ to: targetId, messages });
  saveLineState({ lastReportDate: getTodayVN() });
  console.log(`[LINE] Đã push ${messages.length} nội dung (1 lượt request) tới ${targetId}`);
  return true;
}

if (require.main === module) {
  startLineServer();
}

module.exports = { startLineServer, sendLineDailyPush, buildLineReportMessages, loadLineState, saveLineState, getTodayVN, isPayloadFresh };
