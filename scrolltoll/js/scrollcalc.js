// 침대 릴스 통행료 (ScrollToll) — 계산 로직
// 100% 기기 안에서 도는 재미·습관용 추정치. 의학적 진단이 아니다.
(function (root) {
  'use strict';

  // 권장 수면 7시간 30분(450분)을 '뇌 배터리 풀충전' 기준으로 삼는다.
  var SLEEP_NEED = 450;

  var REEL_MIN = 10;
  var REEL_MAX = 180;
  var DEFAULT_REEL = 40;
  var REEL_CHIPS = [15, 30, 40, 60, 90, 120, 180];

  var DEFAULT_WAKE = 7 * 60; // 07:00
  var WAKE_CHIPS = [330, 360, 390, 420, 450, 480, 540, 600]; // 05:30 ~ 10:00

  // 취침 직전 모드/밝기 보정
  // delayAdd = 입면 지연을 더 밀어내는 분, effMul = 수면 효율 손실 배수
  var MODES = [
    { key: 'bright', label: '어두운 방 밝은 화면', short: '밝은 화면', icon: '🔆', delayAdd: 6, effMul: 1.0, note: '블루라이트 풀파워' },
    { key: 'night', label: '야간모드·나이트시프트', short: '야간모드', icon: '🌙', delayAdd: 3, effMul: 0.7, note: '파란 빛 줄임' },
    { key: 'audio', label: '침대에서 소리로만 듣기', short: '소리만', icon: '🎧', delayAdd: 0, effMul: 0.45, note: '눈 감고 귀만' }
  ];
  var DEFAULT_MODE = 'bright';

  var AMERICANO_PRICE = 4500; // 편의점·카페 평균 아메리카노 한 잔
  var SHOT_RESTORE = 11;      // 아메리카노 1잔이 되돌리는 뇌 배터리 %(재미 환산)
  var MONTH_DAYS = 20;        // 한 달 평균 취침일

  var CURVE_START_BATTERY = 35; // 취침 시점 뇌 배터리(재미 설정값)

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function mod(n, m) { return ((n % m) + m) % m; }
  function clock(mins) {
    var m = mod(Math.round(mins), 1440);
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  function won(n) { return Number(n).toLocaleString('ko-KR'); }

  function reelLabel(min) { return clamp(Math.round(min), REEL_MIN, REEL_MAX) + '분'; }
  function durationLabel(mins) {
    var m = Math.max(0, Math.round(mins));
    var h = Math.floor(m / 60), r = m % 60;
    if (h > 0) return h + '시간' + (r > 0 ? ' ' + r + '분' : '');
    return r + '분';
  }

  function modeByKey(key) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].key === key) return MODES[i];
    return MODES[0];
  }

  // 등급(청구 종류)
  function tierFor(loss) {
    if (loss <= 8) return { key: 'free', label: '통행료 면제' };
    if (loss <= 20) return { key: 't1', label: '1종 통행료' };
    if (loss <= 35) return { key: 't2', label: '2종 통행료' };
    if (loss <= 55) return { key: 'fine', label: '과태료' };
    return { key: 'seize', label: '뇌 압류' };
  }

  // 릴스 시간 → 입면 지연·효율 손실·실수면·뇌 배터리
  function sleepModel(reelMin, mode) {
    var reel = Math.max(0, Math.round(reelMin));
    var delay, eff;
    if (reel <= 0) {
      delay = 16;   // 릴스 없이도 사람은 바로 안 잠든다
      eff = 1;
    } else {
      delay = Math.round(16 + reel * 0.4 + mode.delayAdd);
      eff = clamp(Math.round(1 + reel * 0.12 * mode.effMul), 1, 35);
    }
    var rawSleep = Math.max(0, SLEEP_NEED - reel - delay);
    var realSleep = Math.max(0, Math.round(rawSleep * (1 - eff / 100)));
    var battery = clamp(Math.round(realSleep / SLEEP_NEED * 100), 0, 100);
    return { delay: delay, eff: eff, rawSleep: rawSleep, realSleep: realSleep, battery: battery, loss: 100 - battery };
  }

  // 시간대별 뇌 배터리 회복 곡선 (t = 권장 취침 시각부터 흐른 분, 0~450)
  function buildCurve(sleepStart, endBattery) {
    var pts = [];
    var start = CURVE_START_BATTERY;
    var span = Math.max(1, SLEEP_NEED - sleepStart);
    for (var t = 0; t <= SLEEP_NEED; t += 6) {
      var v;
      if (t <= sleepStart) {
        v = start;
      } else {
        var p = (t - sleepStart) / span;
        var e = p * (2 - p); // easeOutQuad
        v = start + (endBattery - start) * e;
      }
      pts.push({ t: t, v: Math.round(clamp(v, 0, 100)) });
    }
    return pts;
  }

  function compute(input) {
    input = input || {};
    var reel = clamp(Math.round(typeof input.reelMinutes === 'number' && !isNaN(input.reelMinutes) ? input.reelMinutes : DEFAULT_REEL), REEL_MIN, REEL_MAX);
    var wake = mod(Math.round(typeof input.wakeMinutes === 'number' && !isNaN(input.wakeMinutes) ? input.wakeMinutes : DEFAULT_WAKE), 1440);
    var mode = modeByKey(input.modeKey || DEFAULT_MODE);

    var m = sleepModel(reel, mode);
    var base = sleepModel(0, mode);

    var idealBed = mod(wake - SLEEP_NEED, 1440);
    var phoneDown = mod(idealBed + reel, 1440);
    var asleep = mod(idealBed + reel + m.delay, 1440);

    var shots = Math.round((m.loss / SHOT_RESTORE) * 10) / 10;
    var coffeeCost = Math.round((m.loss / SHOT_RESTORE) * AMERICANO_PRICE / 100) * 100;
    var monthlyCost = coffeeCost * MONTH_DAYS;
    var tier = tierFor(m.loss);

    var reason = '릴스 ' + reel + '분 + 입면 지연 ' + m.delay + '분 — 잠든 시각이 ' +
      clock(asleep) + '로 밀려 실수면이 ' + durationLabel(m.realSleep) + '으로 줄었어요.';

    var defenseLine = '지금 멈추면 뇌 배터리 ' + m.battery + '%에서 추가 청구 ₩0 · 30초 타이머를 끝내면 도장이 찍혀요.';

    return {
      reelMinutes: reel,
      reelLabel: reelLabel(reel),
      wakeMinutes: wake,
      wakeClock: clock(wake),
      modeKey: mode.key,
      modeLabel: mode.label,
      modeShort: mode.short,
      modeIcon: mode.icon,
      sleepNeed: SLEEP_NEED,
      delayMin: m.delay,
      effLossPct: m.eff,
      rawSleepMin: m.rawSleep,
      realSleepMin: m.realSleep,
      realSleepLabel: durationLabel(m.realSleep),
      battery: m.battery,
      batteryLoss: m.loss,
      batteryLossLabel: '-' + m.loss + '%',
      baselineBattery: base.battery,
      baselineLoss: base.loss,
      diffFromBaseline: base.battery - m.battery,
      idealBedMinutes: idealBed,
      idealBedClock: clock(idealBed),
      phoneDownMinutes: phoneDown,
      phoneDownClock: clock(phoneDown),
      asleepMinutes: asleep,
      asleepClock: clock(asleep),
      shots: shots,
      coffeeCost: coffeeCost,
      coffeeCostLabel: won(coffeeCost) + '원',
      monthlyCost: monthlyCost,
      monthlyCostLabel: won(monthlyCost) + '원',
      tierKey: tier.key,
      tierLabel: tier.label,
      reason: reason,
      defenseLine: defenseLine,
      curveBaseline: buildCurve(16, base.battery),
      curveSelected: buildCurve(reel + m.delay, m.battery)
    };
  }

  root.ScrollTollCalc = {
    SLEEP_NEED: SLEEP_NEED,
    REEL_MIN: REEL_MIN,
    REEL_MAX: REEL_MAX,
    DEFAULT_REEL: DEFAULT_REEL,
    REEL_CHIPS: REEL_CHIPS,
    DEFAULT_WAKE: DEFAULT_WAKE,
    WAKE_CHIPS: WAKE_CHIPS,
    MODES: MODES,
    DEFAULT_MODE: DEFAULT_MODE,
    AMERICANO_PRICE: AMERICANO_PRICE,
    SHOT_RESTORE: SHOT_RESTORE,
    MONTH_DAYS: MONTH_DAYS,
    CURVE_START_BATTERY: CURVE_START_BATTERY,
    clamp: clamp,
    pad2: pad2,
    clock: clock,
    won: won,
    reelLabel: reelLabel,
    durationLabel: durationLabel,
    modeByKey: modeByKey,
    tierFor: tierFor,
    sleepModel: sleepModel,
    compute: compute
  };
})(typeof window !== 'undefined' ? window : globalThis);
