const fs = require('fs');
const path = require('path');

const DATA_FILE = path.resolve(__dirname, '..', 'data', 'dashboard.json');

function noAccent(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function fmtMoney(n) {
  if (n == null || Number.isNaN(Number(n))) return '–';
  return Math.round(Number(n)).toLocaleString('vi-VN') + 'đ';
}

function fmtNum(n, digits = 0) {
  if (n == null || Number.isNaN(Number(n))) return '–';
  return Number(n).toLocaleString('vi-VN', { maximumFractionDigits: digits });
}

function fmtPct(v, digits = 1, signed = false) {
  if (v == null || Number.isNaN(Number(v))) return '–';
  const num = Number(v) * 100;
  const prefix = signed && num > 0 ? '+' : '';
  return prefix + num.toFixed(digits).replace('.', ',') + '%';
}

function loadDashboard() {
  if (!fs.existsSync(DATA_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (_) {
    return null;
  }
}

function getHeader(payload) {
  const d = payload.data || {};
  const shop = d.shop ? `${d.shop.ma} - ${d.shop.ten}` : 'Shop';
  const p = d.period || {};
  const periodStr = p.day
    ? `01-${String(p.day).padStart(2, '0')}/${String((p.ym || 0) % 100).padStart(2, '0')} (${p.day}/${p.dim} ngày)`
    : '';
  const updated = d.updated?.cur
    ? new Date(d.updated.cur).toLocaleString('vi-VN')
    : new Date(payload.syncedAt).toLocaleString('vi-VN');
  return `🏪 ${shop}\n📅 Kỳ: ${periodStr}\n🕒 Cập nhật: ${updated}`;
}

function findStaffMatches(d, keyword) {
  const q = noAccent(keyword);
  if (!q || q.length < 2) return [];
  const salesRows = d.staffSales?.rows || [];
  const bonusStaff = d.bonus?.staff || [];

  const byKey = new Map();
  for (const r of salesRows) {
    const id = r.ma || r.ten;
    byKey.set(id, { ma: r.ma, ten: r.ten, role: r.role, sales: r, bonus: null });
  }
  for (const b of bonusStaff) {
    const id = b.ma || b.ten;
    const existing = byKey.get(id) || { ma: b.ma, ten: b.ten, role: b.role, sales: null, bonus: null };
    existing.bonus = b;
    byKey.set(id, existing);
  }

  return Array.from(byKey.values()).filter((item) => {
    const nameMatch = noAccent(item.ten).includes(q);
    const codeMatch = item.ma && noAccent(item.ma) === q;
    return nameMatch || codeMatch;
  });
}

function formatStaffDetail(item) {
  const s = item.sales;
  const b = item.bonus;
  const lines = [`👤 ${item.ten}${item.ma ? ` (${item.ma})` : ''}${item.role ? ` · ${item.role}` : ''}`];

  if (s) {
    const perHour = s.gio ? ` (${fmtMoney(s.dt / s.gio)}/h)` : '';
    lines.push(
      '📊 Doanh thu & Số bán:',
      `• Tổng DT thực: ${fmtMoney(s.dt)} (DK: ${fmtMoney(s.dk)})`,
      `• 182 sữa: ${fmtMoney(s.dt182)} (${fmtNum(s.qty182)} lon)`,
      `• Giờ công XN: ${s.gio != null ? `${fmtNum(s.gio, 1)}h${perHour}` : '–'}`,
      `• Mua kèm bill 199K: ${fmtMoney(s.kmDt || 0)} (${fmtNum(s.km || 0)} SP)`
    );
    if (s.bt != null && !b) {
      lines.push(
        '🎁 Thưởng dự kiến:',
        `• Tổng thưởng: ${fmtMoney(s.bt)}`,
        `  - Quỹ NV: ${fmtMoney(s.bq || 0)}`,
        `  - Nóng 182: ${fmtMoney(s.bn || 0)}`,
        `  - Nóng HT: ${fmtMoney(s.bh || 0)}`
      );
    }
  }

  if (b) {
    lines.push('🎁 Thưởng dự kiến:', `• Tổng tại shop: ${fmtMoney(b.total)}`);
    if (b.ql) lines.push(`  - Thưởng QL: ${fmtMoney(b.ql)}`);
    if (b.caNhan) lines.push(`  - Cá nhân (off): ${fmtMoney(b.caNhan)}`);
    if (b.tapThe) lines.push(`  - Tập thể: ${fmtMoney(b.tapThe)}`);
    if (b.onl) lines.push(`  - Online: ${fmtMoney(b.onl)}`);
    if (b.nong) lines.push(`  - Nóng 182 (${b.nongBill || 0} bill / ${b.nongLon || 0} lon): ${fmtMoney(b.nong)}`);
    if (b.htn) lines.push(`  - Nóng HT: ${fmtMoney(b.htn)}`);
    if (b.b2b) lines.push(`  - B2B: ${fmtMoney(b.b2b)}`);
    if (b.tdkh) lines.push(`  - Tiếp đón KH: ${fmtMoney(b.tdkh)}`);
    if (b.nvtt) lines.push(`  - Thu nhập NVTT: ${fmtMoney(b.nvtt)}`);
    if (b.totalAll && b.totalAll !== b.total) {
      lines.push(`• Tổng các shop: ${fmtMoney(b.totalAll)}`);
    }
  }
  return lines.join('\n');
}

function formatShopRevenue(payload) {
  const d = payload.data || {};
  const rev = d.revenue || {};
  const c182 = d.c182 || {};
  const bill = d.traffic?.bill || {};
  const khach = d.traffic?.khach || {};
  const channels = rev.channels || [];
  const off = channels.find((c) => c.key === 'O');
  const onl = channels.find((c) => c.key === 'N');

  const lines = [
    getHeader(payload),
    '',
    '1️⃣ DOANH THU SIÊU THỊ',
    `• DT thực lũy kế: ${fmtMoney(rev.cur)} (CK ${fmtPct(rev.ckPct, 1, true)})`,
    `• DT dự kiến tháng: ${fmtMoney(rev.dk)} / Target: ${fmtMoney(rev.target)}`,
    `• %HT hiện tại: ${fmtPct(rev.htNow)} | %HT dự kiến: ${fmtPct(rev.htDk)}`,
    `• TB/ngày: ${fmtMoney(rev.avgPerDay)} | Cần bán/ngày: ${fmtMoney(rev.needPerDay)}`,
  ];

  if (off || onl) {
    lines.push(
      `• Kênh bán: Offline ${fmtMoney(off?.cur)} (${fmtPct(off?.ckPct, 1, true)}) · Online ${fmtMoney(onl?.cur)} (${fmtPct(onl?.ckPct, 1, true)})`
    );
  }
  if (c182.cur != null) {
    lines.push(`• 182 sữa: ${fmtMoney(c182.cur)} (${fmtNum(c182.qty)} lon · CK ${fmtPct(c182.ckPct, 1, true)})`);
  }
  if (bill.tong != null || khach.vao != null) {
    lines.push(
      `• Bill & Khách: ${fmtNum(bill.tong)} bill (Off ${fmtNum(bill.off)} / Onl ${fmtNum(bill.onl)}) · ${fmtNum(khach.vao)} khách vào · Tỷ lệ mua ${fmtPct(khach.tyLeMua)}`
    );
  }
  return lines.join('\n');
}

function getStaffBonusList(d) {
  if (d.bonus && !d.bonus.locked && (d.bonus.staff || []).length) {
    return d.bonus.staff
      .map((s) => ({
        ten: s.ten,
        role: s.role,
        bt: s.total || 0,
        bq: (s.ql || 0) + (s.onl || 0) + (s.caNhan || 0) + (s.tapThe || 0) + (s.b2b || 0) + (s.nvtt || 0) + (s.tdkh || 0),
        bn: s.nong || 0,
        bh: s.htn || 0,
      }))
      .sort((a, b) => b.bt - a.bt);
  }

  return (d.staffSales?.rows || [])
    .filter((r) => r.bt != null || r.bq != null)
    .map((r) => ({
      ten: r.ten,
      role: r.role,
      bt: r.bt != null ? r.bt : (r.bq || 0) + (r.bn || 0) + (r.bh || 0),
      bq: r.bq || 0,
      bn: r.bn || 0,
      bh: r.bh || 0,
    }))
    .sort((a, b) => b.bt - a.bt);
}

function formatShopBonus(payload) {
  const d = payload.data || {};
  const list = getStaffBonusList(d);
  if (!list.length) {
    return `${getHeader(payload)}\n\n🔒 Chưa có dữ liệu thưởng nhân viên.`;
  }

  const lines = [getHeader(payload), '', '3️⃣ THƯỞNG DỰ KIẾN NHÂN VIÊN'];
  list.forEach((s, i) => {
    lines.push(
      `${i + 1}. ${s.ten}${s.role ? ` (${s.role})` : ''}: ${fmtMoney(s.bt)}`,
      `   ↳ Quỹ NV: ${fmtMoney(s.bq)} · Nóng 182: ${fmtMoney(s.bn)} · Nóng HT: ${fmtMoney(s.bh)}`
    );
  });
  return lines.join('\n');
}

function formatStaffSalesList(payload) {
  const d = payload.data || {};
  const rows = (d.staffSales?.rows || []).slice().sort((a, b) => (b.dt || 0) - (a.dt || 0));
  if (!rows.length) {
    return `${getHeader(payload)}\n\nChưa có dữ liệu doanh thu nhân viên.`;
  }

  const lines = [getHeader(payload), '', '2️⃣ DOANH THU NHÂN VIÊN'];
  rows.forEach((r, i) => {
    const perH = r.gio ? `${fmtMoney(r.dt / r.gio)}/h` : '–';
    lines.push(
      `${i + 1}. ${r.ten}: ${fmtMoney(r.dt)} (182: ${fmtMoney(r.dt182)} · ${fmtNum(r.gio, 1)}h · ${perH})`
    );
  });
  if (d.staffSales?.other?.dt) {
    lines.push(`• Khác (Online/HT): ${fmtMoney(d.staffSales.other.dt)}`);
  }
  return lines.join('\n');
}

function formatKmList(payload) {
  const d = payload.data || {};
  const km = d.km || {};
  let list = [];
  if (Array.isArray(km.nv) && km.nv.length) {
    list = km.nv.map((x) => ({ ma: x[0], ten: x[1], sl: x[2] || 0, dt: x[3] || 0 }));
  } else {
    list = (d.staffSales?.rows || []).map((r) => ({ ma: r.ma, ten: r.ten, sl: r.km || 0, dt: r.kmDt || 0 }));
  }
  list.sort((a, b) => b.dt - a.dt);

  const lines = [
    '4️⃣ DOANH THU MUA KÈM BILL 199K',
    km.has ? `• Toàn shop: ${fmtMoney(km.dt)} (${fmtNum(km.sl)} SP)` : null,
  ].filter(Boolean);

  if (!list.length) {
    lines.push('Chưa có dữ liệu mua kèm theo nhân viên.');
  } else {
    list.forEach((x, i) => {
      lines.push(`${i + 1}. ${x.ten}: ${fmtMoney(x.dt)} (${fmtNum(x.sl)} SP)`);
    });
  }
  return lines.join('\n');
}

function formatDailyReport(payload) {
  if (!payload || !payload.data) {
    return '⚠️ Hệ thống chưa có dữ liệu. Vui lòng chạy đồng bộ Dashboard trước.';
  }
  const d = payload.data;

  // Mục 1: Doanh thu siêu thị (bỏ header trùng lặp ở các mục sau)
  const sec1 = formatShopRevenue(payload);

  // Mục 2: Doanh thu nhân viên
  const rows = (d.staffSales?.rows || []).slice().sort((a, b) => (b.dt || 0) - (a.dt || 0));
  const sec2Lines = ['', '2️⃣ DOANH THU NHÂN VIÊN'];
  if (!rows.length) {
    sec2Lines.push('Chưa có dữ liệu.');
  } else {
    rows.forEach((r, i) => {
      const perH = r.gio ? `${fmtMoney(r.dt / r.gio)}/h` : '–';
      sec2Lines.push(
        `${i + 1}. ${r.ten}: ${fmtMoney(r.dt)} (182: ${fmtMoney(r.dt182)} · ${fmtNum(r.gio, 1)}h · ${perH})`
      );
    });
    if (d.staffSales?.other?.dt) {
      sec2Lines.push(`• Khác (Online/HT): ${fmtMoney(d.staffSales.other.dt)}`);
    }
  }

  // Mục 3: Thưởng nhân viên
  const bonusList = getStaffBonusList(d);
  const sec3Lines = ['', '3️⃣ THƯỞNG DỰ KIẾN NHÂN VIÊN'];
  if (!bonusList.length) {
    sec3Lines.push('Chưa có dữ liệu thưởng nhân viên.');
  } else {
    bonusList.forEach((s, i) => {
      sec3Lines.push(
        `${i + 1}. ${s.ten}${s.role ? ` (${s.role})` : ''}: ${fmtMoney(s.bt)}`,
        `   ↳ Quỹ NV: ${fmtMoney(s.bq)} · Nóng 182: ${fmtMoney(s.bn)} · Nóng HT: ${fmtMoney(s.bh)}`
      );
    });
  }

  // Mục 4: Mua kèm bill theo nhân viên
  const sec4 = `\n${formatKmList(payload)}`;

  return `📋 BÁO CÁO NGÀY\n${sec1}\n${sec2Lines.join('\n')}\n${sec3Lines.join('\n')}\n${sec4}`;
}

function getHelpText() {
  return [
    '🤖 BOT TRA CỨU AVAKids',
    'Bạn có thể nhắn các lệnh sau:',
    '• "/baocao" — Xuất báo cáo tổng hợp 4 mục (để copy paste vào LINE)',
    '• "/sync" — Cập nhật dữ liệu mới nhất ngay lập tức',
    '• "doanh thu" — Xem doanh thu & target siêu thị',
    '• "thuong" — Xem thưởng dự kiến từng nhân viên',
    '• "so ban" — Xem doanh thu từng nhân viên',
    '• "mua kem" — Xem doanh thu mua kèm bill theo nhân viên',
    '• "<tên hoặc mã NV>" — Xem chi tiết của 1 nhân viên (vd: "Hiến", "Vỹ")',
  ].join('\n');
}

function answerQuery(rawText) {
  const text = noAccent(rawText);
  if (!text || text === 'help' || text === 'huong dan' || text === 'menu' || text === '?') {
    return getHelpText();
  }

  const payload = loadDashboard();
  if (!payload || !payload.data) {
    return '⚠️ Hệ thống chưa có dữ liệu. Vui lòng chạy đồng bộ Dashboard trước.';
  }

  if (text === '/baocao' || text === 'baocao' || text === 'bao cao') {
    return formatDailyReport(payload);
  }

  const strippedName = text
    .replace(/^(thuong|luong|so ban|doanh thu|dt|nv|nhan vien|mua kem)\s+/i, '')
    .trim();

  if (strippedName && strippedName !== text) {
    const matches = findStaffMatches(payload.data, strippedName);
    if (matches.length) {
      return `${getHeader(payload)}\n\n${matches.slice(0, 3).map(formatStaffDetail).join('\n\n')}`;
    }
  }

  if (/^(doanh thu|dt|shop|tong|target|ht)$/.test(text) || text.includes('doanh thu sieu thi') || text.includes('doanh thu shop')) {
    return formatShopRevenue(payload);
  }
  if (/^(thuong|quy|quy thuong)$/.test(text) || text.includes('thuong nhan vien')) {
    return formatShopBonus(payload);
  }
  if (/^(so ban|top|nhan vien|nv|bxh)$/.test(text) || text.includes('doanh thu nhan vien')) {
    return formatStaffSalesList(payload);
  }
  if (/^(mua kem|km|199k)$/.test(text) || text.includes('mua kem')) {
    return `${getHeader(payload)}\n\n${formatKmList(payload)}`;
  }

  const directMatches = findStaffMatches(payload.data, text);
  if (directMatches.length) {
    return `${getHeader(payload)}\n\n${directMatches.slice(0, 3).map(formatStaffDetail).join('\n\n')}`;
  }

  return `Mình chưa rõ câu hỏi "${rawText}".\n\n${getHelpText()}`;
}

module.exports = { answerQuery, loadDashboard, formatDailyReport };
