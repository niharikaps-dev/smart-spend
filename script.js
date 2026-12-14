/* =========================================================
   SmartSpend — script.js
   Vanilla JS + jQuery, Chart.js and localStorage only.
   ========================================================= */
(function () {
  'use strict';

  /* ---------------- Constants ---------------- */
  var STORAGE = {
    tx: 'smartspend.transactions',
    budget: 'smartspend.budget',
    goals: 'smartspend.goals',
    theme: 'smartspend.theme',
    seeded: 'smartspend.seeded',
    sound: 'smartspend.sound'
  };

  var EXPENSE_CATEGORIES = ['Food', 'Shopping', 'Transportation', 'Education', 'Entertainment', 'Healthcare', 'Bills', 'Travel', 'Other'];
  var INCOME_CATEGORIES = ['Salary', 'Allowance', 'Freelancing', 'Scholarship', 'Other'];

  var CATEGORY_META = {
    Food: { icon: 'i-food', color: '#f97316' },
    Shopping: { icon: 'i-shopping', color: '#ec4899' },
    Transportation: { icon: 'i-car', color: '#3b82f6' },
    Education: { icon: 'i-book', color: '#14b8a6' },
    Entertainment: { icon: 'i-film', color: '#8b5cf6' },
    Healthcare: { icon: 'i-heart', color: '#ef4444' },
    Bills: { icon: 'i-receipt', color: '#eab308' },
    Travel: { icon: 'i-send', color: '#06b6d4' },
    Other: { icon: 'i-dots', color: '#94a3b8' },
    Salary: { icon: 'i-briefcase', color: '#22c55e' },
    Allowance: { icon: 'i-gift', color: '#10b981' },
    Freelancing: { icon: 'i-laptop', color: '#0ea5e9' },
    Scholarship: { icon: 'i-award', color: '#a855f7' }
  };

  var PAGE_META = {
    dashboard: ['Dashboard', 'Dashboard · SmartSpend'],
    add: ['Add Transaction', 'Add Transaction · SmartSpend'],
    transactions: ['Transaction History', 'Transactions · SmartSpend'],
    budget: ['Budget Planner', 'Budget Planner · SmartSpend'],
    analytics: ['Analytics', 'Analytics · SmartSpend'],
    goals: ['Savings Goals', 'Savings Goals · SmartSpend'],
    about: ['About', 'About · SmartSpend']
  };

  var FONT_STACK = "'Inter', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";

  var state = {
    transactions: [],
    budget: { amount: 0 },
    goals: [],
    alerts: [],
    theme: 'light',
    sound: true,
    activePage: '',
    filters: { q: '', type: 'all', category: 'all', from: '', to: '', sort: 'newest' },
    pendingConfirm: null,
    fundingGoalId: null,
    lastFocused: null
  };

  var chartInstances = {};

  /* ---------------- Small helpers ---------------- */
  function pad2(n) { return String(n).padStart(2, '0'); }

  function round2(n) {
    var v = Number(n);
    if (!isFinite(v)) return 0;
    return Math.round((v + Number.EPSILON) * 100) / 100;
  }

  function money(n) {
    var value = Number(n);
    if (!isFinite(value)) value = 0;
    var sign = value < 0 ? '-' : '';
    return sign + '₹' + Math.abs(value).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function compactNumber(v) {
    var abs = Math.abs(Number(v) || 0);
    if (abs >= 10000000) {
      var cr = abs / 10000000;
      return (v < 0 ? '-' : '') + (cr % 1 === 0 ? cr.toFixed(0) : cr.toFixed(1)) + 'Cr';
    }
    if (abs >= 100000) {
      var l = abs / 100000;
      return (v < 0 ? '-' : '') + (l % 1 === 0 ? l.toFixed(0) : l.toFixed(1)) + 'L';
    }
    if (abs >= 1000) {
      var k = abs / 1000;
      return (v < 0 ? '-' : '') + (k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)) + 'k';
    }
    return String(Math.round(v));
  }

  function uid() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function catMeta(category) {
    return CATEGORY_META[category] || CATEGORY_META.Other;
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseISO(value) {
    var parts = String(value).split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  }

  function isValidISO(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
    var d = parseISO(value);
    if (isNaN(d.getTime())) return false;
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) === value;
  }

  function monthKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1);
  }

  function currentMonthKey() { return monthKey(new Date()); }

  function formatMonth(key) {
    var parts = String(key).split('-').map(Number);
    if (parts.length < 2 || !parts[0] || !parts[1]) return key;
    return new Date(parts[0], parts[1] - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }

  function formatDate(dateStr) {
    var d = parseISO(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function daysInMonth(key) {
    var parts = String(key).split('-').map(Number);
    return new Date(parts[0], parts[1], 0).getDate();
  }

  function totalsFor(list) {
    var income = 0;
    var expense = 0;
    list.forEach(function (t) {
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
    });
    return { income: round2(income), expense: round2(expense), balance: round2(income - expense), count: list.length };
  }

  function totalsForMonth(key) {
    return totalsFor(state.transactions.filter(function (t) { return String(t.date).slice(0, 7) === key; }));
  }

  /* ---------------- Persistence ---------------- */
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      var parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (err) {
      console.warn('SmartSpend: could not read ' + key, err);
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn('SmartSpend: could not save ' + key, err);
      toast('Could not save to browser storage. Check that storage is enabled.', 'error');
      return false;
    }
  }

  function persistTransactions() { writeJSON(STORAGE.tx, state.transactions); }
  function persistBudget() { writeJSON(STORAGE.budget, state.budget); }
  function persistGoals() { writeJSON(STORAGE.goals, state.goals); }
  function persistAll() {
    writeJSON(STORAGE.tx, state.transactions);
    writeJSON(STORAGE.budget, state.budget);
    writeJSON(STORAGE.goals, state.goals);
  }

  function normalizeTransaction(item) {
    if (!item || typeof item !== 'object') return null;
    var type = item.type === 'income' ? 'income' : 'expense';
    var amount = Number(item.amount);
    var title = String(item.title == null ? '' : item.title).trim();
    if (!title || !isFinite(amount) || amount <= 0) return null;
    var list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    var category = list.indexOf(item.category) > -1 ? item.category : 'Other';
    var date = isValidISO(item.date) ? item.date : todayISO();
    return {
      id: item.id ? String(item.id) : uid(),
      type: type,
      title: title.slice(0, 80),
      amount: round2(amount),
      category: category,
      date: date,
      description: String(item.description == null ? '' : item.description).slice(0, 240),
      createdAt: Number(item.createdAt) || parseISO(date).getTime()
    };
  }

  function normalizeGoal(item) {
    if (!item || typeof item !== 'object') return null;
    var name = String(item.name == null ? '' : item.name).trim();
    var target = Number(item.target);
    if (!name || !isFinite(target) || target <= 0) return null;
    var saved = Number(item.saved);
    if (!isFinite(saved) || saved < 0) saved = 0;
    return {
      id: item.id ? String(item.id) : uid(),
      name: name.slice(0, 60),
      target: round2(target),
      saved: round2(saved),
      createdAt: Number(item.createdAt) || Date.now()
    };
  }

  function loadState() {
    var loadedTx = readJSON(STORAGE.tx, []);
    var loadedGoals = readJSON(STORAGE.goals, []);
    var loadedBudget = readJSON(STORAGE.budget, null);

    state.transactions = Array.isArray(loadedTx) ? loadedTx.map(normalizeTransaction).filter(Boolean) : [];
    state.goals = Array.isArray(loadedGoals) ? loadedGoals.map(normalizeGoal).filter(Boolean) : [];
    var budgetAmount = loadedBudget && isFinite(Number(loadedBudget.amount)) ? Number(loadedBudget.amount) : 0;
    state.budget = { amount: Math.max(0, round2(budgetAmount)) };
    try {
      state.theme = localStorage.getItem(STORAGE.theme) === 'dark' ? 'dark' : 'light';
      state.sound = localStorage.getItem(STORAGE.sound) !== 'off';
    } catch (err) {
      state.theme = 'light';
      state.sound = true;
    }
  }

  /* ---------------- Demo data ---------------- */
  function buildDemoData() {
    var now = new Date();
    var transactions = [];
    var counter = 0;
    // The demo figures below are written in dollars. Show them as rupees.
    var DEMO_SCALE = 80;

    function clampDay(base, day) {
      var last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
      var d = Math.min(day, last);
      if (base.getFullYear() === now.getFullYear() && base.getMonth() === now.getMonth()) {
        d = Math.min(d, now.getDate());
      }
      return base.getFullYear() + '-' + pad2(base.getMonth() + 1) + '-' + pad2(d);
    }

    function add(type, title, amount, category, date, description) {
      counter += 1;
      transactions.push({
        id: 'demo-' + (counter + 100),
        type: type,
        title: title,
        amount: round2(amount * DEMO_SCALE),
        category: category,
        date: date,
        description: description || '',
        createdAt: parseISO(date).getTime() + counter * 1000
      });
    }

    var plan = [
      { d: 1, c: 'Bills', t: 'Apartment rent share', a: 460, n: 'Monthly share with roommates' },
      { d: 2, c: 'Food', t: 'Weekly groceries', a: 72.4 },
      { d: 3, c: 'Bills', t: 'Mobile plan', a: 28, n: 'Unlimited student plan' },
      { d: 5, c: 'Transportation', t: 'Metro & bus pass', a: 46 },
      { d: 6, c: 'Food', t: 'Lunch with friends', a: 23.8 },
      { d: 7, c: 'Entertainment', t: 'Movie night', a: 19.5 },
      { d: 9, c: 'Education', t: 'Online course subscription', a: 49, n: 'Data analytics course' },
      { d: 10, c: 'Food', t: 'Coffee & snacks', a: 11.6 },
      { d: 12, c: 'Shopping', t: 'Everyday essentials', a: 58.9 },
      { d: 14, c: 'Bills', t: 'Internet bill', a: 39 },
      { d: 15, c: 'Healthcare', t: 'Pharmacy', a: 26.3, n: 'Vitamins and cold medicine' },
      { d: 17, c: 'Transportation', t: 'Ride share to campus', a: 17.25 },
      { d: 18, c: 'Food', t: 'Dinner delivery', a: 31.4 },
      { d: 19, c: 'Entertainment', t: 'Music & streaming', a: 10.99 },
      { d: 21, c: 'Shopping', t: 'New sneakers', a: 94.5, n: 'End-of-season sale' },
      { d: 23, c: 'Travel', t: 'Weekend bus ticket', a: 38 },
      { d: 25, c: 'Education', t: 'Reference textbook', a: 52 },
      { d: 27, c: 'Other', t: 'Birthday gift', a: 34 },
      { d: 28, c: 'Food', t: 'Weekend takeout', a: 28.75 }
    ];

    for (var back = 5; back >= 0; back -= 1) {
      var base = new Date(now.getFullYear(), now.getMonth() - back, 1);
      var isCurrent = back === 0;
      var factor = 0.9 + ((back * 3) % 4) * 0.05;

      add('income', 'Monthly salary', 2800 + (back % 2 ? 120 : 0), 'Salary', clampDay(base, 1), 'Part-time job & stipend');
      add('income', 'Monthly allowance', 350, 'Allowance', clampDay(base, 4), 'From family');
      if (back % 2 === 0) {
        add('income', 'Freelance design project', 520 + back * 25, 'Freelancing', clampDay(base, 12), 'Two landing pages delivered');
      }
      if (back === 3) {
        add('income', 'Merit scholarship', 600, 'Scholarship', clampDay(base, 6), 'Semester award');
      }

      plan.forEach(function (item) {
        if (isCurrent && item.d > now.getDate()) return;
        var amount = item.a === 460 ? item.a : item.a * factor;
        add('expense', item.t, amount, item.c, clampDay(base, item.d), item.n || '');
      });
    }

    var goals = [
      { id: 'goal-demo-1', name: 'Emergency fund', target: 3000 * DEMO_SCALE, saved: 1150 * DEMO_SCALE, createdAt: Date.now() - 500000 },
      { id: 'goal-demo-2', name: 'New laptop', target: 1600 * DEMO_SCALE, saved: 620 * DEMO_SCALE, createdAt: Date.now() - 400000 },
      { id: 'goal-demo-3', name: 'Spring break trip', target: 900 * DEMO_SCALE, saved: 300 * DEMO_SCALE, createdAt: Date.now() - 300000 }
    ];

    return {
      transactions: transactions,
      budget: { amount: 1250 * DEMO_SCALE },
      goals: goals
    };
  }

  function seedIfNeeded() {
    try {
      if (localStorage.getItem(STORAGE.seeded) === '1') return;
    } catch (err) { /* storage unavailable */ }
    if (state.transactions.length || state.goals.length || state.budget.amount > 0) {
      try { localStorage.setItem(STORAGE.seeded, '1'); } catch (e) { /* ignore */ }
      return;
    }
    var demo = buildDemoData();
    state.transactions = demo.transactions;
    state.budget = demo.budget;
    state.goals = demo.goals;
    persistAll();
    try { localStorage.setItem(STORAGE.seeded, '1'); } catch (e) { /* ignore */ }
  }

  /* ---------------- Toasts ---------------- */
  function toast(message, type, duration) {
    var kind = type || 'success';
    var icon = kind === 'error' ? 'i-alert' : kind === 'info' ? 'i-info' : 'i-check-circle';
    var $toast = $(
      '<div class="toast ' + kind + '" role="status">' +
        '<span class="toast-ic"><svg class="icon"><use href="#' + icon + '"></use></svg></span>' +
        '<p class="toast-msg"></p>' +
      '</div>'
    );
    $toast.find('.toast-msg').text(message);
    $('#toastStack').append($toast);
    window.setTimeout(function () {
      $toast.addClass('leaving');
      window.setTimeout(function () { $toast.remove(); }, 300);
    }, typeof duration === 'number' ? duration : 3600);
  }

  /* ---------------- Alerts & savings reminders ---------------- */
  var SAVINGS_TARGET_PCT = 20;
  var RING_COOLDOWN_MS = 10 * 60 * 1000;

  var alertAudio = { ctx: null, pendingRing: false };
  var alertRuntime = { signature: '', lastRingAt: 0 };
  var bellFlashTimer = 0;

  function alertAudioContext() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!alertAudio.ctx) {
      try { alertAudio.ctx = new Ctx(); } catch (err) { return null; }
    }
    return alertAudio.ctx;
  }

  function unlockAlertAudio() {
    var ctx = alertAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try { ctx.resume(); } catch (err) { /* ignore */ }
    }
    if (alertAudio.pendingRing) {
      alertAudio.pendingRing = false;
      window.setTimeout(function () {
        if (playAlertRing()) flashAlertBell();
      }, 90);
    }
  }

  function ringTone(ctx, freq, startAt, duration, volume) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.05);
  }

  function playAlertRing() {
    if (!state.sound) return false;
    var ctx = alertAudioContext();
    if (!ctx) return false;
    if (ctx.state !== 'running') {
      alertAudio.pendingRing = true;
      try { ctx.resume(); } catch (err) { /* ignore */ }
      return false;
    }
    var start = ctx.currentTime + 0.03;
    [[880, 0, 0.34], [1174.66, 0.16, 0.34], [880, 0.32, 0.34], [1174.66, 0.48, 0.62]].forEach(function (note) {
      ringTone(ctx, note[0], start + note[1], note[2], 0.13);
      ringTone(ctx, note[0] * 2, start + note[1], note[2] * 0.8, 0.035);
    });
    return true;
  }

  function flashAlertBell() {
    $('#notifBtn').addClass('ringing');
    window.clearTimeout(bellFlashTimer);
    bellFlashTimer = window.setTimeout(function () {
      $('#notifBtn').removeClass('ringing');
    }, 2400);
  }

  function savingsRate(totals) {
    if (!totals || totals.income <= 0) return null;
    return Math.round(((totals.income - totals.expense) / totals.income) * 100);
  }

  function buildAlerts() {
    var alerts = [];
    var key = currentMonthKey();
    var label = formatMonth(key);
    var month = totalsForMonth(key);
    var all = totalsFor(state.transactions);
    var rate = savingsRate(month);
    var overspent = month.expense > 0 && month.expense > month.income;

    if (overspent) {
      alerts.push({
        id: 'overspend',
        severity: 'danger',
        icon: 'i-alert',
        title: 'Expenses are higher than income',
        text: month.income > 0
          ? 'In ' + label + ' you spent ' + money(month.expense) + ' but earned only ' + money(month.income) + ' — ' + money(month.expense - month.income) + ' more went out than came in.'
          : 'You have logged ' + money(month.expense) + ' of expenses in ' + label + ' and no income yet this month.',
        hint: 'Pause non-essential spending and add any income you received.',
        action: { label: 'Review transactions', href: '#transactions' }
      });
    }

    if (all.balance < 0) {
      alerts.push({
        id: 'balance-negative',
        severity: 'danger',
        icon: 'i-wallet',
        title: 'Your total balance is negative',
        text: 'Across all records you are ' + money(Math.abs(all.balance)) + ' short of breaking even.',
        hint: 'Clear that gap before taking on new spending.',
        action: { label: 'Open analytics', href: '#analytics' }
      });
    }

    if (!overspent && month.income > 0 && rate !== null && rate < SAVINGS_TARGET_PCT) {
      var target = round2(month.income * (SAVINGS_TARGET_PCT / 100));
      var gap = round2(target - (month.income - month.expense));
      alerts.push({
        id: 'savings-low',
        severity: 'warn',
        icon: 'i-coins',
        title: 'Savings are below your ' + SAVINGS_TARGET_PCT + '% target',
        text: 'You have kept ' + money(month.income - month.expense) + ' (' + rate + '% of income) in ' + label + '. Put aside about ' + money(gap) + ' more to reach the ' + SAVINGS_TARGET_PCT + '% savings habit.',
        hint: 'Small, regular transfers make saving feel automatic.',
        action: { label: 'Track your goals', href: '#goals' }
      });
    }

    if (!state.goals.length) {
      alerts.push({
        id: 'no-goals',
        severity: 'warn',
        icon: 'i-target',
        title: 'No savings goal yet',
        text: 'A goal turns spare money into something real — an emergency fund, a new laptop or a trip.',
        hint: 'Create one and update it whenever you save.',
        action: { label: 'Create a goal', href: '#goals' }
      });
    } else {
      var open = state.goals.filter(function (g) { return g.saved < g.target; })
        .sort(function (a, b) { return (a.saved / a.target) - (b.saved / b.target); })[0];
      if (open) {
        var pct = Math.min(99, Math.round((open.saved / open.target) * 100));
        alerts.push({
          id: 'goal-progress',
          severity: 'info',
          icon: 'i-target',
          title: 'Savings goal reminder',
          text: '"' + open.name + '" is ' + pct + '% funded (' + money(open.saved) + ' of ' + money(open.target) + '). ' + money(round2(open.target - open.saved)) + ' to go.',
          hint: 'Add to it whenever a little money is left over.',
          action: { label: 'Add funds', href: '#goals' }
        });
      }
    }

    if (!alerts.length) {
      alerts.push({
        id: 'all-clear',
        severity: 'good',
        icon: 'i-check-circle',
        title: 'You are on track',
        text: month.income > 0 && rate !== null
          ? 'You are keeping ' + rate + '% of ' + label + ' income and staying inside your income. Keep it up!'
          : 'No overspending detected. Add income and expenses and SmartSpend will keep watching for you.',
        hint: 'Savings target: ' + SAVINGS_TARGET_PCT + '% of monthly income.',
        action: null
      });
    }

    var order = { danger: 0, warn: 1, info: 2, good: 3 };
    alerts.sort(function (a, b) { return order[a.severity] - order[b.severity]; });
    return alerts;
  }

  function alertRowHtml(alert, compact) {
    return '<div class="alert-row ' + alert.severity + '">' +
      '<span class="alert-row-ic"><svg class="icon"><use href="#' + alert.icon + '"></use></svg></span>' +
      '<div class="alert-row-body">' +
        '<p class="alert-row-title">' + escapeHtml(alert.title) + '</p>' +
        '<p class="alert-row-text">' + escapeHtml(alert.text) + '</p>' +
        (!compact && alert.hint ? '<p class="alert-row-hint">' + escapeHtml(alert.hint) + '</p>' : '') +
      '</div>' +
      (!compact && alert.action
        ? '<a class="alert-row-link" href="' + escapeHtml(alert.action.href) + '">' + escapeHtml(alert.action.label) + '<svg class="icon"><use href="#i-arrow-right"></use></svg></a>'
        : '') +
    '</div>';
  }

  function activeAlerts(alerts) {
    return alerts.filter(function (a) { return a.severity !== 'good'; });
  }

  function renderAlertBanner(alerts) {
    var $banner = $('#alertBanner');
    if (!$banner.length) return;
    var active = activeAlerts(alerts);
    var shown = active.length ? active.slice(0, 2) : alerts.slice(0, 1);
    var top = shown[0];
    var html = shown.map(function (a) { return alertRowHtml(a, false); }).join('');
    if (active.length > 2) {
      html += '<div class="alert-banner-foot"><button class="link-btn" type="button" data-action="open-alerts">Show all ' + active.length + ' alerts</button></div>';
    }
    $banner.removeAttr('hidden').attr('data-severity', top.severity).html(html);
  }

  function renderAlertPanel(alerts) {
    var $list = $('#notifList');
    if (!$list.length) return;
    var active = activeAlerts(alerts);
    if (active.length) {
      $list.html(active.map(function (a) { return alertRowHtml(a, false); }).join(''));
    } else if (alerts.length) {
      $list.html(alertRowHtml(alerts[0], false));
    } else {
      $list.html('<p class="notif-empty">All clear — nothing needs your attention right now.</p>');
    }
  }

  function updateNotifBell(alerts) {
    var count = activeAlerts(alerts).length;
    var $badge = $('#notifBadge');
    if (count) {
      $badge.text(count > 9 ? '9+' : String(count)).removeAttr('hidden');
    } else {
      $badge.text('0').attr('hidden', true);
    }
    $('#notifBtn')
      .toggleClass('has-danger', alerts.some(function (a) { return a.severity === 'danger'; }))
      .attr('aria-label', count ? 'Show alerts, ' + count + ' active' : 'Show alerts, all clear');
  }

  function evaluateAlerts(options) {
    var alerts = buildAlerts();
    state.alerts = alerts;
    renderAlertBanner(alerts);
    renderAlertPanel(alerts);
    updateNotifBell(alerts);
    $('#notifChecked').text('updated ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));

    var signature = alerts.map(function (a) { return a.id + ':' + a.severity; }).join('|');
    var changed = signature !== alertRuntime.signature;
    alertRuntime.signature = signature;

    if (options && options.ring === false) return;

    var danger = alerts.filter(function (a) { return a.severity === 'danger'; })[0];
    var now = Date.now();
    var cooled = now - alertRuntime.lastRingAt > RING_COOLDOWN_MS;

    if (danger && (changed || cooled)) {
      var rang = playAlertRing();
      if (rang) flashAlertBell();
      alertRuntime.lastRingAt = now;
      toast(danger.title + ' — ' + danger.text, 'error', 8000);
      return;
    }

    if (changed && !danger) {
      var warn = alerts.filter(function (a) { return a.severity === 'warn'; })[0];
      if (warn) toast(warn.title + ' — ' + warn.text, 'info', 6500);
    }
  }

  /* ---------------- Modals ---------------- */
  function openModal(id) {
    var $modal = $('#' + id);
    if (!$modal.length) return;
    state.lastFocused = document.activeElement;
    $modal.addClass('open').attr('aria-hidden', 'false');
    $('body').addClass('modal-open');
    window.setTimeout(function () {
      var $first = $modal.find('input:visible, select:visible, textarea:visible, button:visible').not('[data-close]').first();
      if ($first.length) $first.trigger('focus');
    }, 90);
  }

  function closeModal(id) {
    var $modal = $('#' + id);
    $modal.removeClass('open').attr('aria-hidden', 'true');
    if (!$('.modal-overlay.open').length) $('body').removeClass('modal-open');
    if (state.lastFocused && typeof state.lastFocused.focus === 'function') {
      try { state.lastFocused.focus(); } catch (err) { /* ignore */ }
    }
  }

  function askConfirm(options) {
    state.pendingConfirm = options.onConfirm || null;
    $('#confirmTitle').text(options.title || 'Are you sure?');
    $('#confirmMessage').text(options.message || '');
    $('#confirmOk').text(options.confirmText || 'Confirm');
    openModal('confirmModal');
    window.setTimeout(function () { $('#confirmOk').trigger('focus'); }, 110);
  }

  /* ---------------- Navigation ---------------- */
  function currentHashPage() {
    var hash = String(window.location.hash || '#dashboard').replace(/^#\/?/, '');
    return PAGE_META[hash] ? hash : 'dashboard';
  }

  function showPage(page) {
    state.activePage = page;
    $('.page').removeClass('active');
    $('#page-' + page).addClass('active');

    var meta = PAGE_META[page] || PAGE_META.dashboard;
    $('#pageTitle').text(meta[0]);
    document.title = meta[1];

    $('.nav-link').each(function () {
      var isActive = $(this).data('page') === page;
      $(this).toggleClass('active', isActive);
      if (isActive) $(this).attr('aria-current', 'page');
      else $(this).removeAttr('aria-current');
    });

    closeSidebar();
    refresh();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleRoute() {
    showPage(currentHashPage());
  }

  function closeSidebar() {
    $('body').removeClass('sidebar-open');
    $('#sidebarOverlay').attr('aria-hidden', 'true');
    $('#menuBtn').attr('aria-expanded', 'false');
  }

  /* ---------------- Theme ---------------- */
  function applyTheme(theme, persist) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    $('#themeToggle').attr('aria-pressed', state.theme === 'dark' ? 'true' : 'false');
    var metaColor = document.querySelector('meta[name="theme-color"]');
    if (metaColor) metaColor.setAttribute('content', state.theme === 'dark' ? '#0f0b1a' : '#f5f2fc');

    if (persist !== false) {
      try { localStorage.setItem(STORAGE.theme, state.theme); } catch (err) { /* ignore */ }
    }
    refreshCharts();
  }

  /* ---------------- Chart helpers ---------------- */
  function hasChartLibrary() {
    return typeof window.Chart !== 'undefined';
  }

  function initChartDefaults() {
    if (!hasChartLibrary()) return;
    window.Chart.defaults.font.family = FONT_STACK;
    window.Chart.defaults.font.size = 12;
    window.Chart.defaults.color = '#7d7399';
    window.Chart.defaults.animation.duration = 750;
    window.Chart.defaults.animation.easing = 'easeOutQuart';
  }

  function chartTheme() {
    var dark = state.theme === 'dark';
    return {
      dark: dark,
      text: dark ? '#c7bce2' : '#6f648c',
      grid: dark ? 'rgba(255,255,255,0.07)' : 'rgba(84,56,158,0.085)',
      surface: cssVar('--surface') || (dark ? '#191328' : '#ffffff'),
      tooltipBg: dark ? '#261c3d' : '#2b1457',
      violet: dark ? '#a78bfa' : '#7c3aed'
    };
  }

  function tooltipStyle(theme) {
    return {
      backgroundColor: theme.tooltipBg,
      titleColor: '#ffffff',
      bodyColor: 'rgba(255,255,255,0.85)',
      footerColor: 'rgba(255,255,255,0.7)',
      padding: 12,
      cornerRadius: 11,
      displayColors: true,
      boxPadding: 6,
      usePointStyle: true,
      borderColor: 'rgba(255,255,255,0.12)',
      borderWidth: 1,
      titleFont: { size: 12, weight: '600', family: FONT_STACK },
      bodyFont: { size: 12, family: FONT_STACK }
    };
  }

  function baseScales(theme) {
    return {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: { color: theme.text, font: { size: 11, weight: '600', family: FONT_STACK }, maxRotation: 0 }
      },
      y: {
        beginAtZero: true,
        grid: { color: theme.grid, drawTicks: false },
        border: { display: false, dash: [4, 4] },
        ticks: {
          color: theme.text,
          font: { size: 10.5, family: FONT_STACK },
          padding: 8,
          maxTicksLimit: 6,
          callback: function (value) { return '₹' + compactNumber(value); }
        }
      }
    };
  }

  function destroyChart(key) {
    if (chartInstances[key]) {
      chartInstances[key].destroy();
      delete chartInstances[key];
    }
  }

  function drawChart(key, canvasId, config) {
    destroyChart(key);
    var canvas = document.getElementById(canvasId);
    if (!canvas || !hasChartLibrary()) return null;
    try {
      chartInstances[key] = new window.Chart(canvas.getContext('2d'), config);
      return chartInstances[key];
    } catch (err) {
      console.warn('SmartSpend: chart could not be drawn', err);
      return null;
    }
  }

  function setChartEmpty(canvasId, show, message) {
    var $canvas = $('#' + canvasId);
    if (!$canvas.length) return;
    var $wrap = $canvas.parent();
    $wrap.find('.chart-empty').remove();
    if (!show) return;
    $wrap.append(
      '<div class="chart-empty">' +
        '<svg class="icon"><use href="#i-receipt"></use></svg>' +
        '<p>' + escapeHtml(message) + '</p>' +
      '</div>'
    );
  }

  var centerLabelPlugin = {
    id: 'smartspendCenter',
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || !opts.text) return;
      var meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data || !meta.data.length) return;
      var arc = meta.data[0];
      if (typeof arc.x !== 'number' || typeof arc.y !== 'number') return;
      var ctx = chart.ctx;
      var width = chart.width || 220;
      var size = Math.max(15, Math.min(23, width * 0.083));
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = opts.color || '#251a3f';
      ctx.font = '800 ' + size.toFixed(1) + 'px ' + FONT_STACK;
      ctx.fillText(opts.text, arc.x, arc.y - size * 0.18);
      ctx.fillStyle = opts.muted || '#7d7399';
      ctx.font = '700 ' + (size * 0.4).toFixed(1) + 'px ' + FONT_STACK;
      ctx.fillText(String(opts.label || '').toUpperCase(), arc.x, arc.y + size * 0.62);
      ctx.restore();
    }
  };

  function groupExpenses(list) {
    var groups = {};
    list.forEach(function (t) {
      if (t.type !== 'expense') return;
      groups[t.category] = round2((groups[t.category] || 0) + t.amount);
    });
    return groups;
  }

  function monthlySeries(count) {
    var now = new Date();
    var out = [];
    for (var i = count - 1; i >= 0; i -= 1) {
      var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      var key = monthKey(d);
      var totals = totalsForMonth(key);
      out.push({
        key: key,
        label: d.toLocaleDateString('en-US', { month: 'short' }),
        income: totals.income,
        expense: totals.expense
      });
    }
    return out;
  }

  function drawMonthlyBars(canvasId, chartKey) {
    if (!hasChartLibrary()) return;
    var theme = chartTheme();
    var series = monthlySeries(6);
    var hasData = series.some(function (s) { return s.income > 0 || s.expense > 0; });
    setChartEmpty(canvasId, !hasData, 'Add income and expenses to compare your months.');
    if (!hasData) { destroyChart(chartKey); return; }

    drawChart(chartKey, canvasId, {
      type: 'bar',
      data: {
        labels: series.map(function (s) { return s.label; }),
        datasets: [
          {
            label: 'Income',
            data: series.map(function (s) { return s.income; }),
            backgroundColor: '#34d399',
            hoverBackgroundColor: '#10b981',
            borderRadius: 7,
            borderSkipped: false,
            maxBarThickness: 26,
            categoryPercentage: 0.62,
            barPercentage: 0.86
          },
          {
            label: 'Expenses',
            data: series.map(function (s) { return s.expense; }),
            backgroundColor: '#fb7185',
            hoverBackgroundColor: '#f43f5e',
            borderRadius: 7,
            borderSkipped: false,
            maxBarThickness: 26,
            categoryPercentage: 0.62,
            barPercentage: 0.86
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 4 } },
        interaction: { mode: 'index', intersect: false },
        scales: baseScales(theme),
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 7,
              boxHeight: 7,
              padding: 16,
              color: theme.text,
              font: { size: 11.5, weight: '600', family: FONT_STACK }
            }
          },
          tooltip: $.extend({}, tooltipStyle(theme), {
            callbacks: {
              title: function (items) { return formatMonth(series[items[0].dataIndex].key); },
              label: function (ctx) { return ' ' + ctx.dataset.label + ': ' + money(ctx.parsed.y); }
            }
          })
        }
      }
    });
  }

  function drawExpenseDoughnut(canvasId, chartKey, key) {
    if (!hasChartLibrary()) return;
    var theme = chartTheme();
    var expenses = state.transactions.filter(function (t) {
      return t.type === 'expense' && String(t.date).slice(0, 7) === key;
    });
    var groups = groupExpenses(expenses);
    var entries = Object.keys(groups).map(function (name) { return [name, groups[name]]; })
      .sort(function (a, b) { return b[1] - a[1]; });
    var total = round2(entries.reduce(function (sum, e) { return sum + e[1]; }, 0));

    if (!entries.length) {
      $('#expenseLegend').html('<li class="legend-empty">No expenses logged this month yet. Your category breakdown will appear here.</li>');
    } else {
      $('#expenseLegend').html(entries.map(function (entry) {
        var meta = catMeta(entry[0]);
        var share = total > 0 ? Math.round((entry[1] / total) * 100) : 0;
        return '<li class="legend-row">' +
          '<span class="legend-dot" style="background:' + meta.color + '"></span>' +
          '<span class="legend-name">' + escapeHtml(entry[0]) + '</span>' +
          '<span class="legend-val">' + money(entry[1]) + '</span>' +
          '<span class="legend-pct">' + share + '%</span>' +
        '</li>';
      }).join(''));
    }

    setChartEmpty(canvasId, !entries.length, 'No expenses logged this month yet.');
    if (!entries.length) { destroyChart(chartKey); return; }

    drawChart(chartKey, canvasId, {
      type: 'doughnut',
      data: {
        labels: entries.map(function (e) { return e[0]; }),
        datasets: [{
          data: entries.map(function (e) { return e[1]; }),
          backgroundColor: entries.map(function (e) { return catMeta(e[0]).color; }),
          borderColor: theme.surface,
          borderWidth: 4,
          hoverOffset: 9,
          spacing: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        layout: { padding: 4 },
        plugins: {
          legend: { display: false },
          tooltip: $.extend({}, tooltipStyle(theme), {
            callbacks: {
              label: function (ctx) {
                var share = total > 0 ? Math.round((ctx.parsed / total) * 100) : 0;
                return ' ' + ctx.label + ': ' + money(ctx.parsed) + ' (' + share + '%)';
              }
            }
          }),
          smartspendCenter: {
            text: money(total),
            label: 'spent this month',
            color: state.theme === 'dark' ? '#f3efff' : '#251a3f',
            muted: theme.text
          }
        }
      },
      plugins: [centerLabelPlugin]
    });
  }

  function renderDashboardCharts() {
    if (state.activePage !== 'dashboard') return;
    var key = currentMonthKey();
    $('#donutSub').text(formatMonth(key) + ' by category');
    drawExpenseDoughnut('expenseDoughnut', 'dashDoughnut', key);
    drawMonthlyBars('monthlyBar', 'dashBar');
  }

  function dailyExpenseSeries(key) {
    var parts = key.split('-').map(Number);
    var year = parts[0];
    var month = parts[1];
    var totalDays = daysInMonth(key);
    var isCurrent = key === currentMonthKey();
    var lastDay = isCurrent ? Math.min(new Date().getDate(), totalDays) : totalDays;
    var values = [];
    for (var day = 1; day <= lastDay; day += 1) values.push(0);

    state.transactions.forEach(function (t) {
      if (t.type !== 'expense' || String(t.date).slice(0, 7) !== key) return;
      var dayNum = Number(String(t.date).slice(8, 10));
      if (dayNum >= 1 && dayNum <= lastDay) values[dayNum - 1] = round2(values[dayNum - 1] + t.amount);
    });

    return {
      labels: values.map(function (_, index) { return String(index + 1); }),
      values: values,
      monthNames: new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'short' }),
      year: year
    };
  }

  function renderAnalyticsCharts(key) {
    if (state.activePage !== 'analytics' || !hasChartLibrary()) return;
    var theme = chartTheme();
    var monthTx = state.transactions.filter(function (t) { return String(t.date).slice(0, 7) === key; });
    var monthTotals = totalsFor(monthTx);

    /* Pie */
    var groups = groupExpenses(monthTx);
    var entries = Object.keys(groups).map(function (name) { return [name, groups[name]]; })
      .sort(function (a, b) { return b[1] - a[1]; });
    var total = entries.reduce(function (sum, e) { return sum + e[1]; }, 0);

    setChartEmpty('analyticsPie', !entries.length, 'No expenses in this month. Pick another month or add a transaction.');
    if (!entries.length) {
      destroyChart('analyticsPie');
    } else {
      drawChart('analyticsPie', 'analyticsPie', {
        type: 'pie',
        data: {
          labels: entries.map(function (e) { return e[0]; }),
          datasets: [{
            data: entries.map(function (e) { return e[1]; }),
            backgroundColor: entries.map(function (e) { return catMeta(e[0]).color; }),
            borderColor: theme.surface,
            borderWidth: 2,
            hoverOffset: 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: 2 },
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                usePointStyle: true,
                pointStyle: 'circle',
                boxWidth: 7,
                boxHeight: 7,
                padding: 12,
                color: theme.text,
                font: { size: 10.5, weight: '600', family: FONT_STACK }
              }
            },
            tooltip: $.extend({}, tooltipStyle(theme), {
              callbacks: {
                label: function (ctx) {
                  var share = total > 0 ? Math.round((ctx.parsed / total) * 100) : 0;
                  return ' ' + ctx.label + ': ' + money(ctx.parsed) + ' (' + share + '%)';
                }
              }
            })
          }
        }
      });
    }

    /* Monthly bars */
    drawMonthlyBars('analyticsBar', 'analyticsBar');

    /* Daily spending trend */
    var daily = dailyExpenseSeries(key);
    var hasSpending = daily.values.some(function (v) { return v > 0; });
    setChartEmpty('analyticsLine', !hasSpending, 'No expenses in this month to plot a trend.');
    if (!hasSpending) {
      destroyChart('analyticsLine');
    } else {
      drawChart('analyticsLine', 'analyticsLine', {
        type: 'line',
        data: {
          labels: daily.labels,
          datasets: [{
            label: 'Daily spending',
            data: daily.values,
            borderColor: theme.violet,
            borderWidth: 2.6,
            tension: 0.35,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: theme.violet,
            pointHoverBorderColor: '#ffffff',
            pointHoverBorderWidth: 2,
            fill: true,
            backgroundColor: function (context) {
              var chart = context.chart;
              var ctx = chart.ctx;
              var area = chart.chartArea;
              if (!area) return 'rgba(124,58,237,0.12)';
              var gradient = ctx.createLinearGradient(0, area.top, 0, area.bottom);
              gradient.addColorStop(0, theme.dark ? 'rgba(167,139,250,0.4)' : 'rgba(124,58,237,0.26)');
              gradient.addColorStop(1, 'rgba(124,58,237,0)');
              return gradient;
            }
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          scales: $.extend(true, {}, baseScales(theme), {
            x: {
              ticks: { maxTicksLimit: 10, color: theme.text, font: { size: 10.5, family: FONT_STACK } }
            }
          }),
          plugins: {
            legend: { display: false },
            tooltip: $.extend({}, tooltipStyle(theme), {
              callbacks: {
                title: function (items) {
                  return daily.monthNames + ' ' + items[0].label + ', ' + daily.year;
                },
                label: function (ctx) { return ' Spent: ' + money(ctx.parsed.y); }
              }
            })
          }
        }
      });
    }

    /* Keep monthly savings figure in sync for the selected month */
    $('#analyticsSavings').text(money(monthTotals.income - monthTotals.expense));
  }

  function refreshCharts() {
    if (state.activePage === 'dashboard') renderDashboardCharts();
    if (state.activePage === 'analytics') renderAnalyticsCharts($('#analyticsMonth').val() && /^\d{4}-\d{2}$/.test($('#analyticsMonth').val()) ? $('#analyticsMonth').val() : currentMonthKey());
  }

  /* ---------------- Rendering: dashboard ---------------- */
  function emptyBlock(title, text, actionHtml) {
    return '<div class="empty-inner">' +
      '<svg class="empty-art" viewBox="0 0 200 150" aria-hidden="true"><use href="#i-empty"></use></svg>' +
      '<h3>' + escapeHtml(title) + '</h3>' +
      '<p>' + escapeHtml(text) + '</p>' +
      (actionHtml || '') +
    '</div>';
  }

  function renderStats() {
    var all = totalsFor(state.transactions);
    var key = currentMonthKey();
    var current = totalsForMonth(key);
    var savings = round2(current.income - current.expense);
    var txCount = state.transactions.length;

    $('#statBalance').text(money(all.balance));
    $('#statIncome').text(money(all.income));
    $('#statExpense').text(money(all.expense));
    $('#statSavings').text(money(savings));
    $('#savingsMonthTag').text(new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));

    $('#statBalanceNote').text(
      txCount === 0 ? 'Start by adding your first transaction' :
      all.balance >= 0 ? txCount + (txCount === 1 ? ' transaction recorded' : ' transactions recorded') :
      'Expenses are ahead of income'
    );
    $('#statIncomeNote').text(current.income > 0 ? '+' + money(current.income) + ' this month' : 'No income recorded this month');
    $('#statExpenseNote').text(current.expense > 0 ? money(current.expense) + ' this month' : 'No expenses recorded this month');

    var savingsNote;
    if (current.income <= 0 && current.expense <= 0) savingsNote = 'No activity yet this month';
    else if (current.income <= 0) savingsNote = 'No income recorded this month';
    else {
      var rate = Math.round((savings / current.income) * 100);
      savingsNote = rate >= 0 ? rate + '% of this month\'s income kept' : 'Spending is higher than income this month';
    }
    $('#statSavingsNote').text(savingsNote);

    /* About page hero reflects real data */
    $('#aboutArtBalance').text(money(all.balance));
    var latestIncome = sortedTransactions(state.transactions.filter(function (t) { return t.type === 'income'; }), 'newest')[0];
    if (latestIncome) {
      $('#aboutArtIncome').text('+' + money(latestIncome.amount));
      $('#aboutArtIncomeLabel').text(latestIncome.category);
    } else {
      $('#aboutArtIncome').text('+₹0.00');
      $('#aboutArtIncomeLabel').text('No income yet');
    }
  }

  function renderRecent() {
    var list = sortedTransactions(state.transactions, 'newest').slice(0, 6);
    if (!list.length) {
      $('#recentList').html(emptyBlock(
        'No transactions yet',
        'Add your first income or expense and your dashboard will come to life.',
        '<a class="btn btn-primary btn-sm" href="#add"><svg class="icon"><use href="#i-plus"></use></svg>Add transaction</a>'
      ));
      return;
    }
    $('#recentList').html(list.map(function (t) {
      var meta = catMeta(t.category);
      return '<div class="tx-item">' +
        '<span class="cat-avatar" style="color:' + meta.color + ';background:' + meta.color + '1f">' +
          '<svg class="icon"><use href="#' + meta.icon + '"></use></svg>' +
        '</span>' +
        '<div class="tx-main">' +
          '<p class="tx-title">' + escapeHtml(t.title) + '</p>' +
          '<p class="tx-meta">' + escapeHtml(t.category) + ' · ' + formatDate(t.date) + '</p>' +
        '</div>' +
        '<span class="tx-amount ' + t.type + '">' + (t.type === 'income' ? '+' : '−') + money(t.amount) + '</span>' +
      '</div>';
    }).join(''));
  }

  function renderBudgetSnapshot() {
    var key = currentMonthKey();
    var spent = totalsForMonth(key).expense;
    var limit = state.budget.amount;
    $('#budgetSnapMonth').text(formatMonth(key));

    if (!limit) {
      $('#budgetSnapBody').html(
        '<p class="snap-empty">No monthly budget set yet. A simple limit makes spending decisions much easier.</p>' +
        '<a class="btn btn-primary btn-sm" href="#budget">Set a budget</a>'
      );
    } else {
      var pct = Math.round((spent / limit) * 100);
      var remaining = round2(limit - spent);
      var fillClass = pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : '';
      var note = pct >= 100
        ? 'You are ' + money(Math.abs(remaining)) + ' over your limit this month.'
        : remaining <= limit * 0.2
          ? 'Getting close to your limit — keep the rest of the month light.'
          : 'You are on track. ' + money(remaining) + ' left to spend.';
      $('#budgetSnapBody').html(
        '<div class="snap-figures"><span>Spent</span><strong>' + money(spent) + '</strong></div>' +
        '<div class="snap-progress"><div class="progress"><div class="progress-fill ' + fillClass + '" style="width:' + Math.min(pct, 100) + '%"></div></div></div>' +
        '<div class="snap-foot"><span>' + money(limit) + ' limit</span><span>' + pct + '% used</span></div>' +
        '<p class="snap-note ' + (pct >= 100 ? 'neg' : '') + '">' + escapeHtml(note) + '</p>'
      );
    }

    var goals = state.goals;
    if (goals.length) {
      var saved = goals.reduce(function (sum, g) { return sum + g.saved; }, 0);
      $('#snapGoalText').text(goals.length + (goals.length === 1 ? ' goal' : ' goals') + ' · ' + money(saved) + ' saved');
    } else {
      $('#snapGoalText').text('No goals yet — start one today');
    }
  }

  function renderAddSummary() {
    var current = totalsForMonth(currentMonthKey());
    var net = round2(current.income - current.expense);
    $('#addMonthIncome').text(money(current.income));
    $('#addMonthExpense').text(money(current.expense));
    $('#addMonthNet').text(money(net)).removeClass('pos neg').addClass(net >= 0 ? 'pos' : 'neg');
    $('#addMonthNote').text(
      current.count === 0 ? 'Add your first transaction to see live totals.' :
      'Based on ' + current.count + ' transaction' + (current.count === 1 ? '' : 's') + ' recorded this month.'
    );
    $('#todayPill').text(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  }

  /* ---------------- Transactions ---------------- */
  function sortedTransactions(list, sort) {
    return list.slice().sort(function (a, b) {
      if (a.date === b.date) {
        return sort === 'oldest' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
      }
      return sort === 'oldest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
    });
  }

  function getFilteredTransactions() {
    var f = state.filters;
    var q = String(f.q || '').trim().toLowerCase();
    var list = state.transactions.filter(function (t) {
      if (f.type !== 'all' && t.type !== f.type) return false;
      if (f.category !== 'all' && t.category !== f.category) return false;
      if (f.from && t.date < f.from) return false;
      if (f.to && t.date > f.to) return false;
      if (q) {
        var haystack = (t.title + ' ' + t.category + ' ' + t.description).toLowerCase();
        if (haystack.indexOf(q) === -1) return false;
      }
      return true;
    });
    return sortedTransactions(list, f.sort);
  }

  function renderTransactions() {
    var list = getFilteredTransactions();
    var totals = totalsFor(list);
    var hasAny = state.transactions.length > 0;
    var hasFilters = state.filters.q || state.filters.type !== 'all' || state.filters.category !== 'all' || state.filters.from || state.filters.to;

    $('#txResultsMeta').text(
      hasAny
        ? 'Showing ' + list.length + ' of ' + state.transactions.length + ' records'
        : 'No transactions recorded'
    );
    $('#filterSummary').html(
      '<strong class="pos">+' + money(totals.income) + '</strong> income · ' +
      '<strong class="neg">−' + money(totals.expense) + '</strong> expenses'
    );

    if (!list.length) {
      $('#txTableWrap').attr('hidden', true);
      $('#txEmptyState').removeAttr('hidden');
      if (!hasAny) {
        $('#txEmptyState').html(emptyBlock(
          'Your history is empty',
          'Every transaction you add will appear here, ready to search, filter and edit.',
          '<a class="btn btn-primary btn-sm" href="#add"><svg class="icon"><use href="#i-plus"></use></svg>Add transaction</a>'
        ));
      } else if (hasFilters) {
        $('#txEmptyState').html(emptyBlock(
          'No matching transactions',
          'Nothing matches your current search and filters. Try widening them.',
          '<button class="btn btn-ghost btn-sm" type="button" data-action="reset-filters"><svg class="icon"><use href="#i-refresh"></use></svg>Reset filters</button>'
        ));
      } else {
        $('#txEmptyState').html(emptyBlock(
          'Nothing to show',
          'Your saved transactions will appear here.'
        ));
      }
      return;
    }

    $('#txTableWrap').removeAttr('hidden');
    $('#txEmptyState').attr('hidden', true);

    $('#txTableBody').html(list.map(function (t) {
      var meta = catMeta(t.category);
      return '<tr>' +
        '<td>' +
          '<div class="cell-tx">' +
            '<span class="cat-avatar" style="color:' + meta.color + ';background:' + meta.color + '1f">' +
              '<svg class="icon"><use href="#' + meta.icon + '"></use></svg>' +
            '</span>' +
            '<div>' +
              '<p class="cell-title">' + escapeHtml(t.title) + '</p>' +
              '<p class="cell-note">' + (t.description ? escapeHtml(t.description) : '—') + '</p>' +
            '</div>' +
          '</div>' +
        '</td>' +
        '<td><span class="cat-pill" style="color:' + meta.color + ';background:' + meta.color + '1f">' + escapeHtml(t.category) + '</span></td>' +
        '<td class="cell-date">' + formatDate(t.date) + '</td>' +
        '<td><span class="type-badge ' + t.type + '">' + (t.type === 'income' ? 'Income' : 'Expense') + '</span></td>' +
        '<td class="right amount-cell ' + (t.type === 'income' ? 'pos' : 'neg') + '">' + (t.type === 'income' ? '+' : '−') + money(t.amount) + '</td>' +
        '<td class="right">' +
          '<div class="row-actions">' +
            '<button class="icon-btn sm" type="button" data-action="edit-tx" data-id="' + escapeHtml(t.id) + '" aria-label="Edit ' + escapeHtml(t.title) + '" title="Edit"><svg class="icon"><use href="#i-pencil"></use></svg></button>' +
            '<button class="icon-btn sm danger" type="button" data-action="delete-tx" data-id="' + escapeHtml(t.id) + '" aria-label="Delete ' + escapeHtml(t.title) + '" title="Delete"><svg class="icon"><use href="#i-trash"></use></svg></button>' +
          '</div>' +
        '</td>' +
      '</tr>';
    }).join(''));
  }

  function populateCategoryFilter() {
    var html = '<option value="all">All categories</option>';
    html += '<optgroup label="Expense">' + EXPENSE_CATEGORIES.map(function (c) {
      return '<option value="' + c + '">' + c + '</option>';
    }).join('') + '</optgroup>';
    html += '<optgroup label="Income">' + INCOME_CATEGORIES.map(function (c) {
      return '<option value="' + c + '">' + c + '</option>';
    }).join('') + '</optgroup>';
    $('#filterCategory').html(html);
  }

  function csvCell(value) {
    var text = String(value == null ? '' : value);
    if (/^[=+\-@]/.test(text)) text = "'" + text;
    if (/[",\r\n]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function downloadCSV(list) {
    if (!list.length) {
      toast('No transactions to export yet.', 'info');
      return;
    }
    var header = ['Date', 'Title', 'Type', 'Category', 'Amount', 'Description'];
    var rows = [header].concat(list.map(function (t) {
      return [t.date, t.title, t.type, t.category, t.amount.toFixed(2), t.description];
    }));
    var csv = rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'smartspend-transactions-' + todayISO() + '.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Exported ' + list.length + ' transaction' + (list.length === 1 ? '' : 's') + ' as CSV.', 'success');
  }

  /* ---------------- Budget ---------------- */
  function renderBudget() {
    var key = currentMonthKey();
    var totals = totalsForMonth(key);
    var spent = totals.expense;
    var limit = state.budget.amount;
    var hasLimit = limit > 0;
    var pct = hasLimit ? (spent / limit) * 100 : 0;
    var displayPct = Math.round(pct);
    var remaining = round2(limit - spent);
    var capped = Math.min(pct, 100);
    var stateClass = !hasLimit ? 'none' : pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : 'ok';

    $('#budgetMonthLabel').text(formatMonth(key) + ' · ' + totals.count + ' transactions');
    $('#budgetLimit').text(money(limit));
    $('#budgetSpent').text(money(spent));
    $('#budgetRemaining').text(hasLimit ? money(remaining) : '—').removeClass('pos neg').addClass(hasLimit && remaining < 0 ? 'neg' : 'pos');

    $('#budgetBar')
      .removeClass('warn danger')
      .addClass(stateClass === 'warn' ? 'warn' : stateClass === 'danger' ? 'danger' : '')
      .css('width', (hasLimit ? capped : 0) + '%');

    $('#budgetRing').attr('data-state', stateClass);
    if ($('#budgetRing')[0]) $('#budgetRing')[0].style.setProperty('--pct', hasLimit ? capped.toFixed(1) : '0');
    $('#budgetRingPct').text(hasLimit ? displayPct + '%' : '—');
    $('#budgetPctLabel').text(hasLimit ? displayPct + '%' : 'No limit');
    $('#budgetBarLabel').text(hasLimit ? money(spent) + ' of ' + money(limit) + ' spent' : money(spent) + ' spent this month');

    var $pill = $('#budgetStatusPill').removeClass('pill-ok pill-warn pill-danger pill-violet');
    if (!hasLimit) $pill.text('No limit set');
    else if (pct >= 100) $pill.addClass('pill-danger').text('Over budget');
    else if (pct >= 80) $pill.addClass('pill-warn').text('Getting close');
    else $pill.addClass('pill-ok').text('On track');

    if (hasLimit && spent > limit) {
      $('#budgetOverWrap').removeAttr('hidden');
      $('#budgetOverText').text('You have spent ' + money(spent) + ' — ' + money(spent - limit) + ' above your ' + money(limit) + ' limit this month.');
    } else {
      $('#budgetOverWrap').attr('hidden', true);
    }

    var dayNow = new Date().getDate();
    var daysLeft = Math.max(1, daysInMonth(key) - dayNow + 1);
    var note;
    if (!hasLimit) note = 'Set a monthly limit to unlock progress tracking and daily spending guidance.';
    else if (remaining < 0) note = 'Pause non-essential spending or adjust your limit — you are ' + money(Math.abs(remaining)) + ' over.';
    else note = 'You can spend about ' + money(remaining / daysLeft) + ' per day for the remaining ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + ' of ' + formatMonth(key) + '.';
    $('#budgetDailyNote').text(note);

    $('#removeBudgetBtn').attr('hidden', hasLimit ? null : true);

    if (!$('#budgetInput').is(':focus')) {
      $('#budgetInput').val(hasLimit ? limit : '');
    }

    renderBudgetCategories(spent, hasLimit);
  }

  function renderBudgetCategories(spent, hasLimit) {
    var key = currentMonthKey();
    var expenses = state.transactions.filter(function (t) {
      return t.type === 'expense' && String(t.date).slice(0, 7) === key;
    });
    var groups = groupExpenses(expenses);
    var entries = Object.keys(groups).map(function (name) { return [name, groups[name]]; })
      .sort(function (a, b) { return b[1] - a[1]; })
      .slice(0, 6);

    if (!entries.length) {
      $('#budgetCategories').empty();
      $('#budgetCatEmpty').removeAttr('hidden');
      return;
    }
    $('#budgetCatEmpty').attr('hidden', true);
    $('#budgetCategories').html(entries.map(function (entry) {
      var meta = catMeta(entry[0]);
      var share = spent > 0 ? Math.round((entry[1] / spent) * 100) : 0;
      var barPct = hasLimit ? Math.min(100, (entry[1] / state.budget.amount) * 100) : share;
      return '<div class="cat-bar">' +
        '<div class="cat-bar-head">' +
          '<span class="cat-bar-name"><span class="dot" style="background:' + meta.color + '"></span>' + escapeHtml(entry[0]) + '</span>' +
          '<span class="cat-bar-amount">' + money(entry[1]) + ' · ' + share + '%</span>' +
        '</div>' +
        '<div class="progress"><div class="progress-fill" style="width:' + Math.max(3, barPct) + '%;background:linear-gradient(90deg,' + meta.color + ',' + meta.color + 'aa)"></div></div>' +
      '</div>';
    }).join(''));
  }

  /* ---------------- Analytics ---------------- */
  function analyticsKey() {
    var value = $('#analyticsMonth').val();
    return value && /^\d{4}-\d{2}$/.test(value) ? value : currentMonthKey();
  }

  function renderAnalytics() {
    var key = analyticsKey();
    var monthTx = state.transactions.filter(function (t) { return String(t.date).slice(0, 7) === key; });
    var totals = totalsFor(monthTx);
    var expenses = monthTx.filter(function (t) { return t.type === 'expense'; });
    var groups = groupExpenses(expenses);
    var entries = Object.keys(groups).map(function (name) { return [name, groups[name]]; })
      .sort(function (a, b) { return b[1] - a[1]; });

    $('#analyticsSub').text(formatMonth(key) + ' · ' + totals.count + ' transaction' + (totals.count === 1 ? '' : 's'));
    $('#pieSub').text(formatMonth(key));
    $('#trendSub').text(formatMonth(key) + ' · daily expenses');

    if (entries.length) {
      var top = entries[0];
      var share = totals.expense > 0 ? Math.round((top[1] / totals.expense) * 100) : 0;
      $('#topCategoryName').text(top[0]);
      $('#topCategoryAmount').text(money(top[1]) + ' · ' + share + '% of spending');
    } else {
      $('#topCategoryName').text('No expenses');
      $('#topCategoryAmount').text('Add an expense to see insight');
    }

    var savings = round2(totals.income - totals.expense);
    $('#analyticsSavings').text(money(savings));
    $('#analyticsSavingsNote').text(
      totals.income > 0
        ? (savings >= 0 ? Math.round((savings / totals.income) * 100) + '% of income saved' : 'Spending exceeded income')
        : 'No income recorded this month'
    );

    var isCurrent = key === currentMonthKey();
    var divisor = isCurrent ? new Date().getDate() : daysInMonth(key);
    var avg = totals.expense / Math.max(1, divisor);
    $('#analyticsAvg').text(money(avg));
    $('#analyticsAvgNote').text('Across ' + Math.max(1, divisor) + ' day' + (divisor === 1 ? '' : 's') + ' in ' + formatMonth(key));

    /* chart points for the active page are redrawn by refreshCharts */
  }

  /* ---------------- Goals ---------------- */
  function renderGoals() {
    var goals = state.goals;
    var totalSaved = round2(goals.reduce(function (sum, g) { return sum + g.saved; }, 0));
    var totalTarget = round2(goals.reduce(function (sum, g) { return sum + g.target; }, 0));
    var cappedSaved = goals.reduce(function (sum, g) { return sum + Math.min(g.saved, g.target); }, 0);
    var overallPct = totalTarget > 0 ? Math.min(100, Math.round((cappedSaved / totalTarget) * 100)) : 0;
    var completed = goals.filter(function (g) { return g.saved >= g.target; }).length;

    $('#goalTotalSaved').text(money(totalSaved));
    $('#goalTotalTarget').text(money(totalTarget));
    $('#goalOverallPct').text(overallPct + '%');
    $('#goalOverallLabel').text(goals.length ? completed + ' of ' + goals.length + ' goal' + (goals.length === 1 ? '' : 's') + ' reached' : 'No goals yet');
    $('#goalOverallBar').css('width', overallPct + '%');
    $('#snapGoalText').text(goals.length ? goals.length + ' goal' + (goals.length === 1 ? '' : 's') + ' · ' + money(totalSaved) + ' saved' : 'No goals yet — start one today');

    if (!goals.length) {
      $('#goalsGrid').empty();
      $('#goalsEmpty').removeAttr('hidden').html(emptyBlock(
        'Dream it, save for it',
        'Create a goal for a trip, a laptop or a rainy-day fund. Add funds whenever you can.',
        '<button class="btn btn-primary btn-sm" type="button" data-action="new-goal"><svg class="icon"><use href="#i-plus"></use></svg>Create your first goal</button>'
      ));
      return;
    }

    $('#goalsEmpty').attr('hidden', true);
    $('#goalsGrid').html(goals.slice().sort(function (a, b) { return b.createdAt - a.createdAt; }).map(function (g) {
      var pct = Math.min(100, Math.round((g.saved / g.target) * 100));
      var done = g.saved >= g.target;
      var remaining = Math.max(0, round2(g.target - g.saved));
      return '<article class="card goal-card' + (done ? ' is-complete' : '') + '">' +
        '<div class="goal-head">' +
          '<span class="goal-icon"><svg class="icon"><use href="#i-target"></use></svg></span>' +
          '<div class="row-actions">' +
            '<button class="icon-btn sm" type="button" data-action="fund-goal" data-id="' + escapeHtml(g.id) + '" aria-label="Add funds to ' + escapeHtml(g.name) + '" title="Add funds"><svg class="icon"><use href="#i-plus"></use></svg></button>' +
            '<button class="icon-btn sm" type="button" data-action="edit-goal" data-id="' + escapeHtml(g.id) + '" aria-label="Edit ' + escapeHtml(g.name) + '" title="Edit"><svg class="icon"><use href="#i-pencil"></use></svg></button>' +
            '<button class="icon-btn sm danger" type="button" data-action="delete-goal" data-id="' + escapeHtml(g.id) + '" aria-label="Delete ' + escapeHtml(g.name) + '" title="Delete"><svg class="icon"><use href="#i-trash"></use></svg></button>' +
          '</div>' +
        '</div>' +
        '<h3 class="goal-name">' + escapeHtml(g.name) + '</h3>' +
        '<p class="goal-amounts"><strong>' + money(g.saved) + '</strong><span>of ' + money(g.target) + '</span></p>' +
        '<div class="progress"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="goal-foot"><span>' + (done ? 'Target reached — amazing work!' : money(remaining) + ' to go') + '</span><span class="goal-pct">' + pct + '%</span></div>' +
        '<div class="goal-actions">' +
          '<button class="btn btn-soft btn-sm" type="button" data-action="fund-goal" data-id="' + escapeHtml(g.id) + '"><svg class="icon"><use href="#i-plus"></use></svg>' + (done ? 'Add more' : 'Add funds') + '</button>' +
          (done ? '<span class="goal-complete-badge"><svg class="icon"><use href="#i-check-circle"></use></svg>Goal reached</span>' : '') +
        '</div>' +
      '</article>';
    }).join(''));
  }

  /* ---------------- Master refresh ---------------- */
  function refresh() {
    renderStats();
    renderRecent();
    renderBudgetSnapshot();
    renderTransactions();
    renderBudget();
    renderAnalytics();
    renderGoals();
    renderAddSummary();
    refreshCharts();
    evaluateAlerts({ ring: true });
  }

  /* ---------------- Category pickers ---------------- */
  function renderCategoryPicker(type) {
    var categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    $('#txCategoryPicker').html(categories.map(function (category) {
      var meta = catMeta(category);
      return '<label class="cat-chip">' +
        '<input type="radio" name="txnCategory" value="' + category + '" />' +
        '<span class="cat-chip-inner">' +
          '<span class="cat-chip-icon" style="color:' + meta.color + ';background:' + meta.color + '1f">' +
            '<svg class="icon"><use href="#' + meta.icon + '"></use></svg>' +
          '</span>' + category +
        '</span>' +
      '</label>';
    }).join(''));
  }

  function populateEditCategories(type, selected) {
    var categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    var html = categories.map(function (category) {
      return '<option value="' + category + '"' + (category === selected ? ' selected' : '') + '>' + category + '</option>';
    }).join('');
    $('#editCategory').html(html);
  }

  /* ---------------- Validation helpers ---------------- */
  function markInvalid($input, errorSelector, message) {
    var $field = $input.closest('.field');
    $field.addClass('invalid');
    $(errorSelector).text(message);
    $input.attr('aria-invalid', 'true');
  }

  function clearInvalid($input) {
    $input.closest('.field').removeClass('invalid');
    $input.removeAttr('aria-invalid');
  }

  function clearFormErrors($form) {
    $form.find('.field').removeClass('invalid');
    $form.find('[aria-invalid]').removeAttr('aria-invalid');
    $form.find('.error-text').text('');
  }

  function validateTransactionForm(prefix) {
    var isEdit = prefix === 'edit';
    var idPrefix = isEdit ? 'edit' : 'tx';
    var errorPrefix = isEdit ? 'errEdit' : 'err';
    var $title = $('#' + idPrefix + 'Title');
    var $amount = $('#' + idPrefix + 'Amount');
    var $date = $('#' + idPrefix + 'Date');
    var category;
    var $category;

    if (isEdit) {
      category = $('#editCategory').val();
      $category = $('#editCategory');
    } else {
      category = $('input[name="txnCategory"]:checked').val() || '';
      $category = $('#txCategoryPicker');
    }

    var title = String($title.val() || '').trim();
    var amountRaw = $amount.val();
    var amount = Number(amountRaw);
    var roundedAmount = round2(amount);
    var date = String($date.val() || '');
    var firstInvalid = null;
    var valid = true;

    if (!title) {
      markInvalid($title, '#' + errorPrefix + 'Title', 'Please enter a transaction title.');
      valid = false;
      firstInvalid = firstInvalid || $title;
    } else if (title.length > 80) {
      markInvalid($title, '#' + errorPrefix + 'Title', 'Keep the title under 80 characters.');
      valid = false;
      firstInvalid = firstInvalid || $title;
    } else {
      clearInvalid($title);
      $('#' + errorPrefix + 'Title').text('');
    }

    if (amountRaw === '' || amountRaw === null || !isFinite(amount) || amount <= 0) {
      markInvalid($amount, '#' + errorPrefix + 'Amount', 'Enter an amount greater than 0.');
      valid = false;
      firstInvalid = firstInvalid || $amount;
    } else if (roundedAmount <= 0) {
      markInvalid($amount, '#' + errorPrefix + 'Amount', 'Amount must be at least ₹0.01.');
      valid = false;
      firstInvalid = firstInvalid || $amount;
    } else if (amount > 1000000000) {
      markInvalid($amount, '#' + errorPrefix + 'Amount', 'That amount is too large.');
      valid = false;
      firstInvalid = firstInvalid || $amount;
    } else {
      clearInvalid($amount);
      $('#' + errorPrefix + 'Amount').text('');
    }

    if (!category) {
      markInvalid($category, '#' + errorPrefix + 'Category', 'Choose a category for this transaction.');
      valid = false;
      firstInvalid = firstInvalid || $category.find('input').first();
    } else {
      clearInvalid($category);
      $('#' + errorPrefix + 'Category').text('');
    }

    if (!date || !isValidISO(date)) {
      markInvalid($date, '#' + errorPrefix + 'Date', 'Please choose a valid date.');
      valid = false;
      firstInvalid = firstInvalid || $date;
    } else {
      clearInvalid($date);
      $('#' + errorPrefix + 'Date').text('');
    }

    if (!valid && firstInvalid && firstInvalid.length) {
      var $focus = firstInvalid.is('input, select, textarea, button') ? firstInvalid : firstInvalid.find('input').first();
      if ($focus && $focus.length) $focus.trigger('focus');
    }

    return valid ? {
      title: title,
      amount: roundedAmount,
      category: category,
      date: date
    } : null;
  }

  /* ---------------- Goal modal openers ---------------- */
  function openGoalModal(goal) {
    var form = document.getElementById('goalForm');
    if (form) form.reset();
    clearFormErrors($('#goalForm'));
    $('#goalId').val(goal ? goal.id : '');
    $('#goalModalTitle').text(goal ? 'Edit savings goal' : 'New savings goal');
    $('#goalModalSubmit').html('<svg class="icon"><use href="#i-check"></use></svg>' + (goal ? 'Save changes' : 'Create goal'));
    if (goal) {
      $('#goalName').val(goal.name);
      $('#goalTarget').val(goal.target);
      $('#goalSaved').val(goal.saved);
    }
    openModal('goalModal');
  }

  function openFundModal(goalId) {
    var goal = state.goals.filter(function (g) { return g.id === goalId; })[0];
    if (!goal) return;
    state.fundingGoalId = goalId;
    var form = document.getElementById('fundForm');
    if (form) form.reset();
    clearFormErrors($('#fundForm'));
    $('#fundGoalName').text(goal.name + ' · ' + money(goal.target) + ' target');
    $('#fundCurrent').text('Currently saved: ' + money(goal.saved) + ' of ' + money(goal.target) + ' (' + Math.min(100, Math.round((goal.saved / goal.target) * 100)) + '%).');
    openModal('fundModal');
  }

  /* ---------------- Event bindings ---------------- */
  function bindEvents() {
    $(window).on('hashchange', handleRoute);

    $('#themeToggle').on('click', function () {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
    });

    /* Alerts & ring notifications */
    function closeNotifPanel() {
      $('#notifPanel').attr('hidden', true);
      $('#notifBtn').attr('aria-expanded', 'false');
    }

    function openNotifPanel() {
      evaluateAlerts({ ring: false });
      $('#notifPanel').removeAttr('hidden');
      $('#notifBtn').attr('aria-expanded', 'true');
    }

    $('#notifBtn').on('click', function (event) {
      event.stopPropagation();
      if ($('#notifPanel').is('[hidden]')) openNotifPanel();
      else closeNotifPanel();
    });
    $('#notifClose').on('click', closeNotifPanel);

    $('#notifRefresh').on('click', function () {
      var $btn = $(this).addClass('spinning');
      window.setTimeout(function () { $btn.removeClass('spinning'); }, 650);
      evaluateAlerts({ ring: false });
      toast('Alerts refreshed.', 'success', 1800);
    });

    $(window).on('focus', function () {
      evaluateAlerts({ ring: true });
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) evaluateAlerts({ ring: true });
    });
    $(window).on('storage', function (event) {
      var key = event.originalEvent ? event.originalEvent.key : '';
      if (!key || key.indexOf('smartspend.') !== 0) return;
      loadState();
      refresh();
    });
    $(document).on('click', function (event) {
      if (!$(event.target).closest('.notif-wrap').length) closeNotifPanel();
    });
    $(document).on('click', '[data-action="open-alerts"]', function (event) {
      event.preventDefault();
      openNotifPanel();
    });
    $(document).on('keydown', function (event) {
      if (event.key === 'Escape') closeNotifPanel();
    });

    $('#soundToggle').on('change', function () {
      state.sound = this.checked;
      try { localStorage.setItem(STORAGE.sound, state.sound ? 'on' : 'off'); } catch (err) { /* ignore */ }
      if (state.sound) {
        unlockAlertAudio();
        if (playAlertRing()) toast('Alert sound on. The bell will ring when expenses pass income.', 'success');
        else toast('Alert sound on. If it stayed silent, allow sound for this site and try “Test ring”.', 'info', 6000);
      } else {
        toast('Alert sound muted. Alerts still appear in the bell and on the dashboard.', 'info');
      }
    });

    $('#testRing').on('click', function () {
      unlockAlertAudio();
      if (!state.sound) {
        toast('Alert sound is off. Switch it on to hear the ring.', 'info');
        return;
      }
      if (playAlertRing()) toast('That is the overspending ring — you will hear it when expenses pass income.', 'success');
      else toast('Your browser blocked the sound. Click anywhere on the page, then try again.', 'info');
    });

    $(document).on('pointerdown.smartspend keydown.smartspend', unlockAlertAudio);

    $('#menuBtn').on('click', function () {
      var open = !$('body').hasClass('sidebar-open');
      $('body').toggleClass('sidebar-open', open);
      $('#sidebarOverlay').attr('aria-hidden', open ? 'false' : 'true');
      $(this).attr('aria-expanded', open ? 'true' : 'false');
    });

    $('#sidebarOverlay').on('click', closeSidebar);
    $('.nav-link').on('click', closeSidebar);

    $(document).on('keydown', function (event) {
      if (event.key === 'Escape') {
        var $open = $('.modal-overlay.open').last();
        if ($open.length) {
          closeModal($open.attr('id'));
        } else if ($('body').hasClass('sidebar-open')) {
          closeSidebar();
        }
      }
    });

    $('.modal-overlay').on('mousedown', function (event) {
      if (event.target === this) closeModal(this.id);
    });
    $(document).on('click', '[data-close]', function () {
      closeModal($(this).attr('data-close'));
    });

    /* Add transaction */
    $('input[name="txnType"]').on('change', function () {
      var type = this.value;
      renderCategoryPicker(type);
      $('#txnSubmitLabel').text(type === 'income' ? 'Add income' : 'Add expense');
      clearInvalid($('#txCategoryPicker'));
      $('#errCategory').text('');
    });

    $('#txTitle, #txAmount, #txDate').on('input change', function () {
      clearInvalid($(this));
    });
    $('#txCategoryPicker').on('change', 'input[name="txnCategory"]', function () {
      clearInvalid($('#txCategoryPicker'));
      $('#errCategory').text('');
    });

    $('#txnForm').on('submit', function (event) {
      event.preventDefault();
      var data = validateTransactionForm('tx');
      if (!data) return;

      var type = $('input[name="txnType"]:checked').val() === 'income' ? 'income' : 'expense';
      var description = String($('#txDesc').val() || '').trim().slice(0, 240);

      state.transactions.push({
        id: uid(),
        type: type,
        title: data.title,
        amount: data.amount,
        category: data.category,
        date: data.date,
        description: description,
        createdAt: Date.now()
      });
      persistTransactions();
      refresh();

      var form = this;
      form.reset();
      clearFormErrors($(form));
      renderCategoryPicker('expense');
      $('#txnSubmitLabel').text('Add expense');
      $('#txDate').val(todayISO());

      toast((type === 'income' ? 'Income' : 'Expense') + ' added: ' + money(data.amount) + ' · ' + data.title, 'success');
    });

    $('#txResetBtn').on('click', function () {
      var form = document.getElementById('txnForm');
      form.reset();
      clearFormErrors($('#txnForm'));
      renderCategoryPicker('expense');
      $('#txnSubmitLabel').text('Add expense');
      $('#txDate').val(todayISO());
      toast('Form cleared.', 'info');
    });

    /* Edit transaction */
    $(document).on('click', '[data-action="edit-tx"]', function () {
      var id = String($(this).attr('data-id'));
      var tx = state.transactions.filter(function (t) { return t.id === id; })[0];
      if (!tx) return;
      clearFormErrors($('#editForm'));
      $('#editId').val(tx.id);
      $('#editType').val(tx.type);
      populateEditCategories(tx.type, tx.category);
      $('#editTitle').val(tx.title);
      $('#editAmount').val(tx.amount);
      $('#editDate').val(tx.date);
      $('#editDesc').val(tx.description);
      openModal('editModal');
    });

    $('#editType').on('change', function () {
      populateEditCategories(this.value);
    });

    $('#editTitle, #editAmount, #editDate, #editCategory').on('input change', function () {
      clearInvalid($(this));
    });

    $('#editForm').on('submit', function (event) {
      event.preventDefault();
      var data = validateTransactionForm('edit');
      if (!data) return;
      var id = String($('#editId').val());
      var type = $('#editType').val() === 'income' ? 'income' : 'expense';
      var description = String($('#editDesc').val() || '').trim().slice(0, 240);
      var found = false;

      state.transactions = state.transactions.map(function (t) {
        if (t.id !== id) return t;
        found = true;
        return $.extend({}, t, {
          type: type,
          title: data.title,
          amount: data.amount,
          category: data.category,
          date: data.date,
          description: description
        });
      });

      if (!found) {
        toast('That transaction could not be found.', 'error');
        return;
      }
      persistTransactions();
      refresh();
      closeModal('editModal');
      toast('Transaction updated successfully.', 'success');
    });

    /* Delete transaction */
    $(document).on('click', '[data-action="delete-tx"]', function () {
      var id = String($(this).attr('data-id'));
      var tx = state.transactions.filter(function (t) { return t.id === id; })[0];
      if (!tx) return;
      askConfirm({
        title: 'Delete this transaction?',
        message: '"' + tx.title + '" (' + money(tx.amount) + ' · ' + formatDate(tx.date) + ') will be permanently removed. This cannot be undone.',
        confirmText: 'Delete transaction',
        onConfirm: function () {
          state.transactions = state.transactions.filter(function (t) { return t.id !== id; });
          persistTransactions();
          refresh();
          toast('Transaction deleted.', 'success');
        }
      });
    });

    /* Filters */
    $('#searchInput').on('input', function () {
      state.filters.q = this.value;
      renderTransactions();
    });
    $('#filterType').on('change', function () {
      state.filters.type = this.value;
      renderTransactions();
    });
    $('#filterCategory').on('change', function () {
      state.filters.category = this.value;
      renderTransactions();
    });
    $('#filterFrom').on('change', function () {
      state.filters.from = this.value;
      renderTransactions();
    });
    $('#filterTo').on('change', function () {
      state.filters.to = this.value;
      renderTransactions();
    });
    $('#sortOrder').on('change', function () {
      state.filters.sort = this.value === 'oldest' ? 'oldest' : 'newest';
      renderTransactions();
    });

    function resetFilters() {
      state.filters = { q: '', type: 'all', category: 'all', from: '', to: '', sort: 'newest' };
      $('#searchInput').val('');
      $('#filterType').val('all');
      $('#filterCategory').val('all');
      $('#filterFrom').val('');
      $('#filterTo').val('');
      $('#sortOrder').val('newest');
      renderTransactions();
    }
    $('#resetFilters').on('click', resetFilters);
    $(document).on('click', '[data-action="reset-filters"]', resetFilters);

    $('#exportBtn').on('click', function () { downloadCSV(getFilteredTransactions()); });
    $('#aboutExportBtn').on('click', function () { downloadCSV(state.transactions); });

    $('#clearHistoryBtn').on('click', function () {
      if (!state.transactions.length) {
        toast('There are no transactions to clear.', 'info');
        return;
      }
      askConfirm({
        title: 'Clear transaction history?',
        message: 'All ' + state.transactions.length + ' income and expense records will be permanently deleted from this browser. Your budget and savings goals stay untouched.',
        confirmText: 'Clear all transactions',
        onConfirm: function () {
          state.transactions = [];
          persistTransactions();
          try { localStorage.setItem(STORAGE.seeded, '1'); } catch (err) { /* ignore */ }
          resetFilters();
          refresh();
          toast('Transaction history cleared.', 'success');
        }
      });
    });

    /* Budget */
    $('#budgetForm').on('submit', function (event) {
      event.preventDefault();
      var $input = $('#budgetInput');
      var raw = $input.val();
      var value = round2(Number(raw));
      if (raw === '' || !isFinite(value) || value <= 0) {
        markInvalid($input, '#budgetError', 'Enter a monthly limit greater than 0.');
        $input.trigger('focus');
        return;
      }
      if (value > 1000000000) {
        markInvalid($input, '#budgetError', 'That budget is too large.');
        $input.trigger('focus');
        return;
      }
      clearInvalid($input);
      state.budget = { amount: round2(value) };
      persistBudget();
      refresh();
      toast('Monthly budget set to ' + money(value) + '.', 'success');
    });

    $('#budgetInput').on('input', function () { clearInvalid($(this)); });

    $('#removeBudgetBtn').on('click', function () {
      askConfirm({
        title: 'Remove budget limit?',
        message: 'Your transactions will stay safe. You can set a new monthly limit at any time.',
        confirmText: 'Remove limit',
        onConfirm: function () {
          state.budget = { amount: 0 };
          persistBudget();
          refresh();
          toast('Budget limit removed.', 'success');
        }
      });
    });

    /* Analytics month */
    $('#analyticsMonth').on('change', function () {
      if (!this.value) this.value = currentMonthKey();
      renderAnalytics();
      renderAnalyticsCharts(analyticsKey());
    });

    /* Goals */
    $('#addGoalBtn').on('click', function () { openGoalModal(null); });
    $(document).on('click', '[data-action="new-goal"]', function () { openGoalModal(null); });

    $(document).on('click', '[data-action="edit-goal"]', function () {
      var id = String($(this).attr('data-id'));
      var goal = state.goals.filter(function (g) { return g.id === id; })[0];
      if (goal) openGoalModal(goal);
    });

    $(document).on('click', '[data-action="fund-goal"]', function () {
      openFundModal(String($(this).attr('data-id')));
    });

    $(document).on('click', '[data-action="delete-goal"]', function () {
      var id = String($(this).attr('data-id'));
      var goal = state.goals.filter(function (g) { return g.id === id; })[0];
      if (!goal) return;
      askConfirm({
        title: 'Delete savings goal?',
        message: '"' + goal.name + '" and its saved amount of ' + money(goal.saved) + ' will be removed from this browser.',
        confirmText: 'Delete goal',
        onConfirm: function () {
          state.goals = state.goals.filter(function (g) { return g.id !== id; });
          persistGoals();
          refresh();
          toast('Savings goal deleted.', 'success');
        }
      });
    });

    $('#goalName, #goalTarget, #goalSaved').on('input', function () { clearInvalid($(this)); });

    $('#goalForm').on('submit', function (event) {
      event.preventDefault();
      var id = String($('#goalId').val() || '');
      var $name = $('#goalName');
      var $target = $('#goalTarget');
      var $saved = $('#goalSaved');
      var name = String($name.val() || '').trim();
      var target = Number($target.val());
      var roundedTarget = round2(target);
      var savedRaw = $saved.val();
      var saved = savedRaw === '' ? 0 : Number(savedRaw);
      var roundedSaved = round2(saved);
      var valid = true;

      if (!name) {
        markInvalid($name, '#errGoalName', 'Give your goal a name.');
        valid = false;
      } else { clearInvalid($name); $('#errGoalName').text(''); }

      if (!isFinite(target) || roundedTarget <= 0) {
        markInvalid($target, '#errGoalTarget', 'Enter a target greater than 0.');
        valid = false;
      } else { clearInvalid($target); $('#errGoalTarget').text(''); }

      if (!isFinite(saved) || saved < 0) {
        markInvalid($saved, '#errGoalSaved', 'Saved amount cannot be negative.');
        valid = false;
      } else { clearInvalid($saved); $('#errGoalSaved').text(''); }

      if (!valid) return;

      if (id) {
        state.goals = state.goals.map(function (g) {
          if (g.id !== id) return g;
          return $.extend({}, g, { name: name, target: roundedTarget, saved: roundedSaved });
        });
        toast('Savings goal updated.', 'success');
      } else {
        state.goals.push({
          id: uid(),
          name: name,
          target: roundedTarget,
          saved: roundedSaved,
          createdAt: Date.now()
        });
        toast('Savings goal created.', 'success');
      }
      persistGoals();
      refresh();
      closeModal('goalModal');
    });

    $('#fundAmount').on('input', function () { clearInvalid($(this)); });
    $('.quick-add').on('click', function () {
      var current = Number($('#fundAmount').val()) || 0;
      var add = Number($(this).attr('data-amount')) || 0;
      $('#fundAmount').val(round2(current + add));
      clearInvalid($('#fundAmount'));
      $('#fundAmount').trigger('focus');
    });

    $('#fundForm').on('submit', function (event) {
      event.preventDefault();
      var $amount = $('#fundAmount');
      var amount = round2(Number($amount.val()));
      var goal = state.goals.filter(function (g) { return g.id === state.fundingGoalId; })[0];
      if (!goal) {
        closeModal('fundModal');
        return;
      }
      if (!isFinite(amount) || amount <= 0) {
        markInvalid($amount, '#errFundAmount', 'Enter an amount greater than 0.');
        return;
      }
      clearInvalid($amount);
      var wasComplete = goal.saved >= goal.target;
      state.goals = state.goals.map(function (g) {
        if (g.id !== goal.id) return g;
        return $.extend({}, g, { saved: round2(g.saved + amount) });
      });
      persistGoals();
      refresh();
      closeModal('fundModal');
      var updated = state.goals.filter(function (g) { return g.id === goal.id; })[0];
      if (updated && updated.saved >= updated.target && !wasComplete) {
        toast('Goal reached! ' + updated.name + ' is fully funded.', 'success');
      } else {
        toast('Added ' + money(amount) + ' to ' + goal.name + '.', 'success');
      }
    });

    /* Confirm modal */
    $('#confirmOk').on('click', function () {
      var action = state.pendingConfirm;
      state.pendingConfirm = null;
      closeModal('confirmModal');
      if (typeof action === 'function') action();
    });

    /* About / data controls */
    $('#demoDataBtn').on('click', function () {
      askConfirm({
        title: 'Load fresh sample data?',
        message: 'This replaces your current transactions, budget and savings goals with a fresh demo set. Export a CSV first if you want a backup.',
        confirmText: 'Load sample data',
        onConfirm: function () {
          var demo = buildDemoData();
          state.transactions = demo.transactions;
          state.budget = demo.budget;
          state.goals = demo.goals;
          persistAll();
          try { localStorage.setItem(STORAGE.seeded, '1'); } catch (err) { /* ignore */ }
          window.location.hash = 'dashboard';
          refresh();
          toast('Sample data loaded — explore freely.', 'success');
        }
      });
    });

    $('#eraseAllBtn').on('click', function () {
      askConfirm({
        title: 'Erase all SmartSpend data?',
        message: 'Every transaction, budget and savings goal stored in this browser will be deleted. This cannot be undone.',
        confirmText: 'Erase everything',
        onConfirm: function () {
          state.transactions = [];
          state.budget = { amount: 0 };
          state.goals = [];
          try {
            localStorage.removeItem(STORAGE.tx);
            localStorage.removeItem(STORAGE.budget);
            localStorage.removeItem(STORAGE.goals);
            localStorage.setItem(STORAGE.seeded, '1');
          } catch (err) { /* ignore */ }
          refresh();
          toast('All SmartSpend data erased from this browser.', 'success');
        }
      });
    });
  }

  /* ---------------- Init ---------------- */
  function init() {
    initChartDefaults();
    loadState();
    seedIfNeeded();

    $('#currentDate').text(new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    }));
    $('#txDate').val(todayISO());
    $('#analyticsMonth').val(currentMonthKey());
    $('#todayPill').text(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));

    $('#soundToggle').prop('checked', state.sound);
    populateCategoryFilter();
    populateEditCategories('expense');
    renderCategoryPicker('expense');

    bindEvents();
    window.setInterval(function () { evaluateAlerts({ ring: true }); }, 60000);
    applyTheme(state.theme, false);
    handleRoute();
  }

  $(init);
})();
