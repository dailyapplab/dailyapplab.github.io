// 내일 얼굴 계산기 (SleepFace) — 취침 시각 → 내일 아침 컨디션·수면 빚 계산
// 100% 브라우저 안에서 계산하는 참고용 추정 공식 (AI 서버 호출 없음)
(function (root) {
  'use strict';

  var STEPS = 12;                    // 22:30 ~ 04:00, 30분 단위 (0..11)
  var BED_START = 22 * 60 + 30;      // 22:30
  var WAKE_DEFAULT = 6 * 60 + 30;    // 06:30
  var RECOMMENDED_MIN = 7 * 60 + 30; // 권장 수면 7시간 30분

  // 기본 기상 06:30 기준 — 취침이 30분 늦어질수록 한 단계씩
  var BASE_SCORE = [92, 91, 90, 74, 70, 66, 62, 44, 38, 36, 34, 32];
  var CRAVING    = [5, 8, 12, 20, 24, 28, 32, 33, 34, 42, 48, 53];
  var BAG        = [0.05, 0.10, 0.16, 0.44, 0.52, 0.60, 0.68, 0.86, 0.92, 0.95, 0.97, 1.0];
  var SALLOW     = [0.00, 0.03, 0.08, 0.24, 0.32, 0.40, 0.48, 0.68, 0.74, 0.80, 0.86, 0.92];
  var PUFF       = [0.00, 0.00, 0.04, 0.22, 0.30, 0.38, 0.46, 0.68, 0.74, 0.80, 0.86, 0.92];

  var BANDS = {
    good: { key: 'good', label: '맑음', emoji: '🌤️', title: '맑음 · 생기 있는 아침' },
    meh:  { key: 'meh',  label: '흐림', emoji: '☁️', title: '흐림 · 커피 두 잔 각오' },
    bad:  { key: 'bad',  label: '퀭함', emoji: '😪', title: '퀭함 · 다크서클 각오 단단히' }
  };

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function normMinutes(m) { return ((m % 1440) + 1440) % 1440; }

  function fmtHM(m) {
    m = normMinutes(Math.round(m));
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  function parseHM(s) {
    if (typeof s !== 'string') return null;
    var m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var h = Number(m[1]), mm = Number(m[2]);
    if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
    return h * 60 + mm;
  }

  function stepToBedMinutes(step) {
    return normMinutes(BED_START + step * 30);
  }

  function stepToLabel(step) {
    return fmtHM(BED_START + step * 30);
  }

  function sleepMinutes(step, wakeMin) {
    var bed = stepToBedMinutes(step);
    var diff = wakeMin - bed;
    if (diff <= 0) diff += 1440;
    return diff;
  }

  function fmtDur(mins) {
    mins = Math.max(0, Math.round(mins));
    var h = Math.floor(mins / 60), m = mins % 60;
    if (h && m) return h + '시간 ' + pad2(m) + '분';
    if (h) return h + '시간';
    return m + '분';
  }

  function compute(step, wakeMin) {
    step = clamp(Math.round(Number(step) || 0), 0, STEPS - 1);
    if (wakeMin == null) wakeMin = WAKE_DEFAULT;
    wakeMin = clamp(Math.round(Number(wakeMin) || WAKE_DEFAULT), 0, 1439);

    // 기상 시각을 30분 미루거나 당기면 ±3점 (기본 06:30 = 390분)
    var wakeAdj = Math.round((wakeMin - WAKE_DEFAULT) * 0.1);
    var score = clamp(BASE_SCORE[step] + wakeAdj, 5, 99);
    var base22 = clamp(BASE_SCORE[0] + wakeAdj, 5, 99);
    var diff = Math.max(0, base22 - score);

    var bandKey = step <= 2 ? 'good' : step <= 6 ? 'meh' : 'bad';
    var band = BANDS[bandKey];

    var sleepMin = sleepMinutes(step, wakeMin);
    var debtMin = Math.max(0, RECOMMENDED_MIN - sleepMin);
    var coffee = bandKey === 'good' ? 1 : bandKey === 'meh' ? 2 : 3;
    var craving = CRAVING[step];
    var bag = BAG[step], sallow = SALLOW[step], puff = PUFF[step];

    var darkLabel = bag < 0.25 ? '거의 없음' : bag < 0.75 ? '옅게 시작' : '진함';
    var darkSub = bandKey === 'good' ? '부기 없음' : bandKey === 'meh' ? '약한 그림자' : '부기 · 칙칙함';
    var coffeeSub = bandKey === 'good' ? '각성 부족 없음' : bandKey === 'meh' ? '오후 졸음 주의' : '카페인 없이 못 버팀';
    var cravingSub = bandKey === 'good' ? '낮음' : bandKey === 'meh' ? '탄수화물 땡김' : '폭식 확률 높음';

    var verdict;
    if (bandKey === 'good') {
      verdict = step === 0
        ? '22:30 취침이면 내일 아침 ' + score + '점 — 이게 제일 쉬운 웰니스예요.'
        : '지금 자면 내일 아침 ' + score + '점, 커피 1잔이면 충분해요.';
    } else if (bandKey === 'meh') {
      verdict = '내일 아침 ' + score + '점 · 커피 2잔 각오. 30분만 당기면 최고 ' + base22 + '점까지 올라가요.';
    } else {
      verdict = '내일 아침 ' + score + '점 · 수면 빚 ' + (debtMin ? fmtDur(debtMin) : '없음') + '. 내일 거울 보기 전에 마음의 준비를.';
    }

    return {
      step: step,
      wakeMin: wakeMin,
      bedMin: stepToBedMinutes(step),
      bedLabel: stepToLabel(step),
      wakeLabel: fmtHM(wakeMin),
      sleepMin: sleepMin,
      sleepLabel: fmtDur(sleepMin),
      debtMin: debtMin,
      debtLabel: debtMin > 0 ? fmtDur(debtMin) : '없음',
      score: score,
      base22: base22,
      diff: diff,
      band: bandKey,
      bandLabel: band.label,
      bandEmoji: band.emoji,
      bandTitle: band.title,
      coffee: coffee,
      coffeeLabel: coffee + '잔',
      coffeeSub: coffeeSub,
      craving: craving,
      cravingLabel: '+' + craving + '%',
      cravingSub: cravingSub,
      bag: bag,
      sallow: sallow,
      puff: puff,
      darkLabel: darkLabel,
      darkSub: darkSub,
      glow: bandKey === 'good' ? 1 : bandKey === 'meh' ? 0.35 : 0,
      verdict: verdict
    };
  }

  function cssFilter(r) {
    // 누런기·칙칙함: fatigue(sallow) 0→1에 따라 채도·밝기↓, sepia·hue-rotate↑
    var f = r.sallow;
    var sat = (1.08 - 0.40 * f).toFixed(3);
    var bri = (1.02 - 0.17 * f).toFixed(3);
    var con = (1.00 + 0.06 * f).toFixed(3);
    var sep = (0.42 * f).toFixed(3);
    var hue = (-14 * f).toFixed(1);
    return 'saturate(' + sat + ') brightness(' + bri + ') contrast(' + con + ') sepia(' + sep + ') hue-rotate(' + hue + 'deg)';
  }

  root.SleepFaceCalc = {
    STEPS: STEPS,
    BED_START: BED_START,
    WAKE_DEFAULT: WAKE_DEFAULT,
    RECOMMENDED_MIN: RECOMMENDED_MIN,
    BANDS: BANDS,
    pad2: pad2,
    clamp: clamp,
    fmtHM: fmtHM,
    parseHM: parseHM,
    fmtDur: fmtDur,
    stepToBedMinutes: stepToBedMinutes,
    stepToLabel: stepToLabel,
    sleepMinutes: sleepMinutes,
    compute: compute,
    cssFilter: cssFilter
  };
})(window);
