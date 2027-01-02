// 스누즈택스 (SnoozeTax) — 앱 컨트롤러
// 100% 로컬: 기상 시각·알람 개수·스누즈 간격 → 피곤함 할부 영수증 + 90분 타임라인 + 최적 1개 알람 + Canvas PNG(1080×1440)
(function () {
  'use strict';

  var C = window.SnoozeTaxCalc;
  function $(id) { return document.getElementById(id); }

  var STORAGE_KEY = 'snoozetax_challenge_v1';

  var state = {
    wakeMinutes: C.DEFAULT_WAKE,
    alarms: C.DEFAULT_ALARMS,
    snooze: C.DEFAULT_SNOOZE,
    bedtime: C.DEFAULT_BED,     // null = 모름(희망 기상에서 역산)
    challenged: false,
    challengeAlarm: '',
    challengeFor: '',
    lastResult: null
  };

  var GRADE_STYLE = {
    g0: { color: '#15803D', band: '#16A34A', bandInk: '#FFFFFF' },
    g1: { color: '#3F6212', band: '#65A30D', bandInk: '#FFFFFF' },
    g2: { color: '#B45309', band: '#F59E0B', bandInk: '#2A1C00' },
    g3: { color: '#C2410C', band: '#EA580C', bandInk: '#FFFFFF' },
    g4: { color: '#B91C1C', band: '#DC2626', bandInk: '#FFFFFF' },
    g5: { color: '#7F1D1D', band: '#991B1B', bandInk: '#FFFFFF' }
  };

  var el = {
    app: $('app'),
    hookL1: $('hookL1'), hookL2: $('hookL2'),
    wakeValue: $('wakeValue'), wakeRange: $('wakeRange'), wakeChips: $('wakeChips'),
    alarmValue: $('alarmValue'), alarmGrid: $('alarmGrid'), alarmNote: $('alarmNote'),
    snoozeValue: $('snoozeValue'), snoozeSeg: $('snoozeSeg'),
    tlTitle: $('tlTitle'), tlStartLabel: $('tlStartLabel'), tlEndLabel: $('tlEndLabel'),
    tlTrack: $('tlTrack'), tlLegend: $('tlLegend'), tlNote: $('tlNote'),
    receipt: $('receipt'), rNo: $('rNo'), rBandWord: $('rBandWord'), rGrade: $('rGrade'),
    rDaily: $('rDaily'), rHeroSub: $('rHeroSub'), rReason: $('rReason'),
    rWake: $('rWake'), rFirst: $('rFirst'), rAlarms: $('rAlarms'), rSnooze: $('rSnooze'),
    rFrag: $('rFrag'), rAwake: $('rAwake'), rRecovery: $('rRecovery'),
    rDay: $('rDay'), rMonth: $('rMonth'), rYear: $('rYear'), rYearSub: $('rYearSub'),
    rOne: $('rOne'), rOneSub: $('rOneSub'), rIssued: $('rIssued'),
    stampSub: $('stampSub'), stampDate: $('stampDate'),
    btnCard: $('btnCard'),
    recGuide: $('recGuide'), bedChips: $('bedChips'), recList: $('recList'),
    recCaveat: $('recCaveat'), recAnswer: $('recAnswer'), recSave: $('recSave'),
    challengeCard: $('challengeCard'), challengeAlarm: $('challengeAlarm'),
    btnChallenge: $('btnChallenge'), challengeState: $('challengeState'),
    cardModal: $('cardModal'), cardCanvas: $('cardCanvas'),
    btnDownload: $('btnDownload'), btnShare: $('btnShare'),
    toast: $('toast')
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function dotDate(s) { return s ? s.replace(/-/g, '.') : ''; }
  function mdLabel(s) { if (!s) return ''; var p = s.split('-'); return Number(p[1]) + '/' + Number(p[2]); }
  function todayStr(now) { return dateStr(now); }
  function tomorrowStr(now) {
    var t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return dateStr(t);
  }
  function issuedLabel(now) {
    return now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate()) + ' ' +
      pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  }

  var toastTimer = 0;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2600);
  }

  /* ---------------- 내일 아침 1개 알람 도전 기록 (localStorage) ---------------- */
  function loadChallenge() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var rec = JSON.parse(raw);
      if (!rec || !rec.forDate || !rec.alarm) return null;
      var now = new Date();
      if (rec.forDate === todayStr(now) || rec.forDate === tomorrowStr(now)) return rec;
    } catch (e) { /* noop */ }
    return null;
  }

  function saveChallenge(alarm, now) {
    var rec = { forDate: tomorrowStr(now), alarm: alarm, setAt: now.toISOString() };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(rec)); } catch (e) { /* noop */ }
    return rec;
  }

  function clearChallenge() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* noop */ }
  }

  /* ---------------- 컨트롤 만들기 ---------------- */
  function buildControls() {
    // 1) 기상 시각 프리셋 칩
    C.WAKE_PRESETS.forEach(function (mins) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip wake-chip';
      b.dataset.min = String(mins);
      b.textContent = C.clock(mins);
      b.addEventListener('click', function () {
        state.wakeMinutes = mins;
        renderAll();
      });
      el.wakeChips.appendChild(b);
    });

    // 2) 알람 개수 1~10 버튼
    for (var n = C.ALARM_MIN; n <= C.ALARM_MAX; n++) {
      (function (num) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'alarm-btn';
        b.dataset.n = String(num);
        b.textContent = String(num);
        b.setAttribute('aria-label', '알람 ' + num + '개');
        b.addEventListener('click', function () {
          state.alarms = num;
          renderAll();
        });
        el.alarmGrid.appendChild(b);
      })(n);
    }

    // 3) 스누즈 간격
    C.SNOOZE_OPTIONS.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn';
      b.dataset.s = String(s);
      b.innerHTML = '<b>' + s + '분</b><small>' + (s === 5 ? '한 번 더' : (s === 10 ? '길게 한 번' : '아예 다시 잠')) + '</small>';
      b.addEventListener('click', function () {
        state.snooze = s;
        renderAll();
      });
      el.snoozeSeg.appendChild(b);
    });

    // 취침 시각 칩 (모름 + 6개)
    var noneChip = document.createElement('button');
    noneChip.type = 'button';
    noneChip.className = 'chip bed-chip';
    noneChip.dataset.bed = 'none';
    noneChip.textContent = '모름';
    noneChip.addEventListener('click', function () { state.bedtime = null; renderAll(); });
    el.bedChips.appendChild(noneChip);

    C.BED_PRESETS.forEach(function (mins) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip bed-chip';
      b.dataset.bed = String(mins);
      b.textContent = C.clock(mins);
      b.addEventListener('click', function () { state.bedtime = mins; renderAll(); });
      el.bedChips.appendChild(b);
    });
  }

  /* ---------------- 타임라인 (마지막 90분) ---------------- */
  var FRAG_FROM = [251, 191, 36];  // #FBBF24
  var FRAG_TO = [220, 38, 38];     // #DC2626

  function lerpRgb(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' +
      Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')';
  }

  function renderTimeline(r) {
    var cyc = r.cycle;
    el.tlTitle.innerHTML = r.alarms === 1
      ? '마지막 90분, <span class="h2-accent">온전한 1조각</span>이에요'
      : '마지막 90분이 <span class="h2-accent">' + cyc.pieceCount + '조각</span>으로 끊겼어요';
    el.tlStartLabel.textContent = cyc.cycleStartClock;
    el.tlEndLabel.textContent = '기상 ' + r.wakeClock;
    el.tlNote.textContent = r.reason;

    el.tlTrack.innerHTML = '';
    el.tlTrack.setAttribute('aria-label', '마지막 90분 수면 사이클: ' + r.reason);

    var fragIdx = 0;
    cyc.segments.forEach(function (seg) {
      var d = document.createElement('div');
      d.className = 'tl-seg ' + seg.kind;
      var pct = seg.width / C.CYCLE_MIN * 100;
      d.style.width = pct + '%';
      d.style.flex = '0 0 ' + pct + '%';
      if (seg.kind === 'frag') {
        var t = cyc.fragPieces > 1 ? fragIdx / (cyc.fragPieces - 1) : 0.45;
        d.style.background = lerpRgb(FRAG_FROM, FRAG_TO, t);
        fragIdx++;
        if (seg.width >= 5) d.textContent = String(seg.width);
      } else {
        if (seg.width >= 50) d.textContent = '온전한 회복 ' + seg.width + '분';
        else if (seg.width >= 18) d.textContent = '회복 ' + seg.width + '분';
        else if (seg.width >= 5) d.textContent = seg.width + '분';
      }
      d.title = seg.fromClock + '~' + seg.toClock + ' · ' + seg.width + '분 · ' + (seg.kind === 'intact' ? '온전한 잠' : '조각잠');
      d.dataset.kind = seg.kind;
      d.dataset.min = String(seg.width);
      el.tlTrack.appendChild(d);
    });

    // 알람 핀 (기상 시각 맨 끝 알람은 생략)
    cyc.alarmOffsets.forEach(function (off, i) {
      if (off >= C.CYCLE_MIN) return;
      var pin = document.createElement('span');
      pin.className = 'tl-pin' + (i === 0 ? ' pin-first' : '');
      var pct = off / C.CYCLE_MIN * 100;
      pin.style.left = Math.max(1.5, Math.min(98.5, pct)) + '%';
      pin.title = '알람 ' + C.clock(cyc.cycleStart + off);
      el.tlTrack.appendChild(pin);
    });

    var legend = [];
    if (cyc.intactMin > 0) {
      legend.push('<span><i class="lg-dot lg-intact" aria-hidden="true"></i>온전한 회복 ' + cyc.intactMin + '분</span>');
    }
    if (cyc.fragPieces > 0) {
      legend.push('<span><i class="lg-dot lg-frag" aria-hidden="true"></i>' +
        (cyc.fragPieces === 1 ? ('조각잠 ' + r.snooze + '분') : ('조각잠 ' + r.snooze + '분×' + cyc.fragPieces)) + '</span>');
    }
    legend.push('<span><i class="lg-dot lg-wake" aria-hidden="true"></i>깨어남 ' + r.awakenings + '번</span>');
    el.tlLegend.innerHTML = legend.join('');
  }

  /* ---------------- 최적 1개 알람 추천 ---------------- */
  function renderRec(r) {
    var rec = r.rec;
    el.recGuide.textContent = rec.known
      ? '취침 ' + r.bedtimeClock + '을 잠든 시각으로 보고, 90분 사이클이 끝나는 알람 시각을 골랐어요.'
      : '취침 시각을 모르면 희망 기상 ' + r.wakeClock + '에서 90분씩 거꾸로 세어 취침 시각을 잡았어요.';

    var html = '';
    rec.options.forEach(function (o, i) {
      var meta = rec.known
        ? (o.cycles + '사이클 · ' + o.sleepLabel + ' 수면')
        : ('취침 ' + o.bedtimeClock + ' · ' + o.sleepLabel + ' 수면');
      html += '<li class="rec-item' + (i === 0 ? ' is-best' : '') + '" data-cycles="' + o.cycles + '" data-diff="' + o.diff + '">' +
        '<span class="rec-rank">' + (i + 1) + '</span>' +
        '<div class="rec-main">' +
          '<strong class="rec-time">' + o.alarmClock + '</strong>' +
          '<span class="rec-meta">' + meta + '</span>' +
          '<span class="rec-note">' + o.note + '</span>' +
        '</div>' +
        '<span class="rec-tag ' + o.tagKind + '">' + o.tag + '</span>' +
        '</li>';
    });
    el.recList.innerHTML = html;
    el.recAnswer.innerHTML = '→ 내일 아침 알람은 <b>' + r.bestAlarmClock + '</b> 딱 1개.';
    el.recSave.textContent = r.saveLine;

    if (r.caveat) {
      el.recCaveat.textContent = '☝ ' + r.caveat;
      el.recCaveat.hidden = false;
    } else {
      el.recCaveat.textContent = '';
      el.recCaveat.hidden = true;
    }
  }

  /* ---------------- 도전 카드 ---------------- */
  function renderChallenge(r, now) {
    var active = state.challenged;
    el.challengeCard.setAttribute('data-active', active ? '1' : '0');
    el.receipt.setAttribute('data-challenged', active ? '1' : '0');

    var forDate = active ? state.challengeFor : tomorrowStr(now);
    var alarmClock = active ? state.challengeAlarm : r.bestAlarmClock;
    el.challengeAlarm.textContent = alarmClock;
    el.btnChallenge.textContent = active ? '도전 취소하기' : '내일 아침 1개 알람 도전하기';

    var isToday = active && forDate === todayStr(now);
    el.stampSub.textContent = isToday ? '오늘 아침' : '내일 아침';
    el.stampDate.textContent = dotDate(forDate);

    if (active) {
      el.challengeState.textContent = '✓ ' + (isToday ? '오늘 아침' : '내일(' + mdLabel(forDate) + ') 아침') + ' 도전 중 — ' +
        alarmClock + ' 알람 1개만. 영수증에 도전 도장이 찍혔어요.';
    } else {
      el.challengeState.textContent = '아직 도전 전이에요. 버튼을 누르면 영수증에 도전 도장이 찍혀요.';
    }
  }

  /* ---------------- 전체 렌더 ---------------- */
  function renderAll() {
    var r = C.compute(state);
    state.lastResult = r;
    var now = new Date();

    // 훅
    el.hookL1.textContent = r.hook1;
    el.hookL2.innerHTML = r.alarms > 1
      ? ('한 달이면 피곤함 <em id="hookMonthly">' + r.monthlyLabel + '</em>을 할부로 냅니다.')
      : ('피곤함 할부 <em id="hookMonthly">0분</em>. 이대로만 가요.');

    // 입력값
    el.wakeValue.textContent = r.wakeClock;
    el.wakeRange.value = String(r.wakeMinutes);
    el.wakeRange.setAttribute('aria-valuetext', r.wakeClock);
    var pct = (r.wakeMinutes - C.WAKE_MIN) / (C.WAKE_MAX - C.WAKE_MIN) * 100;
    el.wakeRange.style.setProperty('--fill', pct + '%');
    Array.prototype.forEach.call(el.wakeChips.children, function (b) {
      b.classList.toggle('active', Number(b.dataset.min) === r.wakeMinutes);
    });

    el.alarmValue.textContent = r.alarms + '개';
    Array.prototype.forEach.call(el.alarmGrid.children, function (b) {
      b.classList.toggle('active', Number(b.dataset.n) === r.alarms);
    });
    el.alarmNote.textContent = r.alarms === 1
      ? ('알람 1개 · ' + r.wakeClock + '에 한 번')
      : ('첫 알람 ' + r.cycle.firstAlarmClock + ' → 마지막 알람 ' + r.wakeClock + ' · ' + C.dur((r.alarms - 1) * r.snooze));

    el.snoozeValue.textContent = r.snooze + '분';
    Array.prototype.forEach.call(el.snoozeSeg.children, function (b) {
      b.classList.toggle('active', Number(b.dataset.s) === r.snooze);
    });

    Array.prototype.forEach.call(el.bedChips.children, function (b) {
      var active = b.dataset.bed === 'none' ? state.bedtime === null : Number(b.dataset.bed) === state.bedtime;
      b.classList.toggle('active', active);
    });

    // 타임라인
    renderTimeline(r);

    // 영수증
    var mmdd = pad2(now.getMonth() + 1) + pad2(now.getDate());
    var noStr = 'NO.SZ-' + mmdd + '-' + r.daily;
    el.receipt.setAttribute('data-grade', r.gradeKey);
    el.rNo.textContent = noStr;
    var bandWord = '하루 ' + r.dailyLabel;
    el.rBandWord.textContent = bandWord;
    el.rBandWord.classList.toggle('long', bandWord.length > 7);
    el.rGrade.textContent = r.gradeLabel;
    el.rDaily.textContent = r.dailyLabel;
    el.rDaily.classList.toggle('long', r.dailyLabel.length > 5);
    el.rHeroSub.textContent = r.heroSub;
    el.rReason.textContent = r.reason;

    el.rWake.textContent = r.wakeClock;
    el.rFirst.textContent = r.cycle.firstAlarmClock;
    el.rAlarms.textContent = r.alarms + '개';
    el.rSnooze.textContent = r.snooze + '분';
    el.rFrag.textContent = r.fragmentedLabel;
    el.rAwake.textContent = r.awakenings + '번';
    el.rRecovery.textContent = r.recoveryLossLabel;

    el.rDay.textContent = r.dailyLabel;
    el.rMonth.textContent = r.monthlyLabel;
    el.rYear.textContent = r.yearlyLabel;
    el.rYearSub.textContent = r.yearNote;

    el.rOne.textContent = r.oneLine;
    el.rOneSub.textContent = r.saveLine;
    el.rIssued.textContent = '발행 ' + issuedLabel(now) + ' · ' + noStr + ' · 100% 기기 안 계산';

    // 최적 1개 알람 + 도전
    renderRec(r);
    renderChallenge(r, now);

    if (!el.cardModal.hidden) drawCard(r, now);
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

  // 글자가 maxWidth를 넘지 않게 폰트 크기를 줄인다
  function fitSize(c, weight, size, text, maxWidth, family) {
    family = family || F_SANS;
    var s = size;
    c.font = weight + ' ' + s + 'px ' + family;
    while (s > 12 && c.measureText(text).width > maxWidth) {
      s -= 2;
      c.font = weight + ' ' + s + 'px ' + family;
    }
    return s;
  }

  function drawStamp(c, cx, cy, dateStr, subLabel, scale) {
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
    c.font = '900 40px ' + F_SANS;
    c.fillText('1개 알람', 0, -12);
    c.fillText('도전', 0, 30);
    c.font = '800 17px ' + F_SANS;
    c.fillText(subLabel, 0, 55);
    c.font = '700 14px ' + F_MONO;
    c.fillText(dateStr, 0, 76);

    // 도장 잉크 빠진 점
    var seed = 73129;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    c.globalAlpha = 1;
    c.fillStyle = '#f1efe8';
    for (var i = 0; i < 34; i++) {
      var ang = rnd() * Math.PI * 2;
      var dist = Math.sqrt(rnd()) * 104;
      var rad = 1.2 + rnd() * 3.2;
      c.beginPath();
      c.ellipse(Math.cos(ang) * dist, Math.sin(ang) * dist, rad * 1.6, rad, ang, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function drawCard(r, now) {
    var canvas = el.cardCanvas;
    var c = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var G = GRADE_STYLE[r.gradeKey] || GRADE_STYLE.g2;
    var ink = '#17181C', sub = '#5B606C', lineCol = '#9A9DA6';
    var mmdd = pad2(now.getMonth() + 1) + pad2(now.getDate());
    var noStr = 'NO.SZ-' + mmdd + '-' + r.daily;
    var challenged = state.challenged;
    var stampFor = challenged ? state.challengeFor : tomorrowStr(now);
    var stampSub = (challenged && stampFor === todayStr(now)) ? '오늘 아침' : '내일 아침';

    c.clearRect(0, 0, W, H);

    // 종이 바탕
    var bgGrad = c.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#FCFBF7');
    bgGrad.addColorStop(1, '#F1EFE7');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, W, H);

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

    /* ---------- 상단 밴드 ---------- */
    c.fillStyle = G.band;
    c.fillRect(0, 0, W, 300);

    c.save();
    c.globalAlpha = 0.85;
    c.font = '700 24px ' + F_MONO;
    c.fillStyle = G.bandInk;
    c.textAlign = 'left';
    c.fillText('✦ 스누즈택스 · 피곤함 할부 청구서 ✦', 64, 66);
    c.textAlign = 'right';
    c.fillText(noStr, W - 64, 66);
    c.restore();

    centerText('오 늘 아 침 피 곤 함', 136, '800 26px ' + F_SANS, G.bandInk, 14);

    var bandText = '하루 ' + r.dailyLabel;
    fitSize(c, '900', 92, bandText, W - 130, F_SANS);
    centerText(bandText, 230, c.font, G.bandInk);

    // 등급 알약
    c.font = '800 24px ' + F_SANS;
    var gradeW = c.measureText(r.gradeLabel).width + 48;
    c.save();
    roundRectPath(c, (W - gradeW) / 2, 250, gradeW, 36, 18);
    c.strokeStyle = G.bandInk;
    c.lineWidth = 2.4;
    c.stroke();
    c.fillStyle = G.bandInk;
    c.textAlign = 'center';
    c.fillText(r.gradeLabel, W / 2, 277);
    c.restore();

    /* ---------- 이유 ---------- */
    var x0 = 64;
    var reasonMax = challenged ? 752 : 952;
    var reasonFont = '700 27px ' + F_SANS;
    var rLines = wrapLines(c, r.reason, reasonMax, reasonFont);
    var ry = 362;
    c.font = reasonFont;
    c.fillStyle = ink;
    c.textAlign = 'left';
    for (var i = 0; i < rLines.length; i++) {
      c.fillText(rLines[i], x0, ry + i * 39);
    }
    var afterReason = ry + (rLines.length - 1) * 39;

    /* ---------- 마지막 90분 타임라인 ---------- */
    var tlHeadY = afterReason + 66;
    c.font = '800 25px ' + F_SANS;
    c.fillStyle = ink;
    c.textAlign = 'left';
    c.fillText('마지막 90분 수면 사이클', 64, tlHeadY);

    var tlSum = [];
    if (r.cycle.intactMin > 0) tlSum.push(r.cycle.intactMin + '분 온전');
    if (r.cycle.fragPieces > 0) tlSum.push(r.cycle.fragPieces === 1 ? ('조각잠 ' + r.snooze + '분') : (r.snooze + '분×' + r.cycle.fragPieces + '조각'));
    if (!tlSum.length) tlSum.push('90분 온전');
    if (!challenged) {
      c.font = '700 19px ' + F_SANS;
      c.fillStyle = sub;
      c.textAlign = 'right';
      c.fillText(tlSum.join(' + '), W - 64, tlHeadY);
      c.textAlign = 'left';
    }

    var barX = 64, barW = W - 128, barY = tlHeadY + 22, barH = 54;
    var segs = r.cycle.segments;
    var fragIdx = 0;

    c.save();
    roundRectPath(c, barX, barY, barW, barH, 14);
    c.clip();
    segs.forEach(function (seg) {
      var sx = barX + (seg.from / C.CYCLE_MIN) * barW;
      var sw = (seg.width / C.CYCLE_MIN) * barW;
      if (seg.kind === 'intact') {
        var gr = c.createLinearGradient(sx, 0, sx + sw, 0);
        gr.addColorStop(0, '#22C55E');
        gr.addColorStop(0.55, '#86EFAC');
        gr.addColorStop(1, '#C8FF3D');
        c.fillStyle = gr;
      } else {
        var t = r.cycle.fragPieces > 1 ? fragIdx / (r.cycle.fragPieces - 1) : 0.45;
        c.fillStyle = lerpRgb(FRAG_FROM, FRAG_TO, t);
        fragIdx++;
      }
      c.fillRect(sx - 1, barY, sw + 2, barH);

      // 조각 안 라벨
      if (sw >= 26) {
        var lbl = '';
        if (seg.kind === 'intact') lbl = sw >= 200 ? ('온전한 회복 ' + seg.width + '분') : (seg.width + '분');
        else lbl = seg.width + '분';
        c.font = '800 17px ' + F_SANS;
        var darkInk = seg.kind === 'intact' || (seg.kind === 'frag' && t < 0.25 && r.cycle.fragPieces > 1);
        c.fillStyle = darkInk ? '#12200C' : '#FFFFFF';
        if (seg.kind === 'frag' && r.cycle.fragPieces === 1) c.fillStyle = '#2A1600';
        c.textAlign = 'center';
        c.fillText(lbl, sx + sw / 2, barY + 33);
      }
    });
    // 조각 경계 흰 구분선
    for (var k = 0; k < segs.length - 1; k++) {
      var bx = barX + (segs[k].to / C.CYCLE_MIN) * barW;
      c.fillStyle = '#FCFBF7';
      c.fillRect(bx - 1.5, barY, 3, barH);
    }
    c.restore();
    c.textAlign = 'left';

    // 알람 핀
    r.cycle.alarmOffsets.forEach(function (off, idx) {
      if (off >= C.CYCLE_MIN) return;
      var px = Math.max(barX + 10, Math.min(barX + barW - 10, barX + (off / C.CYCLE_MIN) * barW));
      c.beginPath();
      c.moveTo(px - 8, barY - 15);
      c.lineTo(px + 8, barY - 15);
      c.lineTo(px, barY - 3);
      c.closePath();
      c.fillStyle = idx === 0 ? '#DC2626' : '#F59E0B';
      c.fill();
    });

    // 시간 라벨
    c.font = '700 19px ' + F_SANS;
    c.fillStyle = sub;
    c.textAlign = 'left';
    c.fillText('사이클 시작 ' + r.cycle.cycleStartClock, 64, barY + barH + 26);
    c.textAlign = 'right';
    c.fillText('기상 ' + r.wakeClock, W - 64, barY + barH + 26);
    c.textAlign = 'left';

    // 딱 1개 알람이면 비교 바
    var cmpY = barY + barH + 62;
    c.font = '800 21px ' + F_SANS;
    c.fillStyle = '#15803D';
    c.fillText('딱 1개 알람이면 — 90분 통째로 회복', 64, cmpY);
    var cmpG = c.createLinearGradient(64, 0, W - 64, 0);
    cmpG.addColorStop(0, '#22C55E');
    cmpG.addColorStop(0.6, '#86EFAC');
    cmpG.addColorStop(1, '#C8FF3D');
    c.save();
    roundRectPath(c, 64, cmpY + 12, W - 128, 16, 8);
    c.fillStyle = cmpG;
    c.fill();
    c.restore();

    /* ---------- 행 목록 ---------- */
    var rule1 = cmpY + 16 + 30;
    dashed(rule1);
    var rowY = rule1 + 42, lh = 37;
    row('희망 기상 시각', r.wakeClock, rowY);
    row('첫 알람 시각', r.cycle.firstAlarmClock, rowY + lh);
    row('알람 개수', r.alarms + '개', rowY + lh * 2);
    row('스누즈 간격', r.snooze + '분', rowY + lh * 3);
    row('조각잠 시간', r.fragmentedLabel, rowY + lh * 4);
    row('깨어남 횟수', r.awakenings + '번', rowY + lh * 5);
    row('잘려나간 회복', r.recoveryLossLabel, rowY + lh * 6);
    var rule2 = rowY + lh * 6 + 26;
    dashed(rule2);

    /* ---------- 피곤함 할부 청구서 (검은 박스) ---------- */
    var boxY = rule2 + 22, boxH = 206;
    c.save();
    roundRectPath(c, 64, boxY, W - 128, boxH, 20);
    c.fillStyle = '#17181C';
    c.fill();
    c.restore();

    c.font = '800 20px ' + F_SANS;
    c.fillStyle = '#C8FF3D';
    c.textAlign = 'left';
    c.fillText('피곤함 할부 청구서', 92, boxY + 36);

    function boxRow(label, value, y, valueColor, valueSize) {
      c.font = '600 24px ' + F_SANS;
      c.fillStyle = '#C6CCD6';
      c.textAlign = 'left';
      c.fillText(label, 92, y);
      c.font = '900 ' + (valueSize || 30) + 'px ' + F_SANS;
      c.fillStyle = valueColor || '#FFFFFF';
      c.textAlign = 'right';
      c.fillText(value, W - 92, y);
      c.textAlign = 'left';
    }
    boxRow('하루', r.dailyLabel, boxY + 80);
    boxRow('한 달 (평일 22일)', r.monthlyLabel, boxY + 119);
    boxRow('1년 (평일 264일)', r.yearlyLabel, boxY + 158, '#C8FF3D', 33);

    c.font = '600 18px ' + F_SANS;
    c.fillStyle = '#AEB6C2';
    c.fillText(r.yearNote, 92, boxY + 192);

    /* ---------- 최적 1개 알람 박스 ---------- */
    var box2Y = boxY + boxH + 20, box2H = 78;
    c.save();
    roundRectPath(c, 64, box2Y, W - 128, box2H, 16);
    c.fillStyle = '#EAF7C9';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = '#A3C24A';
    c.stroke();
    c.restore();

    c.font = '800 18px ' + F_SANS;
    c.fillStyle = '#3F6212';
    c.textAlign = 'left';
    c.fillText('최적 1개 알람', 88, box2Y + 30);
    c.textAlign = 'right';
    c.fillText('하루 0분 · 1년 0분', W - 88, box2Y + 30);
    c.textAlign = 'left';

    fitSize(c, '900', 27, r.oneLine, W - 128 - 48, F_SANS);
    c.fillStyle = ink;
    c.fillText(r.oneLine, 88, box2Y + 60);

    /* ---------- 푸터 ---------- */
    var footY = Math.min(box2Y + box2H + 42, H - 98);
    centerText('@l.siheon_ · 제일 쉬운 웰니스', footY, '900 26px ' + F_SANS, ink);
    centerText('발행 ' + issuedLabel(now) + ' · ' + noStr + ' · 100% 기기 안 계산', footY + 30, '700 17px ' + F_MONO, sub);
    centerText('수면 관성·90분 주기를 참고한 추정치이며 의학적 진단이 아닙니다.', footY + 56, '600 17px ' + F_SANS, sub);
    centerText('dailyapplab.github.io/snoozetax', footY + 82, '600 16px ' + F_MONO, sub);

    // 도전 도장 ( 이유·타임라인 사이 오른쪽 빈칸에 찍는다 )
    if (challenged) drawStamp(c, 948, 384, dotDate(stampFor), stampSub, 0.68);

    return canvas;
  }

  function openCard() {
    var r = state.lastResult || C.compute(state);
    var now = new Date();
    var reveal = function () {
      drawCard(r, new Date());
      el.cardModal.hidden = false;
      showToast(state.challenged ? '도전 도장이 찍힌 영수증이에요 · 이미지로 저장해 보세요' : '피곤함 할부 영수증 카드가 뽑혔어요 · 이미지로 저장해 보세요');
      try { el.btnDownload.focus(); } catch (e) { /* noop */ }
    };
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(reveal).catch(reveal);
    } else {
      reveal();
    }
    void now;
  }

  function closeCard() {
    el.cardModal.hidden = true;
  }

  function cardFileName(now) {
    return 'snoozetax-receipt-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' +
      pad2(now.getHours()) + pad2(now.getMinutes()) + '.png';
  }

  function downloadCard() {
    var canvas = el.cardCanvas;
    var now = new Date();
    var name = cardFileName(now);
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
    showToast('피곤함 할부 영수증 PNG를 저장했어요');
  }

  function canShareFiles() {
    try {
      if (!navigator.share || !navigator.canShare || typeof File === 'undefined') return false;
      var test = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' });
      return navigator.canShare({ files: [test] });
    } catch (e) { return false; }
  }

  function shareCard() {
    if (!canShareFiles()) { downloadCard(); return; }
    var now = new Date();
    var name = cardFileName(now);
    var r = state.lastResult || C.compute(state);
    el.cardCanvas.toBlob(function (blob) {
      if (!blob) { downloadCard(); return; }
      var file = new File([blob], name, { type: 'image/png' });
      navigator.share({
        files: [file],
        title: '스누즈택스 — 피곤함 할부 청구서',
        text: '하루 피곤함 할부 ' + r.dailyLabel + ' · 알람 ' + r.alarms + '개 (' + r.snooze + '분 간격)'
      }).catch(function () { /* 사용자가 취소 */ });
    }, 'image/png');
  }

  /* ---------------- 도전 토글 ---------------- */
  function toggleChallenge() {
    var now = new Date();
    if (state.challenged) {
      state.challenged = false;
      state.challengeAlarm = '';
      state.challengeFor = '';
      clearChallenge();
      showToast('도전을 취소했어요');
    } else {
      var r = state.lastResult || C.compute(state);
      var rec = saveChallenge(r.bestAlarmClock, now);
      state.challenged = true;
      state.challengeAlarm = rec.alarm;
      state.challengeFor = rec.forDate;
      showToast('도전 시작 — 내일 아침 ' + rec.alarm + ' 알람 1개만');
    }
    renderAll();
  }

  /* ---------------- URL 파라미터 (?w=420&n=5&s=5&b=1410 | b=none) ---------------- */
  function initFromParams() {
    try {
      var q = new URLSearchParams(location.search);
      if (q.has('w')) { var w = Number(q.get('w')); if (!isNaN(w)) state.wakeMinutes = w; }
      if (q.has('n')) { var n = Number(q.get('n')); if (!isNaN(n)) state.alarms = n; }
      if (q.has('s')) { var s = Number(q.get('s')); if (!isNaN(s)) state.snooze = s; }
      if (q.has('b')) {
        var b = q.get('b');
        state.bedtime = (b === 'none' || b === '') ? null : Number(b);
        if (state.bedtime !== null && isNaN(state.bedtime)) state.bedtime = null;
      }
    } catch (e) { /* noop */ }
  }

  /* ---------------- 이벤트 ---------------- */
  el.wakeRange.addEventListener('input', function () {
    var v = Number(el.wakeRange.value);
    if (isNaN(v)) return;
    state.wakeMinutes = C.clamp(v, C.WAKE_MIN, C.WAKE_MAX);
    renderAll();
  });

  el.btnChallenge.addEventListener('click', toggleChallenge);
  el.btnCard.addEventListener('click', openCard);
  el.btnDownload.addEventListener('click', downloadCard);
  el.btnShare.addEventListener('click', shareCard);

  el.cardModal.addEventListener('click', function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest('[data-close]')) closeCard();
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !el.cardModal.hidden) closeCard();
  });

  /* ---------------- 시작 ---------------- */
  buildControls();
  initFromParams();

  var saved = loadChallenge();
  if (saved) {
    state.challenged = true;
    state.challengeAlarm = saved.alarm;
    state.challengeFor = saved.forDate;
  }
  if (canShareFiles()) el.btnShare.hidden = false;

  renderAll();

  // QA·디버그용 (화면에는 노출되지 않음)
  window.SnoozeTaxDebug = {
    getState: function () {
      return {
        wakeMinutes: state.wakeMinutes, alarms: state.alarms, snooze: state.snooze, bedtime: state.bedtime,
        challenged: state.challenged, challengeAlarm: state.challengeAlarm, challengeFor: state.challengeFor,
        result: state.lastResult
      };
    },
    setWake: function (m) { state.wakeMinutes = m; renderAll(); },
    setAlarms: function (n) { state.alarms = n; renderAll(); },
    setSnooze: function (s) { state.snooze = s; renderAll(); }
  };

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () { /* noop */ });
    });
  }
})();
