import {adminIcon} from './admin-controls.js';
import { apiRequest } from '../api.js';
import { clearDirtyGuard, navigate } from '../router.js';

const fmt = new Intl.NumberFormat('vi-VN');
const fmt1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

// Workflow states of a medical record, in a fixed slot order (never by rank).
export const RECORD_STATUSES = Object.freeze([
  { key:'pending', label:'Chờ tiếp nhận', slot:1 },
  { key:'in_progress', label:'Đang khám', slot:2 },
  { key:'completed', label:'Hoàn tất', slot:3 },
  { key:'draft', label:'Nháp', slot:4 },
  { key:'cancelled', label:'Đã hủy', slot:'other' },
]);
const RECORD_KINDS = { CAP:'Mề đay cấp', MAN:'Mề đay mạn', TUY_CHINH:'Tùy chỉnh' };
const TEMPLATE_KINDS = { BENH_AN:'Mẫu bệnh án', PHAN_LOAI:'Mẫu phân loại' };
const TEMPLATE_STATUSES = { DANG_DUNG:'Đang dùng', NGUNG_DUNG:'Ngừng dùng', NHAP:'Bản nháp', BAN_NHAP:'Bản nháp' };
const LAB_STATUSES = { CHO_KET_QUA:'Chờ kết quả', MOT_PHAN:'Có một phần kết quả', DA_CO_KET_QUA:'Đã có kết quả', HOAN_TAT:'Hoàn tất', DA_HUY:'Đã hủy' };

function monthLabel(ym, withYear=false) {
  const [y, m] = ym.split('-');
  return withYear ? `Tháng ${Number(m)}/${y}` : `T${Number(m)}`;
}
function dayLabel(iso, long=false) {
  const [y, m, d] = iso.split('-');
  return long ? `${d}/${m}/${y}` : `${Number(d)}/${Number(m)}`;
}
function niceMax(v) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * p).find((s) => s * 4 >= v);
  return step * 4;
}
function delta(current, previous) {
  if (!previous) return current ? 'Tháng trước chưa có' : 'Chưa có phát sinh';
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return 'Bằng tháng trước';
  return `${pct > 0 ? 'Tăng' : 'Giảm'} ${fmt.format(Math.abs(pct))}% so với tháng trước`;
}

/* ---------- Charts (plain SVG + shared tooltip) ---------- */

function columnChart({ rows, value, label, tip, ariaLabel, every = 1 }, width = 560) {
  const W = Math.max(240, Math.round(width)), H = 220, L = 36, R = 8, T = 12, B = 28;
  every = Math.max(every, Math.ceil(rows.length / Math.max(2, Math.floor((W - L) / 42))));
  const max = niceMax(Math.max(0, ...rows.map(value)));
  const iw = W - L - R, ih = H - T - B, band = iw / rows.length;
  const bw = Math.max(3, Math.min(28, band * 0.62));
  const grid = [0, 1, 2, 3, 4].map((i) => {
    const v = (max / 4) * i, y = T + ih - (v / max) * ih;
    return `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="ov-grid${i ? '' : ' ov-base'}"/>
      <text x="${L - 6}" y="${y + 4}" class="ov-axis" text-anchor="end">${fmt.format(v)}</text>`;
  }).join('');
  const bars = rows.map((r, i) => {
    const v = value(r), h = (v / max) * ih, x = L + band * i + (band - bw) / 2, y = T + ih - h;
    const r4 = Math.min(4, h / 2, bw / 2);
    const path = h > 0 ? `M${x},${T + ih}V${y + r4}Q${x},${y} ${x + r4},${y}H${x + bw - r4}Q${x + bw},${y} ${x + bw},${y + r4}V${T + ih}Z` : '';
    const last = rows.length - 1;
    const tick = i === last || (i % every === 0 && last - i >= every)
      ? `<text x="${x + bw / 2}" y="${H - 8}" class="ov-axis" text-anchor="middle">${esc(label(r))}</text>` : '';
    return `<g class="ov-hit" tabindex="0" data-tip="${esc(tip(r))}">
      <rect x="${L + band * i}" y="${T}" width="${band}" height="${ih}" class="ov-hit-area"/>
      ${path ? `<path d="${path}" class="ov-bar"/>` : ''}${tick}</g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="ov-svg" role="img" aria-label="${esc(ariaLabel)}">${grid}${bars}</svg>`;
}

function hbarList(items, { tipFor }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return `<ul class="ov-hbars">${items.map((i) => `
    <li class="ov-hit" tabindex="0" data-tip="${esc(tipFor(i))}">
      <span class="ov-hbar-label">${esc(i.label)}</span>
      <span class="ov-hbar-track"><span class="ov-hbar-fill" style="width:${Math.max(i.value ? 2 : 0, (i.value / max) * 100)}%"></span></span>
      <span class="ov-hbar-value">${fmt.format(i.value)}</span>
    </li>`).join('')}</ul>`;
}

function stackedRows(rows) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return `<ul class="ov-stacks">${rows.map((r) => `
    <li>
      <span class="ov-hbar-label">${esc(r.label)}</span>
      <span class="ov-stack-track" style="width:${(r.total / max) * 100}%">${r.parts.filter((p) => p.value).map((p) => `
        <span class="ov-hit ov-seg ov-slot-${p.slot}" tabindex="0" style="flex:${p.value}"
          data-tip="${esc(`${r.label} · ${p.label}: ${fmt.format(p.value)} hồ sơ (${Math.round((p.value / r.total) * 100)}%)`)}"></span>`).join('')}
      </span>
      <span class="ov-hbar-value">${fmt.format(r.total)}</span>
    </li>`).join('')}</ul>
    <ul class="ov-legend" aria-label="Chú giải trạng thái">${RECORD_STATUSES.map((s) =>
      `<li><span class="ov-swatch ov-slot-${s.slot}"></span>${s.label}</li>`).join('')}</ul>`;
}

function dataTable(caption, head, body) {
  return `<details class="ov-table"><summary>Xem bảng số liệu</summary>
    <div class="ov-table-scroll"><table><caption class="sr-only">${esc(caption)}</caption>
      <thead><tr>${head.map((h, i) => `<th scope="col"${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${body.map((row) => `<tr>${row.map((c, i) => i ? `<td class="num">${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`).join('')}</tr>`).join('')}</tbody>
    </table></div></details>`;
}

function attachTooltips(view) {
  const tip = document.createElement('div');
  tip.className = 'ov-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  view.append(tip);
  const show = (el, x, y) => {
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const box = view.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let left = x - box.left + 12, top = y - box.top - h - 10;
    if (left + w > box.width) left = x - box.left - w - 12;
    if (top < 0) top = y - box.top + 16;
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = `${top}px`;
  };
  // Delegated so charts redrawn on resize keep their tooltips.
  view.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.ov-hit');
    if (el && view.contains(el)) show(el, e.clientX, e.clientY); else tip.hidden = true;
  });
  view.addEventListener('pointerleave', () => { tip.hidden = true; });
  view.addEventListener('focusin', (e) => {
    const el = e.target.closest?.('.ov-hit');
    if (el) { const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top); }
  });
  view.addEventListener('focusout', () => { tip.hidden = true; });
}

function chartSpecs(d) {
  return {
    monthly: { rows: d.monthly, value: (r) => r.encounters, label: (r) => monthLabel(r.month),
      tip: (r) => `${monthLabel(r.month, true)}: ${fmt.format(r.encounters)} lượt khám`, ariaLabel: 'Biểu đồ cột số lượt khám theo tháng' },
    uas7: { rows: d.uas7_daily, value: (r) => r.entries, label: (r) => dayLabel(r.day), every: 5,
      tip: (r) => `${dayLabel(r.day, true)}: ${fmt.format(r.entries)} lượt ghi${r.avg_score == null ? '' : ` · UAS ngày TB ${fmt1.format(r.avg_score)}`}`,
      ariaLabel: 'Biểu đồ cột số lượt ghi nhật ký UAS7 theo ngày' },
  };
}

// Draw each SVG at its real width so axis text keeps its size on any screen.
function drawCharts(body, d) {
  const specs = chartSpecs(d);
  const slots = [...body.querySelectorAll('[data-chart]')];
  const draw = (slot) => {
    const w = slot.clientWidth;
    if (!w || Number(slot.dataset.width) === w) return;
    slot.dataset.width = String(w);
    slot.innerHTML = columnChart(specs[slot.dataset.chart], w);
  };
  slots.forEach(draw);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver((entries) => {
      if (!body.isConnected) { ro.disconnect(); return; }
      entries.forEach((e) => draw(e.target));
    });
    slots.forEach((s) => ro.observe(s));
  }
}

/* ---------- View ---------- */

function kpi(key, label, value, note, iconKey) {
  return `<article class="care-panel copy-admin-metric" data-kpi="${key}">
    <div><h2>${label}</h2><p>${value}</p><small>${note}</small></div>
    <span class="copy-admin-metric-icon">${adminIcon(iconKey, 20)}</span>
  </article>`;
}

function renderContent(d) {
  const t = d.totals;
  const roles = d.accounts_by_role.map((r) => ({ label: r.role_name || r.role_key, value: r.total, active: r.active }));
  const kinds = Object.keys(RECORD_KINDS).concat(
    [...new Set(d.records_by_kind_status.map((r) => r.kind))].filter((k) => !RECORD_KINDS[k]));
  const stacks = kinds.map((k) => {
    const rows = d.records_by_kind_status.filter((r) => r.kind === k);
    const parts = RECORD_STATUSES.map((s) => ({ ...s, value: rows.filter((r) => r.status === s.key).reduce((a, r) => a + r.total, 0) }));
    const other = rows.filter((r) => !RECORD_STATUSES.some((s) => s.key === r.status)).reduce((a, r) => a + r.total, 0);
    parts[parts.length - 1].value += other;
    return { label: RECORD_KINDS[k] || k, parts, total: parts.reduce((a, p) => a + p.value, 0) };
  }).filter((r) => r.total);
  const monthTotal = d.monthly.reduce((a, r) => a + r.encounters, 0);
  const uasDays = d.uas7_daily;

  return `
    <div class="copy-admin-metrics ov-kpis" aria-label="Chỉ số chính">
      ${kpi('accounts', 'Tài khoản hoạt động', fmt.format(t.active_accounts),
        `${fmt.format(t.accounts - t.active_accounts)} tài khoản đang khóa · +${fmt.format(t.new_accounts_month)} trong tháng`, 'accounts')}
      ${kpi('records', 'Hồ sơ đang mở', fmt.format(t.open_records),
        `${fmt.format(t.pending_records)} hồ sơ chờ tiếp nhận / ${fmt.format(t.records)} tổng`, 'templates')}
      ${kpi('encounters', 'Lượt khám tháng này', fmt.format(t.encounters_month), delta(t.encounters_month, t.encounters_prev_month), 'departments')}
      ${kpi('uas7', 'Nhật ký UAS7 (30 ngày)', fmt.format(t.uas7_entries_30d),
        t.uas7_avg_score_30d == null ? 'Chưa có bệnh nhân chấm điểm' : `Điểm UAS ngày trung bình ${fmt1.format(t.uas7_avg_score_30d)}/6`, 'check')}
    </div>

    <div class="ov-grid-2">
      <section class="care-panel ov-card ov-wide" aria-labelledby="ov-monthly">
        <header><h2 id="ov-monthly">Lượt khám theo tháng</h2><p>12 tháng gần nhất · tổng ${fmt.format(monthTotal)} lượt</p></header>
        ${monthTotal ? '<div class="ov-chart" data-chart="monthly"></div>' : '<p class="ov-empty">Chưa có lượt khám trong 12 tháng gần nhất.</p>'}
        ${dataTable('Lượt khám và tài khoản mới theo tháng', ['Tháng', 'Lượt khám', 'Tài khoản mới'],
          d.monthly.map((r) => [monthLabel(r.month, true), fmt.format(r.encounters), fmt.format(r.new_accounts)]))}
      </section>

      <section class="care-panel ov-card" aria-labelledby="ov-roles">
        <header><h2 id="ov-roles">Tài khoản theo vai trò</h2><p>${fmt.format(t.accounts)} tài khoản</p></header>
        ${hbarList(roles, { tipFor: (i) => `${i.label}: ${fmt.format(i.value)} tài khoản, ${fmt.format(i.active)} đang hoạt động` })}
        ${dataTable('Tài khoản theo vai trò', ['Vai trò', 'Tổng', 'Đang hoạt động'], roles.map((r) => [r.label, fmt.format(r.value), fmt.format(r.active)]))}
      </section>
    </div>

    <div class="ov-grid-2">
      <section class="care-panel ov-card" aria-labelledby="ov-records">
        <header><h2 id="ov-records">Hồ sơ bệnh án theo loại và trạng thái</h2><p>${fmt.format(t.records)} hồ sơ</p></header>
        ${stacks.length ? stackedRows(stacks) : '<p class="ov-empty">Chưa có hồ sơ bệnh án.</p>'}
        ${dataTable('Hồ sơ bệnh án theo loại và trạng thái', ['Loại hồ sơ', ...RECORD_STATUSES.map((s) => s.label), 'Tổng'],
          stacks.map((r) => [r.label, ...r.parts.map((p) => fmt.format(p.value)), fmt.format(r.total)]))}
      </section>

      <section class="care-panel ov-card ov-wide" aria-labelledby="ov-uas7">
        <header><h2 id="ov-uas7">Bệnh nhân ghi nhật ký UAS7</h2><p>30 ngày gần nhất · ${fmt.format(t.uas7_active_days_30d)}/30 ngày có ghi nhận</p></header>
        ${t.uas7_entries_30d ? '<div class="ov-chart" data-chart="uas7"></div>' : '<p class="ov-empty">Chưa có bệnh nhân ghi nhật ký UAS7 trong 30 ngày.</p>'}
        ${dataTable('Nhật ký UAS7 theo ngày', ['Ngày', 'Lượt ghi', 'UAS ngày trung bình'],
          uasDays.filter((r) => r.entries).map((r) => [dayLabel(r.day, true), fmt.format(r.entries), r.avg_score == null ? '—' : fmt1.format(r.avg_score)]))}
      </section>
    </div>

    <div class="ov-grid-2">
      <section class="care-panel ov-card ov-wide" aria-labelledby="ov-branches">
        <header><h2 id="ov-branches">Hoạt động theo cơ sở</h2>
          <p>${fmt.format(t.branches)} chi nhánh · ${fmt.format(t.departments)} khoa · ${fmt.format(t.rooms)} phòng khám</p></header>
        <div class="ov-table-scroll"><table class="ov-branch-table">
          <thead><tr><th scope="col">Chi nhánh</th><th scope="col" class="num">Khoa</th><th scope="col" class="num">Phòng</th>
            <th scope="col" class="num">Nhân viên</th><th scope="col" class="num">Lượt khám 30 ngày</th></tr></thead>
          <tbody>${d.branches.slice(0, 6).map((b) => `<tr>
            <th scope="row">${esc(b.name)}${b.is_active === false ? ' <span class="ov-chip">Ngừng hoạt động</span>' : ''}</th>
            <td class="num">${fmt.format(b.departments)}</td><td class="num">${fmt.format(b.rooms)}</td>
            <td class="num">${fmt.format(b.staff)}</td><td class="num">${fmt.format(b.encounters_30d)}</td></tr>`).join('')}</tbody>
        </table></div>
        ${d.branches.length > 6 ? `<button type="button" class="btn btn-ghost ov-more" data-overview-route="/admin/facilities">Xem tất cả ${fmt.format(d.branches.length)} chi nhánh</button>` : ''}
      </section>

      <section class="care-panel ov-card" aria-labelledby="ov-catalog">
        <header><h2 id="ov-catalog">Danh mục và cận lâm sàng</h2><p>Mẫu phiếu, chỉ định, đơn thuốc</p></header>
        <dl class="ov-facts">
          ${d.templates_by_kind_status.map((r) => `<div><dt>${esc(TEMPLATE_KINDS[r.kind] || r.kind)} · ${esc(TEMPLATE_STATUSES[r.status] || r.status)}</dt><dd>${fmt.format(r.total)}</dd></div>`).join('')}
          ${d.lab_orders_by_status.map((r) => `<div><dt>Chỉ định xét nghiệm · ${esc(LAB_STATUSES[r.status] || r.status)}</dt><dd>${fmt.format(r.total)}</dd></div>`).join('')}
          <div><dt>Đơn thuốc kê trong 30 ngày</dt><dd>${fmt.format(t.prescriptions_30d)}</dd></div>
          <div><dt>Đợt tổn thương da mới (30 ngày)</dt><dd>${fmt.format(t.lesion_episodes_30d)}</dd></div>
          <div><dt>Tệp ảnh đã lưu</dt><dd>${fmt.format(t.attachments)}</dd></div>
        </dl>
      </section>
    </div>`;
}

export async function renderAdminOverviewView(root) {
  clearDirtyGuard();
  root.innerHTML = `
    <section class="copy-admin-overview" aria-labelledby="copy-admin-title">
      <div class="copy-admin-intro">
        <div><p class="admin-section-label">Vận hành hệ thống</p><h1 id="copy-admin-title">Tổng quan vận hành</h1>
          <p>Số liệu tài khoản, hồ sơ bệnh án, lượt khám và theo dõi bệnh nhân lấy trực tiếp từ cơ sở dữ liệu.</p></div>
        <div class="ov-actions">
          <span class="ov-updated" data-overview-updated aria-live="polite"></span>
          <button type="button" class="btn btn-outline" data-overview-refresh>Làm mới</button>
          <button type="button" class="btn btn-primary" data-overview-route="/admin/users">Quản lý tài khoản</button>
        </div>
      </div>
      <div class="ov-body" data-overview-body aria-busy="true"><p class="ov-empty" role="status">Đang tải số liệu…</p></div>
    </section>`;
  const view = root.firstElementChild;
  const wireRoutes = (scope) => scope.querySelectorAll('[data-overview-route]').forEach((b) =>
    b.addEventListener('click', () => void navigate(b.dataset.overviewRoute)));
  wireRoutes(view.querySelector('.copy-admin-intro'));

  const body = view.querySelector('[data-overview-body]');
  const refresh = view.querySelector('[data-overview-refresh]');
  const load = async () => {
    body.setAttribute('aria-busy', 'true');
    refresh.disabled = true;
    const response = await apiRequest('/api/admin/overview', { signal: AbortSignal.timeout(15000) });
    if (!view.isConnected || root.firstElementChild !== view) return;
    refresh.disabled = false;
    body.setAttribute('aria-busy', 'false');
    if (!response?.ok || !response.data?.totals) {
      body.innerHTML = `<div class="care-panel ov-error" role="alert"><p>Không tải được số liệu tổng quan.
        ${esc(response?.message || '')}</p></div>`;
      return;
    }
    body.innerHTML = renderContent(response.data);
    wireRoutes(body);
    drawCharts(body, response.data);
    const at = new Date(response.data.generated_at);
    view.querySelector('[data-overview-updated]').textContent =
      `Cập nhật lúc ${at.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
  };
  attachTooltips(view);
  refresh.addEventListener('click', () => void load());
  await load();
}
