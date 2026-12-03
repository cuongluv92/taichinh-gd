// ==========================================================================
// Tổng quan — monthly KPIs and spending/income charts from transactions,
// card expenses, and installment schedules.
// ==========================================================================
'use strict';

function kpiCard(label, value, sub, cls = '') {
  return `<section class="card kpi"><div class="label">${esc(label)}</div><div class="value ${cls}">${value}</div><div class="sub">${sub}</div></section>`;
}

function compareText(cur, prev, label) {
  if (!(prev > 0)) return '';
  const diff = (cur - prev) / prev * 100;
  if (Math.abs(diff) < 0.5) return ` · Bằng ${label}`;
  return ` · ${diff > 0 ? '▲' : '▼'}${Math.abs(diff).toFixed(0)}% so với ${label}`;
}
const momText = (cur, prev) => compareText(cur, prev, 'tháng trước');
const yoyText = (cur, prev) => compareText(cur, prev, 'cùng kỳ năm trước');

const dashboardBreakdownPeriod = { expense: 'month', income: 'month' };
function setDashboardBreakdownPeriod(kind, period) {
  dashboardBreakdownPeriod[kind] = period;
  render();
}

function dashboardBreakdown(months, monthlyStats) {
  const totals = monthlyStats.reduce((acc, s) => {
    acc.income += s.income;
    acc.remaining += s.remaining;
    acc.card += s.card;
    acc.installment += s.installment;
    return acc;
  }, { income: 0, remaining: 0, card: 0, installment: 0 });
  const items = F.expenseByCategory(months.flatMap(month => F.periodTransactions(month)));
  if (totals.card > 0) items.push({ label: 'Thẻ', value: totals.card });
  if (totals.installment > 0) items.push({ label: 'Trả góp', value: totals.installment });
  return { ...totals, items };
}

function dashboardBreakdownCard(kind, title, breakdown) {
  const period = dashboardBreakdownPeriod[kind];
  const yearly = period === 'year';
  const periodLabel = yearly ? `Năm ${state.month.slice(0, 4)} · Tháng 1–12` : fmtMonthKey(state.month);
  const items = breakdown.items.slice();
  if (kind === 'income' && breakdown.remaining > 0) items.push({ label: 'Còn dư', value: breakdown.remaining });
  items.sort((a, b) => b.value - a.value);
  const chart = items.length
    ? `<div class="donut-layout">${donutSvg(items)}${legendHtml(items, kind === 'expense' ? breakdown.income : null)}</div>`
    : `<div class="empty">Chưa có giao dịch thực tế trong ${yearly ? 'năm' : 'tháng'} này.</div>`;
  return `<section class="card section">
    <div class="section-head">
      <div><h2>${title} ${yearly ? 'năm' : 'tháng'}</h2><p>${periodLabel}${kind === 'income' ? ' · Gồm cả phần Còn dư' : ''}</p></div>
      <div class="row wrap" role="group" aria-label="Kỳ xem ${title.toLowerCase()}">
        <button type="button" class="btn sm ${yearly ? '' : 'primary'}" aria-pressed="${!yearly}" ${act('setDashboardBreakdownPeriod', kind, 'month')}>Tháng</button>
        <button type="button" class="btn sm ${yearly ? 'primary' : ''}" aria-pressed="${yearly}" ${act('setDashboardBreakdownPeriod', kind, 'year')}>Năm</button>
      </div>
    </div>
    ${chart}
  </section>`;
}

// "Thu nhập vs Chi tiêu" toggle — was two separate charts (a rolling
// 12-month bar chart AND a full Jan..Dec calendar-year list) showing the
// same thu/chi-per-month information twice. One chart now: "12 tháng gần
// nhất" (rolling, default) or "Theo năm" (Jan..Dec of the currently
// selected month's year, via the month-picker at the top) — same toggle
// pattern as Tài sản's "Lịch sử theo tháng" chart.
let dashboardChartMode = 12;
function setDashboardChartMode(mode) { dashboardChartMode = mode; render(); }
// Bars only show a rounded "49.5万" — clicking/tapping a month's bars
// surfaces the exact amounts via toast (Thu nhập vs Chi tiêu chart).
function showMonthBarAmounts(k) {
  const s = F.statsFor(k);
  toast(`${fmtMonthKey(k)} · Thu ${money(s.income)} · Chi ${money(s.expense)}`);
}
function dashboardChartMonthKeys() {
  if (dashboardChartMode === 'year') return F.yearMonthKeys(state.month.slice(0, 4));
  return F.trailingMonthKeys(12);
}
// "Năm nay so với năm trước" — year-to-date through the selected month, so
// both years compare the same number of months.
function yearOverYearHtml() {
  const [y, m] = state.month.split('-').map(Number);
  const monthsThisYear = Array.from({ length: m }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const monthsLastYear = monthsThisYear.map(k => addMonths(k, -12));
  const sum = keys => keys.reduce((acc, k) => { const s = F.statsFor(k); acc.income += s.income; acc.expense += s.expense; return acc; }, { income: 0, expense: 0 });
  const cur = sum(monthsThisYear), prev = sum(monthsLastYear);
  return `<div class="compare-table">
    <div class="compare-head"><span>Chỉ tiêu (lũy kế ${m} tháng đầu năm)</span><span>${y - 1}</span><span>${y}</span><span>So sánh</span></div>
    <div class="compare-row"><div class="label"><b>Thu nhập</b></div><div>${money(prev.income)}</div><div>${money(cur.income)}</div><div>${yoyText(cur.income, prev.income).replace(/^ · /, '') || '—'}</div></div>
    <div class="compare-row"><div class="label"><b>Chi tiêu</b></div><div>${money(prev.expense)}</div><div>${money(cur.expense)}</div><div>${yoyText(cur.expense, prev.expense).replace(/^ · /, '') || '—'}</div></div>
  </div>`;
}

function renderDashboard() {
  const s = F.statsFor(state.month);
  const incomePlan = incomePlanTotal();
  const breakdowns = { month: dashboardBreakdown([state.month], [s]) };
  if (Object.values(dashboardBreakdownPeriod).includes('year')) {
    const months = F.yearMonthKeys(state.month.slice(0, 4));
    breakdowns.year = dashboardBreakdown(months, months.map(month => month === state.month ? s : F.statsFor(month)));
  }
  const prevStats = F.statsFor(addMonths(state.month, -1));
  const hasAnyActivity = (state.transactions || []).some(t => ['income', 'expense'].includes(t.transaction_type)) || s.card > 0 || s.installment > 0;
  const ratio = pctText(s.expense, s.income);

  return `
  <div class="grid kpi-grid">
    ${kpiCard('Thu nhập tháng', money(s.income), `Kế hoạch ${money(incomePlan)}${momText(s.income, prevStats.income)}`, 'green')}
    ${kpiCard('Tổng chi tiêu tháng', money(s.expense), `Cố định ${money(s.fixed)} · Biến động ${money(s.variable)} · Thẻ ${money(s.card)} · Trả góp ${money(s.installment)}${momText(s.expense, prevStats.expense)}`, '')}
    ${kpiCard('Còn lại trong tháng', signedMoney(s.remaining), 'Thu nhập − Tổng chi tiêu tháng', s.remaining < 0 ? 'red' : 'green')}
    ${kpiCard('Tỷ lệ chi tiêu / thu nhập', ratio, s.exceptional > 0 ? `Chưa tính ${money(s.exceptional)} chi bất thường` : 'Tổng chi tiêu so với thu nhập tháng', s.expense > s.income ? 'red' : '')}
  </div>
  ${!hasAnyActivity ? '<div class="card empty mt-16">Chưa có giao dịch thực tế trong tháng này.</div>' : ''}

  <div class="grid chart-row mt-16">
    <section class="card section chart-card">
      <div class="section-head">
        <div><h2>Thu nhập vs Chi tiêu</h2><p>${dashboardChartMode === 'year' ? `Theo năm ${state.month.slice(0, 4)}` : '12 tháng gần nhất'}</p></div>
        <div class="row">
          <button class="btn sm ${dashboardChartMode === 12 ? 'primary' : ''}" ${act('setDashboardChartMode', 12)}>12 tháng</button>
          <button class="btn sm ${dashboardChartMode === 'year' ? 'primary' : ''}" ${act('setDashboardChartMode', 'year')}>Theo năm</button>
        </div>
      </div>
      ${trendSvg(dashboardChartMonthKeys())}
    </section>
    ${dashboardBreakdownCard('expense', 'Cơ cấu chi tiêu', breakdowns[dashboardBreakdownPeriod.expense])}
  </div>

  <div class="grid section-grid mt-16">
    <div class="dash-col">
      <section class="card section">
        <div class="section-head"><div><h2>Năm nay so với năm trước</h2><p>Lũy kế đến tháng ${fmtMonthKey(state.month)}</p></div></div>
        ${yearOverYearHtml()}
      </section>
    </div>
    <div class="dash-col">
      ${dashboardBreakdownCard('income', 'Phân bổ thu nhập', breakdowns[dashboardBreakdownPeriod.income])}
    </div>
  </div>`;
}

Object.assign(window, { renderDashboard, incomePlanTotal, setDashboardChartMode, setDashboardBreakdownPeriod, showMonthBarAmounts });
