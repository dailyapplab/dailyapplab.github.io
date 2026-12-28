// 엉덩이 월세 계산기 (ChairRent) — 앱 컨트롤러
// 100% 로컬: 앉은 시간 슬라이더 → 실시간 영수증 + 게이지 + 60초 스트레칭 타이머 + Canvas 영수증 PNG
(function () {
  'use strict';

  var C = window.ChairRentCalc;

  function $(id) { return document.getElementById(id); }

  var TIMER_TOTAL = 60000;   // 60초
  var STAGE_MS = 20000;      // 20초 × 3단계
  var RING_R = 86;
  var RING_C = 2 * Math.PI * RING_R;

  var STAGES = [
    { key: '기지개', label: '1단계 · 기지개', done: '기지개 완료' },
    { key: '골반', label: '2단계 · 골반', done: '골반 완료' },
    { key: '까치발', label: '3단계 · 까치발', done: '까치발 완료' }
  ];

  var state = {
    hours: C.DEFAULT_H,
    paid: false,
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
    hourSlider: $('hourSlider'),
    hoursBig: $('hoursBig'),
    dayMini: $('dayMini'),
    monthMini: $('monthMini'),
    chips: document.querySelectorAll('.time-chip'),
    paper: $('paper'),
    paperSub: $('paperSub'),
    pHours: $('pHours'),
    pAge: $('pAge'),
    pWaistYears: $('pWaistYears'),
    pWaist: $('pWaist'),
    pCirc: $('pCirc'),
    pMonthly: $('pMonthly'),
    pRateLine: $('pRateLine'),
    pGradeEmoji: $('pGradeEmoji'),
    pGrade: $('pGrade'),
    pGradeLine: $('pGradeLine'),
    paperNo: $('paperNo'),
    paperStamp: $('paperStamp'),
    stampDate: $('stampDate'),
    stampDate2: $('stampDate2'),
    btnReceipt: $('btnReceipt'),
    waistPct: $('waistPct'),
    waistStatus: $('waistStatus'),
    waistBar: $('waistBar'),
    waistFill: $('waistFill'),
    circPct: $('circPct'),
    circStatus: $('circStatus'),
    circBar: $('circBar'),
    circFill: $('circFill'),
    metricSteps: $('metricSteps'),
    metricKcal: $('metricKcal'),
    verdictLine: $('verdictLine'),
    saveLine: $('saveLine'),
    timerCard: $('timerCard'),
    ringFg: $('ringFg'),
    timerSec: $('timerSec'),
    timerStageLabel: $('timerStageLabel'),
    stageItems: document.querySelectorAll('.stage-item'),
    btnTimerToggle: $('btnTimerToggle'),
    btnTimerReset: $('btnTimerReset'),
    timerHint: $('timerHint'),
    stamp: $('stamp'),
    receiptModal: $('receiptModal'),
    receiptCanvas: $('receiptCanvas'),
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

  function todayLabel(now) {
    return now.getFullYear() + '.' + C.pad2(now.getMonth() + 1) + '.' + C.pad2(now.getDate());
  }

  /* ---------------- URL 파라미터 ---------------- */
  function initFromParams() {
    try {
      var p = new URLSearchParams(location.search);
      var h = p.get('h');
      if (h !== null && /^\d+$/.test(h)) {
        state.hours = C.clamp(Number(h), C.MIN_H, C.MAX_H);
      }
    } catch (e) { /* noop */ }
  }

  /* ---------------- 메인 렌더 ---------------- */
  function setGaugeLevel(node, level) {
    var row = node.closest('.gauge-row');
    if (row) row.dataset.level = level;
  }

  function renderAll() {
    var r = C.compute(state.hours);
    state.lastResult = r;

    el.hourSlider.value = String(r.hours);
    el.hourSlider.style.setProperty('--p', (((r.hours - C.MIN_H) / (C.MAX_H - C.MIN_H)) * 100).toFixed(1) + '%');
    el.hourSlider.setAttribute('aria-valuetext', r.hours + '시간');
    el.hoursBig.textContent = String(r.hours);

    Array.prototype.forEach.call(el.chips, function (c) {
      c.classList.toggle('active', Number(c.dataset.hours) === r.hours);
    });

    el.dayMini.textContent = r.dayRateLabel;
    el.monthMini.textContent = r.monthlyLabel;

    // 영수증(종이)
    el.paperSub.textContent = '잘 움직이기 · 오늘 앉은 시간 ' + r.hours + '시간';
    el.pHours.textContent = r.hours + '시간';
    el.pAge.textContent = r.age + '세';
    el.pWaistYears.textContent = r.waistYearsLabel;
    el.pWaist.textContent = r.waist + '% · ' + r.waistStatus;
    el.pCirc.textContent = r.circ + '% · ' + r.circStatus;
    el.pMonthly.textContent = C.fmt(r.monthly);
    el.pRateLine.textContent = r.rateLine;
    el.pGradeEmoji.textContent = r.gradeEmoji;
    el.pGrade.textContent = r.grade;
    el.pGradeLine.textContent = r.gradeLine;

    var now = new Date();
    el.paperNo.textContent = 'NO.CR-' + C.pad2(now.getMonth() + 1) + C.pad2(now.getDate()) + '-' + r.hours + 'H';

    // 게이지
    el.waistPct.textContent = String(r.waist);
    el.waistStatus.textContent = r.waistStatus;
    el.waistFill.style.width = r.waist + '%';
    el.waistBar.setAttribute('aria-valuenow', String(r.waist));
    setGaugeLevel(el.waistFill, r.waist >= 70 ? 'bad' : (r.waist >= 40 ? 'warn' : 'ok'));

    el.circPct.textContent = String(r.circ);
    el.circStatus.textContent = r.circStatus;
    el.circFill.style.width = r.circ + '%';
    el.circBar.setAttribute('aria-valuenow', String(r.circ));
    setGaugeLevel(el.circFill, r.circ < 50 ? 'bad' : (r.circ < 80 ? 'warn' : 'ok'));

    el.metricSteps.textContent = r.stepsLabel;
    el.metricKcal.textContent = r.kcalLabel;
    el.verdictLine.textContent = r.verdict;
    el.saveLine.textContent = r.saveLine;
  }

  /* ---------------- 60초 스트레칭 타이머 ---------------- */
  function stageFromRemaining(remaining) {
    if (state.paid) return 2;
    var elapsed = TIMER_TOTAL - remaining;
    return Math.max(0, Math.min(2, Math.floor(elapsed / STAGE_MS)));
  }

  function updateTimerUI() {
    var t = state.timer;
    var remaining = state.paid ? 0 : Math.max(0, t.remaining);
    var ratio = remaining / TIMER_TOTAL;
    el.ringFg.style.strokeDasharray = RING_C.toFixed(2);
    el.ringFg.style.strokeDashoffset = (RING_C * (1 - ratio)).toFixed(2);

    var sec = Math.ceil(remaining / 1000);
    if (state.paid) sec = 0;
    el.timerSec.textContent = String(sec);

    var idx = stageFromRemaining(remaining);
    if (state.paid) {
      el.timerStageLabel.textContent = '완납 완료';
    } else if (t.running) {
      el.timerStageLabel.textContent = STAGES[idx].label;
    } else if (remaining === TIMER_TOTAL) {
      el.timerStageLabel.textContent = '준비';
    } else {
      el.timerStageLabel.textContent = STAGES[idx].label + ' · 일시정지';
    }

    Array.prototype.forEach.call(el.stageItems, function (item) {
      var i = Number(item.dataset.stage);
      var idle = !state.paid && remaining === TIMER_TOTAL;
      var done = state.paid || (!idle && i < idx);
      var active = state.paid ? false : (idle ? i === 0 : i === idx);
      item.classList.toggle('done', done);
      item.classList.toggle('active', active);
    });

    if (state.paid) {
      el.btnTimerToggle.textContent = '✓ 완납 완료';
      el.btnTimerToggle.disabled = true;
      el.btnTimerToggle.classList.remove('running');
      el.timerHint.innerHTML = '완납! 영수증에 빨간 <b>‘완납’</b> 도장이 찍혔어요. 내일도 1분만 일어나요.';
    } else if (t.running) {
      el.btnTimerToggle.textContent = '⏸ 일시정지';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.add('running');
      el.timerHint.innerHTML = '완료하면 영수증에 빨간 <b>‘완납’</b> 도장이 쾅 찍혀요.';
    } else if (t.remaining <= 0) {
      el.btnTimerToggle.textContent = '▶ 60초 시작';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.remove('running');
    } else if (t.remaining < TIMER_TOTAL) {
      el.btnTimerToggle.textContent = '▶ 계속하기';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.remove('running');
    } else {
      el.btnTimerToggle.textContent = '▶ 60초 시작';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.remove('running');
      el.timerHint.innerHTML = '완료하면 영수증에 빨간 <b>‘완납’</b> 도장이 쾅 찍혀요.';
    }
  }

  function tick() {
    var t = state.timer;
    if (!t.running) return;
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    t.remaining = Math.max(0, t.endAt - now);
    if (t.remaining <= 0) {
      completeTimer();
      return;
    }
    updateTimerUI();
    t.raf = requestAnimationFrame(tick);
  }

  function startTimer() {
    var t = state.timer;
    if (state.paid) return;
    if (t.running) return;
    if (t.remaining <= 0) t.remaining = TIMER_TOTAL;
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    t.endAt = now + t.remaining;
    t.running = true;
    updateTimerUI();
    t.raf = requestAnimationFrame(tick);
  }

  function pauseTimer() {
    var t = state.timer;
    if (!t.running) return;
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    t.remaining = Math.max(0, t.endAt - now);
    t.running = false;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    updateTimerUI();
  }

  function completeTimer() {
    var t = state.timer;
    t.running = false;
    t.remaining = 0;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    state.paid = true;
    el.app.dataset.paid = '1';
    // 애니메이션 재시작 보장
    el.timerCard.classList.remove('paid');
    void el.timerCard.offsetWidth;
    el.timerCard.classList.add('paid');

    var now = new Date();
    el.stampDate.textContent = todayLabel(now);
    el.stampDate2.textContent = todayLabel(now);

    updateTimerUI();
    showToast('완납! 60초 스트레칭 완료 — 영수증에 도장이 찍혔어요');
    if (!el.receiptModal.hidden) drawReceipt(state.lastResult || C.compute(state.hours), new Date());
  }

  function resetTimer() {
    var t = state.timer;
    t.running = false;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    t.remaining = TIMER_TOTAL;
    state.paid = false;
    el.app.dataset.paid = '0';
    el.timerCard.classList.remove('paid');
    updateTimerUI();
    showToast('타이머를 리셋했어요');
  }

  /* ---------------- 영수증 캔버스 (1080×1440 감열지) ---------------- */
  function roundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawStamp(c, cx, cy, dateStr) {
    c.save();
    c.translate(cx, cy);
    c.rotate(-13 * Math.PI / 180);
    c.globalAlpha = 0.9;
    c.strokeStyle = '#D92D20';
    c.fillStyle = '#D92D20';
    c.lineWidth = 8.5;
    c.beginPath();
    c.arc(0, 0, 104, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 3.2;
    c.beginPath();
    c.arc(0, 0, 85, 0, Math.PI * 2);
    c.stroke();

    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.font = '900 58px ' + F_SANS;
    c.fillText('완납', 4, 15);
    c.font = '800 18px ' + F_SANS;
    c.fillText('60초 스트레칭', 0, 45);
    c.font = '700 15px ' + F_MONO;
    c.fillText(dateStr, 0, 67);

    // 잉크 빠진 듯한 점 (도장 질감)
    var seed = 90210;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    c.globalAlpha = 1;
    c.fillStyle = '#f3f1e9';
    for (var i = 0; i < 34; i++) {
      var ang = rnd() * Math.PI * 2;
      var dist = Math.sqrt(rnd()) * 96;
      var rad = 1.2 + rnd() * 3.2;
      c.beginPath();
      c.ellipse(Math.cos(ang) * dist, Math.sin(ang) * dist, rad * 1.6, rad, ang, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  var F_SANS = '"Pretendard Variable", Pretendard, "Noto Sans CJK KR", "Apple SD Gothic Neo", "NanumGothic", sans-serif';
  var F_MONO = '"SF Mono", ui-monospace, Menlo, Consolas, "Noto Sans Mono CJK KR", monospace';

  function drawReceipt(r, now) {
    var canvas = el.receiptCanvas;
    var c = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var ink = '#15171c';
    var sub = '#5b606c';
    var lineCol = '#9a9da6';

    c.clearRect(0, 0, W, H);

    // 감열지 (위아래 톱니 절단면)
    var x0 = 50, x1 = W - 50, top = 46, bottom = H - 46, tooth = 18;
    var grad = c.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, '#fbfaf6');
    grad.addColorStop(0.5, '#f5f4ee');
    grad.addColorStop(1, '#efeee7');
    c.beginPath();
    c.moveTo(x0, top);
    for (var x = x0; x < x1; x += tooth * 2) {
      c.lineTo(x + tooth, top - 12);
      c.lineTo(Math.min(x + tooth * 2, x1), top);
    }
    c.lineTo(x1, bottom);
    for (var x2 = x1; x2 > x0; x2 -= tooth * 2) {
      c.lineTo(x2 - tooth, bottom + 12);
      c.lineTo(Math.max(x2 - tooth * 2, x0), bottom);
    }
    c.closePath();
    c.fillStyle = grad;
    c.fill();
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.45)';
    c.shadowBlur = 30;
    c.shadowOffsetY = 12;
    c.fillStyle = 'rgba(0,0,0,0.01)';
    c.fill();
    c.restore();

    var L = 112, R = W - 112;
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
      c.moveTo(L, y);
      c.lineTo(R, y);
      c.stroke();
      c.restore();
    }

    function row(label, value, y, opts) {
      opts = opts || {};
      c.font = '700 ' + (opts.labelSize || 27) + 'px ' + F_SANS;
      c.fillStyle = sub;
      c.textAlign = 'left';
      c.fillText(label, L, y);
      c.font = (opts.bold ? '900 ' : '800 ') + (opts.size || 31) + 'px ' + F_SANS;
      c.fillStyle = ink;
      c.textAlign = 'right';
      c.fillText(value, R, y);
      c.textAlign = 'left';
    }

    // ---- 헤더 ----
    centerText('✦ CHAIRRENT ✦', 102, '800 26px ' + F_MONO, sub, 2);
    centerText('엉덩이 월세 청구서', 180, '900 72px ' + F_SANS, ink);
    centerText('잘 움직이기 · 오늘 앉은 시간 ' + r.hours + '시간', 224, '600 25px ' + F_SANS, sub);
    dashed(254);

    // ---- 오늘의 좌식 내역 ----
    centerText('— 오늘의 좌식 내역 —', 296, '700 21px ' + F_SANS, sub);
    var y = 344, lh = 45;
    row('앉은 시간', r.hours + '시간', y, { size: 31 }); y += lh;
    row('추정 엉덩이 나이', r.age + '세', y, { size: 31 }); y += lh;
    row('허리 수명', r.waistYearsLabel, y, { size: 31 }); y += lh;
    row('허리 부담', r.waist + '% · ' + r.waistStatus, y, { size: 29, labelSize: 25 }); y += lh;
    row('혈액순환', r.circ + '% · ' + r.circStatus, y, { size: 29, labelSize: 25 }); y += lh;
    row('놓친 걸음', r.stepsLabel, y, { size: 29, labelSize: 25 }); y += lh;
    row('놓친 칼로리', r.kcalLabel, y, { size: 29, labelSize: 25 });
    dashed(648);

    // ---- 미납 월세 박스 ----
    c.save();
    roundRectPath(c, L, 668, R - L, 168, 16);
    c.fillStyle = 'rgba(0,0,0,0.035)';
    c.fill();
    c.strokeStyle = lineCol;
    c.lineWidth = 2.5;
    c.setLineDash([8, 7]);
    c.stroke();
    c.restore();
    centerText('이번 달 미납 월세 (30일 기준)', 712, '700 25px ' + F_SANS, sub);
    centerText(r.monthlyLabel, 792, '900 74px ' + F_SANS, ink);
    centerText(r.rateLine, 832, '600 21px ' + F_SANS, sub);
    dashed(866);

    // ---- 좌식 등급 ----
    centerText('오늘의 좌식 등급', 906, '700 21px ' + F_SANS, sub);
    centerText(r.gradeEmoji + ' ' + r.grade, 964, '900 48px ' + F_SANS, ink);
    centerText(r.gradeLine, 1012, '700 26px ' + F_SANS, ink);
    centerText(r.saveLine, 1056, '700 24px ' + F_SANS, sub);
    dashed(1088);

    // ---- 날짜 / 바코드 ----
    var dateStr = todayLabel(now) + ' ' + C.pad2(now.getHours()) + ':' + C.pad2(now.getMinutes()) +
      ' · NO.CR-' + C.pad2(now.getMonth() + 1) + C.pad2(now.getDate()) + '-' + r.hours + 'H';
    centerText(dateStr, 1126, '700 24px ' + F_MONO, sub);

    var bcY = 1144, bcH = 34, bcX = 300;
    var seed = (r.hours * 31 + r.monthly + now.getDate() * 7 + 4321) % 2147483647;
    c.fillStyle = ink;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    while (bcX < W - 300) {
      var bw = 3 + Math.floor(rnd() * 5) * 2;
      if (bcX + bw > W - 300) break;
      c.fillRect(bcX, bcY, bw, bcH);
      bcX += bw + 3 + Math.floor(rnd() * 4) * 2;
    }
    centerText('CR-' + now.getFullYear() + C.pad2(now.getMonth() + 1) + C.pad2(now.getDate()) + '-' + r.hours + 'H',
      bcY + bcH + 26, '700 20px ' + F_MONO, sub, 1);

    // ---- 완납 도장 ----
    if (state.paid) drawStamp(c, 852, 750, todayLabel(now));

    // ---- 워터마크 ----
    centerText('@l.siheon_ · 제일 쉬운 웰니스', bottom - 54, '900 28px ' + F_SANS, ink);
    centerText('재미로 보는 추정치 · 100% 기기 안 계산 · dailyapplab.github.io/chairrent', bottom - 22, '600 18px ' + F_SANS, sub);

    return canvas;
  }

  function openReceipt() {
    var r = state.lastResult || C.compute(state.hours);
    drawReceipt(r, new Date());
    el.receiptModal.hidden = false;
    showToast(state.paid ? '완납 도장이 찍힌 영수증이에요 · 이미지로 저장해 보세요' : '영수증이 찍혔어요 · 이미지로 저장해 보세요');
    try { el.btnDownload.focus(); } catch (e) { /* noop */ }
  }

  function closeReceipt() {
    el.receiptModal.hidden = true;
  }

  function downloadReceipt() {
    var canvas = el.receiptCanvas;
    var now = new Date();
    var name = 'chairrent-receipt-' + now.getFullYear() + C.pad2(now.getMonth() + 1) + C.pad2(now.getDate()) + '-' +
      C.pad2(now.getHours()) + C.pad2(now.getMinutes()) + '.png';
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
    showToast('엉덩이 월세 청구서 PNG를 저장했어요');
  }

  /* ---------------- 이벤트 ---------------- */
  el.hourSlider.addEventListener('input', function () {
    state.hours = C.clamp(Number(el.hourSlider.value) || C.DEFAULT_H, C.MIN_H, C.MAX_H);
    renderAll();
  });

  Array.prototype.forEach.call(el.chips, function (chip) {
    chip.addEventListener('click', function () {
      state.hours = C.clamp(Number(chip.dataset.hours) || C.DEFAULT_H, C.MIN_H, C.MAX_H);
      renderAll();
    });
  });

  el.btnReceipt.addEventListener('click', openReceipt);
  el.btnDownload.addEventListener('click', downloadReceipt);

  Array.prototype.forEach.call(document.querySelectorAll('#receiptModal [data-close]'), function (node) {
    node.addEventListener('click', closeReceipt);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !el.receiptModal.hidden) closeReceipt();
  });

  el.btnTimerToggle.addEventListener('click', function () {
    if (state.timer.running) pauseTimer();
    else startTimer();
  });

  el.btnTimerReset.addEventListener('click', resetTimer);

  /* ---------------- 시작 ---------------- */
  initFromParams();
  renderAll();
  updateTimerUI();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* noop */ });
    });
  }

  // QA·디버그용 (공개 정보만 · 개인정보 없음)
  window.ChairRentDebug = {
    getState: function () {
      var t = state.timer;
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      var remaining = state.paid ? 0 : (t.running ? Math.max(0, t.endAt - now) : t.remaining);
      return {
        hours: state.hours,
        paid: state.paid,
        timer: { running: t.running, remainingMs: Math.round(remaining), stage: stageFromRemaining(remaining) },
        result: state.lastResult
      };
    },
    setHours: function (h) { state.hours = C.clamp(Number(h) || C.DEFAULT_H, C.MIN_H, C.MAX_H); renderAll(); },
    setRemaining: function (ms) {
      var t = state.timer;
      var v = C.clamp(Number(ms) || 0, 0, TIMER_TOTAL);
      t.remaining = v;
      if (t.running) {
        var now = (window.performance && performance.now) ? performance.now() : Date.now();
        t.endAt = now + v;
      }
      updateTimerUI();
    },
    openReceipt: openReceipt,
    closeReceipt: closeReceipt
  };
})();
