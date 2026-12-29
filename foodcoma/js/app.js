// 점심 식곤증 예보관 (FoodComa) — 앱 컨트롤러
// 100% 로컬: 오늘 점심 선택 → 식곤증 특보(등급·피크 시각·졸음 곡선) + 10분 걷기 타이머 + Canvas 특보 카드 PNG
(function () {
  'use strict';

  var C = window.FoodComaCalc;

  function $(id) { return document.getElementById(id); }

  var TIMER_TOTAL = 600000;        // 10분
  var STAGE_MS = TIMER_TOTAL / 3;  // 3분 20초 × 3단계
  var RING_R = 86;
  var RING_C = 2 * Math.PI * RING_R;

  var STAGES = [
    { label: '1단계 · 시동 걸기' },
    { label: '2단계 · 페이스 올리기' },
    { label: '3단계 · 마무리' }
  ];

  var GRADE_STYLE = {
    safe: { color: '#15803D', soft: '#DCFCE7', band: '#16A34A', bandInk: '#FFFFFF' },
    watch: { color: '#A15C07', soft: '#FEF3C7', band: '#F5B100', bandInk: '#2A1C00' },
    warn: { color: '#C2410C', soft: '#FFEDD5', band: '#EA580C', bandInk: '#FFFFFF' },
    shutdown: { color: '#B91C1C', soft: '#FEE2E2', band: '#DC2626', bandInk: '#FFFFFF' }
  };

  var state = {
    cat: 'all',
    menuId: C.DEFAULT_MENU,
    mealMinutes: C.defaultMealMinutes(new Date()),
    portionKey: C.DEFAULT_PORTION,
    drinkKey: C.DEFAULT_DRINK,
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
    catTabs: $('catTabs'),
    menuGrid: $('menuGrid'),
    menuPicked: $('menuPicked'),
    mealTime: $('mealTime'),
    timeChips: document.querySelectorAll('.time-chip'),
    portionSeg: $('portionSeg'),
    drinkSeg: $('drinkSeg'),
    bulletin: $('bulletin'),
    bNo: $('bNo'),
    bGrade: $('bGrade'),
    bPeak: $('bPeak'),
    bHeroSub: $('bHeroSub'),
    bReason: $('bReason'),
    bMenu: $('bMenu'),
    bPortion: $('bPortion'),
    bDrink: $('bDrink'),
    bSpike: $('bSpike'),
    bLoad: $('bLoad'),
    bDefenseLine: $('bDefenseLine'),
    bIssued: $('bIssued'),
    curveSvg: $('curveSvg'),
    bStamp: $('bStamp'),
    stampDate: $('stampDate'),
    stampDate2: $('stampDate2'),
    btnCard: $('btnCard'),
    timerCard: $('timerCard'),
    ringFg: $('ringFg'),
    timerClock: $('timerClock'),
    timerStageLabel: $('timerStageLabel'),
    stageItems: document.querySelectorAll('.stage-item'),
    btnTimerToggle: $('btnTimerToggle'),
    btnTimerReset: $('btnTimerReset'),
    timerHint: $('timerHint'),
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
  function todayLabel(now) {
    return now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate());
  }
  function issuedLabel(now) {
    return todayLabel(now) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  }
  function nowMinutesRounded() {
    var d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  /* ---------------- URL 파라미터 (?m=donkatsu&t=750&p=normal&d=none) ---------------- */
  function hasKey(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return true;
    return false;
  }

  function initFromParams() {
    try {
      var p = new URLSearchParams(location.search);
      var m = p.get('m');
      if (m && C.menuById(m)) state.menuId = m;
      var t = p.get('t');
      if (t !== null && /^\d{1,4}$/.test(t)) state.mealMinutes = C.clamp(Number(t), 0, 1439);
      var pt = p.get('p');
      if (pt && hasKey(C.PORTIONS, pt)) state.portionKey = pt;
      var d = p.get('d');
      if (d && hasKey(C.DRINKS, d)) state.drinkKey = d;
    } catch (e) { /* noop */ }
  }

  /* ---------------- 메뉴·세그먼트 버튼 생성 ---------------- */
  function buildMenus() {
    C.CATS.forEach(function (cat) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'cat-tab';
      b.dataset.cat = cat.key;
      b.setAttribute('role', 'tab');
      b.textContent = cat.label;
      b.addEventListener('click', function () {
        state.cat = cat.key;
        renderAll();
      });
      el.catTabs.appendChild(b);
    });

    C.MENUS.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-btn';
      b.dataset.id = m.id;
      b.dataset.cat = m.cat;
      b.setAttribute('aria-pressed', 'false');
      var em = document.createElement('span');
      em.className = 'm-emoji';
      em.setAttribute('aria-hidden', 'true');
      em.textContent = m.emoji;
      var nm = document.createElement('span');
      nm.className = 'm-name';
      nm.textContent = m.name;
      b.appendChild(em);
      b.appendChild(nm);
      b.addEventListener('click', function () {
        state.menuId = m.id;
        renderAll();
      });
      el.menuGrid.appendChild(b);
    });
  }

  function buildSegs() {
    C.PORTIONS.forEach(function (pt) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn';
      b.dataset.portion = pt.key;
      b.textContent = pt.label;
      b.addEventListener('click', function () {
        state.portionKey = pt.key;
        renderAll();
      });
      el.portionSeg.appendChild(b);
    });

    C.DRINKS.forEach(function (dr) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn';
      b.dataset.drink = dr.key;
      b.textContent = dr.label;
      b.addEventListener('click', function () {
        state.drinkKey = dr.key;
        renderAll();
      });
      el.drinkSeg.appendChild(b);
    });
  }

  /* ---------------- 졸음 곡선 SVG ---------------- */
  function renderCurve(r) {
    var W = 640, H = 252, padL = 34, padR = 14, padT = 18, padB = 34;
    var pw = W - padL - padR, ph = H - padT - padB;
    function X(t) { return padL + (t / 240) * pw; }
    function Y(v) { return padT + ph * (1 - v / 100); }
    function toPath(pts) {
      return pts.map(function (p, i) {
        return (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.v).toFixed(1);
      }).join(' ');
    }

    var lineD = toPath(r.curve);
    var walkD = toPath(r.walkCurve);
    var areaD = lineD + ' L' + X(240).toFixed(1) + ' ' + Y(0).toFixed(1) +
      ' L' + X(0).toFixed(1) + ' ' + Y(0).toFixed(1) + ' Z';

    var svg = '';

    [0, 50, 100].forEach(function (v) {
      svg += '<line x1="' + padL + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - padR) +
        '" y2="' + Y(v).toFixed(1) + '" stroke="#C9CBD1" stroke-width="' + (v === 0 ? 1.6 : 1) + '"' +
        (v === 0 ? '' : ' stroke-dasharray="3 5"') + '/>';
      svg += '<text x="' + (padL - 6) + '" y="' + (Y(v) + 4).toFixed(1) +
        '" text-anchor="end" font-size="13" font-weight="700" fill="#8A8F9A">' + v + '</text>';
    });

    for (var hr = 0; hr <= 4; hr++) {
      var t = hr * 60, xx = X(t);
      var anchor = hr === 0 ? 'start' : (hr === 4 ? 'end' : 'middle');
      svg += '<line x1="' + xx.toFixed(1) + '" y1="' + padT + '" x2="' + xx.toFixed(1) + '" y2="' +
        Y(0).toFixed(1) + '" stroke="#DADCE1" stroke-width="1"/>';
      svg += '<text x="' + xx.toFixed(1) + '" y="' + (H - 9) + '" text-anchor="' + anchor +
        '" font-size="15" font-weight="700" fill="#6B707C">' + C.clock(r.mealMinutes + t) + '</text>';
    }

    svg += '<path d="' + areaD + '" style="fill: var(--grade); fill-opacity: 0.10;"/>';
    svg += '<path d="' + walkD + '" fill="none" stroke="#6B7280" stroke-width="3" stroke-dasharray="7 7" stroke-linecap="round"/>';
    svg += '<path d="' + lineD + '" fill="none" style="stroke: var(--grade);" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>';

    var px = X(r.offset), py = Y(r.load);
    svg += '<line x1="' + px.toFixed(1) + '" y1="' + py.toFixed(1) + '" x2="' + px.toFixed(1) + '" y2="' +
      Y(0).toFixed(1) + '" style="stroke: var(--grade);" stroke-width="2.5" stroke-dasharray="4 5"/>';
    svg += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) +
      '" r="8" style="fill: var(--grade);" stroke="#F7F5EE" stroke-width="3"/>';

    var lx = px + 12, lAnchor = 'start';
    if (px > W - 150) { lx = px - 12; lAnchor = 'end'; }
    var ly = py - 12;
    if (ly < padT + 18) ly = py + 30; // 정점이 위쪽에 붙으면 점 아래로
    svg += '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + lAnchor +
      '" font-size="17" font-weight="900" style="fill: var(--grade);" stroke="#F7F5EE" stroke-width="5" stroke-linejoin="round" paint-order="stroke">' + r.peakClock + ' 피크</text>';

    el.curveSvg.innerHTML = svg;
    el.curveSvg.setAttribute('aria-label',
      '시간대별 졸음 곡선. ' + r.mealClock + ' 식사 완료, ' + r.peakClock + '에 졸음 정점 ' + r.load +
      '점, 10분 산책 후 ' + r.walkLoad + '점.');
  }

  /* ---------------- 메인 렌더 ---------------- */
  function renderAll() {
    var r = C.compute({
      menuId: state.menuId,
      mealMinutes: state.mealMinutes,
      portionKey: state.portionKey,
      drinkKey: state.drinkKey
    });
    state.lastResult = r;

    el.app.dataset.defended = state.defended ? '1' : '0';
    el.bulletin.dataset.defended = state.defended ? '1' : '0';

    // 카테고리 탭
    Array.prototype.forEach.call(el.catTabs.children, function (tab) {
      var on = tab.dataset.cat === state.cat;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    // 메뉴 버튼
    Array.prototype.forEach.call(el.menuGrid.children, function (b) {
      var on = b.dataset.id === r.menuId;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.hidden = state.cat !== 'all' && b.dataset.cat !== state.cat;
    });
    el.menuPicked.innerHTML = '고른 메뉴 · <b>' + r.menuEmoji + ' ' + r.menuName + '</b>';

    // 시각
    el.mealTime.value = r.mealClock;
    var nowM = nowMinutesRounded();
    Array.prototype.forEach.call(el.timeChips, function (chip) {
      var t = chip.dataset.time;
      var on = t === 'now' ? state.mealMinutes === nowM : Number(t) === state.mealMinutes;
      chip.classList.toggle('active', on);
    });

    // 밥 양 · 음료
    Array.prototype.forEach.call(el.portionSeg.children, function (b) {
      var on = b.dataset.portion === r.portionKey;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(el.drinkSeg.children, function (b) {
      var on = b.dataset.drink === r.drinkKey;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    // 특보
    el.bulletin.dataset.grade = r.gradeKey;
    el.bGrade.textContent = r.gradeLabel;
    el.bHeroSub.textContent = r.gradeSub;
    el.bPeak.textContent = r.peakLabel;
    el.bReason.textContent = r.reason;
    el.bMenu.textContent = r.menuEmoji + ' ' + r.menuName;
    el.bPortion.textContent = r.portionLabel;
    el.bDrink.textContent = r.drinkLabel;
    el.bSpike.textContent = r.spike + '% · ' + r.spikeLabel;
    el.bLoad.textContent = r.load + ' / 100';
    el.bDefenseLine.textContent = state.defended ? '✓ 방어 성공 — ' + r.defenseLine : r.defenseLine;

    var now = new Date();
    var mmdd = pad2(now.getMonth() + 1) + pad2(now.getDate());
    el.bNo.textContent = '제 ' + mmdd + '-' + r.load + '호';
    el.bIssued.textContent = '발표 ' + issuedLabel(now) + ' · NO.FC-' + mmdd + '-' + r.load + ' · 100% 기기 안 계산';
    el.stampDate.textContent = todayLabel(now);
    el.stampDate2.textContent = todayLabel(now);

    renderCurve(r);

    if (!el.cardModal.hidden) drawCard(r, now);
  }

  /* ---------------- 10분 걷기 타이머 ---------------- */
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

  function updateTimerUI() {
    var t = state.timer;
    var remaining = state.defended ? 0 : Math.max(0, t.remaining);
    var ratio = remaining / TIMER_TOTAL;
    el.ringFg.style.strokeDasharray = RING_C.toFixed(2);
    el.ringFg.style.strokeDashoffset = (RING_C * (1 - ratio)).toFixed(2);
    el.timerClock.textContent = timeLabel(remaining);

    var idx = stageFromRemaining(remaining);
    if (state.defended) {
      el.timerStageLabel.textContent = '방어 성공';
    } else if (t.running) {
      el.timerStageLabel.textContent = STAGES[idx].label;
    } else if (remaining === TIMER_TOTAL) {
      el.timerStageLabel.textContent = '준비';
    } else {
      el.timerStageLabel.textContent = STAGES[idx].label + ' · 일시정지';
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
      el.btnTimerToggle.textContent = '✓ 방어 성공';
      el.btnTimerToggle.disabled = true;
      el.btnTimerToggle.classList.remove('running');
      el.timerHint.innerHTML = '방어 성공! 특보에 <b>‘방어 성공’</b> 도장이 찍혔어요. 내일 점심도 10분만 걸어요.';
    } else if (t.running) {
      el.btnTimerToggle.textContent = '⏸ 일시정지';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.add('running');
      el.timerHint.innerHTML = '완료하면 특보에 <b>‘방어 성공’</b> 도장이 쾅 찍혀요.';
    } else if (t.remaining < TIMER_TOTAL) {
      el.btnTimerToggle.textContent = '▶ 계속하기';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.remove('running');
    } else {
      el.btnTimerToggle.textContent = '▶ 10분 산책 시작';
      el.btnTimerToggle.disabled = false;
      el.btnTimerToggle.classList.remove('running');
      el.timerHint.innerHTML = '완료하면 특보에 <b>‘방어 성공’</b> 도장이 쾅 찍혀요.';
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
    if (state.defended) return;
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
    state.defended = true;
    el.app.dataset.defended = '1';
    el.bulletin.dataset.defended = '1';

    el.timerCard.classList.remove('paid');
    void el.timerCard.offsetWidth;
    el.timerCard.classList.add('paid');

    var now = new Date();
    el.stampDate.textContent = todayLabel(now);
    el.stampDate2.textContent = todayLabel(now);

    renderAll();
    updateTimerUI();
    showToast('방어 성공! 10분 산책 완료 — 특보에 도장이 찍혔어요');
  }

  function resetTimer() {
    var t = state.timer;
    t.running = false;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    t.remaining = TIMER_TOTAL;
    state.defended = false;
    el.app.dataset.defended = '0';
    el.bulletin.dataset.defended = '0';
    el.timerCard.classList.remove('paid');
    renderAll();
    updateTimerUI();
    showToast('타이머를 리셋했어요');
  }

  /* ---------------- 특보 카드 캔버스 (1080×1440) ---------------- */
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

  function drawStamp(c, cx, cy, dateStr) {
    c.save();
    c.translate(cx, cy);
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
    var word = '방어 성공';
    var size = 46;
    c.font = '900 ' + size + 'px ' + F_SANS;
    var w = c.measureText(word).width;
    if (w > 164) {
      size = Math.floor(size * 164 / w);
      c.font = '900 ' + size + 'px ' + F_SANS;
    }
    c.fillText(word, 0, 10);
    c.font = '800 19px ' + F_SANS;
    c.fillText('10분 산책 완료', 0, 42);
    c.font = '700 15px ' + F_MONO;
    c.fillText(dateStr, 0, 64);

    // 도장 잉크 빠진 점
    var seed = 77123;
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
          // 한 단어가 너무 길면 글자 단위로 자른다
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
    var G = GRADE_STYLE[r.gradeKey] || GRADE_STYLE.shutdown;
    var ink = '#17181C', sub = '#5B606C', lineCol = '#9A9DA6';
    var mmdd = pad2(now.getMonth() + 1) + pad2(now.getDate());
    var noStr = '제 ' + mmdd + '-' + r.load + '호';

    c.clearRect(0, 0, W, H);

    // 종이 바탕
    var bgGrad = c.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#FCFBF7');
    bgGrad.addColorStop(1, '#F1EFE7');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, W, H);

    // 상단 등급 밴드
    c.fillStyle = G.band;
    c.fillRect(0, 0, W, 320);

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

    // ---- 밴드 내용 ----
    c.save();
    c.globalAlpha = 0.85;
    c.font = '700 25px ' + F_MONO;
    c.fillStyle = G.bandInk;
    c.textAlign = 'left';
    c.fillText('✦ 식곤증 예보관 · FOODCOMA ✦', 64, 72);
    c.textAlign = 'right';
    c.fillText(noStr, W - 64, 72);
    c.restore();

    centerText('식 곤 증 특 보', 148, '800 26px ' + F_SANS, G.bandInk, 14);

    var bandFont = '900 100px ' + F_SANS;
    c.font = bandFont;
    var gw = c.measureText(r.gradeLabel).width;
    if (gw > W - 140) {
      bandFont = '900 ' + Math.floor(100 * (W - 140) / gw) + 'px ' + F_SANS;
    }
    centerText(r.gradeLabel, 250, bandFont, G.bandInk);

    c.save();
    c.globalAlpha = 0.9;
    c.font = '700 23px ' + F_SANS;
    c.fillStyle = G.bandInk;
    centerText('오늘 점심이 부른 졸음, 지금 예보합니다', 298, '700 23px ' + F_SANS, G.bandInk, 1);
    c.restore();

    // ---- 히어로 (왼쪽 정렬) ----
    var x0 = 64;
    c.textAlign = 'left';
    c.font = '600 27px ' + F_SANS;
    c.fillStyle = sub;
    c.fillText('예상 피크 졸음 시각', x0, 392);

    var timeSize = 106;
    c.font = '900 ' + timeSize + 'px ' + F_SANS;
    var tw = c.measureText(r.peakLabel).width;
    if (tw > 680) {
      timeSize = Math.floor(timeSize * 680 / tw);
      c.font = '900 ' + timeSize + 'px ' + F_SANS;
    }
    c.fillStyle = ink;
    c.fillText(r.peakLabel, x0, 494);

    c.font = '900 46px ' + F_SANS;
    c.fillStyle = G.color;
    c.fillText(r.gradeSub, x0, 558);

    // 이유 한 줄(들)
    var reasonFont = '700 29px ' + F_SANS;
    var rLines = wrapLines(c, r.reason, 952, reasonFont);
    var ry = 614;
    c.font = reasonFont;
    c.fillStyle = ink;
    c.textAlign = 'left';
    for (var i = 0; i < rLines.length; i++) {
      c.fillText(rLines[i], x0, ry + i * 42);
    }
    var afterReason = ry + (rLines.length - 1) * 42;

    // ---- 행 목록 ----
    var rule1 = afterReason + 30;
    dashed(rule1);
    var rowY = rule1 + 46, lh = 44;
    row('점심 메뉴', r.menuName, rowY);
    row('밥·면 양', r.portionLabel, rowY + lh);
    row('후식 음료', r.drinkLabel, rowY + lh * 2);
    row('혈당 스파이크 위험도 (추정)', r.spike + '% · ' + r.spikeLabel, rowY + lh * 3);
    row('오늘의 졸음 강도', r.load + ' / 100', rowY + lh * 4);
    var rule2 = rowY + lh * 4 + 30;
    dashed(rule2);

    // ---- 졸음 곡선 ----
    var headY = rule2 + 42;
    c.font = '800 26px ' + F_SANS;
    c.fillStyle = ink;
    c.textAlign = 'left';
    c.fillText('시간대별 졸음 곡선', 64, headY);
    c.font = '700 20px ' + F_SANS;
    c.fillStyle = sub;
    c.textAlign = 'right';
    c.fillText('— 방어 전    - - 10분 산책 후', W - 64, headY);
    c.textAlign = 'left';

    var chartX = 64, chartY = headY + 12, chartW = W - 128, chartH = 176;
    var padL = 40, padR = 10, padT = 14, padB = 30;
    var px0 = chartX + padL, px1 = chartX + chartW - padR;
    var py0 = chartY + padT, py1 = chartY + chartH - padB;
    function CX(t) { return px0 + (t / 240) * (px1 - px0); }
    function CY(v) { return py0 + (1 - v / 100) * (py1 - py0); }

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
      c.font = '700 16px ' + F_SANS;
      c.fillStyle = '#8A8F9A';
      c.textAlign = 'right';
      c.fillText(String(v), px0 - 8, CY(v) + 5);
    });

    for (var hr = 0; hr <= 4; hr++) {
      var t = hr * 60, xx = CX(t);
      c.save();
      c.strokeStyle = '#DADCE1';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(xx, py0);
      c.lineTo(xx, py1);
      c.stroke();
      c.restore();
      c.font = '700 17px ' + F_SANS;
      c.fillStyle = '#6B707C';
      c.textAlign = hr === 0 ? 'left' : (hr === 4 ? 'right' : 'center');
      c.fillText(C.clock(r.mealMinutes + t), xx, py1 + 24);
    }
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
    tracePath(r.curve);
    c.lineTo(CX(240), CY(0));
    c.lineTo(CX(0), CY(0));
    c.closePath();
    c.globalAlpha = 0.10;
    c.fillStyle = G.color;
    c.fill();
    c.restore();

    // 산책 후 (점선)
    c.save();
    c.strokeStyle = '#6B7280';
    c.lineWidth = 3.5;
    c.setLineDash([9, 8]);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    tracePath(r.walkCurve);
    c.stroke();
    c.restore();

    // 방어 전 (실선)
    c.save();
    c.strokeStyle = G.color;
    c.lineWidth = 6;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    tracePath(r.curve);
    c.stroke();
    c.restore();

    // 피크 표시
    var px = CX(r.offset), py = CY(r.load);
    c.save();
    c.strokeStyle = G.color;
    c.lineWidth = 2.5;
    c.setLineDash([5, 6]);
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(px, py1);
    c.stroke();
    c.restore();
    c.beginPath();
    c.fillStyle = G.color;
    c.arc(px, py, 10, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3.5;
    c.strokeStyle = '#F7F5EE';
    c.stroke();
    c.font = '900 23px ' + F_SANS;
    c.textAlign = px > W - 220 ? 'right' : 'left';
    var pkLabel = r.peakClock + ' 피크';
    var pkX = px + (px > W - 220 ? -14 : 14);
    var pkY = py - 14;
    if (pkY < py0 + 22) pkY = py + 36; // 정점이 위쪽에 붙으면 점 아래로
    c.lineJoin = 'round';
    c.lineWidth = 7;
    c.strokeStyle = '#F7F5EE';
    c.strokeText(pkLabel, pkX, pkY);
    c.fillStyle = G.color;
    c.fillText(pkLabel, pkX, pkY);
    c.textAlign = 'left';

    // ---- 방어 미션 박스 ----
    var boxY = chartY + chartH + 18;
    var boxH = 110;
    c.save();
    roundRectPath(c, 64, boxY, W - 128, boxH, 18);
    c.fillStyle = G.soft;
    c.fill();
    c.strokeStyle = G.color;
    c.lineWidth = 2.6;
    c.setLineDash([10, 8]);
    c.stroke();
    c.restore();

    c.font = '800 22px ' + F_SANS;
    c.fillStyle = G.color;
    c.fillText('방어 미션 · 식후 10분 걷기', 94, boxY + 42);

    var defMain;
    if (r.gradeKey === 'safe') {
      defMain = '졸음 강도 ' + r.load + ' → ' + r.walkLoad + ' · 이미 안전';
    } else if (r.walkGradeKey !== r.gradeKey) {
      defMain = '졸음 강도 ' + r.load + ' → ' + r.walkLoad + ' · ‘' + r.walkGradeLabel + '’ 단계로 완화';
    } else {
      defMain = '졸음 강도 ' + r.load + ' → ' + r.walkLoad + ' · 그래도 ‘' + r.walkGradeLabel + '’';
    }
    if (state.defended) defMain = '✓ 방어 성공 · ' + defMain;

    var defFont = '900 33px ' + F_SANS;
    c.font = defFont;
    var dw = c.measureText(defMain).width;
    if (dw > W - 128 - 60) {
      defFont = '900 ' + Math.floor(33 * (W - 128 - 60) / dw) + 'px ' + F_SANS;
      c.font = defFont;
    }
    c.fillStyle = ink;
    c.fillText(defMain, 94, boxY + 88);

    // ---- 푸터 ----
    var footY = boxY + boxH;
    centerText('@l.siheon_ · 제일 쉬운 웰니스', footY + 46, '900 28px ' + F_SANS, ink);
    centerText('발표 ' + issuedLabel(now) + ' · NO.FC-' + mmdd + '-' + r.load + ' · 100% 기기 안 계산',
      footY + 80, '700 19px ' + F_MONO, sub);
    centerText('재미로 보는 추정치 · 의학적 진단 아님 · dailyapplab.github.io/foodcoma',
      footY + 108, '600 18px ' + F_SANS, sub);

    // ---- 방어 성공 도장 ----
    if (state.defended) drawStamp(c, 882, 466, todayLabel(now));

    return canvas;
  }

  function openCard() {
    var r = state.lastResult || C.compute(state);
    drawCard(r, new Date());
    el.cardModal.hidden = false;
    showToast(state.defended ? '방어 성공 도장이 찍힌 특보 카드예요 · 이미지로 저장해 보세요' : '특보 카드가 뽑혔어요 · 이미지로 저장해 보세요');
    try { el.btnDownload.focus(); } catch (e) { /* noop */ }
  }

  function closeCard() {
    el.cardModal.hidden = true;
  }

  function downloadCard() {
    var canvas = el.cardCanvas;
    var now = new Date();
    var name = 'foodcoma-report-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' +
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
    showToast('식곤증 특보 카드 PNG를 저장했어요');
  }

  /* ---------------- 이벤트 ---------------- */
  function onTimeInput() {
    var v = el.mealTime.value;
    if (!/^\d{2}:\d{2}/.test(v)) return;
    var hh = Number(v.slice(0, 2)), mm = Number(v.slice(3, 5));
    if (isNaN(hh) || isNaN(mm)) return;
    state.mealMinutes = C.clamp(hh * 60 + mm, 0, 1439);
    renderAll();
  }
  el.mealTime.addEventListener('change', onTimeInput);
  el.mealTime.addEventListener('input', onTimeInput);

  Array.prototype.forEach.call(el.timeChips, function (chip) {
    chip.addEventListener('click', function () {
      var t = chip.dataset.time;
      state.mealMinutes = t === 'now' ? nowMinutesRounded() : C.clamp(Number(t) || 0, 0, 1439);
      renderAll();
    });
  });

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

  el.btnTimerReset.addEventListener('click', resetTimer);

  /* ---------------- 시작 ---------------- */
  buildMenus();
  buildSegs();
  initFromParams();
  renderAll();
  updateTimerUI();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* noop */ });
    });
  }

  // QA·디버그용 (공개 정보만 · 개인정보 없음)
  window.FoodComaDebug = {
    getState: function () {
      var t = state.timer;
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      var remaining = state.defended ? 0 : (t.running ? Math.max(0, t.endAt - now) : t.remaining);
      return {
        cat: state.cat,
        defended: state.defended,
        timer: { running: t.running, remainingMs: Math.round(remaining), stage: stageFromRemaining(remaining) },
        selections: {
          menuId: state.menuId, mealMinutes: state.mealMinutes,
          portionKey: state.portionKey, drinkKey: state.drinkKey
        },
        result: state.lastResult
      };
    },
    setMenu: function (id) { if (C.menuById(id)) { state.menuId = id; renderAll(); } },
    setMealMinutes: function (m) { state.mealMinutes = C.clamp(Number(m) || 0, 0, 1439); renderAll(); },
    setPortion: function (k) { if (hasKey(C.PORTIONS, k)) { state.portionKey = k; renderAll(); } },
    setDrink: function (k) { if (hasKey(C.DRINKS, k)) { state.drinkKey = k; renderAll(); } },
    setCat: function (k) { state.cat = k; renderAll(); },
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
    openCard: openCard,
    closeCard: closeCard
  };
})();
