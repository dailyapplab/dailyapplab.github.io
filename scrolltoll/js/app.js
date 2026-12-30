// 침대 릴스 통행료 (ScrollToll) — 앱 컨트롤러
// 100% 로컬: 릴스 시간·기상 시각·모드 → 뇌 배터리 청구 영수증 + 30초 방어 타이머 + Canvas 영수증 카드 PNG
(function () {
  'use strict';

  var C = window.ScrollTollCalc;

  function $(id) { return document.getElementById(id); }

  var TIMER_TOTAL = 30000;        // 30초
  var STAGE_MS = TIMER_TOTAL / 3; // 10초 × 3단계
  var RING_R = 86;
  var RING_C = 2 * Math.PI * RING_R;
  var STORAGE_KEY = 'scrolltoll_defense_v1';

  var STAGES = [
    { label: '1단계 · 폰 꽂기' },
    { label: '2단계 · 숨 내쉬기' },
    { label: '3단계 · 눈 감기' }
  ];

  var TIER_STYLE = {
    free:  { color: '#15803D', soft: '#DCFCE7', band: '#16A34A', bandInk: '#FFFFFF' },
    t1:    { color: '#3F6212', soft: '#ECFCCB', band: '#65A30D', bandInk: '#FFFFFF' },
    t2:    { color: '#B45309', soft: '#FEF3C7', band: '#F59E0B', bandInk: '#2A1C00' },
    fine:  { color: '#C2410C', soft: '#FFEDD5', band: '#EA580C', bandInk: '#FFFFFF' },
    seize: { color: '#B91C1C', soft: '#FEE2E2', band: '#DC2626', bandInk: '#FFFFFF' }
  };

  var state = {
    reelMinutes: C.DEFAULT_REEL,
    wakeMinutes: C.DEFAULT_WAKE,
    modeKey: C.DEFAULT_MODE,
    defended: false,
    lastResult: null,
    timer: {
      running: false,
      remaining: TIMER_TOTAL,
      endAt: 0,
      raf: 0
    }
  };

  var el = {
    app: $('app'),
    hookReel: $('hookReel'),
    hookBattery: $('hookBattery'),
    reelValue: $('reelValue'),
    reelSub: $('reelSub'),
    reelRange: $('reelRange'),
    reelChips: $('reelChips'),
    wakeTime: $('wakeTime'),
    wakeChips: $('wakeChips'),
    modeSeg: $('modeSeg'),
    receipt: $('receipt'),
    rNo: $('rNo'),
    rBandWord: $('rBandWord'),
    rTier: $('rTier'),
    rBattery: $('rBattery'),
    rHeroSub: $('rHeroSub'),
    rReason: $('rReason'),
    rIdealBed: $('rIdealBed'),
    rReel: $('rReel'),
    rMode: $('rMode'),
    rDelay: $('rDelay'),
    rAsleep: $('rAsleep'),
    rWake: $('rWake'),
    rRealSleep: $('rRealSleep'),
    rEff: $('rEff'),
    rLegendReel: $('rLegendReel'),
    rShots: $('rShots'),
    rCoffeeCost: $('rCoffeeCost'),
    rMonthly: $('rMonthly'),
    rDefenseLine: $('rDefenseLine'),
    rIssued: $('rIssued'),
    stampDate: $('stampDate'),
    stampDate2: $('stampDate2'),
    curveSvg: $('curveSvg'),
    btnCard: $('btnCard'),
    timerCard: $('timerCard'),
    ringFg: $('ringFg'),
    timerClock: $('timerClock'),
    timerStageLabel: $('timerStageLabel'),
    stageItems: document.querySelectorAll('.stage-item'),
    calmNote: $('calmNote'),
    btnTimerToggle: $('btnTimerToggle'),
    btnTimerReset: $('btnTimerReset'),
    timerHint: $('timerHint'),
    defenseRecord: $('defenseRecord'),
    stamp: $('stamp'),
    cardModal: $('cardModal'),
    cardCanvas: $('cardCanvas'),
    btnDownload: $('btnDownload'),
    toast: $('toast')
  };

  var toastTimer = 0;

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2600);
  }

  function pad2(n) { return C.pad2(n); }
  function todayKey(now) {
    var d = now || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function todayLabel(now) {
    var d = now || new Date();
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }
  function timeHM(now) {
    var d = now || new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function issuedLabel(now) {
    return todayLabel(now) + ' ' + timeHM(now);
  }

  /* ---------------- 오늘 방어 기록 (localStorage) ---------------- */
  function loadRecord() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj || obj.date !== todayKey()) return null;
      if (!Array.isArray(obj.times)) obj.times = [];
      return obj;
    } catch (e) { return null; }
  }

  function saveDefense(now) {
    var rec = loadRecord() || { date: todayKey(now), times: [] };
    rec.times.push(timeHM(now));
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(rec)); } catch (e) { /* noop */ }
    return rec;
  }

  function clearRecord() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* noop */ }
  }

  function renderRecord() {
    var rec = loadRecord();
    if (rec && rec.times.length) {
      el.defenseRecord.textContent = '오늘 방어 성공 ' + rec.times.length + '회 · 마지막 ' + rec.times[rec.times.length - 1];
      el.defenseRecord.dataset.has = '1';
    } else {
      el.defenseRecord.textContent = '오늘 방어 기록 · 아직 없음';
      el.defenseRecord.dataset.has = '0';
    }
  }

  /* ---------------- URL 파라미터 (?r=40&w=420&m=bright) ---------------- */
  function hasMode(key) {
    for (var i = 0; i < C.MODES.length; i++) if (C.MODES[i].key === key) return true;
    return false;
  }

  function initFromParams() {
    try {
      var p = new URLSearchParams(location.search);
      var r = p.get('r');
      if (r !== null && /^\d{1,3}$/.test(r)) state.reelMinutes = C.clamp(Number(r), C.REEL_MIN, C.REEL_MAX);
      var w = p.get('w');
      if (w !== null && /^\d{1,4}$/.test(w)) state.wakeMinutes = C.clamp(Number(w), 0, 1439) % 1440;
      var m = p.get('m');
      if (m && hasMode(m)) state.modeKey = m;
    } catch (e) { /* noop */ }
  }

  /* ---------------- 입력 UI 생성 ---------------- */
  function buildControls() {
    C.REEL_CHIPS.forEach(function (min) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'reel-chip';
      b.dataset.min = String(min);
      b.textContent = min + '분';
      b.addEventListener('click', function () {
        state.reelMinutes = min;
        renderAll();
      });
      el.reelChips.appendChild(b);
    });

    C.WAKE_CHIPS.forEach(function (min) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'time-chip';
      b.dataset.min = String(min);
      b.textContent = C.clock(min);
      b.addEventListener('click', function () {
        state.wakeMinutes = min;
        renderAll();
      });
      el.wakeChips.appendChild(b);
    });

    C.MODES.forEach(function (md) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mode-btn';
      b.dataset.mode = md.key;
      b.setAttribute('aria-label', md.label + ' — ' + md.note);
      var ic = document.createElement('span');
      ic.className = 'm-ic';
      ic.setAttribute('aria-hidden', 'true');
      ic.textContent = md.icon;
      var sh = document.createElement('span');
      sh.className = 'm-short';
      sh.textContent = md.short;
      var sm = document.createElement('small');
      sm.textContent = md.note;
      b.appendChild(ic);
      b.appendChild(sh);
      b.appendChild(sm);
      b.addEventListener('click', function () {
        state.modeKey = md.key;
        renderAll();
      });
      el.modeSeg.appendChild(b);
    });
  }

  /* ---------------- 뇌 배터리 회복 곡선 SVG ---------------- */
  function renderCurve(r) {
    var W = 640, H = 260, padL = 34, padR = 16, padT = 22, padB = 34;
    var pw = W - padL - padR, ph = H - padT - padB;
    var TMAX = C.SLEEP_NEED;
    function X(t) { return padL + (t / TMAX) * pw; }
    function Y(v) { return padT + ph * (1 - v / 100); }
    function toPath(pts) {
      return pts.map(function (p, i) {
        return (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.v).toFixed(1);
      }).join(' ');
    }

    var baseD = toPath(r.curveBaseline);
    var selD = toPath(r.curveSelected);
    var areaD = selD + ' L' + X(TMAX).toFixed(1) + ' ' + Y(0).toFixed(1) +
      ' L' + X(0).toFixed(1) + ' ' + Y(0).toFixed(1) + ' Z';

    var svg = '';

    // 릴스 구간 · 입면 지연 구간 배경
    var reelEnd = r.reelMinutes;
    var sleepStart = r.reelMinutes + r.delayMin;
    svg += '<rect x="' + X(0).toFixed(1) + '" y="' + padT + '" width="' + (X(reelEnd) - X(0)).toFixed(1) +
      '" height="' + (Y(0) - padT).toFixed(1) + '" fill="#DC2626" fill-opacity="0.07"/>';
    svg += '<rect x="' + X(reelEnd).toFixed(1) + '" y="' + padT + '" width="' + (X(sleepStart) - X(reelEnd)).toFixed(1) +
      '" height="' + (Y(0) - padT).toFixed(1) + '" fill="#6B7280" fill-opacity="0.11"/>';

    // 가로 눈금
    [0, 50, 100].forEach(function (v) {
      svg += '<line x1="' + padL + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - padR) +
        '" y2="' + Y(v).toFixed(1) + '" stroke="#C9CBD1" stroke-width="' + (v === 0 ? 1.6 : 1) + '"' +
        (v === 0 ? '' : ' stroke-dasharray="3 5"') + '/>';
      svg += '<text x="' + (padL - 6) + '" y="' + (Y(v) + 4).toFixed(1) +
        '" text-anchor="end" font-size="13" font-weight="700" fill="#8A8F9A">' + v + '</text>';
    });

    // 시간 축 눈금 (90분 간격)
    [0, 90, 180, 270, 360, 450].forEach(function (t, idx) {
      var xx = X(t);
      var anchor = idx === 0 ? 'start' : (t === TMAX ? 'end' : 'middle');
      svg += '<line x1="' + xx.toFixed(1) + '" y1="' + padT + '" x2="' + xx.toFixed(1) + '" y2="' +
        Y(0).toFixed(1) + '" stroke="#DADCE1" stroke-width="1"/>';
      svg += '<text x="' + xx.toFixed(1) + '" y="' + (H - 9) + '" text-anchor="' + anchor +
        '" font-size="14" font-weight="700" fill="#6B707C">' + C.clock(r.idealBedMinutes + t) + '</text>';
    });

    // 구간 라벨
    var reelW = X(reelEnd) - X(0);
    if (reelW >= 34) {
      svg += '<text x="' + ((X(0) + X(reelEnd)) / 2).toFixed(1) + '" y="' + (padT + 14) +
        '" text-anchor="middle" font-size="12" font-weight="800" fill="#B91C1C">릴스 ' + r.reelMinutes + '분</text>';
    }
    if (X(sleepStart) < W - 90) {
      svg += '<text x="' + (X(sleepStart) + 5).toFixed(1) + '" y="' + (padT + 14) +
        '" text-anchor="start" font-size="11.5" font-weight="800" fill="#6B7280">잠든 ' + r.asleepClock + '</text>';
    }

    // 영역 · 곡선
    svg += '<path d="' + areaD + '" style="fill: var(--grade); fill-opacity: 0.08;"/>';
    svg += '<path d="' + baseD + '" fill="none" stroke="#6B7280" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/>';
    svg += '<path d="' + selD + '" fill="none" style="stroke: var(--grade);" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>';

    // 잠든 시각 표시선
    svg += '<line x1="' + X(sleepStart).toFixed(1) + '" y1="' + padT + '" x2="' + X(sleepStart).toFixed(1) + '" y2="' +
      Y(0).toFixed(1) + '" style="stroke: var(--grade);" stroke-width="1.6" stroke-dasharray="3 4" opacity="0.7"/>';

    // 끝점 (기상 시각) 마커 + 라벨
    var bx = X(TMAX), by = Y(r.baselineBattery);
    svg += '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="6" fill="#6B7280" stroke="#F7F5EE" stroke-width="2.5"/>';
    svg += '<text x="' + (bx - 2).toFixed(1) + '" y="' + (by - 11).toFixed(1) +
      '" text-anchor="end" font-size="15" font-weight="900" fill="#6B7280" stroke="#F7F5EE" stroke-width="4" stroke-linejoin="round" paint-order="stroke">' +
      r.baselineBattery + '%</text>';

    var sx = X(TMAX), sy = Y(r.battery);
    svg += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="8" style="fill: var(--grade);" stroke="#F7F5EE" stroke-width="3"/>';
    var lblY = sy + 22;
    if (lblY > Y(0) - 4) lblY = sy - 12;
    svg += '<text x="' + (sx - 2).toFixed(1) + '" y="' + lblY.toFixed(1) +
      '" text-anchor="end" font-size="17" font-weight="900" style="fill: var(--grade);" stroke="#F7F5EE" stroke-width="4.5" stroke-linejoin="round" paint-order="stroke">' +
      r.battery + '%</text>';

    el.curveSvg.innerHTML = svg;
    el.curveSvg.setAttribute('aria-label',
      '시간대별 뇌 배터리 회복 곡선. ' + r.idealBedClock + ' 권장 취침, 릴스 ' + r.reelMinutes + '분 뒤 ' +
      r.asleepClock + '에 잠들어 ' + r.wakeClock + ' 기상. 릴스 0분이면 ' + r.baselineBattery + '%, 릴스 ' +
      r.reelMinutes + '분이면 ' + r.battery + '%.');
  }

  /* ---------------- 메인 렌더 ---------------- */
  function heroSub(r) {
    if (r.diffFromBaseline > 0) {
      return '릴스 0분이면 ' + r.baselineBattery + '% · -' + r.diffFromBaseline + '%p 더 깎임';
    }
    return '릴스 0분이면 ' + r.baselineBattery + '%';
  }

  function renderAll() {
    var r = C.compute({
      reelMinutes: state.reelMinutes,
      wakeMinutes: state.wakeMinutes,
      modeKey: state.modeKey
    });
    state.lastResult = r;

    el.app.dataset.defended = state.defended ? '1' : '0';
    el.receipt.dataset.defended = state.defended ? '1' : '0';

    // 3초 훅
    el.hookReel.textContent = r.reelLabel;
    el.hookBattery.textContent = r.batteryLossLabel;

    // 슬라이더
    el.reelValue.textContent = String(r.reelMinutes);
    el.reelRange.value = String(r.reelMinutes);
    el.reelRange.setAttribute('aria-valuetext', r.reelLabel);
    var pct = ((r.reelMinutes - C.REEL_MIN) / (C.REEL_MAX - C.REEL_MIN)) * 100;
    el.reelRange.style.setProperty('--fill', pct.toFixed(1) + '%');
    el.reelSub.textContent = r.reelMinutes === 40 ? '기본값 40분 · 슬라이더를 밀거나 칩을 탭' : '슬라이더를 밀거나 칩을 탭';

    Array.prototype.forEach.call(el.reelChips.children, function (b) {
      var on = Number(b.dataset.min) === r.reelMinutes;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    // 기상 시각
    el.wakeTime.value = r.wakeClock;
    Array.prototype.forEach.call(el.wakeChips.children, function (b) {
      var on = Number(b.dataset.min) === r.wakeMinutes;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    // 모드
    Array.prototype.forEach.call(el.modeSeg.children, function (b) {
      var on = b.dataset.mode === r.modeKey;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    // 영수증
    el.receipt.dataset.tier = r.tierKey;
    el.rBandWord.textContent = '뇌 배터리 ' + r.batteryLossLabel;
    el.rTier.textContent = r.tierLabel;
    el.rBattery.textContent = String(r.battery);
    el.rHeroSub.textContent = heroSub(r);
    el.rReason.textContent = r.reason;
    el.rIdealBed.textContent = r.idealBedClock;
    el.rReel.textContent = r.reelLabel;
    el.rMode.textContent = r.modeLabel;
    el.rDelay.textContent = r.delayMin + '분';
    el.rAsleep.textContent = r.asleepClock;
    el.rWake.textContent = r.wakeClock;
    el.rRealSleep.textContent = r.realSleepLabel;
    el.rEff.textContent = r.effLossPct + '%';
    el.rLegendReel.textContent = r.reelLabel;
    el.rShots.textContent = r.shots.toFixed(1);
    el.rCoffeeCost.textContent = r.coffeeCostLabel;
    el.rMonthly.textContent = '이 페이스로 한 달(20일)이면 ' + r.monthlyCostLabel + ' · 잃은 잠은 커피로 되돌리는 셈';
    el.rDefenseLine.textContent = state.defended ? '✓ 취침 방어 성공 — 추가 청구 ₩0' : r.defenseLine;

    var now = new Date();
    var mmdd = pad2(now.getMonth() + 1) + pad2(now.getDate());
    el.rNo.textContent = '제 ' + mmdd + '-' + r.batteryLoss + '호';
    el.rIssued.textContent = '발행 ' + issuedLabel(now) + ' · NO.ST-' + mmdd + '-' + r.batteryLoss + ' · 100% 기기 안 계산';
    el.stampDate.textContent = todayLabel(now);
    el.stampDate2.textContent = todayLabel(now);

    renderCurve(r);

    if (!el.cardModal.hidden) drawCard(r, now);
  }

  /* ---------------- 30초 방어 타이머 ---------------- */
  function stageFromRemaining(remaining) {
    if (state.defended) return 2;
    var elapsed = TIMER_TOTAL - remaining;
    return Math.max(0, Math.min(2, Math.floor(elapsed / STAGE_MS)));
  }

  function timeLabel(ms) {
    var sec = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + pad2(s);
  }

  function setCalming(on) {
    document.body.classList.toggle('calming', on);
    el.calmNote.textContent = on
      ? '화면을 어둡게 줄였어요 · 지금은 폰 대신 눈을 감아요.'
      : '시작하면 화면이 어두운 진정 톤으로 바뀌어요.';
  }

  function updateTimerUI() {
    var t = state.timer;
    var remaining = state.defended ? 0 : Math.max(0, t.remaining);
    var ratio = remaining / TIMER_TOTAL;
    el.ringFg.style.strokeDasharray = RING_C.toFixed(2);
    el.ringFg.style.strokeDashoffset = (RING_C * (1 - ratio)).toFixed(2);
    el.timerClock.textContent = timeLabel(remaining);

    var idx = stageFromRemaining(remaining);
    if (state.defended) {
      el.timerStageLabel.textContent = '취침 방어 성공';
    } else if (t.running) {
      el.timerStageLabel.textContent = STAGES[idx].label;
    } else if (remaining === TIMER_TOTAL) {
      el.timerStageLabel.textContent = '준비';
    } else {
      el.timerStageLabel.textContent = STAGES[idx].label + ' · 멈춤';
    }

    Array.prototype.forEach.call(el.stageItems, function (item) {
      var i = Number(item.dataset.stage);
      var idle = !state.defended && remaining === TIMER_TOTAL;
      var done = state.defended || (!idle && i < idx);
      var active = state.defended ? false : (idle ? i === 0 : i === idx);
      item.classList.toggle('done', done);
      item.classList.toggle('active', active);
    });

    if (state.defended) {
      el.btnTimerToggle.textContent = '✓ 취침 방어 성공';
      el.btnTimerToggle.disabled = true;
      el.btnTimerToggle.classList.remove('running');
      el.timerHint.innerHTML = '방어 성공! 영수증에 <b>‘취침 방어 성공’</b> 도장이 찍혔어요. 오늘은 여기서 폰 내려놓기.';
    } else if (t.running) {
      el.btnTimerToggle.textContent = '⏸ 잠깐 멈추기';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.add('running');
      el.timerHint.innerHTML = '30초를 끝내면 영수증에 <b>‘취침 방어 성공’</b> 도장이 쾅 찍혀요.';
    } else if (t.remaining < TIMER_TOTAL) {
      el.btnTimerToggle.textContent = '▶ 계속하기';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.remove('running');
    } else {
      el.btnTimerToggle.textContent = '▶ 지금 폰 충전기에 꽂고 눈 감기';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.remove('running');
      el.timerHint.innerHTML = '30초를 끝내면 영수증에 <b>‘취침 방어 성공’</b> 도장이 쾅 찍혀요.';
    }
  }

  function nowMs() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function tick() {
    var t = state.timer;
    if (!t.running) return;
    t.remaining = Math.max(0, t.endAt - nowMs());
    if (t.remaining <= 0) {
      completeTimer();
      return;
    }
    updateTimerUI();
    t.raf = requestAnimationFrame(tick);
  }

  function startTimer() {
    var t = state.timer;
    if (state.defended) return;
    if (t.running) return;
    if (t.remaining <= 0) t.remaining = TIMER_TOTAL;
    t.endAt = nowMs() + t.remaining;
    t.running = true;
    setCalming(true);
    updateTimerUI();
    t.raf = requestAnimationFrame(tick);
  }

  function pauseTimer() {
    var t = state.timer;
    if (!t.running) return;
    t.remaining = Math.max(0, t.endAt - nowMs());
    t.running = false;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    setCalming(false);
    updateTimerUI();
  }

  function completeTimer() {
    var t = state.timer;
    t.running = false;
    t.remaining = 0;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    state.defended = true;
    setCalming(false);
    saveDefense(new Date());
    renderRecord();

    el.timerCard.classList.remove('paid');
    void el.timerCard.offsetWidth;
    el.timerCard.classList.add('paid');

    renderAll();
    updateTimerUI();
    showToast('취침 방어 성공! 30초 완료 — 영수증에 도장이 찍혔어요');
  }

  function resetTimer(silent) {
    var t = state.timer;
    t.running = false;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    t.remaining = TIMER_TOTAL;
    state.defended = false;
    setCalming(false);
    clearRecord();
    renderRecord();
    el.timerCard.classList.remove('paid');
    renderAll();
    updateTimerUI();
    if (!silent) showToast('타이머와 오늘 방어 기록을 리셋했어요');
  }

  /* ---------------- 영수증 카드 캔버스 (1080×1440) ---------------- */
  var F_SANS = '"Pretendard Variable", Pretendard, "Noto Sans CJK KR", "Apple SD Gothic Neo", "NanumGothic", sans-serif';
  var F_MONO = '"SF Mono", ui-monospace, Menlo, Consolas, "Noto Sans Mono CJK KR", monospace';

  function roundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawStamp(c, cx, cy, dateStr, scale) {
    c.save();
    c.translate(cx, cy);
    if (scale) c.scale(scale, scale);
    c.rotate(-12 * Math.PI / 180);
    c.globalAlpha = 0.92;
    c.strokeStyle = '#15803D';
    c.fillStyle = '#15803D';
    c.lineWidth = 10;
    c.beginPath();
    c.arc(0, 0, 116, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 3.6;
    c.beginPath();
    c.arc(0, 0, 96, 0, Math.PI * 2);
    c.stroke();

    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.font = '900 46px ' + F_SANS;
    c.fillText('취침 방어', 0, -8);
    c.fillText('성공', 0, 40);
    c.font = '800 19px ' + F_SANS;
    c.fillText('30초 완료', 0, 66);
    c.font = '700 15px ' + F_MONO;
    c.fillText(dateStr, 0, 86);

    // 도장 잉크 빠진 점
    var seed = 88231;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    c.globalAlpha = 1;
    c.fillStyle = '#f1efe8';
    for (var i = 0; i < 36; i++) {
      var ang = rnd() * Math.PI * 2;
      var dist = Math.sqrt(rnd()) * 106;
      var rad = 1.2 + rnd() * 3.4;
      c.beginPath();
      c.ellipse(Math.cos(ang) * dist, Math.sin(ang) * dist, rad * 1.6, rad, ang, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function wrapLines(c, text, maxWidth, font) {
    c.font = font;
    var words = text.split(' ');
    var lines = [], cur = '';
    function pushCur() { if (cur) { lines.push(cur); cur = ''; } }
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var test = cur ? cur + ' ' + w : w;
      if (c.measureText(test).width <= maxWidth) {
        cur = test;
      } else {
        pushCur();
        if (c.measureText(w).width <= maxWidth) {
          cur = w;
        } else {
          var part = '';
          for (var k = 0; k < w.length; k++) {
            if (c.measureText(part + w[k]).width > maxWidth) { lines.push(part); part = ''; }
            part += w[k];
          }
          cur = part;
        }
      }
    }
    pushCur();
    return lines.length ? lines : [''];
  }

  function drawCard(r, now) {
    var canvas = el.cardCanvas;
    var c = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var G = TIER_STYLE[r.tierKey] || TIER_STYLE.t2;
    var ink = '#17181C', sub = '#5B606C', lineCol = '#9A9DA6';
    var mmdd = pad2(now.getMonth() + 1) + pad2(now.getDate());
    var noStr = 'NO.ST-' + mmdd + '-' + r.batteryLoss;

    c.clearRect(0, 0, W, H);

    // 종이 바탕
    var bgGrad = c.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#FCFBF7');
    bgGrad.addColorStop(1, '#F1EFE7');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, W, H);

    // 상단 청구 밴드
    c.fillStyle = G.band;
    c.fillRect(0, 0, W, 300);

    c.textBaseline = 'alphabetic';

    function centerText(text, y, font, fill, spacing) {
      c.font = font;
      c.fillStyle = fill;
      if (!spacing) {
        c.textAlign = 'center';
        c.fillText(text, W / 2, y);
        c.textAlign = 'left';
        return;
      }
      var widths = [], total = 0;
      for (var i = 0; i < text.length; i++) {
        var w = c.measureText(text[i]).width;
        widths.push(w);
        total += w + (i < text.length - 1 ? spacing : 0);
      }
      var cx = (W - total) / 2;
      c.textAlign = 'left';
      for (var j = 0; j < text.length; j++) {
        c.fillText(text[j], cx, y);
        cx += widths[j] + spacing;
      }
    }

    function dashed(y) {
      c.save();
      c.strokeStyle = lineCol;
      c.lineWidth = 3;
      c.setLineDash([12, 9]);
      c.beginPath();
      c.moveTo(64, y);
      c.lineTo(W - 64, y);
      c.stroke();
      c.restore();
    }

    function row(label, value, y) {
      c.font = '600 27px ' + F_SANS;
      c.fillStyle = sub;
      c.textAlign = 'left';
      c.fillText(label, 64, y);
      c.font = '800 30px ' + F_SANS;
      c.fillStyle = ink;
      c.textAlign = 'right';
      c.fillText(value, W - 64, y);
      c.textAlign = 'left';
    }

    // ---- 밴드 ----
    c.save();
    c.globalAlpha = 0.85;
    c.font = '700 25px ' + F_MONO;
    c.fillStyle = G.bandInk;
    c.textAlign = 'left';
    c.fillText('✦ 침대 릴스 통행료 · SCROLLTOLL ✦', 64, 70);
    c.textAlign = 'right';
    c.fillText(noStr, W - 64, 70);
    c.restore();

    centerText('오 늘 아 침 청 구', 140, '800 26px ' + F_SANS, G.bandInk, 14);

    var bandText = '뇌 배터리 ' + r.batteryLossLabel;
    var bandFont = '900 94px ' + F_SANS;
    c.font = bandFont;
    var gw = c.measureText(bandText).width;
    if (gw > W - 130) {
      bandFont = '900 ' + Math.floor(94 * (W - 130) / gw) + 'px ' + F_SANS;
    }
    centerText(bandText, 236, bandFont, G.bandInk);

    // 등급 알약
    c.font = '800 24px ' + F_SANS;
    var tierW = c.measureText(r.tierLabel).width + 44;
    c.save();
    roundRectPath(c, (W - tierW) / 2, 258, tierW, 34, 17);
    c.strokeStyle = G.bandInk;
    c.lineWidth = 2.4;
    c.stroke();
    c.fillStyle = G.bandInk;
    c.textAlign = 'center';
    c.fillText(r.tierLabel, W / 2, 284);
    c.restore();

    // ---- 히어로 (왼쪽 정렬) ----
    var x0 = 64;
    c.textAlign = 'left';
    c.font = '600 27px ' + F_SANS;
    c.fillStyle = sub;
    c.fillText('오늘 아침 뇌 배터리 잔량', x0, 356);

    c.font = '900 104px ' + F_SANS;
    c.fillStyle = ink;
    var batText = r.battery + '%';
    var bw = c.measureText(batText).width;
    if (bw > 520) {
      c.font = '900 ' + Math.floor(104 * 520 / bw) + 'px ' + F_SANS;
    }
    c.fillText(batText, x0, 454);

    c.font = '900 32px ' + F_SANS;
    c.fillStyle = G.color;
    c.fillText(heroSub(r), x0, 506);

    // 이유
    var reasonFont = '700 28px ' + F_SANS;
    var rLines = wrapLines(c, r.reason, 952, reasonFont);
    var ry = 560;
    c.font = reasonFont;
    c.fillStyle = ink;
    c.textAlign = 'left';
    for (var i = 0; i < rLines.length; i++) {
      c.fillText(rLines[i], x0, ry + i * 40);
    }
    var afterReason = ry + (rLines.length - 1) * 40;

    // ---- 행 목록 ----
    var rule1 = afterReason + 28;
    dashed(rule1);
    var rowY = rule1 + 40, lh = 37;
    row('권장 취침 시각 (7시간 30분 전)', r.idealBedClock, rowY);
    row('릴스 시청 시간', r.reelLabel, rowY + lh);
    row('취침 직전 모드', r.modeLabel, rowY + lh * 2);
    row('추정 입면 지연', r.delayMin + '분', rowY + lh * 3);
    row('실제 잠든 시각 (추정)', r.asleepClock, rowY + lh * 4);
    row('목표 기상 시각', r.wakeClock, rowY + lh * 5);
    row('예상 실수면 시간', r.realSleepLabel, rowY + lh * 6);
    row('추정 수면 효율 손실', r.effLossPct + '%', rowY + lh * 7);
    var rule2 = rowY + lh * 7 + 26;
    dashed(rule2);

    // ---- 회복 곡선 ----
    var headY = rule2 + 36;
    c.font = '800 25px ' + F_SANS;
    c.fillStyle = ink;
    c.textAlign = 'left';
    c.fillText('시간대별 뇌 배터리 회복 곡선', 64, headY);
    c.font = '700 19px ' + F_SANS;
    c.fillStyle = sub;
    c.textAlign = 'right';
    c.fillText('- - 릴스 0분    — 릴스 ' + r.reelLabel, W - 64, headY);
    c.textAlign = 'left';

    var chartX = 64, chartY = headY + 8, chartW = W - 128, chartH = 156;
    var padL = 42, padR = 10, padT = 12, padB = 28;
    var px0 = chartX + padL, px1 = chartX + chartW - padR;
    var py0 = chartY + padT, py1 = chartY + chartH - padB;
    function CX(t) { return px0 + (t / C.SLEEP_NEED) * (px1 - px0); }
    function CY(v) { return py0 + (1 - v / 100) * (py1 - py0); }

    var reelEnd = r.reelMinutes;
    var sleepStart = r.reelMinutes + r.delayMin;
    c.save();
    c.fillStyle = 'rgba(220,38,38,0.08)';
    c.fillRect(CX(0), py0, CX(reelEnd) - CX(0), py1 - py0);
    c.fillStyle = 'rgba(107,114,128,0.12)';
    c.fillRect(CX(reelEnd), py0, CX(sleepStart) - CX(reelEnd), py1 - py0);
    c.restore();

    [0, 50, 100].forEach(function (v) {
      c.save();
      c.strokeStyle = '#C9CBD1';
      c.lineWidth = v === 0 ? 2 : 1.2;
      if (v !== 0) c.setLineDash([5, 7]);
      c.beginPath();
      c.moveTo(px0, CY(v));
      c.lineTo(px1, CY(v));
      c.stroke();
      c.restore();
      c.font = '700 15px ' + F_SANS;
      c.fillStyle = '#8A8F9A';
      c.textAlign = 'right';
      c.fillText(String(v), px0 - 8, CY(v) + 5);
    });

    [0, 90, 180, 270, 360, 450].forEach(function (t, idx) {
      var xx = CX(t);
      c.save();
      c.strokeStyle = '#DADCE1';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(xx, py0);
      c.lineTo(xx, py1);
      c.stroke();
      c.restore();
      c.font = '700 15px ' + F_SANS;
      c.fillStyle = '#6B707C';
      c.textAlign = idx === 0 ? 'left' : (t === 450 ? 'right' : 'center');
      c.fillText(C.clock(r.idealBedMinutes + t), xx, py1 + 22);
    });
    c.textAlign = 'left';

    function tracePath(pts) {
      c.beginPath();
      for (var k = 0; k < pts.length; k++) {
        if (k === 0) c.moveTo(CX(pts[k].t), CY(pts[k].v));
        else c.lineTo(CX(pts[k].t), CY(pts[k].v));
      }
    }

    // 영역
    c.save();
    tracePath(r.curveSelected);
    c.lineTo(CX(C.SLEEP_NEED), CY(0));
    c.lineTo(CX(0), CY(0));
    c.closePath();
    c.globalAlpha = 0.10;
    c.fillStyle = G.color;
    c.fill();
    c.restore();

    // 기준(릴스 0분) 점선
    c.save();
    c.strokeStyle = '#6B7280';
    c.lineWidth = 3.5;
    c.setLineDash([9, 8]);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    tracePath(r.curveBaseline);
    c.stroke();
    c.restore();

    // 선택 곡선 실선
    c.save();
    c.strokeStyle = G.color;
    c.lineWidth = 6;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    tracePath(r.curveSelected);
    c.stroke();
    c.restore();

    // 잠든 시각 선
    c.save();
    c.strokeStyle = G.color;
    c.lineWidth = 1.6;
    c.setLineDash([4, 5]);
    c.globalAlpha = 0.75;
    c.beginPath();
    c.moveTo(CX(sleepStart), py0);
    c.lineTo(CX(sleepStart), py1);
    c.stroke();
    c.restore();

    // 끝점 마커 + % (라벨은 점 왼쪽에 붙여 범례와 겹치지 않게)
    var by = CY(r.baselineBattery);
    c.beginPath();
    c.fillStyle = '#6B7280';
    c.arc(CX(C.SLEEP_NEED), by, 8, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#F7F5EE';
    c.stroke();
    c.font = '900 21px ' + F_SANS;
    c.textAlign = 'right';
    c.lineJoin = 'round';
    c.lineWidth = 5;
    c.strokeStyle = '#F7F5EE';
    c.strokeText(r.baselineBattery + '%', CX(C.SLEEP_NEED) - 16, by + 7);
    c.fillStyle = '#6B7280';
    c.fillText(r.baselineBattery + '%', CX(C.SLEEP_NEED) - 16, by + 7);

    var sy = CY(r.battery);
    c.beginPath();
    c.fillStyle = G.color;
    c.arc(CX(C.SLEEP_NEED), sy, 10, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3.5;
    c.strokeStyle = '#F7F5EE';
    c.stroke();
    c.font = '900 23px ' + F_SANS;
    c.lineWidth = 5;
    c.strokeStyle = '#F7F5EE';
    c.strokeText(r.battery + '%', CX(C.SLEEP_NEED) - 16, sy + 26);
    c.fillStyle = G.color;
    c.fillText(r.battery + '%', CX(C.SLEEP_NEED) - 16, sy + 26);
    c.textAlign = 'left';

    // ---- 추가 커피값 청구서 박스 ----
    var boxY = chartY + chartH + 6;
    var boxH = 104;
    c.save();
    roundRectPath(c, 64, boxY, W - 128, boxH, 18);
    c.fillStyle = '#17181C';
    c.fill();
    c.restore();

    c.font = '800 20px ' + F_SANS;
    c.fillStyle = '#C8FF3D';
    c.textAlign = 'left';
    c.fillText('추가 커피값 청구서', 92, boxY + 32);

    c.font = '700 26px ' + F_SANS;
    c.fillStyle = '#D5DAE3';
    c.fillText('아메리카노 ' + r.shots.toFixed(1) + '잔 환산', 92, boxY + 70);

    c.font = '900 42px ' + F_SANS;
    c.fillStyle = '#FFFFFF';
    c.textAlign = 'right';
    c.fillText(r.coffeeCostLabel, W - 92, boxY + 70);
    c.textAlign = 'left';

    c.font = '600 19px ' + F_SANS;
    c.fillStyle = '#AEB6C2';
    c.fillText('이 페이스로 한 달(20일)이면 ' + r.monthlyCostLabel + ' · 잃은 잠은 커피로 되돌리는 셈', 92, boxY + 94);

    // ---- 푸터 ----
    var footY = boxY + boxH;
    centerText('@l.siheon_ · 제일 쉬운 웰니스', footY + 36, '900 26px ' + F_SANS, ink);
    centerText('발행 ' + issuedLabel(now) + ' · ' + noStr + ' · 100% 기기 안 계산',
      footY + 64, '700 17px ' + F_MONO, sub);
    centerText('재미와 습관 관리를 위한 추정치이며 의학적 진단이 아닙니다.',
      footY + 90, '600 18px ' + F_SANS, sub);
    centerText('dailyapplab.github.io/scrolltoll', footY + 114, '600 16px ' + F_MONO, sub);

    // ---- 취침 방어 성공 도장 ----
    if (state.defended) drawStamp(c, 920, 410, todayLabel(now), 0.86);

    return canvas;
  }

  function openCard() {
    var r = state.lastResult || C.compute(state);
    drawCard(r, new Date());
    el.cardModal.hidden = false;
    showToast(state.defended ? '취침 방어 성공 도장이 찍힌 영수증이에요 · 이미지로 저장해 보세요' : '영수증 카드가 뽑혔어요 · 이미지로 저장해 보세요');
    try { el.btnDownload.focus(); } catch (e) { /* noop */ }
  }

  function closeCard() {
    el.cardModal.hidden = true;
  }

  function downloadCard() {
    var canvas = el.cardCanvas;
    var now = new Date();
    var name = 'scrolltoll-receipt-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' +
      pad2(now.getHours()) + pad2(now.getMinutes()) + '.png';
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
    showToast('침대 릴스 통행료 영수증 PNG를 저장했어요');
  }

  /* ---------------- 이벤트 ---------------- */
  el.reelRange.addEventListener('input', function () {
    var v = Number(el.reelRange.value);
    if (isNaN(v)) return;
    state.reelMinutes = C.clamp(v, C.REEL_MIN, C.REEL_MAX);
    renderAll();
  });

  function onWakeInput() {
    var v = el.wakeTime.value;
    if (!/^\d{2}:\d{2}/.test(v)) return;
    var hh = Number(v.slice(0, 2)), mm = Number(v.slice(3, 5));
    if (isNaN(hh) || isNaN(mm)) return;
    state.wakeMinutes = C.clamp(hh * 60 + mm, 0, 1439);
    renderAll();
  }
  el.wakeTime.addEventListener('change', onWakeInput);
  el.wakeTime.addEventListener('input', onWakeInput);

  el.btnCard.addEventListener('click', openCard);
  el.btnDownload.addEventListener('click', downloadCard);

  Array.prototype.forEach.call(document.querySelectorAll('#cardModal [data-close]'), function (node) {
    node.addEventListener('click', closeCard);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !el.cardModal.hidden) closeCard();
  });

  el.btnTimerToggle.addEventListener('click', function () {
    if (state.timer.running) pauseTimer();
    else startTimer();
  });

  el.btnTimerReset.addEventListener('click', function () { resetTimer(false); });

  /* ---------------- 시작 ---------------- */
  buildControls();
  initFromParams();
  state.defended = !!loadRecord();
  renderRecord();
  renderAll();
  updateTimerUI();
  if (state.defended) el.timerCard.classList.add('paid');

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* noop */ });
    });
  }

  // QA·디버그용 (공개 정보만 · 개인정보 없음)
  window.ScrollTollDebug = {
    getState: function () {
      var t = state.timer;
      var remaining = state.defended ? 0 : (t.running ? Math.max(0, t.endAt - nowMs()) : t.remaining);
      return {
        defended: state.defended,
        timer: { running: t.running, remainingMs: Math.round(remaining), stage: stageFromRemaining(remaining) },
        selections: { reelMinutes: state.reelMinutes, wakeMinutes: state.wakeMinutes, modeKey: state.modeKey },
        record: loadRecord(),
        result: state.lastResult
      };
    },
    setReel: function (m) { state.reelMinutes = C.clamp(Math.round(Number(m) || C.DEFAULT_REEL), C.REEL_MIN, C.REEL_MAX); renderAll(); },
    setWake: function (m) { state.wakeMinutes = C.clamp(Math.round(Number(m) || 0), 0, 1439) % 1440; renderAll(); },
    setMode: function (k) { if (hasMode(k)) { state.modeKey = k; renderAll(); } },
    setRemaining: function (ms) {
      var t = state.timer;
      var v = C.clamp(Number(ms) || 0, 0, TIMER_TOTAL);
      t.remaining = v;
      if (t.running) t.endAt = nowMs() + v;
      updateTimerUI();
    },
    openCard: openCard,
    closeCard: closeCard,
    resetTimer: function () { resetTimer(true); }
  };
})();
