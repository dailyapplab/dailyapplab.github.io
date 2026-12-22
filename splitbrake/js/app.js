/* 할부 브레이크 (SplitBrake) — 앱 UI·저장·영수증 */
(function () {
  'use strict';

  var C = window.SplitBrakeCalc;
  var $ = function (id) { return document.getElementById(id); };

  var LS = {
    settings: 'splitbrake.settings.v1',
    record: 'splitbrake.record.v1',
    sound: 'splitbrake.sound.v1',
    form: 'splitbrake.form.v1'
  };

  var TERM_BUTTONS = [0, 2, 3, 6, 10, 12];
  var PRESET_DEFAULT_TERM = 6;

  var state = {
    settings: Object.assign({}, C.DEFAULTS),
    record: { total: 0, wins: 0, today: '', todayWins: 0 },
    soundOn: false,
    termMode: 6,       // 숫자 또는 'custom'
    interest: 'none',
    lastResult: null,
    audioCtx: null,
    resetArmed: false
  };

  var isDemo = /[?&]demo=1/.test(window.location.search);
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
    var r = { total: 0, wins: 0, today: '', todayWins: 0 };
    if (saved && typeof saved === 'object') {
      r.total = Math.max(0, Math.round(C.toNumber(saved.total) || 0));
      r.wins = Math.max(0, Math.round(C.toNumber(saved.wins) || 0));
      r.today = typeof saved.today === 'string' ? saved.today : '';
      r.todayWins = Math.max(0, Math.round(C.toNumber(saved.todayWins) || 0));
    }
    // 날짜가 바뀌었으면 오늘 승리 초기화
    var today = C.dateKey(new Date());
    if (r.today !== today) { r.today = today; r.todayWins = 0; }
    state.record = r;
  }

  function saveRecord() { storageSet(LS.record, state.record); }

  // ---------- 설정 UI ----------
  function renderSettings() {
    var s = state.settings;
    $('inSalary').value = s.salary;
    $('inFixed').value = s.fixed;
    $('inExisting').value = s.existing;
    $('inHours').value = s.hours;
    renderSettingsDerived();
  }

  function renderSettingsDerived() {
    var s = state.settings;
    var wage = C.hourlyWage(s);
    $('hourlyWage').textContent = C.formatWon(wage);
    $('settingsSummary').innerHTML =
      '월 ' + C.formatManwon(s.salary) + '원 · 고정 ' + C.formatManwon(s.fixed) + '원 · 할부 ' +
      C.formatManwon(s.existing) + '원 · 시급 <span class="hl">' + C.formatWon(wage) + '</span>';
  }

  function readSettingsInputs() {
    var read = function (id, min, max) {
      var v = C.toNumber($(id).value);
      if (!isFinite(v)) v = 0;
      return Math.max(min, Math.min(max, Math.round(v)));
    };
    var prev = state.settings;
    var next = {
      salary: read('inSalary', 0, 1000000000),
      fixed: read('inFixed', 0, 1000000000),
      existing: read('inExisting', 0, 1000000000),
      hours: read('inHours', 1, 744)
    };
    state.settings = next;
    saveSettings();
    renderSettingsDerived();
    return prev.salary !== next.salary || prev.fixed !== next.fixed || prev.existing !== next.existing || prev.hours !== next.hours;
  }

  // ---------- 폼 상태 ----------
  function renderTermSelection() {
    var btns = $('termSeg').querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var m = btns[i].getAttribute('data-months');
      var active = (m === 'custom' && state.termMode === 'custom') || (m !== 'custom' && state.termMode === Number(m));
      btns[i].classList.toggle('active', active);
      btns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    var custom = $('inCustomMonths');
    custom.hidden = state.termMode !== 'custom';
  }

  function renderInterestSelection() {
    var btns = $('interestSeg').querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var active = btns[i].getAttribute('data-interest') === state.interest;
      btns[i].classList.toggle('active', active);
      btns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    $('rateRow').hidden = state.interest !== 'yes';
  }

  function currentMonths() {
    if (state.termMode === 'custom') {
      var v = C.toNumber($('inCustomMonths').value);
      return isFinite(v) ? Math.round(v) : NaN;
    }
    return Number(state.termMode);
  }

  function readForm() {
    return {
      product: $('inProduct').value.trim(),
      price: $('inPrice').value,
      months: currentMonths(),
      interest: state.interest,
      annualRate: $('inRate').value
    };
  }

  function saveForm() {
    storageSet(LS.form, {
      product: $('inProduct').value,
      price: $('inPrice').value,
      termMode: state.termMode,
      customMonths: $('inCustomMonths').value,
      interest: state.interest,
      annualRate: $('inRate').value
    });
  }

  function loadForm() {
    var saved = storageGet(LS.form);
    if (!saved || typeof saved !== 'object') return;
    if (typeof saved.product === 'string') $('inProduct').value = saved.product;
    if (saved.price !== undefined && saved.price !== '') $('inPrice').value = saved.price;
    if (saved.termMode === 'custom' || TERM_BUTTONS.indexOf(Number(saved.termMode)) !== -1) {
      state.termMode = saved.termMode === 'custom' ? 'custom' : Number(saved.termMode);
    }
    if (saved.customMonths !== undefined) $('inCustomMonths').value = saved.customMonths;
    if (saved.interest === 'yes' || saved.interest === 'none') state.interest = saved.interest;
    if (saved.annualRate !== undefined && saved.annualRate !== '') $('inRate').value = saved.annualRate;
  }

  // ---------- 오류/토스트 ----------
  var toastTimer = null;
  function showToast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1900);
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

  function renderSoundToggle() {
    var b = $('soundToggle');
    b.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
    b.textContent = state.soundOn ? '🔔 경고음 ON' : '🔔 경고음 OFF';
  }

  // ---------- 결과 렌더 ----------
  var HOURS_LABEL_DEFAULT = '매달 공짜 근무';

  function describeResult(r) {
    var mh = C.formatHours(r.monthlyHours) + '시간';
    if (r.signal === 'danger') {
      if (r.checks.hours.level === 'danger') {
        if (r.isOneTime) return '이번 달에 ' + mh + '을 공짜로 일해야 합니다. 빨간불!';
        return '매달 ' + mh + '을 공짜로 일해야 합니다. ' + r.endYear + '년 ' + r.endMonth + '월까지 묶입니다.';
      }
      if (r.checks.burden.level === 'danger') {
        if (r.remaining < 0) return '결제하면 남는 월 생활비가 마이너스입니다. 빨간불!';
        return '월급의 ' + (r.burdenRatio * 100).toFixed(1) + '%가 나갑니다. 생활비 여유가 위험 수준이에요.';
      }
      return r.months + '개월 동안 묶입니다. 너무 긴 할부예요. 빨간불!';
    }
    if (r.signal === 'caution') {
      if (r.checks.hours.level === 'caution') {
        return (r.isOneTime ? '이번 달 ' : '매달 ') + mh + ' 공짜 근무. 노란불이에요.';
      }
      if (r.checks.burden.level === 'caution') {
        return '월급의 ' + (r.burdenRatio * 100).toFixed(1) + '%가 지출로 나갑니다. 노란불이에요.';
      }
      return r.months + '개월은 조금 깁니다. 노란불이에요.';
    }
    return '지금은 결제해도 괜찮은 범위예요. 그래도 영수증으로 한 번 더 참아볼까요?';
  }

  function setCheckRow(rowId, level, valueText) {
    var row = $(rowId);
    row.setAttribute('data-level', level);
    var val = row.querySelector('.c-value');
    if (val) val.textContent = valueText;
  }

  function renderResult(r, opts) {
    opts = opts || {};
    var resultCard = $('resultCard');
    resultCard.hidden = false;
    resultCard.setAttribute('data-signal', r.signal);
    $('signalBox').setAttribute('data-signal', r.signal);

    $('signalTitle').textContent = r.signalLabel;
    $('signalDesc').textContent = describeResult(r);

    setCheckRow('checkBurden', r.checks.burden.level, (r.burdenRatio * 100).toFixed(1) + '%');
    setCheckRow('checkHours', r.checks.hours.level, C.formatHours(r.monthlyHours) + '시간');
    setCheckRow('checkTerm', r.checks.term.level, r.isOneTime ? '일시불' : r.months + '개월');
    $('checkHoursLabel').textContent = r.isOneTime ? '이번 달 공짜 근무' : HOURS_LABEL_DEFAULT;

    $('billProduct').textContent = r.product;

    // 월 납입금
    if (r.isOneTime) {
      $('billMonthly').textContent = '일시불 ' + C.formatWon(r.price);
      $('billMonthlySub').textContent = '이번 달 한 번에 결제 · 이자 없음';
    } else {
      $('billMonthly').textContent = '월 ' + C.formatWon(r.monthly);
      if (r.interest === 'yes') {
        $('billMonthlySub').textContent = '총 ' + C.formatWon(r.totalPaid) + ' · 이자 ' + C.formatWon(r.interestAmount) + ' (연 ' + r.annualRate + '%)';
      } else {
        $('billMonthlySub').textContent = '무이자 · 총 ' + C.formatWon(r.price);
      }
    }

    // 끝나는 달
    $('billEnd').textContent = r.endLabel;
    if (r.isOneTime) {
      $('billEndSub').textContent = '할부 없음 · 다음 달부터 자유';
    } else {
      var now = new Date();
      $('billEndSub').textContent = r.months + '개월 동안 · ' + now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 시작';
    }

    // 시급 환산
    $('billTotalHours').textContent = '총 ' + C.formatHours(r.totalHours) + '시간 공짜 근무';
    $('billMonthlyHoursLabel').textContent = r.isOneTime ? '이번 달' : '매달';
    $('billMonthlyHours').textContent = C.formatHours(r.monthlyHours) + '시간 공짜 근무';

    // 남은 월 생활비
    var remEl = $('billRemaining');
    remEl.textContent = C.formatWon(r.remaining);
    remEl.classList.toggle('neg', r.remaining < 0);
    if (r.remaining < 0) {
      $('billRemainingSub').textContent = '월 실수령 초과 · 생활비가 마이너스예요';
    } else {
      var daily = Math.round(r.remaining / 30);
      $('billRemainingSub').textContent = '월 실수령의 ' + (r.remainingRatio * 100).toFixed(1) + '% · 하루 약 ' + C.formatWon(daily);
    }

    // 월급 대비 지출 비율 막대
    var s = state.settings;
    var newBurden = r.isOneTime ? r.price : r.monthlyExact;
    var obligation = s.fixed + s.existing + newBurden;
    var denom = Math.max(1, s.salary, obligation);
    var wFixed = s.fixed / denom * 100;
    var wExisting = s.existing / denom * 100;
    var wAdded = newBurden / denom * 100;
    var wRemain = Math.max(0, r.remaining) / denom * 100;
    $('segFixed').style.width = wFixed.toFixed(3) + '%';
    $('segExisting').style.width = wExisting.toFixed(3) + '%';
    $('segAdded').style.width = wAdded.toFixed(3) + '%';
    var remainEl = $('segRemain');
    remainEl.style.width = wRemain.toFixed(3) + '%';
    remainEl.classList.toggle('neg', r.remaining < 0);

    $('barRatio').textContent = (r.burdenRatio * 100).toFixed(1) + '%';
    $('legendFixed').textContent = (r.shares.fixed * 100).toFixed(1) + '%';
    $('legendExisting').textContent = (r.shares.existing * 100).toFixed(1) + '%';
    $('legendAdded').textContent = (r.shares.added * 100).toFixed(1) + '%';
    $('legendRemain').textContent = (r.remainingRatio * 100).toFixed(1) + '%';

    // 위험 연출
    if (r.signal === 'danger' && !opts.silent) {
      triggerDanger();
    }
  }

  var shakeTimer = null;
  function triggerDanger() {
    var card = $('resultCard');
    var vig = $('dangerVignette');
    card.classList.remove('shake');
    vig.classList.remove('on');
    // 리플로우 강제 후 재적용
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

  // ---------- 시뮬레이션 ----------
  function runSimulation(opts) {
    opts = opts || {};
    showFormError(null);

    var settingsError = C.validateSettings(state.settings);
    if (settingsError) {
      showFormError(settingsError);
      return null;
    }

    var form = readForm();
    var price = C.toNumber(form.price);
    if (!isFinite(price) || price <= 0) {
      showFormError('가격을 0원보다 크게 입력해 주세요.');
      return null;
    }
    if (!isFinite(form.months) || form.months < 0 || form.months > 120) {
      showFormError('할부 개월을 1~120 사이로 입력해 주세요. (일시불은 0개월)');
      return null;
    }
    if (state.termMode === 'custom' && form.months < 1) {
      showFormError('직접 입력한 할부 개월은 1개월 이상이어야 합니다.');
      return null;
    }
    var rate = C.toNumber(form.annualRate);
    if (form.interest === 'yes' && (!isFinite(rate) || rate < 0 || rate > 100)) {
      showFormError('연이율을 0~100% 사이로 입력해 주세요.');
      return null;
    }

    var result = C.simulate({
      product: form.product,
      price: price,
      months: form.months,
      interest: form.interest,
      annualRate: isFinite(rate) ? rate : 15
    }, state.settings, new Date());

    state.lastResult = result;
    saveForm();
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
    $('totalSaved').textContent = C.formatWon(r.total);
    var sub = $('recordSub');
    if (r.wins === 0) {
      sub.textContent = '아직 0승 · 첫 결제를 참아보세요';
    } else {
      sub.textContent = '오늘 ' + r.todayWins + '승 · 총 ' + r.wins + '승';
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
    state.record = { total: 0, wins: 0, today: C.dateKey(new Date()), todayWins: 0 };
    saveRecord();
    renderRecord();
    disarmReset();
    showToast('방어 기록을 초기화했어요');
  }

  function recordBrake(r) {
    var rec = state.record;
    var today = C.dateKey(new Date());
    if (rec.today !== today) { rec.today = today; rec.todayWins = 0; }
    rec.total += r.price;
    rec.wins += 1;
    rec.todayWins += 1;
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
    // 종이 그림자
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(0,0,0,0.01)';
    ctx.fill();
    ctx.restore();

    // 여백 가이드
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
      ctx.font = '600 32px ' + F_MONO;
      ctx.fillStyle = sub;
      ctx.textAlign = 'left';
      ctx.fillText(label, L, y);
      ctx.font = (opts.bold ? '900 ' : '800 ') + (opts.size || 34) + 'px ' + F_SANS;
      ctx.fillStyle = ink;
      ctx.textAlign = 'right';
      ctx.fillText(value, R, y);
      ctx.textAlign = 'left';
    }

    // ---- 헤더 ----
    centerText('✦ SPLITBRAKE ✦', 128, '800 28px ' + F_MONO, sub, 2);
    centerText('참았다! 영수증', 210, '900 82px ' + F_SANS, ink);
    centerText('결제 전 3초, 오늘도 통장을 지켰습니다', 262, '600 27px ' + F_SANS, sub);
    dashed(302);

    // ---- 상품 정보 ----
    var y = 362;
    var lh = 60;
    row('상품명', truncate(data.product, 13), y); y += lh;
    row('결제 예정 금액', C.formatWon(data.price), y, { bold: true }); y += lh;
    var planText = data.isOneTime ? '일시불' : (data.months + '개월 ' + (data.interest === 'yes' ? '유이자 ' + data.annualRate + '%' : '무이자'));
    row('할부 조건', planText, y); y += lh;
    if (!data.isOneTime) {
      row('월 납입금', '월 ' + C.formatWon(data.monthly), y); y += lh;
    }
    if (!data.isOneTime && data.interest === 'yes') {
      row('총 이자', C.formatWon(data.totalPaid - data.price), y); y += lh;
    }
    row('결제', '안 함 — 참음', y, { bold: true }); y += lh;

    dashed(y + 8);

    // ---- 오늘의 1승 도장 ----
    var stampY = y + 108;
    ctx.save();
    ctx.translate(W / 2, stampY);
    ctx.rotate(-5 * Math.PI / 180);
    var stampText = '오늘의 ' + data.todayWins + '승';
    ctx.font = '900 52px ' + F_SANS;
    var stW = ctx.measureText(stampText).width + 76;
    roundRectPath(ctx, -stW / 2, -52, stW, 104, 18);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stampText, 0, 4);
    ctx.restore();

    // ---- 오늘 방어 금액 ----
    var defenseY = stampY + 132;
    centerText('오늘 ' + C.formatWon(data.price) + ' 방어!', defenseY, '900 68px ' + F_SANS, ink);

    dashed(defenseY + 46);

    // ---- 누적 ----
    var y2 = defenseY + 110;
    row('누적 방어액', C.formatWon(data.totalSaved), y2, { bold: true, size: 40 }); y2 += 62;
    row('누적 승리', data.wins + '승', y2); y2 += 62;

    dashed(y2 + 8);

    // ---- 날짜 / 바코드 ----
    var dateStr = now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate()) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    centerText(dateStr, y2 + 58, '600 30px ' + F_MONO, sub);

    // 가짜 바코드 (결정적 패턴)
    var bcY = y2 + 80, bcH = 42;
    var seed = (data.price * 31 + data.wins * 17 + now.getDate() * 7 + 12345) % 2147483647;
    var bcX = 280;
    ctx.fillStyle = ink;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    while (bcX < W - 280) {
      var bw = 3 + Math.floor(rnd() * 5) * 2;
      if (bcX + bw > W - 280) break;
      ctx.fillRect(bcX, bcY, bw, bcH);
      bcX += bw + 3 + Math.floor(rnd() * 4) * 2;
    }
    centerText('SB-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + String(data.wins).padStart(4, '0'), bcY + bcH + 24, '700 22px ' + F_MONO, sub, 1);

    // ---- 워터마크 ----
    centerText('@daily.app.lab', bottom - 46, '900 36px ' + F_SANS, ink);
    centerText('결제 전 3초 경고등 · SplitBrake', bottom - 14, '600 22px ' + F_SANS, sub);

    return canvas;
  }

  function openReceipt(r) {
    recordBrake(r);
    drawReceipt({
      product: r.product,
      price: r.price,
      months: r.months,
      isOneTime: r.isOneTime,
      interest: r.interest,
      annualRate: r.annualRate,
      monthly: r.monthly,
      totalPaid: r.totalPaid,
      todayWins: state.record.todayWins,
      totalSaved: state.record.total,
      wins: state.record.wins,
      now: new Date()
    });
    $('receiptModal').hidden = false;
    playSuccessSound();
    showToast('오늘 ' + C.formatWon(r.price) + ' 방어! 🎉');
    try { $('btnDownload').focus(); } catch (e) { /* noop */ }
  }

  function closeReceipt() {
    $('receiptModal').hidden = true;
  }

  function downloadReceipt() {
    var canvas = $('receiptCanvas');
    var now = new Date();
    var name = 'splitbrake-receipt-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(now.getHours()) + pad2(now.getMinutes()) + '.png';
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
    return {
      product: $('inProduct').value.trim() || '이름 없는 상품',
      price: Math.round(C.toNumber($('inPrice').value) || 0),
      months: currentMonths(),
      interest: state.interest,
      annualRate: Math.round(C.toNumber($('inRate').value) || 15)
    };
  }

  function sameAsLast(r) {
    if (!r) return false;
    var s = currentInputSnapshot();
    return r.product === s.product && r.price === s.price && r.months === s.months &&
      r.interest === s.interest && (r.interest !== 'yes' || r.annualRate === s.annualRate);
  }

  function onBrakeClick() {
    var r = state.lastResult;
    if (!r || !sameAsLast(r) || $('resultCard').hidden) {
      r = runSimulation({ noScroll: true });
      if (!r) return;
    }
    openReceipt(r);
  }

  // ---------- 이벤트 연결 ----------
  function bindEvents() {
    // 설정 접기/펼치기
    $('settingsToggle').addEventListener('click', function () {
      var panel = $('settingsPanel');
      var open = panel.hidden;
      panel.hidden = !open;
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    ['inSalary', 'inFixed', 'inExisting', 'inHours'].forEach(function (id) {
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
      showToast('기본 예시 값으로 되돌렸어요');
    });

    // 프리셋
    var presets = $('presetList').querySelectorAll('.preset');
    for (var i = 0; i < presets.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          $('inProduct').value = btn.getAttribute('data-product') || '';
          $('inPrice').value = btn.getAttribute('data-price') || '';
          var m = Number(btn.getAttribute('data-months') || 6);
          state.termMode = TERM_BUTTONS.indexOf(m) !== -1 ? m : 'custom';
          if (state.termMode === 'custom') $('inCustomMonths').value = m;
          state.interest = btn.getAttribute('data-interest') === 'yes' ? 'yes' : 'none';
          renderTermSelection();
          renderInterestSelection();
          runSimulation();
        });
      })(presets[i]);
    }

    // 할부 개월 버튼
    var termBtns = $('termSeg').querySelectorAll('button');
    for (var j = 0; j < termBtns.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var m = btn.getAttribute('data-months');
          if (m === 'custom') {
            state.termMode = 'custom';
            renderTermSelection();
            try { $('inCustomMonths').focus(); } catch (e) { /* noop */ }
          } else {
            state.termMode = Number(m);
            renderTermSelection();
          }
        });
      })(termBtns[j]);
    }

    $('inCustomMonths').addEventListener('input', function () {
      state.termMode = 'custom';
      var btns = $('termSeg').querySelectorAll('button');
      for (var k = 0; k < btns.length; k++) {
        var active = btns[k].getAttribute('data-months') === 'custom';
        btns[k].classList.toggle('active', active);
        btns[k].setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    });

    // 이자 토글
    var intBtns = $('interestSeg').querySelectorAll('button');
    for (var n = 0; n < intBtns.length; n++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          state.interest = btn.getAttribute('data-interest') === 'yes' ? 'yes' : 'none';
          renderInterestSelection();
        });
      })(intBtns[n]);
    }

    // 시뮬레이션
    $('btnSimulate').addEventListener('click', function () { runSimulation(); });

    // Enter로 시뮬레이션
    ['inProduct', 'inPrice', 'inCustomMonths', 'inRate'].forEach(function (id) {
      $(id).addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          runSimulation();
        }
      });
    });

    // 참았다!
    $('btnBrake').addEventListener('click', onBrakeClick);

    // 영수증 모달
    var closeEls = document.querySelectorAll('[data-close]');
    for (var q = 0; q < closeEls.length; q++) {
      closeEls[q].addEventListener('click', closeReceipt);
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('receiptModal').hidden) closeReceipt();
    });

    $('btnDownload').addEventListener('click', downloadReceipt);

    // 기록 초기화
    $('btnResetRecord').addEventListener('click', onResetClick);

    // 사운드 토글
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
      [LS.settings, LS.record, LS.sound, LS.form].forEach(storageDel);
      try { window.localStorage.clear(); } catch (e) { /* noop */ }
    }

    loadSettings();
    loadRecord();
    var snd = storageGet(LS.sound);
    state.soundOn = snd === true || snd === 'true';

    renderSettings();
    renderSoundToggle();
    renderRecord();
    renderTermSelection();
    renderInterestSelection();
    loadForm();
    renderTermSelection();
    renderInterestSelection();
    bindEvents();

    // 서비스 워커 (PWA)
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* 오프라인 캐시는 선택 */ });
      });
    }
  }

  // 테스트/디버그용 핸들
  window.SplitBrakeApp = {
    runSimulation: runSimulation,
    getLastResult: function () { return state.lastResult; },
    getState: function () { return { settings: state.settings, record: state.record, soundOn: state.soundOn, termMode: state.termMode, interest: state.interest }; },
    drawReceipt: drawReceipt,
    openReceipt: openReceipt
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
