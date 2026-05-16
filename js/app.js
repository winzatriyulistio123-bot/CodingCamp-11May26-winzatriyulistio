/* ============================================================
   Expense & Budget Visualizer — app.js
   Pure Vanilla JS, no frameworks, no build step.
   ============================================================ */

'use strict';

// ── Constants ────────────────────────────────────────────────
const STORAGE_KEY = 'ebv_transactions';
const VALID_CATEGORIES = ['Food', 'Transport', 'Fun'];
const CATEGORY_COLORS = {
  Food:      '#f59e0b',
  Transport: '#3b82f6',
  Fun:       '#ec4899',
};

// ── Module-level state ───────────────────────────────────────
let transactions = [];
let chartInstance = null;

// ============================================================
// Storage Module
// ============================================================

/**
 * Load transactions from localStorage.
 * Returns an empty array on any error and shows the warning banner.
 * @returns {Array}
 */
function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      showWarningBanner('Stored data was corrupted and has been reset.');
      return [];
    }
    return parsed;
  } catch {
    showWarningBanner('Could not read saved data. Your expenses will not be saved this session.');
    return [];
  }
}

/**
 * Persist the transactions array to localStorage.
 * Shows a warning banner if localStorage is unavailable.
 * @param {Array} txns
 */
function saveTransactions(txns) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(txns));
  } catch {
    showWarningBanner('Could not save data. localStorage may be full or disabled.');
  }
}

/**
 * Show the dismissible warning banner with a message.
 * @param {string} message
 */
function showWarningBanner(message) {
  const banner = document.getElementById('warning-banner');
  if (!banner) return;

  // Avoid duplicate close buttons
  banner.innerHTML = '';

  const text = document.createElement('span');
  text.textContent = '⚠️ ' + message;

  const closeBtn = document.createElement('button');
  closeBtn.textContent = 'Dismiss';
  closeBtn.className = 'banner-close';
  closeBtn.setAttribute('aria-label', 'Dismiss warning');
  closeBtn.addEventListener('click', () => {
    banner.hidden = true;
  });

  banner.appendChild(text);
  banner.appendChild(closeBtn);
  banner.hidden = false;
}

// ============================================================
// Validator Module
// ============================================================

/**
 * Validate the expense form inputs.
 * @param {string} name
 * @param {string} rawAmount
 * @param {string} category
 * @returns {{ isValid: boolean, errors: { name?: string, amount?: string, category?: string } }}
 */
function validateForm(name, rawAmount, category) {
  const errors = {};

  // Validate name
  const trimmedName = (name || '').trim();
  if (trimmedName.length === 0) {
    errors.name = 'Item name is required.';
  } else if (trimmedName.length > 100) {
    errors.name = 'Item name must be 100 characters or fewer.';
  }

  // Validate amount
  const amount = parseFloat(rawAmount);
  if (rawAmount === '' || rawAmount === null || rawAmount === undefined) {
    errors.amount = 'Amount is required.';
  } else if (!isFinite(amount) || isNaN(amount)) {
    errors.amount = 'Amount must be a valid number.';
  } else if (amount <= 0) {
    errors.amount = 'Amount must be greater than $0.00.';
  } else if (amount > 999999999.99) {
    errors.amount = 'Amount is too large.';
  }

  // Validate category
  if (!category || !VALID_CATEGORIES.includes(category)) {
    errors.category = 'Please select a category.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Display inline validation errors on the form.
 * @param {{ name?: string, amount?: string, category?: string }} errors
 */
function showErrors(errors) {
  const fields = ['name', 'amount', 'category'];
  fields.forEach((field) => {
    const errorEl = document.getElementById('error-' + field);
    const inputEl = document.getElementById(field === 'name' ? 'item-name' : field);
    if (errors[field]) {
      if (errorEl) {
        errorEl.textContent = errors[field];
        errorEl.classList.add('visible');
      }
      if (inputEl) inputEl.classList.add('input-error');
    }
  });
}

/**
 * Clear all inline validation errors from the form.
 */
function clearErrors() {
  const errorEls = document.querySelectorAll('.error');
  errorEls.forEach((el) => {
    el.textContent = '';
    el.classList.remove('visible');
  });
  const inputEls = document.querySelectorAll('.input-error');
  inputEls.forEach((el) => el.classList.remove('input-error'));
}

// ============================================================
// Helper Functions
// ============================================================

/**
 * Generate a unique ID for a transaction.
 * Uses crypto.randomUUID() when available (modern browsers).
 * @returns {string}
 */
function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/**
 * Group transactions by category and sum their amounts.
 * @param {Array} txns
 * @returns {{ Food: number, Transport: number, Fun: number }}
 */
function groupByCategory(txns) {
  const totals = { Food: 0, Transport: 0, Fun: 0 };
  txns.forEach((t) => {
    if (totals[t.category] !== undefined) {
      totals[t.category] += t.amount;
    }
  });
  return totals;
}

/**
 * Format a number as a USD currency string.
 * @param {number} value
 * @returns {string}
 */
function formatCurrency(value) {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

// ============================================================
// UI Renderer
// ============================================================

/**
 * Update the balance display with the sum of all transaction amounts.
 * @param {Array} txns
 */
function renderBalance(txns) {
  const total = txns.reduce((sum, t) => sum + t.amount, 0);
  const el = document.getElementById('balance-amount');
  if (el) el.textContent = formatCurrency(total);
}

/**
 * Render the transaction list, sorted newest-first.
 * Shows an empty-state message when there are no transactions.
 * @param {Array} txns
 */
function renderList(txns) {
  const list = document.getElementById('transaction-list');
  const emptyMsg = document.getElementById('list-empty-message');
  if (!list) return;

  if (txns.length === 0) {
    list.innerHTML = '';
    if (emptyMsg) emptyMsg.hidden = false;
    return;
  }

  if (emptyMsg) emptyMsg.hidden = true;

  // Sort newest-first
  const sorted = [...txns].sort((a, b) => b.createdAt - a.createdAt);

  list.innerHTML = sorted
    .map((t) => {
      const catClass = 'cat-' + t.category.toLowerCase();
      return `
        <li>
          <span class="tx-name" title="${escapeHtml(t.name)}">${escapeHtml(t.name)}</span>
          <span class="tx-amount">${formatCurrency(t.amount)}</span>
          <span class="tx-category ${catClass}">${escapeHtml(t.category)}</span>
          <button class="delete-btn" data-id="${escapeHtml(t.id)}" aria-label="Delete ${escapeHtml(t.name)}">Delete</button>
        </li>
      `;
    })
    .join('');
}

/**
 * Render or update the Chart.js pie chart.
 * Shows an empty-state message when all category totals are zero.
 * @param {Array} txns
 */
function renderChart(txns) {
  const canvas = document.getElementById('spending-chart');
  const emptyMsg = document.getElementById('chart-empty-message');
  if (!canvas) return;

  const totals = groupByCategory(txns);
  const data = [totals.Food, totals.Transport, totals.Fun];
  const allZero = data.every((v) => v === 0);

  if (allZero) {
    if (chartInstance) {
      chartInstance.destroy();
      chartInstance = null;
    }
    canvas.hidden = true;
    if (emptyMsg) emptyMsg.hidden = false;
    return;
  }

  canvas.hidden = false;
  if (emptyMsg) emptyMsg.hidden = true;

  if (chartInstance) {
    chartInstance.data.datasets[0].data = data;
    chartInstance.update();
  } else {
    chartInstance = new Chart(canvas, {
      type: 'pie',
      data: {
        labels: ['Food', 'Transport', 'Fun'],
        datasets: [
          {
            data,
            backgroundColor: [
              CATEGORY_COLORS.Food,
              CATEGORY_COLORS.Transport,
              CATEGORY_COLORS.Fun,
            ],
            borderWidth: 2,
            borderColor: '#ffffff',
          },
        ],
      },
      options: {
        responsive: true,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              padding: 16,
              font: { size: 13 },
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const value = ctx.parsed;
                const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
                const pct = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                return ` ${formatCurrency(value)} (${pct}%)`;
              },
            },
          },
        },
      },
    });
  }
}

/**
 * Re-render all UI components from the current transactions array.
 * @param {Array} txns
 */
function renderAll(txns) {
  renderBalance(txns);
  renderList(txns);
  renderChart(txns);
}

/**
 * Escape a string for safe insertion into HTML.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================
// Event Handlers
// ============================================================

/**
 * Handle the Add Expense form submission.
 * Validates inputs, creates a transaction, saves, and re-renders.
 * @param {Event} event
 */
function handleFormSubmit(event) {
  event.preventDefault();

  const nameInput = document.getElementById('item-name');
  const amountInput = document.getElementById('amount');
  const categoryInput = document.getElementById('category');

  const name = nameInput ? nameInput.value : '';
  const rawAmount = amountInput ? amountInput.value : '';
  const category = categoryInput ? categoryInput.value : '';

  clearErrors();

  const { isValid, errors } = validateForm(name, rawAmount, category);

  if (!isValid) {
    showErrors(errors);
    // Focus the first invalid field for accessibility
    if (errors.name && nameInput) nameInput.focus();
    else if (errors.amount && amountInput) amountInput.focus();
    else if (errors.category && categoryInput) categoryInput.focus();
    return;
  }

  const transaction = {
    id: generateId(),
    name: name.trim(),
    amount: parseFloat(rawAmount),
    category,
    createdAt: Date.now(),
  };

  transactions.push(transaction);
  saveTransactions(transactions);
  renderAll(transactions);

  // Reset form
  document.getElementById('expense-form').reset();
  if (nameInput) nameInput.focus();
}

/**
 * Handle a delete button click for a specific transaction ID.
 * @param {string} id
 */
function handleDeleteClick(id) {
  transactions = transactions.filter((t) => t.id !== id);
  saveTransactions(transactions);
  renderAll(transactions);
}

// ============================================================
// App Initialization
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  // Load persisted data
  transactions = loadTransactions();

  // Initial render
  renderAll(transactions);

  // Wire form submit
  const form = document.getElementById('expense-form');
  if (form) {
    form.addEventListener('submit', handleFormSubmit);
  }

  // Wire delete clicks via event delegation on the list
  const list = document.getElementById('transaction-list');
  if (list) {
    list.addEventListener('click', (event) => {
      if (event.target.matches('.delete-btn')) {
        const id = event.target.dataset.id;
        if (id) handleDeleteClick(id);
      }
    });
  }
});
