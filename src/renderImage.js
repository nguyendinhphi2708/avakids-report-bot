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
const medal = (i) => (i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : `${i + 1}. `);

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    background: #eef2f6;
    color: #0f172a;
    padding: 20px;
    width: 920px;
  }
  .wrap {
    background: #ffffff;
    border-radius: 20px;
    overflow: hidden;
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08);
    border: 1px solid #e2e8f0;
  }
  .header {
    background: linear-gradient(135deg, #1e40af 0%, #0f766e 100%);
    color: #fff;
    padding: 22px 28px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .header h1 { font-size: 21px; font-weight: 800; letter-spacing: 0.3px; }
  .header .sub { font-size: 13px; opacity: 0.9; margin-top: 4px; }
  .badge {
    background: rgba(255,255,255,0.18);
    padding: 7px 14px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .sec { padding: 22px 28px; border-top: 1px solid #eef2f6; }
  .sec-title {
    font-size: 14px;
    font-weight: 800;
    color: #0f172a;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .sec-sub { font-size: 12px; font-weight: 600; color: #64748b; text-transform: none; letter-spacing: 0; }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 14px; }
  .kpi {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    padding: 12px 14px;
  }
  .kpi small { display: block; font-size: 11.5px; color: #64748b; margin-bottom: 5px; font-weight: 600; }
  .kpi b { display: block; font-size: 19px; color: #0f172a; font-weight: 800; }
  .kpi span { font-size: 12px; color: #64748b; }
  .up { color: #15803d !important; font-weight: 700; }
  .warn { color: #d97706 !important; font-weight: 700; }
  .down { color: #b91c1c !important; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th {
    text-align: left;
    font-size: 11.5px;
    color: #64748b;
    font-weight: 700;
    padding: 9px 8px;
    border-bottom: 2px solid #e2e8f0;
    text-transform: uppercase;
  }
  td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  tr.top1 { background: #fefce8; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .name { font-size: 14px; font-weight: 700; color: #0f172a; }
  .big-val { font-size: 15px; font-weight: 800; color: #0f172a; }
  .muted { color: #64748b; font-size: 12px; }
  .role {
    display: inline-block;
    font-size: 10px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 6px;
    background: #e0f2fe;
    color: #0369a1;
    margin-left: 6px;
  }
  .pill {
    display: inline-block;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 8px;
    border-radius: 999px;
  }
  .pill-red { background: #fee2e2; color: #b91c1c; }
  .pill-orange { background: #ffedd5; color: #c2410c; }
  .foot {
    background: #f8fafc;
    padding: 12px 28px;
    font-size: 11.5px;
    color: #64748b;
    display: flex;
    justify-content: space-between;
    border-top: 1px solid #e2e8f0;
  }
`;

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

  // Thưởng dự kiến nhân viên (loại bỏ Nguyễn Đình Phi)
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

  // Mua kèm Bill 199K (loại bỏ Nguyễn Đình Phi)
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

  // Mục tiêu thi đua: 182 Code Sữa (mục tiêu ngày 20 triệu), Sữa NAN, Sữa NUTREN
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

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
<div class="wrap" id="card">
  <div class="header">
    <div>
      <h1>DOANH THU THEO NHÂN VIÊN · ${esc(shopName)}</h1>
      <div class="sub">Kỳ dữ liệu: ${esc(periodStr)}</div>
    </div>
    <div class="badge">Cập nhật: ${esc(updated)}</div>
  </div>

  <div class="sec">
    <div class="sec-title">1. Doanh thu theo nhân viên <span class="sec-sub">Đơn vị rút gọn: tr (triệu)</span></div>
    <table>
      <thead><tr>
        <th>Nhân viên</th><th class="num">Tổng DT thực</th><th class="num">182 Sữa</th><th class="num">Giờ công</th>
        <th class="num">Nhóm 1</th><th class="num">Nhóm 2</th><th class="num">Nhóm 3</th>
      </tr></thead>
      <tbody>
        ${salesRows.map((r, i) => `
        <tr class="${i === 0 ? 'top1' : ''}">
          <td class="name">${medal(i)}${esc(r.ten)}</td>
          <td class="num big-val">${esc(fmtShort(r.dt))}</td>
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
    <div class="sec-title">2. Thưởng dự kiến nhân viên</div>
    <table>
      <thead><tr>
        <th>Nhân viên</th><th class="num">Quỹ NV</th><th class="num">Nóng 182</th><th class="num">Nóng HT</th><th class="num">Tổng thưởng</th>
      </tr></thead>
      <tbody>
        ${bonusList.map((s, i) => `
        <tr class="${i === 0 ? 'top1' : ''}">
          <td class="name">${medal(i)}${esc(s.ten)}<span class="role">${esc(s.role || '')}</span></td>
          <td class="num">${esc(fmtShort(s.bq))}</td>
          <td class="num">${esc(fmtShort(s.bn))}</td>
          <td class="num">${esc(fmtShort(s.bh))}</td>
          <td class="num big-val up">${esc(fmtShort(s.bt))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>

  <div class="sec">
    <div class="sec-title">3. Mục tiêu thi đua & Mua kèm Bill 199K <span class="sec-sub">Còn ${remDays} ngày · Mua kèm shop: ${esc(fmtNum(km.sl))} SP (${esc(fmtShort(km.dt))})</span></div>
    <table style="margin-bottom:16px">
      <thead><tr>
        <th>Chương trình thi đua</th><th class="num">Target tháng</th><th class="num">Đã bán</th><th class="num">Dự kiến</th><th class="num">Mục tiêu / ngày</th><th class="num">Tiến độ</th>
      </tr></thead>
      <tbody>
        ${progRows.map((r) => `
        <tr>
          <td class="name">${esc(r.name)}</td>
          <td class="num">${esc(fmtShort(r.target))}</td>
          <td class="num big-val">${esc(fmtShort(r.cur))}</td>
          <td class="num">${esc(fmtShort(r.dk))}</td>
          <td class="num warn">${esc(fmtShort(r.perDay))}/ngày</td>
          <td class="num ${r.ht >= 1 ? 'up' : 'muted'}">${esc(r.note)}</td>
        </tr>`).join('')}
      </tbody>
    </table>

    <table>
      <thead><tr>
        <th>Mua kèm Bill 199K (Nhân viên)</th><th class="num">Số lượng SP</th><th class="num">Doanh thu Bill 199K</th>
      </tr></thead>
      <tbody>
        ${kmList.map((x, i) => `
        <tr class="${i === 0 ? 'top1' : ''}">
          <td class="name">${medal(i)}${esc(x.ten)}</td>
          <td class="num big-val">${esc(fmtNum(x.sl))} SP</td>
          <td class="num big-val up">${esc(fmtShort(x.dt))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>

  <div class="foot"><span>Hình 1/4 · AVAKids Report Bot</span><span>Số liệu dự kiến theo nhịp bán hiện tại</span></div>
</div></body></html>`;
}

/* ========================= HÌNH 2: CHI TIẾT DOANH THU ========================= */
const PALETTE = ['#2563eb', '#0d9488', '#f59e0b', '#ec4899', '#8b5cf6', '#64748b'];

function svgDonut(items, title) {
  const total = items.reduce((s, x) => s + (x.val || 0), 0) || 1;
  let acc = 0;
  const r = 36, cx = 48, cy = 48, C = 2 * Math.PI * r;
  const arcs = items.map((it, idx) => {
    const frac = (it.val || 0) / total;
    const len = frac * C;
    const dash = `${len.toFixed(2)} ${(C - len).toFixed(2)}`;
    const offset = (-acc * C).toFixed(2);
    acc += frac;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${PALETTE[idx % PALETTE.length]}" stroke-width="14" stroke-dasharray="${dash}" stroke-dashoffset="${offset}" transform="rotate(-90 ${cx} ${cy})"/>`;
  }).join('');

  const legend = items.map((it, idx) => {
    const pct = fmtPct((it.val || 0) / total, 1);
    const ckTxt = it.ckShare != null ? ` <span class="muted">(CK ${fmtPct(it.ckShare, 1)})</span>` : '';
    return `<div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;margin-bottom:4px">
      <span style="display:flex;align-items:center;gap:6px"><i style="width:9px;height:9px;border-radius:3px;background:${PALETTE[idx % PALETTE.length]};display:inline-block"></i>${esc(it.name)}</span>
      <span style="font-weight:700">${pct}${ckTxt}</span>
    </div>`;
  }).join('');

  return `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px">
    <div style="font-size:12.5px;font-weight:800;margin-bottom:10px;color:#0f172a">${esc(title)}</div>
    <div style="display:flex;align-items:center;gap:14px">
      <svg width="96" height="96" viewBox="0 0 96 96" style="flex:0 0 auto">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="14"/>
        ${arcs}
      </svg>
      <div style="flex:1;min-width:0">${legend}</div>
    </div>
  </div>`;
}

function svgDailyChart(curArr = [], prevArr = []) {
  const n = curArr.length;
  if (!n) return '<div class="muted">Chưa có dữ liệu doanh thu theo ngày.</div>';
  const maxVal = Math.max(...curArr, ...prevArr.slice(0, n), 1);
  const W = 840, H = 190, padL = 10, padT = 22, padB = 26, chartH = H - padB - padT;
  const colW = (W - padL * 2) / n;

  const bars = curArr.map((c, i) => {
    const p = prevArr[i] || 0;
    const hC = (c / maxVal) * chartH;
    const hP = (p / maxVal) * chartH;
    const x = padL + i * colW + colW * 0.14;
    const bw = Math.max(6, colW * 0.33);
    const diff = p ? (c - p) / p : null;
    const color = diff == null || diff >= 0 ? '#16a34a' : '#dc2626';
    const topY = H - padB - hC;
    const valLabel = (c / 1e6).toFixed(0);
    return `
      <rect x="${x.toFixed(1)}" y="${(H - padB - hP).toFixed(1)}" width="${bw.toFixed(1)}" height="${hP.toFixed(1)}" rx="3" fill="#cbd5e1"/>
      <rect x="${(x + bw + 2).toFixed(1)}" y="${topY.toFixed(1)}" width="${bw.toFixed(1)}" height="${hC.toFixed(1)}" rx="3" fill="${color}"/>
      <text x="${(x + bw + 2 + bw / 2).toFixed(1)}" y="${(topY - 5).toFixed(1)}" font-size="9.5" font-weight="700" fill="${color}" text-anchor="middle">${valLabel}tr</text>
      <text x="${(x + bw).toFixed(1)}" y="${H - 8}" font-size="10.5" fill="#64748b" text-anchor="middle">N${i + 1}</text>
    `;
  }).join('');

  return `<svg width="100%" viewBox="0 0 ${W} ${H}" style="display:block;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;padding:4px">${bars}</svg>
  <div style="display:flex;gap:16px;font-size:11.5px;color:#64748b;margin-top:6px">
    <span><i style="display:inline-block;width:10px;height:10px;background:#cbd5e1;border-radius:2px;margin-right:4px"></i>Cùng kỳ tháng trước</span>
    <span><i style="display:inline-block;width:10px;height:10px;background:#16a34a;border-radius:2px;margin-right:4px"></i>Tháng này (Tăng CK)</span>
    <span><i style="display:inline-block;width:10px;height:10px;background:#dc2626;border-radius:2px;margin-right:4px"></i>Tháng này (Giảm CK)</span>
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

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
<div class="wrap" id="card">
  <div class="header">
    <div>
      <h1>CHI TIẾT DOANH THU · ${esc(shopName)}</h1>
      <div class="sub">Kỳ dữ liệu: ${esc(periodStr)}</div>
    </div>
    <div class="badge">Cập nhật: ${esc(updated)}</div>
  </div>

  <div class="sec">
    <div class="sec-title">1. Phân tích doanh thu tổng quát</div>
    <div class="kpi-grid">
      <div class="kpi"><small>DT thực lũy kế</small><b>${esc(fmtShort(rev.cur))}</b><span class="${pctClass(rev.ckPct)}">CK ${esc(fmtPct(rev.ckPct, 1, true))}</span></div>
      <div class="kpi"><small>Dự kiến / Target</small><b>${esc(fmtShort(rev.dk))}</b><span>Target: ${esc(fmtShort(rev.target))}</span></div>
      <div class="kpi"><small>%HT hiện tại / Dự kiến</small><b>${esc(fmtPct(rev.htNow))} · <span class="up">${esc(fmtPct(rev.htDk))}</span></b><span>TB/ngày: ${esc(fmtShort(rev.avgPerDay))}</span></div>
      <div class="kpi"><small>Cần bán / ngày</small><b>${esc(fmtShort(rev.needPerDay))}</b><span>Cùng kỳ: ${esc(fmtShort(rev.ck))}</span></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec-title">2. Lượt khách - Bill - Kênh bán so sánh cùng kỳ</div>
    <table>
      <thead><tr><th>Tiêu chí</th><th class="num">Hiện tại</th><th class="num">Cùng kỳ</th><th class="num">Tăng/Giảm (Số)</th><th class="num">Tăng/Giảm (%)</th><th class="num">Ghi chú</th></tr></thead>
      <tbody>
        <tr><td class="name">Doanh thu Offline</td><td class="num big-val">${esc(fmtShort(off.cur))}</td><td class="num">${esc(fmtShort(off.ck))}</td><td class="num ${pctClass(offDiff)}">${esc(fmtShort(offDiff, true))}</td><td class="num ${pctClass(off.ckPct)}">${esc(fmtPct(off.ckPct, 1, true))}</td><td class="num muted">Tỷ trọng ${esc(fmtPct((off.cur || 0) / totalChan))}</td></tr>
        <tr><td class="name">Doanh thu Online</td><td class="num big-val">${esc(fmtShort(onl.cur))}</td><td class="num">${esc(fmtShort(onl.ck))}</td><td class="num ${pctClass(onlDiff)}">${esc(fmtShort(onlDiff, true))}</td><td class="num ${pctClass(onl.ckPct)}">${esc(fmtPct(onl.ckPct, 1, true))}</td><td class="num muted">Tỷ trọng ${esc(fmtPct((onl.cur || 0) / totalChan))}</td></tr>
        <tr><td class="name">Tổng Bill</td><td class="num big-val">${esc(fmtNum(bill.tong))}</td><td class="num">${esc(fmtNum(bill.ck))}</td><td class="num ${pctClass(billDiff)}">${esc(fmtNum(billDiff, 0, true))} bill</td><td class="num ${pctClass(bill.ckPct)}">${esc(fmtPct(bill.ckPct, 1, true))}</td><td class="num muted">Off ${esc(fmtNum(bill.off))} · Onl ${esc(fmtNum(bill.onl))}</td></tr>
        <tr><td class="name">Lượt khách vào</td><td class="num big-val">${esc(fmtNum(khach.vao))}</td><td class="num">${esc(fmtNum(khach.ck))}</td><td class="num ${pctClass(khachDiff)}">${esc(fmtNum(khachDiff, 0, true))} khách</td><td class="num ${pctClass(khach.ckPct)}">${esc(fmtPct(khach.ckPct, 1, true))}</td><td class="num muted">Tỷ lệ mua ${esc(fmtPct(khach.tyLeMua))}</td></tr>
      </tbody>
    </table>
  </div>

  <div class="sec">
    <div class="sec-title">3. Tăng giảm doanh thu theo ngày vs cùng kỳ tháng trước</div>
    ${svgDailyChart(curDays, prevDays)}
  </div>

  <div class="sec">
    <div class="sec-title">4. Cơ cấu doanh thu hiện tại & cùng kỳ</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
      ${svgDonut(donutChannel, 'Theo Kênh (Offline / Online)')}
      ${svgDonut(donutGroup3, 'Sữa - Tã - Nhóm khác')}
      ${svgDonut(donutNhom, 'Theo Nhóm 1 - 2 - 3')}
      ${svgDonut(top4Nganh, 'Theo Ngành hàng (Top 4 & Khác)')}
      ${donutHtx.length ? `<div style="grid-column:1 / -1">${svgDonut(donutHtx, 'Theo Hình thức xuất')}</div>` : ''}
    </div>
  </div>

  <div class="foot"><span>Hình 2/4 · AVAKids Report Bot</span><span>Biểu đồ & số liệu tổng hợp từ Dashboard</span></div>
</div></body></html>`;
}

/* ========================= HÌNH 3: DOANH THU NGÀNH HÀNG & HÃNG ========================= */
function buildImage3Html(payload) {
  const { d, shopName, periodStr, updated } = getMeta(payload);
  const nganhList = (d.nganh || []).slice().sort((a, b) => (b.cur || 0) - (a.cur || 0));
  const soldNganh = nganhList.filter((n) => (n.cur || 0) > 0).length;
  const brands = (d.c182?.brands || []).slice().sort((a, b) => (b.cur || 0) - (a.cur || 0));

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
<div class="wrap" id="card">
  <div class="header">
    <div>
      <h1>PHÂN TÍCH HÀNG HÓA · ${esc(shopName)}</h1>
      <div class="sub">Kỳ dữ liệu: ${esc(periodStr)}</div>
    </div>
    <div class="badge">Cập nhật: ${esc(updated)}</div>
  </div>

  <div class="sec">
    <div class="sec-title">1. Doanh thu theo ngành hàng <span class="sec-sub">${soldNganh}/${nganhList.length} ngành có bán · ${nganhList.length - soldNganh} ngành chưa bán</span></div>
    <table>
      <thead><tr><th>Ngành hàng</th><th class="num">SL bán</th><th class="num">Doanh thu</th><th class="num">Cùng kỳ</th><th class="num">Tăng/Giảm CK</th></tr></thead>
      <tbody>
        ${nganhList.map((n) => `
        <tr style="${n.cur ? '' : 'background:#fef2f2'}">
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
    <div class="sec-title">2. Chi tiết theo hãng (182 Code Sữa)</div>
    <table>
      <thead><tr><th>Hãng / Dòng sữa</th><th class="num">SL lon</th><th class="num">Doanh thu</th><th class="num">Cùng kỳ</th><th class="num">Tăng/Giảm CK</th></tr></thead>
      <tbody>
        ${brands.map((b) => `
        <tr style="${b.cur ? '' : 'background:#fef2f2'}">
          <td class="name" style="font-size:13px">${esc(b.name)}</td>
          <td class="num">${esc(fmtNum(b.qty))}</td>
          <td class="num big-val ${b.cur ? '' : 'down'}">${b.cur ? esc(fmtShort(b.cur)) : 'Chưa bán'}</td>
          <td class="num muted">${esc(fmtShort(b.ck))}</td>
          <td class="num ${pctClass(b.ckPct)}">${esc(fmtPct(b.ckPct, 1, true))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>` : ''}

  <div class="foot"><span>Hình 3/4 · AVAKids Report Bot</span><span>Chi tiết ngành hàng & hãng sữa 182</span></div>
</div></body></html>`;
}

/* ========================= HÌNH 4: TỒN KHO, TỒN LÔ & CẬN DATE ≤ 30 NGÀY ========================= */
function buildImage4Html(payload) {
  const { shopName, periodStr, updated } = getMeta(payload);
  const tonSum = payload.ton?.sum || {};
  const loSum = payload.lo?.sum || {};
  const loDictNg = payload.lo?.dict?.n || [];

  // Chỉ giữ hết hạn (<= 0 ngày) và cận date <= 30 ngày có tồn > 0 (bỏ 31-60, 61-90 và tồn 0)
  const urgentItems = (payload.lo?.items || [])
    .filter((a) => a[5] <= 30 && Number(a[6]) > 0)
    .sort((a, b) => a[5] - b[5]);
  const expiredCount = urgentItems.filter((a) => a[5] <= 0).length;
  const nearCount = urgentItems.length - expiredCount;

  const dateBadge = (days) => {
    if (days <= 0) return `<span class="pill pill-red">Hết hạn (${days}d)</span>`;
    return `<span class="pill pill-orange">≤30d (${days}d)</span>`;
  };

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
<div class="wrap" id="card">
  <div class="header">
    <div>
      <h1>TỒN KHO & CẬN DATE · ${esc(shopName)}</h1>
      <div class="sub">Kỳ dữ liệu: ${esc(periodStr)}</div>
    </div>
    <div class="badge">Cập nhật: ${esc(updated)}</div>
  </div>

  <div class="sec">
    <div class="sec-title">1. Tổng quan Tồn kho & Tồn lô tại siêu thị</div>
    <div class="kpi-grid">
      <div class="kpi"><small>Tổng tồn kho</small><b>${esc(fmtNum(tonSum.ton))} SP</b><span>${esc(fmtNum(tonSum.ma))} mã đang có tồn</span></div>
      <div class="kpi"><small>Hết hàng / Hàng hot</small><b class="down">${esc(fmtNum(tonSum.H))} mã</b><span>Trong đó ${esc(fmtNum(tonSum.Hhot))} mã HOT</span></div>
      <div class="kpi"><small>Mã sắp hết / Dư tồn</small><b>${esc(fmtNum(tonSum.S))} / ${esc(fmtNum(tonSum.D))}</b><span>Sắp hết / Dư tồn kho</span></div>
      <div class="kpi"><small>Lô hết hạn & ≤ 30 ngày</small><b class="warn">${esc(fmtNum(urgentItems.length))} lô</b><span>Tổng tồn lô: ${esc(fmtNum(loSum.lo))} lô</span></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec-title">2. Sản phẩm Hết hạn & Cận date ≤ 30 ngày <span class="sec-sub">${expiredCount} lô hết hạn · ${nearCount} lô ≤ 30 ngày (đã lọc tồn &gt; 0)</span></div>
    <table>
      <thead><tr><th>SKU / Sản phẩm</th><th>Ngành</th><th>HSD</th><th class="num">SL</th><th class="num">Tình trạng</th></tr></thead>
      <tbody>
        ${urgentItems.length ? urgentItems.map((a) => `
        <tr style="${a[5] <= 0 ? 'background:#fef2f2' : ''}">
          <td><div class="name" style="font-size:12.5px">${esc(a[1])}</div><div class="muted">${esc(a[0])}</div></td>
          <td class="muted">${esc(loDictNg[a[2]] || '')}</td>
          <td class="muted">${esc(a[4])}</td>
          <td class="num big-val">${esc(fmtNum(a[6]))}</td>
          <td class="num">${dateBadge(a[5])}</td>
        </tr>`).join('') : '<tr><td colspan="5" class="muted">Không có sản phẩm hết hạn hoặc cận date ≤ 30 ngày.</td></tr>'}
      </tbody>
    </table>
  </div>

  <div class="foot"><span>Hình 4/4 · AVAKids Report Bot</span><span>Chỉ hiển thị lô Hết hạn & Cận date ≤ 30 ngày</span></div>
</div></body></html>`;
}

async function renderAllReportImages(payload) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const htmls = [
    buildImage1Html(payload),
    buildImage2Html(payload),
    buildImage3Html(payload),
    buildImage4Html(payload),
  ];

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 960, height: 1400 },
      deviceScaleFactor: 2,
    });
    for (let i = 0; i < htmls.length; i++) {
      await page.setContent(htmls[i], { waitUntil: 'load' });
      await page.locator('#card').screenshot({ path: REPORT_FILES[i] });
    }
    return REPORT_FILES;
  } finally {
    await browser.close();
  }
}

module.exports = { renderAllReportImages, REPORT_FILES };
