/* 考研政治刷题 —— 单页 PWA，数据全本地 */
(function () {
  'use strict';

  var BANK = window.BANK || [];
  var MAP = {};
  BANK.forEach(function (q) { MAP[q.id] = q; });
  var SUBS = ['马原', '毛中特', '新思想', '史纲', '思修', '时政'].filter(function (x) {
    return BANK.some(function (q) { return q.s === x; });
  });

  var GAPS = [1, 2, 4, 7, 15, 30];      // 错题复习间隔（天）
  var KEY = 'zzst_v1';

  /* ---------- 存储 ---------- */
  function defaults() {
    return {
      settings: { daily: 20, order: 1, review: 1, theme: 'dark', subj: [] },
      wrong: {}, hist: {}, total: 0, right: 0, seen: {},
      today: { d: '', ids: [], i: 0, pk: {} }
    };
  }
  var state = load();
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var s = JSON.parse(raw), d = defaults();
      for (var k in d) if (!(k in s)) s[k] = d[k];
      for (var k2 in d.settings) if (!(k2 in s.settings)) s.settings[k2] = d.settings[k2];
      if (!s.today) s.today = d.today;
      if (!('i' in s.today)) s.today.i = 0;
      if (!s.today.pk) s.today.pk = {};
      return s;
    } catch (e) { return defaults(); }
  }
  var saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }, 120);
  }

  /* ---------- 工具 ---------- */
  function $(s) { return document.querySelector(s); }
  function fmt(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function todayStr() { return fmt(new Date()); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('on'); }, 1600);
  }
  function buzz(ms) { if (navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} }

  /* ---------- 今日统计 ---------- */
  function histToday() { return state.hist[todayStr()] || { n: 0, r: 0 }; }
  function markAnswer(ok) {
    var k = todayStr();
    if (!state.hist[k]) state.hist[k] = { n: 0, r: 0 };
    state.hist[k].n++;
    state.total++;
    if (ok) { state.hist[k].r++; state.right++; }
  }
  function calcStreak() {
    var d = new Date(), n = 0;
    if (!(state.hist[fmt(d)] && state.hist[fmt(d)].n > 0)) d.setDate(d.getDate() - 1);
    for (;;) {
      var k = fmt(d);
      if (state.hist[k] && state.hist[k].n > 0) { n++; d.setDate(d.getDate() - 1); }
      else break;
    }
    return n;
  }
  function dueWrongIds() {
    var now = Date.now();
    return Object.keys(state.wrong).filter(function (id) {
      return MAP[id] && state.wrong[id].t <= now;
    });
  }

  /* ---------- 队列 ---------- */
  var queue = [], qi = 0, mode = 'daily';
  var picked = [], judged = false;

  function buildQueue() {
    var want = state.settings.daily;
    var sel = state.settings.subj || [];
    var pool = sel.length ? BANK.filter(function (q) { return sel.indexOf(q.s) >= 0; }) : BANK;
    var ids = [];
    var used = {};

    if (state.settings.review) {
      var due = dueWrongIds().filter(function (id) { return sel.length ? sel.indexOf(MAP[id].s) >= 0 : true; })
        .sort(function (a, b) { return state.wrong[a].t - state.wrong[b].t; });
      var cap = Math.ceil(want * 0.6);
      for (var i = 0; i < due.length && ids.length < cap; i++) {
        if (!used[due[i]]) { used[due[i]] = 1; ids.push(due[i]); }
      }
    }

    var fresh = pool.filter(function (q) { return !state.seen[q.id] && !used[q.id]; });
    if (state.settings.order) shuffle(fresh);
    for (var j = 0; j < fresh.length && ids.length < want; j++) {
      used[fresh[j].id] = 1; ids.push(fresh[j].id);
    }

    if (ids.length < want) {                       // 题库刷完了，随机补
      var rest = shuffle(pool.filter(function (q) { return !used[q.id]; }).slice());
      for (var k = 0; k < rest.length && ids.length < want; k++) ids.push(rest[k].id);
    }
    return ids;
  }

  function ensureQueue() {
    var t = todayStr();
    if (state.today.d !== t) { state.today = { d: t, ids: [], i: 0, pk: {} }; save(); }
    if (mode === 'daily') {
      if (!state.today.ids.length) { state.today.ids = buildQueue(); save(); }
      queue = state.today.ids.filter(function (id) { return MAP[id]; });
      if (qi >= queue.length) { /* 刷完，保持 */ }
    }
  }

  function startReview() {
    var all = Object.keys(state.wrong).filter(function (id) { return MAP[id]; });
    if (!all.length) { toast('错题本是空的哦'); return; }
    shuffle(all);
    queue = all.slice(0, 30);
    qi = 0; mode = 'review';
    renderQuiz();
    switchView('quiz');
  }

  /* ---------- 渲染：刷题 ---------- */
  function renderQuiz() {
    var t = todayStr();
    if (state.today.d !== t) { state.today = { d: t, ids: [], i: 0, pk: {} }; save(); }
    if (mode === 'daily' && !state.today.ids.length) { state.today.ids = buildQueue(); save(); }

    if (mode === 'daily') {
      queue = state.today.ids.filter(function (id) { return MAP[id]; });
      var saved = state.today.i | 0;          // 接着上次那一题继续
      if (saved > 0 && saved < queue.length) qi = saved;
    }

    var h = histToday();
    $('#d1').textContent = h.n;
    $('#d2').textContent = h.n ? Math.round(h.r / h.n * 100) + '%' : '—';
    $('#d3').textContent = dueWrongIds().length;
    $('#pillToday').textContent = '今日 ' + h.n + '/' + state.settings.daily;
    var pct = Math.min(100, h.n / state.settings.daily * 100);
    $('#prog>i').style.width = pct + '%';

    var wrap = $('#qwrap');
    var q = MAP[queue[qi]];

    if (!q) {
      var done = h.n >= state.settings.daily;
      wrap.innerHTML =
        '<div class="card empty" style="padding:40px 20px">' +
        '<div style="font-size:40px;margin-bottom:12px">' + (done ? '🎉' : '🐳') + '</div>' +
        '<div style="color:var(--tx);font-size:16px;font-weight:600;margin-bottom:6px">' +
        (done ? '今日目标达成' : '这一组刷完了') + '</div>' +
        '<div style="font-size:13px;color:var(--tx3);margin-bottom:20px">' +
        '已刷 ' + h.n + ' 题 · 正确率 ' + (h.n ? Math.round(h.r / h.n * 100) : 0) + '%</div>' +
        (mode === 'review' ? '<button class="btn" onclick="location.reload()">退出复习</button>' :
          '<button class="btn" id="btnMore">再来一组</button>') +
        '</div>';
      if (mode === 'daily') {
        var b = $('#btnMore');
        if (b) b.onclick = function () {
          state.today.ids = []; state.today.i = 0; state.today.pk = {}; queue = []; qi = 0;
          renderQuiz();
        };
      }
      return;
    }

    var html =
      '<div class="card">' +
      '<div class="qmeta">' +
      '<span class="tag">' + (q.y ? q.y + ' 年' : '基础') + '</span>' +
      '<span class="tag">' + (q.y ? '第 ' + q.n + ' 题' : '知识点') + '</span>' +
      '<span class="tag">' + q.s + '</span>' +
      '<span class="tag' + (q.t ? ' multi' : '') + '">' + (q.t ? '多选' : '单选') + '</span>' +
      (mode === 'review' ? '<span class="tag" style="color:var(--warn)">复习中 ' + (qi + 1) + '/' + queue.length + '</span>' : '') +
      '</div>' +
      '<div class="qstem">' + esc(q.q) + '</div>' +
      '<div class="opts" id="opts">';

    ['A', 'B', 'C', 'D'].forEach(function (k, i) {
      html += '<button class="opt" data-k="' + k + '">' +
        '<span class="row"><span class="k">' + k + '</span>' +
        '<span class="tx">' + esc(q.o[i]) + '</span>' +
        '<span class="hint"></span></span>' +
        '<span class="oexp"></span></button>';
    });

    html += '</div>';

    if (q.t) {
      html += '<div class="actions" id="multiActions"><button class="btn" id="btnSubmit">确认作答</button></div>';
    }

    html += '<div class="ansbox" id="ansbox"></div></div>';
    wrap.innerHTML = html;
    picked = []; judged = false;
    wrap.querySelectorAll('.opt').forEach(function (b) {
      b.onclick = function () { onPick(b.getAttribute('data-k')); };
    });
    var sb = $('#btnSubmit');
    if (sb) sb.onclick = function () { if (picked.length) judge(); else toast('先选一个再确认呀'); };

    // 上次已经答过这道题：直接把结果摆出来，不用重做
    var last = mode === 'daily' && (state.today.pk || {})[q.id];
    if (last) {
      picked = last.split('');
      judged = true;
      showResult(q, last, last === q.a);
    }
  }

  function esc(s) {
    return String(s || '').replace(/[&<>]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c];
    });
  }

  function onPick(k) {
    if (judged) return;
    var q = MAP[queue[qi]];
    if (!q.t) {
      picked = [k];
      judge();
      return;
    }
    var i = picked.indexOf(k);
    if (i >= 0) picked.splice(i, 1); else picked.push(k);
    var btn = document.querySelector('.opt[data-k="' + k + '"]');
    if (btn) btn.classList.toggle('sel', picked.indexOf(k) >= 0);
  }

  function showResult(q, user, ok) {
    document.querySelectorAll('.opt').forEach(function (b) {
      var k = b.getAttribute('data-k');
      b.classList.remove('sel');
      if (q.a.indexOf(k) >= 0) b.classList.add('right');
      else if (picked.indexOf(k) >= 0) b.classList.add('wrong');
      else b.classList.add('dim');

      var own = q.oe && q.oe[k] ? String(q.oe[k]) : '';
      var exp = b.querySelector('.oexp');
      var hint = b.querySelector('.hint');
      if (own) {
        exp.textContent = own;
        b.classList.add('ask');
        if (hint) hint.textContent = '▾';
        b.onclick = function () {
          b.classList.toggle('open');
          if (hint) hint.textContent = b.classList.contains('open') ? '▴' : '▾';
        };
      } else if (hint) {
        hint.textContent = '';
      }
    });
    var ma = $('#multiActions'); if (ma) ma.remove();

    var box = $('#ansbox');
    box.classList.add('on');
    box.innerHTML =
      '<div class="verdict ' + (ok ? 'ok' : 'no') + '">' +
      (ok ? '✓ 答对了' : '✗ 答错了') + '</div>' +
      '<div class="ansline">正确答案 <b>' + q.a + '</b>' +
      (ok ? '' : '　你选了 ' + (user || '—')) + '</div>' +
      '<div class="explain">' + esc(q.e || '这道题暂无解析') + '</div>' +
      (q.oe ? '<div class="tip">想看某一项单独的分析？点上面那个选项就行</div>' : '') +
      '<div class="actions"><button class="btn" id="btnNext">' +
      (qi + 1 < queue.length ? '下一题' : '完成这一组') + '</button></div>';

    $('#btnNext').onclick = next;
  }

  function judge() {
    var q = MAP[queue[qi]];
    if (!q || judged) return;
    judged = true;
    var user = picked.slice().sort().join('');
    var ok = user === q.a;

    showResult(q, user, ok);

    // 记录
    state.today.pk = state.today.pk || {};
    state.today.pk[q.id] = user;
    markAnswer(ok);
    state.seen[q.id] = 1;
    if (ok) {
      if (state.wrong[q.id]) { delete state.wrong[q.id]; }
      buzz(12);
    } else {
      var w = state.wrong[q.id] || { c: 0 };
      w.c++;
      w.t = Date.now() + GAPS[Math.min(w.c - 1, GAPS.length - 1)] * 86400000;
      state.wrong[q.id] = w;
      buzz([24, 60, 24]);
    }
    save();
    updateWrongDot();
    var h = histToday();
    $('#d1').textContent = h.n;
    $('#d2').textContent = h.n ? Math.round(h.r / h.n * 100) + '%' : '—';
    $('#d3').textContent = dueWrongIds().length;
    $('#pillToday').textContent = '今日 ' + h.n + '/' + state.settings.daily;
    $('#prog>i').style.width = Math.min(100, h.n / state.settings.daily * 100) + '%';
  }

  function next() {
    qi++;
    if (mode === 'daily') {
      state.today.i = qi;
      save();
      if (qi >= queue.length) { renderQuiz(); return; }
    }
    renderQuiz();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- 渲染：错题 ---------- */
  function updateWrongDot() {
    var n = Object.keys(state.wrong).length;
    var d = $('#wrongDot');
    d.textContent = n;
    d.classList.toggle('on', n > 0);
  }
  function renderWrong() {
    var ids = Object.keys(state.wrong).filter(function (id) { return MAP[id]; });
    ids.sort(function (a, b) { return state.wrong[b].c - state.wrong[a].c; });
    $('#wrongSum').textContent = '共 ' + ids.length + ' 题' +
      (dueWrongIds().length ? ' · ' + dueWrongIds().length + ' 题待复习' : '');
    var box = $('#wrongList');
    if (!ids.length) {
      box.innerHTML = '<div class="empty">还没有错题呢<br>答错的题会自动收到这里</div>';
      return;
    }
    box.innerHTML = ids.map(function (id) {
      var q = MAP[id], w = state.wrong[id];
      return '<div class="row" data-id="' + id + '">' +
        '<div class="g"><div class="t1">' + esc(q.q) + '</div>' +
        '<div class="t2">' + (q.y ? q.y + ' 年 · 第 ' + q.n + ' 题' : '基础题') + ' · ' + q.s + ' · 答案 ' + q.a + '</div></div>' +
        '<div class="badge">错 ' + w.c + ' 次</div></div>';
    }).join('');
    box.querySelectorAll('.row').forEach(function (r) {
      r.onclick = function () {
        queue = [r.getAttribute('data-id')];
        qi = 0; mode = 'review';
        renderQuiz();
        switchView('quiz');
      };
    });
  }

  /* ---------- 渲染：统计 ---------- */
  function renderStat() {
    $('#s1').textContent = state.total;
    $('#s2').textContent = state.total ? Math.round(state.right / state.total * 100) + '%' : '—';
    $('#s3').textContent = calcStreak();

    // 分科
    var subj = {};
    BANK.forEach(function (q) { subj[q.s] = subj[q.s] || { n: 0, ok: 0 }; });
    // 用错题反推：做过且不在错题里 = 对（粗估）；更准确的做法是按科目累积
    var bySubj = state.bySubj || {};
    var bars = Object.keys(subj).map(function (s) {
      var d = bySubj[s] || { n: 0, r: 0 };
      var pct = d.n ? Math.round(d.r / d.n * 100) : 0;
      return '<div class="bar"><div class="l"><span>' + s + '</span><span>' +
        (d.n ? pct + '%  (' + d.n + ' 题)' : '还没开始') + '</span></div>' +
        '<div class="tr"><div class="fl" style="width:' + pct + '%"></div></div></div>';
    });
    $('#subjBars').innerHTML = bars.join('');

    // 最近 7 天
    var wk = [];
    for (var i = 6; i >= 0; i--) {
      var dd = new Date(); dd.setDate(dd.getDate() - i);
      var k = fmt(dd), h = state.hist[k] || { n: 0, r: 0 };
      wk.push({ k: k.slice(5), n: h.n, r: h.r });
    }
    var max = Math.max.apply(null, wk.map(function (x) { return x.n; }).concat([state.settings.daily, 1]));
    $('#weekBars').innerHTML = wk.map(function (x) {
      var h = Math.round(x.n / max * 100);
      var col = x.n === 0 ? 'var(--line)' : (x.n >= state.settings.daily ? 'var(--ok)' : 'var(--pri)');
      return '<div class="bar"><div class="l"><span>' + x.k + '</span><span>' +
        (x.n ? x.n + ' 题 · ' + Math.round(x.r / x.n * 100) + '%' : '—') + '</span></div>' +
        '<div class="tr"><div class="fl" style="width:' + h + '%;background:' + col + '"></div></div></div>';
    }).join('');
  }

  /* ---------- 渲染：我的 ---------- */
  function renderMe() {
    var s = state.settings;
    segOn('#segDaily', String(s.daily));
    segOn('#segOrder', String(s.order));
    segOn('#segReview', String(s.review));
    segOn('#segTheme', s.theme);
    var sel = s.subj || [];
    $('#subjPick').innerHTML = SUBS.map(function (x) {
      var on = sel.length ? sel.indexOf(x) >= 0 : true;
      return '<button class="chip' + (on ? ' on' : '') + '" data-s="' + x + '">' + x + '</button>';
    }).join('');
    var ys = {}, base = 0;
    BANK.forEach(function (q) { if (q.y) ys[q.y] = (ys[q.y] || 0) + 1; else base++; });
    var keys = Object.keys(ys).sort();
    $('#bankInfo').textContent = BANK.length + ' 题 · ' + keys[0] + '—' + keys[keys.length - 1] + ' 年真题' +
      (base ? ' + ' + base + ' 道基础题' : '') + (sel.length ? ' · 只刷 ' + sel.join('/') : '');
  }
  function segOn(sel, v) {
    document.querySelectorAll(sel + ' button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === v);
    });
  }

  /* ---------- 视图切换 ---------- */
  function switchView(name) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('on'); });
    var v = $('#v-' + name);
    if (v) v.classList.add('on');
    document.querySelectorAll('#tabbar button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === name);
    });
    if (name === 'wrong') renderWrong();
    if (name === 'stat') renderStat();
    if (name === 'me') renderMe();
    if (name === 'quiz') renderQuiz();
    window.scrollTo({ top: 0 });
  }

  /* ---------- 初始化 ---------- */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.settings.theme);
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', state.settings.theme === 'light' ? '#f5f6f8' : '#0f1115');
  }

  function bindSeg(sel, key, cast) {
    document.querySelectorAll(sel + ' button').forEach(function (b) {
      b.onclick = function () {
        state.settings[key] = cast(b.getAttribute('data-v'));
        save();
        segOn(sel, String(state.settings[key]));
        if (key === 'theme') applyTheme();
        if (key === 'daily') { state.today.ids = []; state.today.i = 0; state.today.pk = {}; queue = []; qi = 0; renderQuiz(); }
        if (key === 'order') { state.today.ids = []; state.today.i = 0; state.today.pk = {}; queue = []; qi = 0; renderQuiz(); }
        if (key === 'review') renderQuiz();
      };
    });
  }

  function init() {
    if (!BANK.length) {
      document.body.innerHTML = '<div class="empty">题库没加载出来 😢<br>确认 data.js 和 index.html 在同一目录</div>';
      return;
    }
    applyTheme();
    bindSeg('#segDaily', 'daily', Number);
    bindSeg('#segOrder', 'order', Number);
    bindSeg('#segReview', 'review', Number);
    bindSeg('#segTheme', 'theme', String);

    $('#subjPick').onclick = function (e) {
      var b = e.target.closest ? e.target.closest('.chip') : null;
      if (!b) return;
      var s = b.getAttribute('data-s');
      var arr = (state.settings.subj || []).slice();
      var i = arr.indexOf(s);
      if (i >= 0) arr.splice(i, 1); else arr.push(s);
      if (arr.length >= SUBS.length) arr = [];      // 六科全选 = 不限制
      state.settings.subj = arr;
      state.today.ids = [];                         // 按新范围重新组卷
      state.today.i = 0; state.today.pk = {};
      save();
      renderMe(); renderQuiz();
      toast(arr.length ? '只刷 ' + arr.join('、') : '改成全部六科');
    };

    document.querySelectorAll('#tabbar button').forEach(function (b) {
      b.onclick = function () { switchView(b.getAttribute('data-v')); };
    });
    $('#btnReview').onclick = startReview;

    $('#btnReset').onclick = function () {
      if (!confirm('清空所有记录？错题、统计、进度都会没掉。')) return;
      state = defaults();
      save();
      applyTheme(); updateWrongDot(); renderQuiz(); renderMe();
      toast('已经清空啦');
    };

    updateWrongDot();
    renderQuiz();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  // bySubj 统计挂钩（放在 markAnswer 里更直接，这里包一层）
  var _mark = markAnswer;
  markAnswer = function (ok) {
    _mark(ok);
    var q = MAP[queue[qi]];
    if (q) {
      state.bySubj = state.bySubj || {};
      var s = state.bySubj[q.s] || { n: 0, r: 0 };
      s.n++; if (ok) s.r++;
      state.bySubj[q.s] = s;
    }
  };

  document.addEventListener('DOMContentLoaded', init);
  if (document.readyState !== 'loading') init();
})();
