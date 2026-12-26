// ==================================================================
// Cash-Flow – Sprint 02: Vanilla JavaScript (no frameworks)
// State, validation, LocalStorage persistence, Chart.js, jsPDF,
// currency conversion and threshold alerts.
// ==================================================================

// ---------- Constants ----------
const STORAGE_KEY = 'cashflow.state.v1';
const THRESHOLD_RATIO = 0.1; // alert when balance < 10% of salary
const API_BASE = 'https://api.frankfurter.app/latest?from=USD';
const CURRENCY_SYMBOLS = { USD: '$', INR: '₹', EUR: '€', GBP: '£' };

// ---------- State ----------
let state = {
  salary: 0,
  expenses: [], // { id, name, amount (in USD), date (ISO yyyy-mm-dd) }
  currency: 'USD',
  rate: 1, // 1 USD = rate * selected currency
};

let financeChart = null; // Chart.js instance (destroyed on re-render)

// ---------- DOM element references ----------
const salaryForm = document.getElementById('salary-form');
const salaryInput = document.getElementById('salary-input');
const salaryError = document.getElementById('salary-error');

const expenseForm = document.getElementById('expense-form');
const expenseNameInput = document.getElementById('expense-name');
const expenseAmountInput = document.getElementById('expense-amount');
const expenseError = document.getElementById('expense-error');

const summarySalary = document.getElementById('summary-salary');
const summaryExpenses = document.getElementById('summary-expenses');
const summaryBalance = document.getElementById('summary-balance');
const alertBanner = document.getElementById('alert-banner');

const expenseTbody = document.getElementById('expense-tbody');
const emptyMessage = document.getElementById('empty-message');
const downloadReportBtn = document.getElementById('download-report');
const currencySelect = document.getElementById('currency-select');
const chartCanvas = document.getElementById('finance-chart');

// ==================================================================
// Persistence (LocalStorage)
// ==================================================================

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      state = {
        salary: Number(parsed.salary) || 0,
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        currency: CURRENCY_SYMBOLS[parsed.currency] ? parsed.currency : 'USD',
        rate: Number(parsed.rate) || 1,
      };
    }
  } catch (err) {
    // Corrupted data: start fresh rather than crashing the app
    console.error('Failed to load saved data:', err);
  }
}

// ==================================================================
// Helpers
// ==================================================================

function createId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function totalExpenses() {
  return state.expenses.reduce((sum, exp) => sum + exp.amount, 0);
}

function remainingBalance() {
  return state.salary - totalExpenses();
}

function formatMoney(usdAmount) {
  const converted = usdAmount * state.rate;
  const symbol = CURRENCY_SYMBOLS[state.currency] || '$';
  const formatted = converted.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return symbol + formatted;
}

function showError(errorEl, message) {
  errorEl.textContent = message;
  errorEl.classList.remove('hidden');
}

function clearError(errorEl) {
  errorEl.textContent = '';
  errorEl.classList.add('hidden');
}

// ==================================================================
// Currency conversion (Frankfurter API – free, no key)
// ==================================================================

async function updateRate() {
  const next = currencySelect.value;
  if (next === 'USD') {
    state.currency = 'USD';
    state.rate = 1;
    saveState();
    renderAll();
    return;
  }
  try {
    const res = await fetch(`${API_BASE}&to=${encodeURIComponent(next)}`);
    if (!res.ok) throw new Error('rate request failed');
    const data = await res.json();
    const rate = data && data.rates ? data.rates[next] : null;
    if (!rate) throw new Error('rate missing in response');
    state.currency = next;
    state.rate = rate;
  } catch (err) {
    console.error('Currency conversion failed:', err);
    // Keep the previous rate so the app keeps working offline
    state.currency = next in CURRENCY_SYMBOLS ? next : state.currency;
    if (state.rate === 1 && next !== 'USD') state.rate = 1; // graceful fallback
  }
  saveState();
  renderAll();
}

// ==================================================================
// Rendering
// ==================================================================

function renderSummary() {
  const total = totalExpenses();
  const balance = remainingBalance();

  summarySalary.textContent = formatMoney(state.salary);
  summaryExpenses.textContent = formatMoney(total);
  summaryBalance.textContent = formatMoney(balance);

  // Threshold alert: balance below 10% of salary
  const breached = state.salary > 0 && balance < state.salary * THRESHOLD_RATIO;
  summaryBalance.classList.toggle('threshold-breach', breached);
  alertBanner.classList.toggle('hidden', !breached);
}

function renderExpenseList() {
  expenseTbody.innerHTML = '';

  emptyMessage.classList.toggle('hidden', state.expenses.length > 0);

  for (const exp of state.expenses) {
    const tr = document.createElement('tr');

    const nameTd = document.createElement('td');
    nameTd.textContent = exp.name;

    const amountTd = document.createElement('td');
    amountTd.textContent = formatMoney(exp.amount);

    const dateTd = document.createElement('td');
    dateTd.textContent = exp.date;

    const actionTd = document.createElement('td');
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-icon';
    delBtn.setAttribute('aria-label', 'Delete expense');
    delBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<polyline points="3 6 5 6 21 6"></polyline>' +
      '<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
    delBtn.addEventListener('click', () => deleteExpense(exp.id));
    actionTd.appendChild(delBtn);

    tr.append(nameTd, amountTd, dateTd, actionTd);
    expenseTbody.appendChild(tr);
  }
}

function renderChart() {
  const total = totalExpenses();
  const balance = Math.max(remainingBalance(), 0);
  const data = [balance, total];

  if (financeChart) {
    // Mutate existing chart data instead of re-creating it
    financeChart.data.datasets[0].data = data;
    financeChart.update();
    return;
  }

  financeChart = new Chart(chartCanvas.getContext('2d'), {
    type: 'pie',
    data: {
      labels: ['Remaining Balance', 'Total Expenses'],
      datasets: [
        {
          data,
          backgroundColor: ['#34a56c', '#e8a33d'],
          borderWidth: 2,
          borderColor: '#ffffff',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
    },
  });
}

function renderAll() {
  document.querySelectorAll('[data-currency-symbol]').forEach((el) => {
    el.textContent = CURRENCY_SYMBOLS[state.currency] || '$';
  });
  renderSummary();
  renderExpenseList();
  renderChart();
}

// ==================================================================
// Actions
// ==================================================================

function setSalary(event) {
  event.preventDefault();
  const raw = Number(salaryInput.value);

  if (salaryInput.value.trim() === '' || Number.isNaN(raw) || raw <= 0) {
    showError(salaryError, 'Please enter a valid, positive salary.');
    return;
  }

  clearError(salaryError);
  state.salary = raw;
  saveState();
  renderAll();
  salaryInput.value = '';
}

function addExpense(event) {
  event.preventDefault();
  const name = expenseNameInput.value.trim();
  const rawAmount = Number(expenseAmountInput.value);

  let valid = true;
  if (name === '') {
    showError(expenseError, 'Please enter an expense name.');
    valid = false;
  } else if (
    expenseAmountInput.value.trim() === '' ||
    Number.isNaN(rawAmount) ||
    rawAmount <= 0
  ) {
    showError(expenseError, 'Please enter a valid, positive amount.');
    valid = false;
  }

  if (!valid) return;

  clearError(expenseError);
  state.expenses.push({
    id: createId(),
    name,
    amount: rawAmount,
    date: todayISO(),
  });
  saveState();
  renderAll();

  expenseNameInput.value = '';
  expenseAmountInput.value = '';
}

function deleteExpense(id) {
  state.expenses = state.expenses.filter((exp) => exp.id !== id);
  saveState();
  renderAll();
}

// ==================================================================
// Report generation (jsPDF)
// ==================================================================

function downloadReport() {
  const jsPDFCtor = window.jspdf && window.jspdf.jsPDF;
  if (!jsPDFCtor) {
    alert('Report library not loaded. Please check your connection.');
    return;
  }

  const doc = new jsPDFCtor();
  doc.setFontSize(18);
  doc.text('Cash-Flow Expense Report', 14, 20);
  doc.setFontSize(10);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 28);

  doc.setFontSize(12);
  let y = 40;
  doc.text(`Total Salary: ${formatMoney(state.salary)}`, 14, y);
  y += 8;
  doc.text(`Total Expenses: ${formatMoney(totalExpenses())}`, 14, y);
  y += 8;
  doc.text(`Remaining Balance: ${formatMoney(remainingBalance())}`, 14, y);
  y += 12;

  doc.setFontSize(11);
  doc.text('Expenses', 14, y);
  y += 8;
  doc.setFontSize(10);
  for (const exp of state.expenses) {
    if (y > 280) {
      doc.addPage();
      y = 20;
    }
    doc.text(`${exp.date}  -  ${exp.name}: ${formatMoney(exp.amount)}`, 14, y);
    y += 7;
  }
  if (state.expenses.length === 0) {
    doc.text('No expenses recorded.', 14, y);
  }

  doc.save('cashflow-report.pdf');
}

// ==================================================================
// Init & event listeners
// ==================================================================

function init() {
  loadState();
  currencySelect.value = state.currency;
  renderAll();

  salaryForm.addEventListener('submit', setSalary);
  expenseForm.addEventListener('submit', addExpense);
  downloadReportBtn.addEventListener('click', downloadReport);
  currencySelect.addEventListener('change', updateRate);
}

document.addEventListener('DOMContentLoaded', init);
