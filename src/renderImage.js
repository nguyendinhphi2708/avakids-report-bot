const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const REPORT_FILES = [
  path.join(DATA_DIR, 'report_1.png'),
  path.join(DATA_DIR, 'report_2.png'),
  path.join(DATA_DIR, 'report_3.png'),
  path.join(DATA_DIR, 'report_4.png'),
];

const EXCLUDED_STAFF = new Set(['nguyễn đình phi', 'nguyen dinh phi']);

function isExcludedStaff(name = '') {
  return EXCLUDED_STAFF.has(String(name).trim().toLowerCase());
}

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtShort(n, signed = false) {
  if (n == null || Number.isNaN(Number(n))) return '–';
  const v = Number(n);
  const abs = Math.abs(v);
  const prefix = signed && v > 0 ? '+' : '';
  if (abs >= 1e9) return prefix + (v / 1e9).toFixed(2).replace('.', ',') + ' tỷ';
  if (abs >= 1e6) return prefix + (v / 1e6).toFixed(1).replace('.', ',') + ' tr';
  if (abs >= 1e3) return prefix + Math.round(v / 1e3).toLocaleString('vi-VN') + 'k';
  return prefix + Math.round(v).toLocaleString('vi-VN') + 'đ';
}

function fmtNum(n, digits = 0, signed = false) {
  if (n == null || Number.isNaN(Number(n))) return '–';
  const v = Number(n);
  const prefix = signed && v > 0 ? '+' : '';
  return prefix + v.toLocaleString('vi-VN', { maximumFractionDigits: digits });
}

function fmtPct(v, digits = 1, signed = false) {
  if (v == null || Number.isNaN(Number(v))) return '–';
  const num = Number(v) * 100;
  const prefix = signed && num > 0 ? '+' : '';
  return prefix + num.toFixed(digits).replace('.', ',') + '%';
}

const pctClass = (v) => (v == null ? '' : v >= 0 ? 'up' : 'down');

function rankBadge(i) {
  const cls = i === 0 ? 'rk-1' : i === 1 ? 'rk-2' : i === 2 ? 'rk-3' : 'rk-n';
  return `<span class="rk ${cls}">${i + 1}</span>`;
}

const THEMES = {
  1: { primary: '#0f4c81', primaryDark: '#0a355c', secondary: '#2563eb', top1Bg: '#eff6ff', label: 'Nhân sự & Thi đua' },
  2: { primary: '#0f766e', primaryDark: '#115e59', secondary: '#059669', top1Bg: '#ecfdf5', label: 'Chi tiết Doanh thu' },
  3: { primary: '#4338ca', primaryDark: '#312e81', secondary: '#7c3aed', top1Bg: '#eef2ff', label: 'Ngành hàng & Hãng' },
  4: { primary: '#b45309', primaryDark: '#78350f', secondary: '#d97706', top1Bg: '#fffbeb', label: 'Tồn kho & Cận date' },
};

function themeVars(themeId) {
  const t = THEMES[themeId] || THEMES[1];
  return `--primary:${t.primary};--primary-dark:${t.primaryDark};--secondary:${t.secondary};--top1-bg:${t.top1Bg};`;
}

/* ========================= AVAKIDS PREMIUM BI DESIGN SYSTEM ========================= */
const BASE_CSS = `
  :root {
    --primary: #0f4c81;
    --primary-dark: #0a355c;
    --secondary: #0d9488;
    --positive: #15803d;
    --positive-bg: #dcfce7;
    --negative: #b91c1c;
    --negative-bg: #fee2e2;
    --warning: #d97706;
    --warning-bg: #ffedd5;
    --bg: #f1f5f9;
    --surface: #ffffff;
    --surface-alt: #f8fafc;
    --border: #e2e8f0;
    --text: #0f172a;
    --text-sub: #475569;
    --text-muted: #64748b;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Be Vietnam Pro', 'Inter', 'Segoe UI', Arial, sans-serif;
    background: var(--bg);
    color: var(--text);
    padding: 20px;
    width: 960px;
    -webkit-font-smoothing: antialiased;
  }
  .wrap {
    background: var(--surface);
    border-radius: 18px;
    overflow: hidden;
    border: 1px solid var(--border);
    box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
  }
  .header {
    background: linear-gradient(135deg, var(--primary-dark) 0%, var(--primary) 55%, var(--secondary) 100%);
    color: #fff;
    padding: 24px 28px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
  }
  .brand-pill {
    display: inline-block;
    font-size: 10.5px;
    font-weight: 800;
    letter-spacing: 0.9px;
    text-transform: uppercase;
    background: rgba(255, 255, 255, 0.16);
    border: 1px solid rgba(255, 255, 255, 0.25);
    padding: 3px 10px;
    border-radius: 999px;
    margin-bottom: 7px;
  }
  .header h1 { font-size: 22px; font-weight: 800; letter-spacing: 0.2px; line-height: 1.25; }
  .header .sub { font-size: 13px; opacity: 0.9; margin-top: 4px; }
  .badge {
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.22);
    padding: 8px 14px;
    border-radius: 12px;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    text-align: right;
  }
  .sec { padding: 24px 28px; border-top: 1px solid var(--border); }
  .sec-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
    gap: 12px;
  }
  .sec-title {
    font-size: 15px;
    font-weight: 800;
    color: var(--text);
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding-left: 11px;
    border-left: 4px solid var(--primary);
  }
  .sec-sub {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-muted);
    background: var(--surface-alt);
    border: 1px solid var(--border);
    padding: 4px 10px;
    border-radius: 999px;
    white-space: nowrap;
  }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
  .kpi {
    background: var(--surface-alt);
    border: 1px solid var(--border);
    border-top: 3px solid var(--primary);
    border-radius: 12px;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .kpi.kpi-teal { border-top-color: var(--secondary); }
  .kpi.kpi-green { border-top-color: var(--positive); }
  .kpi.kpi-warn { border-top-color: var(--warning); }
  .kpi.kpi-red { border-top-color: var(--negative); }
  .kpi small {
    display: block;
    font-size: 11.5px;
    color: var(--text-sub);
    margin-bottom: 8px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }
  .kpi b {
    display: block;
    font-size: 24px;
    line-height: 1.15;
    color: var(--text);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    margin-bottom: 8px;
  }
  .kpi .kpi-foot { font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .trend-pill {
    display: inline-block;
    font-size: 11.5px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
  }
  .trend-up { background: var(--positive-bg); color: var(--positive); }
  .trend-down { background: var(--negative-bg); color: var(--negative); }
  .up { color: var(--positive) !important; font-weight: 700; }
  .warn { color: var(--warning) !important; font-weight: 700; }
  .down { color: var(--negative) !important; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  thead th {
    text-align: left;
    font-size: 11px;
    color: var(--text-sub);
    font-weight: 700;
    padding: 10px 10px;
    background: var(--surface-alt);
    border-top: 1px solid var(--border);
    border-bottom: 1.5px solid var(--border);
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }
  tbody td {
    padding: 11px 10px;
    border-bottom: 1px solid #f1f5f9;
    vertical-align: middle;
  }
  tbody tr:nth-child(even) { background: #fbfdff; }
  tbody tr:last-child td { border-bottom: none; }
  tbody tr.top1 {
    background: var(--top1-bg, #f0f7ff);
    box-shadow: inset 3px 0 0 var(--primary);
  }
  tbody tr.row-alert { background: #fef2f2; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .name { font-size: 14px; font-weight: 700; color: var(--text); }
  .name-wrap { display: flex; align-items: center; gap: 8px; }
  .big-val { font-size: 15px; font-weight: 800; color: var(--text); }
  .primary-val { font-size: 15.5px; font-weight: 800; color: var(--primary); }
  .muted { color: var(--text-muted); font-size: 12px; }
  .rk {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 800;
    flex: 0 0 auto;
  }
  .rk-1 { background: #fef3c7; color: #b45309; border: 1px solid #f59e0b; }
  .rk-2 { background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; }
  .rk-3 { background: #ffedd5; color: #9a3412; border: 1px solid #fb923c; }
  .rk-n { background: #f8fafc; color: #64748b; border: 1px solid #e2e8f0; }
  .role {
    display: inline-block;
    font-size: 10px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 6px;
    background: #e0f2fe;
    color: #0369a1;
    border: 1px solid #bae6fd;
  }
  .prog-track {
    width: 100%;
    height: 6px;
    background: #e2e8f0;
    border-radius: 999px;
    overflow: hidden;
    margin-top: 5px;
  }
  .prog-fill { height: 100%; border-radius: 999px; background: var(--primary); }
  .prog-fill.done { background: var(--positive); }
  .pill {
    display: inline-block;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: 999px;
  }
  .pill-red { background: var(--negative-bg); color: var(--negative); }
  .pill-orange { background: var(--warning-bg); color: #c2410c; }
  .sub-title {
    font-size: 12px;
    font-weight: 800;
    color: var(--text-sub);
    text-transform: uppercase;
    letter-spacing: 0.4px;
    margin: 18px 0 10px;
  }
  .foot {
    background: var(--surface-alt);
    padding: 13px 28px;
    font-size: 11.5px;
    color: var(--text-muted);
    display: flex;
    justify-content: space-between;
    border-top: 1px solid var(--border);
  }
`;

function renderHeader(title, shopName, periodStr, updated) {
  return `
  <div class="header">
    <div>
      <div class="brand-pill">AVAKids Executive BI</div>
      <h1>${esc(title)} · ${esc(shopName)}</h1>
      <div class="sub">Kỳ dữ liệu: ${esc(periodStr)}</div>
    </div>
    <div class="badge">Cập nhật dữ liệu<br><b>${esc(updated)}</b></div>
  </div>`;
}

function getMeta(payload) {
  const d = payload.data || {};
  const p = d.period || {};
  const shopName = d.shop ? `${d.shop.ma} · ${d.shop.ten}` : 'Siêu thị';
  const periodStr = p.day
    ? `01–${String(p.day).padStart(2, '0')}/${String((p.ym || 0) % 100).padStart(2, '0')} (${p.day}/${p.dim} ngày)`
    : '';
  const updated = d.updated?.cur
    ? new Date(d.updated.cur).toLocaleString('vi-VN')
    : new Date(payload.syncedAt).toLocaleString('vi-VN');
  return { d, p, shopName, periodStr, updated };
}

/* ========================= HÌNH 1: DOANH THU THEO NHÂN VIÊN ========================= */
function buildImage1Html(payload) {
  const { d, p, shopName, periodStr, updated } = getMeta(payload);
  const salesRows = (d.staffSales?.rows || [])
    .filter((r) => !isExcludedStaff(r.ten))
    .slice()
    .sort((a, b) => (b.dt || 0) - (a.dt || 0));

  const dim = p.dim || 31;
  const remDays = Math.max(1, dim - (p.day || 1));

  const bonusList = salesRows
    .map((r) => ({
      ten: r.ten,
      role: r.role,
      bq: r.bq || 0,
      bn: r.bn || 0,
      bh: r.bh || 0,
      bt: r.bt != null ? r.bt : (r.bq || 0) + (r.bn || 0) + (r.bh || 0),
    }))
    .sort((a, b) => b.bt - a.bt);

  const km = d.km || {};
  const kmMap = new Map();
  if (Array.isArray(km.nv)) {
    km.nv.forEach((x) => {
      if (!isExcludedStaff(x[1])) kmMap.set(x[1], { ten: x[1], sl: x[2] || 0, dt: x[3] || 0 });
    });
  }
  salesRows.forEach((r) => {
    if (!kmMap.has(r.ten)) kmMap.set(r.ten, { ten: r.ten, sl: r.km || 0, dt: r.kmDt || 0 });
  });
  const kmList = Array.from(kmMap.values()).sort((a, b) => b.dt - a.dt);

  const c182 = d.c182 || {};
  const suaDailyGoal = 20000000;
  const suaTarget = suaDailyGoal * dim;
  const suaHt = suaTarget ? (c182.dk || 0) / suaTarget : null;
  const suaNeed = suaTarget > (c182.cur || 0) ? (suaTarget - (c182.cur || 0)) / remDays : 0;

  const progs = d.td?.progs || [];
  const nan = progs.find((x) => x.k === 'NAN');
  const nutren = progs.find((x) => x.k === 'NUTREN');

  const progRows = [
    {
      name: '182 Code Sữa',
      target: suaTarget,
      cur: c182.cur,
      dk: c182.dk,
      perDay: suaNeed,
      note: `Mục tiêu gốc ${fmtShort(suaDailyGoal)}/ngày · HT ${fmtPct(suaHt)}`,
      ht: suaHt,
    },
    ...[nan, nutren].filter(Boolean).map((pr) => {
      const ht = pr.tg ? pr.dk / pr.tg : null;
      const need = pr.tg && pr.tg > pr.dt ? (pr.tg - pr.dt) / remDays : 0;
      return {
        name: pr.ten,
        target: pr.tg,
        cur: pr.dt,
        dk: pr.dk,
        perDay: need,
        note: ht != null ? `HT dự kiến ${fmtPct(ht)}` : '–',
        ht,
      };
    }),
  ];

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body style="${themeVars(1)}">
<div class="wrap" id="card">
  ${renderHeader('DOANH THU THEO NHÂN VIÊN', shopName, periodStr, updated)}

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">1. Doanh thu theo nhân viên</div>
      <div class="sec-sub">${salesRows.length} nhân sự · Đơn vị: tr (triệu)</div>
    </div>
    <table>
      <thead><tr>
        <th>Nhân viên</th><th class="num">Tổng DT thực</th><th class="num">182 Sữa</th><th class="num">Giờ công</th>
        <th class="num">Nhóm 1</th><th class="num">Nhóm 2</th><th class="num">Nhóm 3</th>
      </tr></thead>
      <tbody>
        ${salesRows.map((r, i) => `
        <tr class="${i === 0 ? 'top1' : ''}">
          <td><div class="name-wrap">${rankBadge(i)}<span class="name">${esc(r.ten)}</span></div></td>
          <td class="num primary-val">${esc(fmtShort(r.dt))}</td>
          <td class="num">${esc(fmtShort(r.dt182))}</td>
          <td class="num muted">${esc(r.gio != null ? fmtNum(r.gio, 1) + 'h' : '–')}</td>
          <td class="num muted">${esc(fmtShort(r.n1))}</td>
          <td class="num muted">${esc(fmtShort(r.n2))}</td>
          <td class="num muted">${esc(fmtShort(r.n3))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">2. Thưởng dự kiến nhân viên</div>
      <div class="sec-sub">Dự kiến theo nhịp bán hiện tại</div>
    </div>
    <table>
      <thead><tr>
        <th>Nhân viên</th><th class="num">Quỹ NV</th><th class="num">Nóng 182</th><th class="num">Nóng HT</th><th class="num">Tổng thưởng</th>
      </tr></thead>
      <tbody>
        ${bonusList.map((s, i) => `
        <tr class="${i === 0 ? 'top1' : ''}">
          <td><div class="name-wrap">${rankBadge(i)}<span class="name">${esc(s.ten)}</span><span class="role">${esc(s.role || '')}</span></div></td>
          <td class="num">${esc(fmtShort(s.bq))}</td>
          <td class="num">${esc(fmtShort(s.bn))}</td>
          <td class="num">${esc(fmtShort(s.bh))}</td>
          <td class="num big-val up">${esc(fmtShort(s.bt))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">3. Mục tiêu thi đua & Mua kèm Bill 199K</div>
      <div class="sec-sub">Còn ${remDays} ngày · Mua kèm shop: ${esc(fmtNum(km.sl))} SP (${esc(fmtShort(km.dt))})</div>
    </div>
    <table>
      <thead><tr>
        <th>Chương trình thi đua</th><th class="num">Target tháng</th><th class="num">Đã bán</th><th class="num">Dự kiến</th><th class="num">Mục tiêu / ngày</th><th style="width:200px">Tiến độ dự kiến</th>
      </tr></thead>
      <tbody>
        ${progRows.map((r) => {
          const pct = r.ht != null ? Math.min(100, Math.max(0, r.ht * 100)) : 0;
          return `
        <tr>
          <td class="name">${esc(r.name)}</td>
          <td class="num muted">${esc(fmtShort(r.target))}</td>
          <td class="num big-val">${esc(fmtShort(r.cur))}</td>
          <td class="num">${esc(fmtShort(r.dk))}</td>
          <td class="num warn">${esc(fmtShort(r.perDay))}/ngày</td>
          <td>
            <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:700" class="${r.ht >= 1 ? 'up' : 'muted'}">
              <span>${esc(r.note)}</span>
            </div>
            <div class="prog-track"><div class="prog-fill ${r.ht >= 1 ? 'done' : ''}" style="width:${pct.toFixed(1)}%"></div></div>
          </td>
        </tr>`;
        }).join('')}
      </tbody>
    </table>

    <div class="sub-title">Xếp hạng mua kèm Bill 199K theo nhân viên</div>
    <table>
      <thead><tr>
        <th>Nhân viên</th><th class="num">Số lượng SP</th><th class="num">Doanh thu Bill 199K</th>
      </tr></thead>
      <tbody>
        ${kmList.map((x, i) => `
        <tr class="${i === 0 ? 'top1' : ''}">
          <td><div class="name-wrap">${rankBadge(i)}<span class="name">${esc(x.ten)}</span></div></td>
          <td class="num big-val">${esc(fmtNum(x.sl))} SP</td>
          <td class="num big-val up">${esc(fmtShort(x.dt))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>

  <div class="foot"><span>Báo cáo 1/4 · AVAKids Premium BI</span><span>Số liệu dự kiến theo nhịp bán hiện tại</span></div>
</div></body></html>`;
}

/* ========================= HÌNH 2: CHI TIẾT DOANH THU ========================= */
const PALETTE = ['#0f4c81', '#0d9488', '#f59e0b', '#ec4899', '#6366f1', '#94a3b8'];

function svgDonut(items, title) {
  const total = items.reduce((s, x) => s + (x.val || 0), 0) || 1;
  let acc = 0;
  const r = 42, cx = 56, cy = 56, C = 2 * Math.PI * r;
  const arcs = items.map((it, idx) => {
    const frac = (it.val || 0) / total;
    const len = frac * C;
    const dash = `${len.toFixed(2)} ${(C - len).toFixed(2)}`;
    const offset = (-acc * C).toFixed(2);
    acc += frac;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${PALETTE[idx % PALETTE.length]}" stroke-width="15" stroke-dasharray="${dash}" stroke-dashoffset="${offset}" transform="rotate(-90 ${cx} ${cy})"/>`;
  }).join('');

  const topItem = items[0] || { name: '', val: 0 };
  const topPct = fmtPct((topItem.val || 0) / total, 0);

  const legend = items.map((it, idx) => {
    const pct = fmtPct((it.val || 0) / total, 1);
    const ckTxt = it.ckShare != null ? ` <span class="muted">(CK ${fmtPct(it.ckShare, 1)})</span>` : '';
    return `<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;margin-bottom:5px;gap:8px">
      <span style="display:flex;align-items:center;gap:7px;color:#334155;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
        <i style="width:9px;height:9px;border-radius:3px;background:${PALETTE[idx % PALETTE.length]};flex:0 0 auto"></i>${esc(it.name)}
      </span>
      <span style="font-weight:700;color:#0f172a;white-space:nowrap">${pct}${ckTxt}</span>
    </div>`;
  }).join('');

  return `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px">
    <div style="font-size:12.5px;font-weight:800;margin-bottom:10px;color:#0f172a;text-transform:uppercase;letter-spacing:0.3px">${esc(title)}</div>
    <div style="display:flex;align-items:center;gap:16px">
      <svg width="112" height="112" viewBox="0 0 112 112" style="flex:0 0 auto">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="15"/>
        ${arcs}
        <text x="${cx}" y="${cy + 5}" text-anchor="middle" font-size="15" font-weight="800" fill="#0f172a">${topPct}</text>
      </svg>
      <div style="flex:1;min-width:0">${legend}</div>
    </div>
  </div>`;
}

function svgDailyChart(curArr = [], prevArr = []) {
  const n = curArr.length;
  if (!n) return '<div class="muted">Chưa có dữ liệu doanh thu theo ngày.</div>';
  const maxVal = Math.max(...curArr, ...prevArr.slice(0, n), 1);
  const avgCur = curArr.reduce((s, v) => s + v, 0) / n;
  const W = 880, H = 220, padL = 16, padR = 16, padT = 26, padB = 30, chartH = H - padB - padT;
  const colW = (W - padL - padR) / n;

  // 3 đường lưới ngang tối giản
  const gridLines = [0.25, 0.5, 0.75, 1].map((frac) => {
    const y = (H - padB - frac * chartH).toFixed(1);
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="3 3"/>`;
  }).join('');

  const avgY = (H - padB - (avgCur / maxVal) * chartH).toFixed(1);
  const avgLine = `<line x1="${padL}" y1="${avgY}" x2="${W - padR}" y2="${avgY}" stroke="#0f4c81" stroke-width="1.5" stroke-dasharray="5 4"/>`;

  const bars = curArr.map((c, i) => {
    const p = prevArr[i] || 0;
    const hC = (c / maxVal) * chartH;
    const hP = (p / maxVal) * chartH;
    const x = padL + i * colW + colW * 0.14;
    const bw = Math.max(6, Math.min(18, colW * 0.32));
    const diff = p ? (c - p) / p : null;
    const color = diff == null || diff >= 0 ? '#15803d' : '#b91c1c';
    const topY = H - padB - hC;
    const valLabel = (c / 1e6).toFixed(0);
    return `
      <rect x="${x.toFixed(1)}" y="${(H - padB - hP).toFixed(1)}" width="${bw.toFixed(1)}" height="${hP.toFixed(1)}" rx="3" fill="#cbd5e1"/>
      <rect x="${(x + bw + 2).toFixed(1)}" y="${topY.toFixed(1)}" width="${bw.toFixed(1)}" height="${hC.toFixed(1)}" rx="3" fill="${color}"/>
      <text x="${(x + bw + 2 + bw / 2).toFixed(1)}" y="${(topY - 6).toFixed(1)}" font-size="10" font-weight="700" fill="${color}" stroke="#f8fafc" stroke-width="4" stroke-linejoin="round" paint-order="stroke" text-anchor="middle">${valLabel}tr</text>
      <text x="${(x + bw + 1).toFixed(1)}" y="${H - 10}" font-size="11" font-weight="600" fill="#64748b" text-anchor="middle">N${i + 1}</text>
    `;
  }).join('');

  return `<svg width="100%" viewBox="0 0 ${W} ${H}" style="display:block;background:#f8fafc;border-radius:14px;border:1px solid #e2e8f0">${gridLines}${avgLine}${bars}</svg>
  <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#475569;margin-top:8px;flex-wrap:wrap;gap:12px">
    <div style="display:flex;gap:16px">
      <span><i style="display:inline-block;width:10px;height:10px;background:#cbd5e1;border-radius:2px;margin-right:5px"></i>Cùng kỳ tháng trước</span>
      <span><i style="display:inline-block;width:10px;height:10px;background:#15803d;border-radius:2px;margin-right:5px"></i>Tháng này (Tăng CK)</span>
      <span><i style="display:inline-block;width:10px;height:10px;background:#b91c1c;border-radius:2px;margin-right:5px"></i>Tháng này (Giảm CK)</span>
    </div>
    <span style="font-weight:700;color:#0f4c81">--- TB tháng này: ${esc(fmtShort(avgCur))}/ngày</span>
  </div>`;
}

function buildImage2Html(payload) {
  const { d, shopName, periodStr, updated } = getMeta(payload);
  const rev = d.revenue || {};
  const off = (rev.channels || []).find((c) => c.key === 'O') || {};
  const onl = (rev.channels || []).find((c) => c.key === 'N') || {};
  const bill = d.traffic?.bill || {};
  const khach = d.traffic?.khach || {};
  const dtShop = (payload.dt?.shops || []).find((s) => s.ma === d.shop?.ma) || (payload.dt?.shops || [])[0] || {};
  const curDays = dtShop.c || [];
  const prevDays = dtShop.p || [];

  const offDiff = (off.cur || 0) - (off.ck || 0);
  const onlDiff = (onl.cur || 0) - (onl.ck || 0);
  const billDiff = (bill.tong || 0) - (bill.ck || 0);
  const khachDiff = (khach.vao || 0) - (khach.ck || 0);

  const totalChan = (off.cur || 0) + (onl.cur || 0) || 1;
  const totalChanCk = (off.ck || 0) + (onl.ck || 0) || 1;
  const donutChannel = [
    { name: 'Offline', val: off.cur || 0, ckShare: (off.ck || 0) / totalChanCk },
    { name: 'Online', val: onl.cur || 0, ckShare: (onl.ck || 0) / totalChanCk },
  ];
  const donutGroup3 = (d.group3 || []).map((g) => ({ name: g.name, val: g.cur, ckShare: g.shareCk }));
  const donutNhom = (d.nhom || []).map((n) => ({ name: n.name, val: n.cur, ckShare: n.shareCk }));

  const shortNganh = (name = '') => name
    .replace('Sữa - Thức uống bổ dưỡng các loại', 'Sữa & Thức uống')
    .replace('Thực phẩm - Gia vị các loại', 'Thực phẩm - Gia vị')
    .replace('Bánh kẹo - Trà - Cà phê - Bột Dinh Dưỡng các loại', 'Bánh kẹo - Trà - Bột DD')
    .replace('Hóa phẩm các loại', 'Hóa phẩm')
    .replace('Mỹ phẩm các loại', 'Mỹ phẩm');

  const shortHtx = (name = '') => name
    .replace('Xuất bán hàng tại siêu thị', 'Tại siêu thị (Off)')
    .replace('Xuất bán hàng Online tại siêu thị', 'Online tại ST')
    .replace('Xuất bán hàng online tiết kiệm', 'Online tiết kiệm')
    .replace('Xuất bán hàng Online qua Grab Mart', 'Grab Mart')
    .replace('Xuất bán hàng ', '');

  const nganhSorted = (d.nganh || []).slice().sort((a, b) => (b.cur || 0) - (a.cur || 0));
  const top4Nganh = nganhSorted.slice(0, 4).map((x) => ({ name: shortNganh(x.name), val: x.cur, ckShare: x.shareCk }));
  const otherNganh = nganhSorted.slice(4);
  if (otherNganh.length) {
    top4Nganh.push({
      name: 'Ngành khác',
      val: otherNganh.reduce((s, x) => s + (x.cur || 0), 0),
      ckShare: otherNganh.reduce((s, x) => s + (x.shareCk || 0), 0),
    });
  }

  const htxRows = (d.htx?.rows || []).filter((x) => (x.cur || 0) > 0 || (x.ck || 0) > 0);
  const donutHtx = htxRows.slice(0, 4).map((x) => ({
    name: shortHtx(x.name),
    val: x.cur || 0,
    ckShare: x.shareCk,
  }));

  const ckPill = (v) => `<span class="trend-pill ${(v || 0) >= 0 ? 'trend-up' : 'trend-down'}">CK ${esc(fmtPct(v, 1, true))}</span>`;

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body style="${themeVars(2)}">
<div class="wrap" id="card">
  ${renderHeader('CHI TIẾT DOANH THU', shopName, periodStr, updated)}

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">1. Phân tích doanh thu tổng quát</div>
      <div class="sec-sub">Target tháng: ${esc(fmtShort(rev.target))}</div>
    </div>
    <div class="kpi-grid">
      <div class="kpi">
        <small>DT thực lũy kế</small>
        <b>${esc(fmtShort(rev.cur))}</b>
        <div class="kpi-foot">${ckPill(rev.ckPct)}</div>
      </div>
      <div class="kpi kpi-teal">
        <small>Dự kiến cuối tháng</small>
        <b>${esc(fmtShort(rev.dk))}</b>
        <div class="kpi-foot"><span>Target: ${esc(fmtShort(rev.target))}</span></div>
      </div>
      <div class="kpi kpi-green">
        <small>%HT hiện tại / Dự kiến</small>
        <b>${esc(fmtPct(rev.htNow))} <span style="font-size:15px" class="${(rev.htDk || 0) >= 1 ? 'up' : 'warn'}">/ ${esc(fmtPct(rev.htDk))}</span></b>
        <div class="kpi-foot"><span>TB/ngày: ${esc(fmtShort(rev.avgPerDay))}</span></div>
      </div>
      <div class="kpi kpi-warn">
        <small>Cần bán / ngày</small>
        <b>${esc(fmtShort(rev.needPerDay))}</b>
        <div class="kpi-foot"><span>Cùng kỳ: ${esc(fmtShort(rev.ck))}</span></div>
      </div>
    </div>
  </div>

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">2. Lượt khách - Bill - Kênh bán so sánh cùng kỳ</div>
    </div>
    <table>
      <thead><tr><th>Tiêu chí</th><th class="num">Hiện tại</th><th class="num">Cùng kỳ</th><th class="num">Tăng/Giảm (Số)</th><th class="num">Tăng/Giảm (%)</th><th class="num">Ghi chú</th></tr></thead>
      <tbody>
        <tr><td class="name">Doanh thu Offline</td><td class="num primary-val">${esc(fmtShort(off.cur))}</td><td class="num muted">${esc(fmtShort(off.ck))}</td><td class="num ${pctClass(offDiff)}">${esc(fmtShort(offDiff, true))}</td><td class="num ${pctClass(off.ckPct)}">${esc(fmtPct(off.ckPct, 1, true))}</td><td class="num muted">Tỷ trọng ${esc(fmtPct((off.cur || 0) / totalChan))}</td></tr>
        <tr><td class="name">Doanh thu Online</td><td class="num primary-val">${esc(fmtShort(onl.cur))}</td><td class="num muted">${esc(fmtShort(onl.ck))}</td><td class="num ${pctClass(onlDiff)}">${esc(fmtShort(onlDiff, true))}</td><td class="num ${pctClass(onl.ckPct)}">${esc(fmtPct(onl.ckPct, 1, true))}</td><td class="num muted">Tỷ trọng ${esc(fmtPct((onl.cur || 0) / totalChan))}</td></tr>
        <tr><td class="name">Tổng Bill</td><td class="num big-val">${esc(fmtNum(bill.tong))}</td><td class="num muted">${esc(fmtNum(bill.ck))}</td><td class="num ${pctClass(billDiff)}">${esc(fmtNum(billDiff, 0, true))} bill</td><td class="num ${pctClass(bill.ckPct)}">${esc(fmtPct(bill.ckPct, 1, true))}</td><td class="num muted">Off ${esc(fmtNum(bill.off))} · Onl ${esc(fmtNum(bill.onl))}</td></tr>
        <tr><td class="name">Lượt khách vào</td><td class="num big-val">${esc(fmtNum(khach.vao))}</td><td class="num muted">${esc(fmtNum(khach.ck))}</td><td class="num ${pctClass(khachDiff)}">${esc(fmtNum(khachDiff, 0, true))} khách</td><td class="num ${pctClass(khach.ckPct)}">${esc(fmtPct(khach.ckPct, 1, true))}</td><td class="num muted">Tỷ lệ mua ${esc(fmtPct(khach.tyLeMua))}</td></tr>
      </tbody>
    </table>
  </div>

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">3. Tăng giảm doanh thu theo ngày vs cùng kỳ tháng trước</div>
      <div class="sec-sub">${curDays.length} ngày có dữ liệu</div>
    </div>
    ${svgDailyChart(curDays, prevDays)}
  </div>

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">4. Cơ cấu doanh thu hiện tại & cùng kỳ</div>
      <div class="sec-sub">Tâm vòng tròn hiển thị tỷ trọng dẫn đầu</div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
      ${svgDonut(donutChannel, 'Theo Kênh (Offline / Online)')}
      ${svgDonut(donutGroup3, 'Sữa - Tã - Nhóm khác')}
      ${svgDonut(donutNhom, 'Theo Nhóm 1 - 2 - 3')}
      ${svgDonut(top4Nganh, 'Theo Ngành hàng (Top 4 & Khác)')}
      ${donutHtx.length ? `<div style="grid-column:1 / -1">${svgDonut(donutHtx, 'Theo Hình thức xuất')}</div>` : ''}
    </div>
  </div>

  <div class="foot"><span>Báo cáo 2/4 · AVAKids Premium BI</span><span>Biểu đồ & số liệu tổng hợp từ Dashboard</span></div>
</div></body></html>`;
}

/* ========================= HÌNH 3: DOANH THU NGÀNH HÀNG & HÃNG ========================= */
function buildImage3Html(payload) {
  const { d, shopName, periodStr, updated } = getMeta(payload);
  const nganhList = (d.nganh || []).slice().sort((a, b) => (b.cur || 0) - (a.cur || 0));
  const soldNganh = nganhList.filter((n) => (n.cur || 0) > 0).length;
  const brands = (d.c182?.brands || []).slice().sort((a, b) => (b.cur || 0) - (a.cur || 0));

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body style="${themeVars(3)}">
<div class="wrap" id="card">
  ${renderHeader('PHÂN TÍCH HÀNG HÓA', shopName, periodStr, updated)}

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">1. Doanh thu theo ngành hàng</div>
      <div class="sec-sub">${soldNganh}/${nganhList.length} ngành có bán · ${nganhList.length - soldNganh} ngành chưa bán</div>
    </div>
    <table>
      <thead><tr><th>Ngành hàng</th><th class="num">SL bán</th><th class="num">Doanh thu</th><th class="num">Cùng kỳ</th><th class="num">Tăng/Giảm CK</th></tr></thead>
      <tbody>
        ${nganhList.map((n) => `
        <tr class="${n.cur ? '' : 'row-alert'}">
          <td class="name" style="font-size:13px">${esc(n.name)}</td>
          <td class="num">${esc(fmtNum(n.sl))}</td>
          <td class="num big-val ${n.cur ? '' : 'down'}">${n.cur ? esc(fmtShort(n.cur)) : 'Chưa bán'}</td>
          <td class="num muted">${esc(fmtShort(n.ck))}</td>
          <td class="num ${pctClass(n.ckPct)}">${esc(fmtPct(n.ckPct, 1, true))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>

  ${brands.length ? `
  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">2. Chi tiết theo hãng (182 Code Sữa)</div>
      <div class="sec-sub">${brands.length} hãng / dòng sữa</div>
    </div>
    <table>
      <thead><tr><th>Hãng / Dòng sữa</th><th class="num">SL lon</th><th class="num">Doanh thu</th><th class="num">Cùng kỳ</th><th class="num">Tăng/Giảm CK</th></tr></thead>
      <tbody>
        ${brands.map((b) => `
        <tr class="${b.cur ? '' : 'row-alert'}">
          <td class="name" style="font-size:13px">${esc(b.name)}</td>
          <td class="num">${esc(fmtNum(b.qty))}</td>
          <td class="num big-val ${b.cur ? '' : 'down'}">${b.cur ? esc(fmtShort(b.cur)) : 'Chưa bán'}</td>
          <td class="num muted">${esc(fmtShort(b.ck))}</td>
          <td class="num ${pctClass(b.ckPct)}">${esc(fmtPct(b.ckPct, 1, true))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>` : ''}

  <div class="foot"><span>Báo cáo 3/4 · AVAKids Premium BI</span><span>Chi tiết ngành hàng & hãng sữa 182</span></div>
</div></body></html>`;
}

/* ========================= HÌNH 4: TỒN KHO, TỒN LÔ & CẬN DATE ≤ 30 NGÀY ========================= */
function buildImage4Html(payload) {
  const { shopName, periodStr, updated } = getMeta(payload);
  const tonSum = payload.ton?.sum || {};
  const loSum = payload.lo?.sum || {};
  const loDictNg = payload.lo?.dict?.n || [];

  const urgentItems = (payload.lo?.items || [])
    .filter((a) => a[5] <= 30 && Number(a[6]) > 0)
    .sort((a, b) => a[5] - b[5]);
  const expiredCount = urgentItems.filter((a) => a[5] <= 0).length;
  const nearCount = urgentItems.length - expiredCount;

  const dateBadge = (days) => {
    if (days <= 0) return `<span class="pill pill-red">Hết hạn (${days}d)</span>`;
    return `<span class="pill pill-orange">≤30d (${days}d)</span>`;
  };

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body style="${themeVars(4)}">
<div class="wrap" id="card">
  ${renderHeader('TỒN KHO & CẬN DATE', shopName, periodStr, updated)}

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">1. Tổng quan Tồn kho & Tồn lô tại siêu thị</div>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><small>Tổng tồn kho</small><b>${esc(fmtNum(tonSum.ton))} SP</b><div class="kpi-foot"><span>${esc(fmtNum(tonSum.ma))} mã đang có tồn</span></div></div>
      <div class="kpi kpi-red"><small>Hết hàng / Hàng hot</small><b class="down">${esc(fmtNum(tonSum.H))} mã</b><div class="kpi-foot"><span>Trong đó ${esc(fmtNum(tonSum.Hhot))} mã HOT</span></div></div>
      <div class="kpi kpi-teal"><small>Mã sắp hết / Dư tồn</small><b>${esc(fmtNum(tonSum.S))} / ${esc(fmtNum(tonSum.D))}</b><div class="kpi-foot"><span>Sắp hết / Dư tồn kho</span></div></div>
      <div class="kpi kpi-warn"><small>Lô hết hạn & ≤ 30 ngày</small><b class="warn">${esc(fmtNum(urgentItems.length))} lô</b><div class="kpi-foot"><span>Tổng tồn lô: ${esc(fmtNum(loSum.lo))} lô</span></div></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec-head">
      <div class="sec-title">2. Sản phẩm Hết hạn & Cận date ≤ 30 ngày</div>
      <div class="sec-sub">${expiredCount} lô hết hạn · ${nearCount} lô ≤ 30 ngày (tồn &gt; 0)</div>
    </div>
    <table>
      <thead><tr><th>SKU / Sản phẩm</th><th>Ngành</th><th>HSD</th><th class="num">SL</th><th class="num">Tình trạng</th></tr></thead>
      <tbody>
        ${urgentItems.length ? urgentItems.map((a) => `
        <tr class="${a[5] <= 0 ? 'row-alert' : ''}">
          <td><div class="name" style="font-size:12.5px">${esc(a[1])}</div><div class="muted">${esc(a[0])}</div></td>
          <td class="muted">${esc(loDictNg[a[2]] || '')}</td>
          <td class="muted">${esc(a[4])}</td>
          <td class="num big-val">${esc(fmtNum(a[6]))}</td>
          <td class="num">${dateBadge(a[5])}</td>
        </tr>`).join('') : '<tr><td colspan="5" class="muted">Không có sản phẩm hết hạn hoặc cận date ≤ 30 ngày.</td></tr>'}
      </tbody>
    </table>
  </div>

  <div class="foot"><span>Báo cáo 4/4 · AVAKids Premium BI</span><span>Chỉ hiển thị lô Hết hạn & Cận date ≤ 30 ngày có tồn &gt; 0</span></div>
</div></body></html>`;
}

async function renderAllReportImages(payload, outFiles = REPORT_FILES) {
  outFiles.forEach((f) => fs.mkdirSync(path.dirname(f), { recursive: true }));
  const htmls = [
    buildImage1Html(payload),
    buildImage2Html(payload),
    buildImage3Html(payload),
    buildImage4Html(payload),
  ];

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1000, height: 1400 },
      deviceScaleFactor: 2,
    });
    for (let i = 0; i < htmls.length; i++) {
      await page.setContent(htmls[i], { waitUntil: 'domcontentloaded' });
      await page.locator('#card').screenshot({ path: outFiles[i] });
    }
    return outFiles;
  } finally {
    await browser.close();
  }
}

module.exports = { renderAllReportImages, REPORT_FILES };
