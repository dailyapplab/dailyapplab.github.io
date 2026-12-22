/* 야식 브레이크 (SnackBrake) — 앱 UI·저장·영수증 */
(function () {
  'use strict';

  var C = window.SnackBrakeCalc;
  var F = window.SnackBrakeFoods;
  var $ = function (id) { return document.getElementById(id); };

  var LS = {
    settings: 'snackbrake.settings.v1',
    record: 'snackbrake.record.v1',
    sound: 'snackbrake.sound.v1',
    menu: 'snackbrake.menu.v1'
  };

  var state = {
    settings: Object.assign({}, C.DEFAULTS),
    record: { totalKcal: 0, totalRunMin: 0, wins: 0, today: '', todayWins: 0, eatenCount: 0, eatenKcal: 0 },
    soundOn: false,
    menuId: 'ramen',
    mult: 1,
    base: { kcal: 500, digest: 3.0 },
    estimated: false,
    estimateInfo: null,
    lastResult: null,
    audioCtx: null,
    resetArmed: false
  };

  var params = (function () {
    var out = {};
    var q = window.location.search.replace(/^\?/, '').split('&');
    for (var i = 0; i < q.length; i++) {
      if (!q[i]) continue;
      var kv = q[i].split('=');
      out[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
    }
    return out;
  })();
  var isDemo = params.demo === '1';
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- 저장소 ----------
  function storageGet(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 불가 환경 */ }
  }

  function storageDel(key) {
    try { window.localStorage.removeItem(key); } catch (e) { /* noop */ }
  }

  function loadSettings() {
    var saved = storageGet(LS.settings);
    state.settings = C.sanitizeSettings(saved || C.DEFAULTS);
  }

  function saveSettings() { storageSet(LS.settings, state.settings); }

  function loadRecord() {
    var saved = storageGet(LS.record);
    var r = { totalKcal: 0, totalRunMin: 0, wins: 0, today: '', todayWins: 0, eatenCount: 0, eatenKcal: 0 };
    if (saved && typeof saved === 'object') {
      r.totalKcal = Math.max(0, Math.round(C.toNumber(saved.totalKcal) || 0));
      r.totalRunMin = Math.max(0, Math.round(C.toNumber(saved.totalRunMin) || 0));
      r.wins = Math.max(0, Math.round(C.toNumber(saved.wins) || 0));
      r.today = typeof saved.today === 'string' ? saved.today : '';
      r.todayWins = Math.max(0, Math.round(C.toNumber(saved.todayWins) || 0));
      r.eatenCount = Math.max(0, Math.round(C.toNumber(saved.eatenCount) || 0));
      r.eatenKcal = Math.max(0, Math.round(C.toNumber(saved.eatenKcal) || 0));
    }
    var today = C.dateKey(new Date());
    if (r.today !== today) { r.today = today; r.todayWins = 0; }
    state.record = r;
  }

  function saveRecord() { storageSet(LS.record, state.record); }

  // ---------- 설정 UI ----------
  function renderSettings() {
    var s = state.settings;
    $('inBedtime').value = s.bedtime;
    $('inWake').value = s.wake;
    $('inWeight').value = s.weight;
    renderSettingsDerived();
  }

  function renderSettingsDerived() {
    var s = state.settings;
    $('settingsSummary').innerHTML =
      '취침 ' + s.bedtime + ' · 기상 ' + s.wake + ' · 체중 ' + s.weight + 'kg · 러닝 <span class="hl">' +
      C.RUN_KCAL_PER_KG_H.toFixed(1) + ' kcal/kg/h</span>';
    var kcal = Math.round(C.toNumber($('inKcal').value) || 500);
    var run = Math.max(1, Math.round(kcal / (s.weight * C.RUN_KCAL_PER_KG_H) * 60));
    var walk = Math.max(1, Math.round(kcal / (s.weight * C.WALK_KCAL_PER_KG_H) * 60));
    $('formulaPreview').textContent = kcal + 'kcal = 러닝 ' + run + '분 · 걷기 ' + walk + '분';
  }

  function readSettingsInputs() {
    var prev = state.settings;
    var bed = C.parseTime($('inBedtime').value);
    var wake = C.parseTime($('inWake').value);
    var weight = C.toNumber($('inWeight').value);
    var next = {
      bedtime: isFinite(bed) ? C.formatTime(bed) : prev.bedtime,
      wake: isFinite(wake) ? C.formatTime(wake) : prev.wake,
      weight: Math.round(Math.max(30, Math.min(250, isFinite(weight) ? weight : prev.weight)))
    };
    state.settings = next;
    saveSettings();
    renderSettingsDerived();
    return prev.bedtime !== next.bedtime || prev.wake !== next.wake || prev.weight !== next.weight;
  }

  // ---------- 메뉴 칩 / 폼 ----------
  function buildMenuChips() {
    var box = $('menuList');
    box.innerHTML = '';
    for (var i = 0; i < C.MENUS.length; i++) {
      (function (m) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'menu-chip';
        b.setAttribute('data-id', m.id);
        b.setAttribute('aria-pressed', 'false');
        b.innerHTML = '<span class="m-emoji" aria-hidden="true">' + m.emoji + '</span>' +
          '<span class="m-text"><span class="m-name">' + m.name + '</span>' +
          '<span class="m-meta">' + m.kcal + 'kcal · ' + m.digest.toFixed(1) + '시간</span></span>';
        b.addEventListener('click', function () {
          state.menuId = m.id;
          state.base = { kcal: m.kcal, digest: m.digest };
          state.mult = 1;
          state.estimated = false;
          state.estimateInfo = null;
          $('inName').value = m.name;
          applyScaledValues();
          renderMenuSelection();
          renderMult();
          renderEstimateBadge();
          renderSettingsDerived();
          clearSearchUI();
          runSimulation();
          saveMenu();
        });
        box.appendChild(b);
      })(C.MENUS[i]);
    }
    renderMenuSelection();
  }

  function renderMenuSelection() {
    var chips = $('menuList').querySelectorAll('.menu-chip');
    for (var i = 0; i < chips.length; i++) {
      var active = chips[i].getAttribute('data-id') === state.menuId;
      chips[i].classList.toggle('active', active);
      chips[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function applyMenuById(id, keepCustom) {
    var m = C.menuById(id);
    state.menuId = m.id;
    if (!keepCustom) {
      $('inName').value = m.name;
      state.base = { kcal: m.kcal, digest: m.digest };
      state.mult = 1;
      state.estimated = false;
      state.estimateInfo = null;
      applyScaledValues();
    }
    renderMenuSelection();
    renderMult();
    renderEstimateBadge();
    renderSettingsDerived();
  }

  // ---------- 인분/수량 배율 ----------
  function applyScaledValues() {
    var scaled = C.scalePortion(state.base.kcal, state.base.digest, state.mult);
    $('inKcal').value = scaled.kcal;
    $('inDigest').value = scaled.digest;
  }

  function renderMult() {
    var btns = $('multSeg').querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var active = Number(btns[i].getAttribute('data-mult')) === state.mult;
      btns[i].classList.toggle('active', active);
      btns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    var baseName = ($('inName').value || '야식').trim() || '야식';
    var scaled = C.scalePortion(state.base.kcal, state.base.digest, state.mult);
    var factor = (0.5 + 0.5 * state.mult).toFixed(2).replace(/0$/, '').replace(/\.$/, '');
    $('multNote').textContent = state.mult === 1
      ? '1x 기준 · ' + baseName + ' ' + C.formatKcal(state.base.kcal) + 'kcal · 소화 ' + state.base.digest.toFixed(1) + '시간'
      : state.mult + 'x 적용 · 칼로리 ×' + state.mult + ' · 소화 시간 ×' + factor + ' → ' + C.formatKcal(scaled.kcal) + 'kcal · ' + scaled.digest.toFixed(1) + '시간';
  }

  function applyMultiplier(m, opts) {
    opts = opts || {};
    state.mult = m;
    applyScaledValues();
    renderMult();
    renderSettingsDerived();
    if (!opts.noRun && state.lastResult && !$('resultCard').hidden) {
      runSimulation({ silent: true, noScroll: true });
    }
  }

  // ---------- 추정치 배지 ----------
  function renderEstimateBadge() {
    var el = $('estimateBadge');
    if (!state.estimated) { el.hidden = true; el.textContent = ''; return; }
    var info = state.estimateInfo || {};
    var basis = info.matched ? ('\'' + info.matched + '\' 키워드 → ' + info.cat + ' 기준') : ((info.cat || '기타 야식') + ' 기준');
    el.textContent = '🔎 검색 DB에 없는 메뉴라 키워드로 추정했어요 — 추정치 · 수정 가능 (' + basis + ')';
    el.hidden = false;
  }

  // ---------- 음식 선택 (검색 결과 / 추정치) ----------
  function selectFood(food, opts) {
    opts = opts || {};
    state.base = { kcal: food.kcal, digest: food.digest };
    state.mult = 1;
    state.estimated = !!food.estimated;
    state.estimateInfo = food.estimated ? { matched: food.matched || '', cat: food.cat || '기타 야식' } : null;
    var chipId = null;
    for (var i = 0; i < C.MENUS.length; i++) {
      if (C.MENUS[i].name === food.name) chipId = C.MENUS[i].id;
    }
    state.menuId = chipId || 'custom';
    $('inName').value = food.name;
    applyScaledValues();
    renderMenuSelection();
    renderMult();
    renderEstimateBadge();
    renderSettingsDerived();
    clearSearchUI();
    saveMenu();
    if (!opts.noRun) runSimulation({ noScroll: false });
  }

  // ---------- 검색 + 자동완성 ----------
  function clearSearchUI() {
    $('inSearch').value = '';
    $('searchResults').hidden = true;
    $('searchResults').innerHTML = '';
    $('inSearch').setAttribute('aria-expanded', 'false');
    $('btnSearchClear').hidden = true;
  }

  function renderSearchResults(q) {
    var box = $('searchResults');
    box.innerHTML = '';
    var query = (q || '').trim();
    if (!query) {
      box.hidden = true;
      $('inSearch').setAttribute('aria-expanded', 'false');
      return;
    }
    var matches = F.search(query, 8);
    var ex = F.exact(query);

    function addItem(food, isEst) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'search-item' + (isEst ? ' estimate' : '');
      b.setAttribute('role', 'option');
      b.setAttribute('data-name', food.name);
      if (isEst) {
        var basis = food.matched ? ('키워드 \'' + food.matched + '\' · ' + food.cat) : (food.cat || '기타 야식');
        b.innerHTML = '<span class="s-name"><b>‘' + esc(query) + '’ 추정치로 채우기</b>' +
          '<small>추정치 · 수정 가능 · ' + esc(basis) + '</small></span>' +
          '<span class="s-meta">약 ' + C.formatKcal(food.kcal) + 'kcal<small>소화 ' + food.digest.toFixed(1) + '시간</small></span>';
      } else {
        b.innerHTML = '<span class="s-name"><b>' + esc(food.name) + '</b><small>' + esc(food.cat) + '</small></span>' +
          '<span class="s-meta">' + C.formatKcal(food.kcal) + 'kcal<small>소화 ' + food.digest.toFixed(1) + '시간</small></span>';
      }
      b.addEventListener('click', function () { selectFood(food); });
      box.appendChild(b);
    }

    for (var i = 0; i < matches.length; i++) addItem(matches[i], false);

    // 이름에 검색어가 들어간 DB 메뉴가 있을 때는 추정 행을 띄우지 않는다.
    var nameHit = false;
    var nq = F.norm(query);
    for (var j = 0; j < matches.length; j++) {
      if (F.norm(matches[j].name).indexOf(nq) !== -1) nameHit = true;
    }

    if (!ex && !nameHit) {
      var est = F.estimate(query);
      if (!matches.length) {
        var note = document.createElement('p');
        note.className = 'search-empty';
        note.textContent = '검색 결과가 없어요. 아래 추정치로 채우거나 직접 입력해 보세요.';
        box.appendChild(note);
      }
      addItem(est, true);
    }

    box.hidden = false;
    $('inSearch').setAttribute('aria-expanded', 'true');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function onSearchInput() {
    var q = $('inSearch').value;
    $('btnSearchClear').hidden = !q;
    renderSearchResults(q);
  }

  function onSearchKeydown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      var first = $('searchResults').querySelector('.search-item');
      if (!first) {
        renderSearchResults($('inSearch').value);
        first = $('searchResults').querySelector('.search-item');
      }
      if (first) first.click();
    } else if (e.key === 'Escape') {
      clearSearchUI();
    }
  }

  function saveMenu() {
    storageSet(LS.menu, {
      menuId: state.menuId,
      name: $('inName').value,
      kcal: $('inKcal').value,
      digest: $('inDigest').value,
      mult: state.mult,
      baseKcal: state.base.kcal,
      baseDigest: state.base.digest,
      estimated: state.estimated,
      estimateInfo: state.estimateInfo
    });
  }

  function loadMenu() {
    var saved = storageGet(LS.menu);
    if (!saved || typeof saved !== 'object') { applyMenuById('ramen'); return; }
    var validId = false;
    for (var i = 0; i < C.MENUS.length; i++) if (C.MENUS[i].id === saved.menuId) validId = true;
    if (typeof saved.name === 'string' && saved.name !== '') $('inName').value = saved.name;
    if (saved.kcal !== undefined && saved.kcal !== '') $('inKcal').value = saved.kcal;
    if (saved.digest !== undefined && saved.digest !== '') $('inDigest').value = saved.digest;
    state.menuId = validId ? saved.menuId : 'custom';
    var bk = C.toNumber(saved.baseKcal);
    var bd = C.toNumber(saved.baseDigest);
    var ck = C.toNumber($('inKcal').value);
    var cd = C.toNumber($('inDigest').value);
    state.base = { kcal: isFinite(bk) && bk > 0 ? bk : (isFinite(ck) && ck > 0 ? ck : 500), digest: isFinite(bd) && bd > 0 ? bd : (isFinite(cd) && cd > 0 ? cd : 3.0) };
    state.mult = (saved.mult === 0.5 || saved.mult === 1 || saved.mult === 1.5 || saved.mult === 2) ? saved.mult : 1;
    state.estimated = !!saved.estimated;
    state.estimateInfo = state.estimated && saved.estimateInfo && typeof saved.estimateInfo === 'object' ? saved.estimateInfo : null;
    applyScaledValues();
    renderMenuSelection();
    renderMult();
    renderEstimateBadge();
    renderSettingsDerived();
  }

  // ---------- 시간 ----------
  function setTimeValue(v) {
    $('inTime').value = v;
    renderTimeChips();
  }

  function renderTimeChips() {
    var cur = $('inTime').value;
    var chips = $('timeChips').querySelectorAll('.time-chip');
    for (var i = 0; i < chips.length; i++) {
      var t = chips[i].getAttribute('data-time');
      var active = (t !== 'now' && t === cur);
      chips[i].classList.toggle('active', active);
      chips[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function initTime() {
    var t = params.time && isFinite(C.parseTime(params.time)) ? C.formatTime(C.parseTime(params.time)) : C.nowTimeString(new Date());
    $('inTime').value = t;
    renderTimeChips();
  }

  // ---------- 오류/토스트 ----------
  var toastTimer = null;
  function showToast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function showFormError(msg) {
    var el = $('formError');
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = msg;
    el.hidden = false;
  }

  // ---------- 사운드 ----------
  function ensureAudio() {
    if (state.audioCtx) return state.audioCtx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { state.audioCtx = new AC(); } catch (e) { state.audioCtx = null; }
    return state.audioCtx;
  }

  function playTone(freq, startOffset, dur, gainPeak, type) {
    var ctx = ensureAudio();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      var t0 = ctx.currentTime + startOffset;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.015);
      g.gain.setValueAtTime(gainPeak, t0 + dur - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (e) { /* 오디오 실패는 무시 */ }
  }

  function playDangerSound() {
    if (!state.soundOn) return;
    playTone(932, 0.0, 0.14, 0.12, 'square');
    playTone(932, 0.22, 0.14, 0.12, 'square');
    playTone(622, 0.44, 0.24, 0.10, 'square');
  }

  function playSuccessSound() {
    if (!state.soundOn) return;
    playTone(659, 0.0, 0.16, 0.09, 'sine');
    playTone(880, 0.10, 0.22, 0.09, 'sine');
  }

  function playEatenSound() {
    if (!state.soundOn) return;
    playTone(392, 0.0, 0.16, 0.08, 'sine');
    playTone(311, 0.12, 0.24, 0.08, 'sine');
  }

  function renderSoundToggle() {
    var b = $('soundToggle');
    b.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
    b.textContent = state.soundOn ? '🔔 경고음 ON' : '🔔 경고음 OFF';
  }

  // ---------- 결과 렌더 ----------
  function setCheckRow(rowId, level, valueText, ruleText) {
    var row = $(rowId);
    row.setAttribute('data-level', level);
    var val = row.querySelector('.c-value');
    if (val) val.textContent = valueText;
    var rule = row.querySelector('.c-rule');
    if (rule && ruleText !== undefined) rule.textContent = ruleText;
  }

  function renderResult(r, opts) {
    opts = opts || {};
    var resultCard = $('resultCard');
    resultCard.hidden = false;
    resultCard.setAttribute('data-signal', r.signal);
    $('signalBox').setAttribute('data-signal', r.signal);

    $('signalTitle').textContent = r.signalLabel;
    $('signalDesc').textContent = C.describeResult(r);

    setCheckRow('checkDigest', r.checks.digest.level, r.checks.digest.value, r.checks.digest.rule);
    setCheckRow('checkExercise', r.checks.exercise.level, r.checks.exercise.value, r.checks.exercise.rule);
    setCheckRow('checkSleep', r.checks.sleep.level, r.checks.sleep.value, r.checks.sleep.rule);

    $('billMenu').textContent = r.name;
    $('billKcal').textContent = C.formatKcal(r.kcal) + ' kcal';
    $('billDigest').textContent = r.completionLabel + ' 완료';
    $('billRun').textContent = '약 ' + r.runMin + '분';
    $('billWalk').textContent = '약 ' + r.walkMin + '분';

    var sleepEl = $('billSleep');
    sleepEl.textContent = r.sleepText;
    sleepEl.className = r.signal === 'danger' ? 'hot' : (r.signal === 'caution' ? 'warm' : 'ok');

    $('billMeta').textContent = r.time + ' 기준 · 체중 ' + r.weight + 'kg · 러닝 ' +
      C.RUN_KCAL_PER_KG_H.toFixed(1) + ' kcal/kg/h · 걷기 ' + C.WALK_KCAL_PER_KG_H.toFixed(1) + ' kcal/kg/h';

    if (r.signal === 'danger' && !opts.silent) triggerDanger();
  }

  var shakeTimer = null;
  function triggerDanger() {
    var card = $('resultCard');
    var vig = $('dangerVignette');
    card.classList.remove('shake');
    vig.classList.remove('on');
    void card.offsetWidth;
    if (!reduceMotion) card.classList.add('shake');
    vig.classList.add('on');
    playDangerSound();
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(function () {
      card.classList.remove('shake');
      vig.classList.remove('on');
    }, 820);
  }

  // ---------- 판정 실행 ----------
  function readMenuForm() {
    return {
      time: $('inTime').value,
      name: $('inName').value,
      kcal: $('inKcal').value,
      digest: $('inDigest').value
    };
  }

  function runSimulation(opts) {
    opts = opts || {};
    showFormError(null);

    var form = readMenuForm();
    var timeMin = C.parseTime(form.time);
    if (!isFinite(timeMin)) {
      showFormError('현재 시각을 입력해 주세요.');
      return null;
    }
    var kcal = C.toNumber(form.kcal);
    if (!isFinite(kcal) || kcal <= 0) {
      showFormError('칼로리를 1 kcal 이상으로 입력해 주세요.');
      return null;
    }
    if (kcal > 5000) {
      showFormError('칼로리는 5,000 kcal 이하로 입력해 주세요.');
      return null;
    }
    var digest = C.toNumber(form.digest);
    if (!isFinite(digest) || digest <= 0) {
      showFormError('소화 시간을 0.5시간 이상으로 입력해 주세요.');
      return null;
    }
    if (digest > 12) {
      showFormError('소화 시간은 12시간 이하로 입력해 주세요.');
      return null;
    }

    var result = C.simulate({
      time: form.time,
      name: form.name,
      kcal: kcal,
      digest: digest
    }, state.settings);

    state.lastResult = result;
    saveMenu();
    renderResult(result, opts);

    if (!opts.noScroll) {
      try {
        var card = $('resultCard');
        var rect = card.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          card.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        }
      } catch (e) { /* noop */ }
    }
    return result;
  }

  // ---------- 방어 기록 ----------
  function renderRecord() {
    var r = state.record;
    $('totalSaved').textContent = C.formatKcal(r.totalKcal) + ' kcal';
    var sub = $('recordSub');
    if (r.wins === 0) {
      sub.textContent = '아직 0승 · 첫 야식을 참아보세요';
    } else {
      sub.textContent = '오늘 ' + r.todayWins + '승 · 총 ' + r.wins + '승 · 러닝 ' + r.totalRunMin + '분 세이브';
    }
    var eaten = $('recordEaten');
    if (r.eatenCount > 0) {
      eaten.textContent = '먹은 기록 ' + r.eatenCount + '회 · ' + C.formatKcal(r.eatenKcal) + ' kcal';
      eaten.hidden = false;
    } else {
      eaten.hidden = true;
      eaten.textContent = '';
    }
  }

  function disarmReset() {
    state.resetArmed = false;
    var b = $('btnResetRecord');
    b.classList.remove('confirm');
    b.textContent = '초기화';
  }

  function onResetClick() {
    var b = $('btnResetRecord');
    if (!state.resetArmed) {
      state.resetArmed = true;
      b.classList.add('confirm');
      b.textContent = '정말 초기화?';
      setTimeout(function () { if (state.resetArmed) disarmReset(); }, 3200);
      return;
    }
    state.record = { totalKcal: 0, totalRunMin: 0, wins: 0, today: C.dateKey(new Date()), todayWins: 0, eatenCount: 0, eatenKcal: 0 };
    saveRecord();
    renderRecord();
    disarmReset();
    showToast('방어 기록을 초기화했어요');
  }

  function recordBrake(r) {
    var rec = state.record;
    var today = C.dateKey(new Date());
    if (rec.today !== today) { rec.today = today; rec.todayWins = 0; }
    rec.totalKcal += r.kcal;
    rec.totalRunMin += r.runMin;
    rec.wins += 1;
    rec.todayWins += 1;
    state.record = rec;
    saveRecord();
    renderRecord();
  }

  function recordEaten(r) {
    var rec = state.record;
    rec.eatenCount += 1;
    rec.eatenKcal += r.kcal;
    state.record = rec;
    saveRecord();
    renderRecord();
  }

  // ---------- 영수증 ----------
  function truncate(str, max) {
    str = (str || '').toString();
    if (str.length <= max) return str;
    return str.slice(0, max - 1) + '…';
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function sleepDefenseText(r) {
    if (r.untilBed < 0) return '취침 ' + r.bedtime + ' 초과 · 딥슬립 방어';
    return '취침 ' + r.bedtime + ' 지킴 · 딥슬립 방어';
  }

  function drawReceipt(data) {
    var canvas = $('receiptCanvas');
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var now = data.now || new Date();
    var ink = '#15171c';
    var sub = '#565b66';
    var lineCol = '#9a9da6';
    var F_SANS = '"Pretendard Variable", Pretendard, "Noto Sans CJK KR", "Apple SD Gothic Neo", "NanumGothic", sans-serif';
    var F_MONO = '"Noto Sans Mono CJK KR", "SF Mono", ui-monospace, Menlo, monospace';

    ctx.clearRect(0, 0, W, H);

    // ---- 감열지 (위아래 톱니 절단면) ----
    var x0 = 50, x1 = W - 50, top = 46, bottom = H - 46, tooth = 18;
    var grad = ctx.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, '#fbfaf6');
    grad.addColorStop(0.5, '#f5f4ee');
    grad.addColorStop(1, '#efeee7');
    ctx.beginPath();
    ctx.moveTo(x0, top);
    for (var x = x0; x < x1; x += tooth * 2) {
      ctx.lineTo(x + tooth, top - 12);
      ctx.lineTo(Math.min(x + tooth * 2, x1), top);
    }
    ctx.lineTo(x1, bottom);
    for (var x2 = x1; x2 > x0; x2 -= tooth * 2) {
      ctx.lineTo(x2 - tooth, bottom + 12);
      ctx.lineTo(Math.max(x2 - tooth * 2, x0), bottom);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(0,0,0,0.01)';
    ctx.fill();
    ctx.restore();

    var L = 112, R = W - 112;
    ctx.textBaseline = 'alphabetic';

    function centerText(text, y, font, fill, spacing) {
      ctx.font = font;
      ctx.fillStyle = fill;
      if (!spacing) {
        ctx.textAlign = 'center';
        ctx.fillText(text, W / 2, y);
        ctx.textAlign = 'left';
        return;
      }
      var widths = [];
      var total = 0;
      for (var i = 0; i < text.length; i++) {
        var w = ctx.measureText(text[i]).width;
        widths.push(w);
        total += w + (i < text.length - 1 ? spacing : 0);
      }
      var cx = (W - total) / 2;
      ctx.textAlign = 'left';
      for (var j = 0; j < text.length; j++) {
        ctx.fillText(text[j], cx, y);
        cx += widths[j] + spacing;
      }
    }

    function dashed(y, dash, gap) {
      ctx.save();
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 3;
      ctx.setLineDash([dash || 12, gap || 9]);
      ctx.beginPath();
      ctx.moveTo(L, y);
      ctx.lineTo(R, y);
      ctx.stroke();
      ctx.restore();
    }

    function row(label, value, y, opts) {
      opts = opts || {};
      ctx.font = '600 ' + (opts.labelSize || 30) + 'px ' + F_MONO;
      ctx.fillStyle = sub;
      ctx.textAlign = 'left';
      ctx.fillText(label, L, y);
      ctx.font = (opts.bold ? '900 ' : '800 ') + (opts.size || 32) + 'px ' + F_SANS;
      ctx.fillStyle = ink;
      ctx.textAlign = 'right';
      ctx.fillText(value, R, y);
      ctx.textAlign = 'left';
    }

    // ---- 헤더 ----
    centerText('✦ SNACKBRAKE ✦', 112, '800 28px ' + F_MONO, sub, 2);
    centerText('참았다! 영수증', 184, '900 76px ' + F_SANS, ink);
    centerText('밤 11시 경고등 · 오늘도 야식을 참았습니다', 228, '600 25px ' + F_SANS, sub);
    dashed(262);

    // ---- 메뉴 정보 ----
    var y = 318;
    var lh = 52;
    row('메뉴', truncate(data.name, 13), y, { size: 32 }); y += lh;
    row('시각', data.time, y, { size: 32 }); y += lh;
    row('방어 칼로리', C.formatKcal(data.kcal) + ' kcal', y, { bold: true, size: 34 }); y += lh;
    row('소화 완료 예정', data.completionLabel + ' (' + data.digest.toFixed(1) + '시간)', y, { size: 30 }); y += lh;
    row('아낀 러닝', '약 ' + data.runMin + '분', y, { size: 32 }); y += lh;
    row('빠르게 걷기', '약 ' + data.walkMin + '분', y, { size: 32 }); y += lh;
    row('결제', '안 함 — 참음', y, { bold: true, size: 34 }); y += lh;

    dashed(684);

    // ---- 오늘의 N승 도장 ----
    var stampY = 768;
    ctx.save();
    ctx.translate(W / 2, stampY);
    ctx.rotate(-5 * Math.PI / 180);
    var stampText = '오늘의 ' + data.todayWins + '승';
    ctx.font = '900 48px ' + F_SANS;
    var stW = ctx.measureText(stampText).width + 72;
    roundRectPath(ctx, -stW / 2, -48, stW, 96, 18);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stampText, 0, 4);
    ctx.restore();

    // ---- 오늘 밤 방어 ----
    centerText('오늘 밤 ' + C.formatKcal(data.kcal) + 'kcal', 896, '900 64px ' + F_SANS, ink);
    centerText('러닝 ' + data.runMin + '분 방어!', 966, '900 64px ' + F_SANS, ink);

    dashed(1004);

    // ---- 누적 ----
    var y2 = 1058;
    row('누적 방어 칼로리', C.formatKcal(data.totalKcal) + ' kcal', y2, { bold: true, size: 38 }); y2 += 50;
    row('누적 방어 기록', '총 ' + data.wins + '회 · ' + C.formatKcal(data.totalKcal) + ' kcal · 러닝 ' + data.totalRunMin + '분 세이브!', y2, { size: 26, labelSize: 26 }); y2 += 50;
    row('수면 방어', data.sleepDefense, y2, { size: 26, labelSize: 26 });

    dashed(1194);

    // ---- 날짜 / 바코드 ----
    var dateStr = now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate()) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    centerText(dateStr, 1236, '600 28px ' + F_MONO, sub);

    var bcY = 1252, bcH = 40;
    var seed = (data.kcal * 31 + data.wins * 17 + now.getDate() * 7 + 12345) % 2147483647;
    var bcX = 280;
    ctx.fillStyle = ink;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    while (bcX < W - 280) {
      var bw = 3 + Math.floor(rnd() * 5) * 2;
      if (bcX + bw > W - 280) break;
      ctx.fillRect(bcX, bcY, bw, bcH);
      bcX += bw + 3 + Math.floor(rnd() * 4) * 2;
    }
    centerText('SB-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + String(data.wins).padStart(4, '0'), bcY + bcH + 22, '700 21px ' + F_MONO, sub, 1);

    // ---- 워터마크 ----
    centerText('@l.siheon_ · 제일 쉬운 웰니스', bottom - 46, '900 32px ' + F_SANS, ink);
    centerText('밤 11시 경고등 · SnackBrake', bottom - 14, '600 21px ' + F_SANS, sub);

    return canvas;
  }

  function openReceipt(r) {
    recordBrake(r);
    drawReceipt({
      name: r.name,
      kcal: r.kcal,
      time: r.time,
      digest: r.digest,
      completionLabel: r.completionLabel,
      runMin: r.runMin,
      walkMin: r.walkMin,
      sleepDefense: sleepDefenseText(r),
      todayWins: state.record.todayWins,
      totalKcal: state.record.totalKcal,
      totalRunMin: state.record.totalRunMin,
      wins: state.record.wins,
      now: new Date()
    });
    $('receiptModal').hidden = false;
    playSuccessSound();
    showToast('오늘 밤 ' + C.formatKcal(r.kcal) + 'kcal · 러닝 ' + r.runMin + '분 방어! 🎉');
    try { $('btnDownload').focus(); } catch (e) { /* noop */ }
  }

  function closeReceipt() {
    $('receiptModal').hidden = true;
  }

  function downloadReceipt() {
    var canvas = $('receiptCanvas');
    var now = new Date();
    var name = 'snackbrake-receipt-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(now.getHours()) + pad2(now.getMinutes()) + '.png';
    function trigger(url, revoke) {
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (revoke) setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) { trigger(canvas.toDataURL('image/png'), false); return; }
        trigger(URL.createObjectURL(blob), true);
      }, 'image/png');
    } else {
      trigger(canvas.toDataURL('image/png'), false);
    }
    showToast('영수증 PNG를 저장했어요');
  }

  function currentInputSnapshot() {
    var kcal = Math.round(C.toNumber($('inKcal').value) || 0);
    var digest = Math.round(C.toNumber($('inDigest').value) * 10) / 10;
    return {
      time: $('inTime').value,
      name: $('inName').value.trim() || '야식',
      kcal: kcal,
      digest: isFinite(digest) ? digest : 0
    };
  }

  function sameAsLast(r) {
    if (!r) return false;
    var s = currentInputSnapshot();
    return r.time === s.time && r.name === s.name && r.kcal === s.kcal && r.digest === s.digest &&
      r.bedtime === state.settings.bedtime && r.weight === state.settings.weight;
  }

  function onBrakeClick() {
    var r = state.lastResult;
    if (!r || !sameAsLast(r) || $('resultCard').hidden) {
      r = runSimulation({ noScroll: true });
      if (!r) return;
    }
    openReceipt(r);
  }

  function onEatenClick() {
    var r = state.lastResult;
    if (!r || !sameAsLast(r) || $('resultCard').hidden) {
      r = runSimulation({ noScroll: true });
      if (!r) return;
    }
    recordEaten(r);
    playEatenSound();
    showToast('정직한 기록 완료 · ' + C.formatKcal(r.kcal) + ' kcal · 내일 아침 가볍게 🌅');
  }

  // ---------- 이벤트 연결 ----------
  function bindEvents() {
    $('settingsToggle').addEventListener('click', function () {
      var panel = $('settingsPanel');
      var open = panel.hidden;
      panel.hidden = !open;
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    ['inBedtime', 'inWake', 'inWeight'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        var changed = readSettingsInputs();
        if (changed && state.lastResult && !$('resultCard').hidden) {
          runSimulation({ silent: true, noScroll: true });
        }
      });
    });

    $('btnSettingsReset').addEventListener('click', function () {
      state.settings = Object.assign({}, C.DEFAULTS);
      saveSettings();
      renderSettings();
      if (state.lastResult && !$('resultCard').hidden) runSimulation({ silent: true, noScroll: true });
      showToast('기본값(22:30 / 06:00 / 70kg)으로 되돌렸어요');
    });

    // 시간 칩
    var tchips = $('timeChips').querySelectorAll('.time-chip');
    for (var i = 0; i < tchips.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var v = btn.getAttribute('data-time');
          if (v === 'now') v = C.nowTimeString(new Date());
          setTimeValue(v);
          if (state.lastResult && !$('resultCard').hidden) runSimulation({ silent: true, noScroll: true });
        });
      })(tchips[i]);
    }

    $('inTime').addEventListener('change', function () {
      renderTimeChips();
      if (state.lastResult && !$('resultCard').hidden) runSimulation({ silent: true, noScroll: true });
    });

    // 폼 직접 수정 → 칩 선택 해제(커스텀) · 배율 1x · 추정 배지 해제
    ['inName', 'inKcal', 'inDigest'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        state.menuId = 'custom';
        var ck = C.toNumber($('inKcal').value);
        var cd = C.toNumber($('inDigest').value);
        state.base = {
          kcal: isFinite(ck) && ck > 0 ? ck : state.base.kcal,
          digest: isFinite(cd) && cd > 0 ? cd : state.base.digest
        };
        state.mult = 1;
        state.estimated = false;
        state.estimateInfo = null;
        renderMenuSelection();
        renderMult();
        renderEstimateBadge();
        renderSettingsDerived();
      });
      $(id).addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          runSimulation();
        }
      });
    });

    // 검색 + 자동완성
    $('inSearch').addEventListener('input', onSearchInput);
    $('inSearch').addEventListener('keydown', onSearchKeydown);
    $('inSearch').addEventListener('focus', function () {
      if ($('inSearch').value.trim()) renderSearchResults($('inSearch').value);
    });
    $('btnSearchClear').addEventListener('click', function () {
      clearSearchUI();
      try { $('inSearch').focus(); } catch (e) { /* noop */ }
    });

    // 인분/수량 배율 버튼
    var mbtns = $('multSeg').querySelectorAll('button');
    for (var mi = 0; mi < mbtns.length; mi++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          applyMultiplier(Number(btn.getAttribute('data-mult')) || 1);
          saveMenu();
        });
      })(mbtns[mi]);
    }

    $('btnCheck').addEventListener('click', function () { runSimulation(); });
    $('btnBrake').addEventListener('click', onBrakeClick);
    $('btnEaten').addEventListener('click', onEatenClick);

    var closeEls = document.querySelectorAll('[data-close]');
    for (var q = 0; q < closeEls.length; q++) {
      closeEls[q].addEventListener('click', closeReceipt);
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('receiptModal').hidden) closeReceipt();
    });

    $('btnDownload').addEventListener('click', downloadReceipt);
    $('btnResetRecord').addEventListener('click', onResetClick);

    $('soundToggle').addEventListener('click', function () {
      state.soundOn = !state.soundOn;
      storageSet(LS.sound, state.soundOn);
      renderSoundToggle();
      if (state.soundOn) {
        playTone(880, 0, 0.12, 0.08, 'sine');
        showToast('위험 신호에서 경고음이 울려요');
      } else {
        showToast('경고음 꺼짐');
      }
    });
  }

  // ---------- 시작 ----------
  function init() {
    if (isDemo) {
      [LS.settings, LS.record, LS.sound, LS.menu].forEach(storageDel);
      try { window.localStorage.clear(); } catch (e) { /* noop */ }
    }

    loadSettings();
    loadRecord();
    var snd = storageGet(LS.sound);
    state.soundOn = snd === true || snd === 'true';

    renderSettings();
    renderSoundToggle();
    renderRecord();
    buildMenuChips();
    loadMenu();
    initTime();
    bindEvents();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* 오프라인 캐시는 선택 */ });
      });
    }
  }

  // 테스트/디버그용 핸들
  window.SnackBrakeApp = {
    runSimulation: runSimulation,
    getLastResult: function () { return state.lastResult; },
    getState: function () { return { settings: state.settings, record: state.record, soundOn: state.soundOn, menuId: state.menuId, mult: state.mult, base: state.base, estimated: state.estimated, estimateInfo: state.estimateInfo }; },
    drawReceipt: drawReceipt,
    openReceipt: openReceipt
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
