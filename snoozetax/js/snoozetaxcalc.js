// 스누즈택스 (SnoozeTax) — 계산 로직
// 100% 기기 안에서 도는 재미·습관용 추정치. 의학적 진단이 아니다.
(function (root) {
  'use strict';

  var CYCLE_MIN = 90;             // 수면 주기 참고치(분)
  var ALARM_MIN = 1;
  var ALARM_MAX = 10;
  var DEFAULT_ALARMS = 5;
  var SNOOZE_OPTIONS = [5, 10, 15];
  var DEFAULT_SNOOZE = 5;
  var WAKE_MIN = 360;             // 06:00
  var WAKE_MAX = 600;             // 10:00
  var WAKE_STEP = 10;
  var DEFAULT_WAKE = 420;         // 07:00
  var WAKE_PRESETS = [390, 420, 450, 480, 510, 540];  // 06:30 ~ 09:00
  var BED_PRESETS = [1350, 1380, 1410, 0, 30, 60];    // 22:30 23:00 23:30 00:00 00:30 01:00
  var DEFAULT_BED = 1410;         // 23:30
  var FRAG_LOSS = 0.7;            // 조각잠 회복 효율 30% 가정 → 잘려나간 회복 70% (계산은 ×7÷10 정수 연산)
  var MONTH_DAYS = 22;            // 한 달 평일
  var YEAR_DAYS = 264;            // 22일 × 12개월

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function mod(n, m) { return ((n % m) + m) % m; }
  function numOr(v, d) { return (typeof v === 'number' && !isNaN(v)) ? v : d; }

  function clock(mins) {
    var m = mod(Math.round(mins), 1440);
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  // "34분" / "12시간 28분"
  function dur(minutes) {
    var m = Math.max(0, Math.round(minutes));
    var h = Math.floor(m / 60), r = m % 60;
    if (h > 0) return h + '시간' + (r > 0 ? ' ' + r + '분' : '');
    return r + '분';
  }

  // 이틀을 넘으면 "6일 5시간 36분"처럼 일 단위로도 보여 준다
  function durLong(minutes) {
    var m = Math.max(0, Math.round(minutes));
    var d = Math.floor(m / 1440);
    var h = Math.floor((m % 1440) / 60);
    var r = m % 60;
    if (d > 0) {
      return d + '일' + (h > 0 ? ' ' + h + '시간' : '') + (r > 0 ? ' ' + r + '분' : '');
    }
    return dur(m);
  }

  // 피곤함 등급 — 하루 피곤함 할부(분) 기준
  var GRADES = [
    { key: 'g0', max: 0, label: '한 방에 기상러', tip: '알람 하나로 마지막 사이클을 통째로 채워요.' },
    { key: 'g1', max: 20, label: '가벼운 스누즈', tip: '한두 번 미루는 정도. 마지막 사이클이 크게 다치지 않아요.' },
    { key: 'g2', max: 50, label: '알람 수집가', tip: '알람이 모이기 시작했어요. 마지막 사이클이 여러 조각으로 끊겨요.' },
    { key: 'g3', max: 90, label: '좀비 출근러', tip: '마지막 회복 구간이 잘게 쪼개져요.' },
    { key: 'g4', max: 140, label: '침대와 한 몸', tip: '스누즈가 마지막 사이클 대부분을 덮어요.' },
    { key: 'g5', max: Infinity, label: '알람 공장장', tip: '알람 창이 수면 사이클 하나를 넘어가요.' }
  ];

  function gradeFor(daily) {
    for (var i = 0; i < GRADES.length; i++) if (daily <= GRADES[i].max) return GRADES[i];
    return GRADES[GRADES.length - 1];
  }

  // 마지막 90분 사이클을 알람이 어떻게 자르는지 조각으로 계산
  function buildCycle(wake, alarms, snooze) {
    var windowMin = (alarms - 1) * snooze;      // 첫 알람 → 마지막 알람
    var start = wake - CYCLE_MIN;
    var firstAlarm = wake - windowMin;
    var firstOff = firstAlarm - start;          // 0 이하면 사이클 시작 전부터 알람이 울린 것

    var offsets = [0, CYCLE_MIN];
    var alarmOffsets = [];
    for (var i = 0; i < alarms; i++) {
      var a = wake - (alarms - 1 - i) * snooze;
      var off = a - start;
      if (off >= 0 && off <= CYCLE_MIN) alarmOffsets.push(off);
      if (off > 0 && off < CYCLE_MIN) offsets.push(off);
    }
    offsets.sort(function (x, y) { return x - y; });
    var uniq = [];
    for (var k = 0; k < offsets.length; k++) {
      if (k === 0 || offsets[k] !== offsets[k - 1]) uniq.push(offsets[k]);
    }

    var segments = [];
    var intactMin = 0, fragMin = 0, fragPieces = 0;
    for (var j = 0; j < uniq.length - 1; j++) {
      var from = uniq[j], to = uniq[j + 1];
      // firstOff <= 0 → 전부 조각 / firstOff >= 90(알람 1개) → 전부 온전
      var kind = from >= firstOff ? 'frag' : 'intact';
      if (kind === 'frag') { fragMin += to - from; fragPieces++; }
      else intactMin += to - from;
      segments.push({
        from: from, to: to, width: to - from, kind: kind,
        fromClock: clock(start + from), toClock: clock(start + to)
      });
    }

    return {
      cycleStart: start, cycleStartClock: clock(start),
      cycleEnd: wake, cycleEndClock: clock(wake),
      windowMin: windowMin,
      firstAlarm: firstAlarm, firstAlarmClock: clock(firstAlarm),
      alarmOffsets: alarmOffsets,
      segments: segments, pieceCount: segments.length,
      intactMin: intactMin, fragMin: fragMin, fragPieces: fragPieces
    };
  }

  // 최적 1개 알람 추천 — 취침 시각을 알면 사이클 끝 3안, 모르면 희망 기상에서 역산한 3안
  function recommend(wake, bedtime) {
    var options = [];
    var known = bedtime !== null && bedtime !== undefined && !isNaN(bedtime);

    if (!known) {
      var plans = [
        { k: 5, tag: '추천', tagKind: 'best', note: '7시간 30분 수면 — 가장 무난' },
        { k: 6, tag: '여유', tagKind: 'relax', note: '9시간 수면 — 여유 있게' },
        { k: 4, tag: '짧음', tagKind: 'short', note: '6시간 수면 — 짧게' }
      ];
      for (var i = 0; i < plans.length; i++) {
        var p = plans[i];
        var bed = mod(wake - p.k * CYCLE_MIN, 1440);
        options.push({
          cycles: p.k, sleepMin: p.k * CYCLE_MIN, sleepLabel: dur(p.k * CYCLE_MIN),
          bedtime: bed, bedtimeClock: clock(bed),
          alarm: wake, alarmClock: clock(wake),
          diff: 0, tag: p.tag, tagKind: p.tagKind, note: p.note
        });
      }
      return { known: false, options: options, best: options[0] };
    }

    bedtime = mod(Math.round(bedtime), 1440);
    var wAbs = wake;
    if (wAbs <= bedtime) wAbs += 1440;   // 기상은 취침 다음 날 아침
    var cands = [];
    for (var k = 3; k <= 8; k++) {       // 4시간 30분 ~ 12시간
      var tAbs = bedtime + k * CYCLE_MIN;
      cands.push({ cycles: k, sleepMin: k * CYCLE_MIN, tAbs: tAbs, diff: tAbs - wAbs });
    }
    cands.sort(function (a, b) { return Math.abs(a.diff) - Math.abs(b.diff) || a.diff - b.diff; });
    var top = cands.slice(0, 3);

    for (var j = 0; j < top.length; j++) {
      var c = top[j];
      var alarmM = mod(c.tAbs, 1440);
      var note;
      if (c.diff === 0) note = '희망 기상과 딱 맞음';
      else if (c.diff < 0) note = (-c.diff) + '분 이른 안';
      else note = c.diff + '분 늦은 안';
      var tag, tagKind;
      if (j === 0) { tag = '추천'; tagKind = 'best'; }
      else if (c.diff < 0) { tag = '이른 안'; tagKind = 'early'; }
      else { tag = '늦은 안'; tagKind = 'late'; }
      options.push({
        cycles: c.cycles, sleepMin: c.sleepMin, sleepLabel: dur(c.sleepMin),
        bedtime: bedtime, bedtimeClock: clock(bedtime),
        alarm: alarmM, alarmClock: clock(alarmM),
        diff: c.diff, tag: tag, tagKind: tagKind, note: note
      });
    }
    return { known: true, options: options, best: options[0] };
  }

  function compute(input) {
    input = input || {};

    var wake = clamp(Math.round(numOr(input.wakeMinutes, DEFAULT_WAKE) / WAKE_STEP) * WAKE_STEP, WAKE_MIN, WAKE_MAX);
    var alarms = clamp(Math.round(numOr(input.alarms, DEFAULT_ALARMS)), ALARM_MIN, ALARM_MAX);
    var snooze = SNOOZE_OPTIONS.indexOf(Number(input.snooze)) >= 0 ? Number(input.snooze) : DEFAULT_SNOOZE;

    var bed = null;
    if (input.bedtime !== null && input.bedtime !== undefined && input.bedtime !== '' && !isNaN(Number(input.bedtime))) {
      bed = mod(Math.round(Number(input.bedtime)), 1440);
    }

    var cyc = buildCycle(wake, alarms, snooze);
    var fragmented = (alarms - 1) * snooze;                      // 조각잠 시간(첫 알람 ~ 마지막 알람)
    var recoveryLoss = Math.round(fragmented * 7 / 10);           // 잘려나간 회복(분) = 조각잠 × 70% (정수 연산으로 반올림)
    var daily = fragmented + recoveryLoss;                  // 하루 피곤함 할부(분)
    var monthly = daily * MONTH_DAYS;
    var yearly = daily * YEAR_DAYS;
    var grade = gradeFor(daily);
    var rec = recommend(wake, bed);
    var best = rec.best;

    // 3초 훅
    var hook1, hook2;
    if (alarms === 1) {
      hook1 = '알람 1개 — 마지막 90분 수면 사이클이 온전한 1조각.';
      hook2 = '피곤함 할부 0분. 이대로만 가요.';
    } else {
      hook1 = '알람 ' + alarms + '개 · ' + snooze + '분 간격 — 마지막 90분 수면 사이클이 ' + cyc.pieceCount + '조각.';
      hook2 = '한 달이면 피곤함 ' + dur(monthly) + '을 할부로 냅니다.';
    }

    // 영수증 한 줄 이유
    var reason;
    if (alarms === 1) {
      reason = '알람이 ' + clock(wake) + ' 하나뿐이라 마지막 90분 사이클이 통째로 회복 구간이에요.';
    } else if (cyc.intactMin > 0) {
      reason = '알람 ' + alarms + '개가 ' + cyc.firstAlarmClock + '부터 ' + clock(wake) + '까지 ' + snooze +
        '분마다 울려, 마지막 90분 사이클이 ' + cyc.intactMin + '분 + ' +
        (cyc.fragPieces === 1 ? ('조각잠 ' + snooze + '분') : (snooze + '분×' + cyc.fragPieces + '조각')) + '으로 끊겼어요.';
    } else {
      reason = '알람 ' + alarms + '개가 ' + cyc.firstAlarmClock + '부터 ' + clock(wake) + '까지 ' + snooze +
        '분마다 울려, 마지막 90분 사이클 전체가 ' + snooze + '분×' + cyc.fragPieces + '조각이 됐어요.';
    }

    var heroSub = daily === 0
      ? '조각잠 0분 · 알람 1개라 잘린 구간 없음'
      : '조각잠 ' + dur(fragmented) + ' + 잘려나간 회복 ' + dur(recoveryLoss);

    var oneLine = '취침 ' + best.bedtimeClock + ' → 알람 ' + best.alarmClock + ' 하나만 (' +
      best.cycles + '사이클 · ' + best.sleepLabel + ')';

    var saveLine = alarms > 1
      ? '지금 알람 ' + alarms + '개(' + cyc.firstAlarmClock + '~' + clock(wake) + ')를 1개로 줄이면 하루 ' + dur(daily) + ' → 0분.'
      : '이미 딱 1개예요. 알람 시각을 사이클 끝에 맞추면 끝.';

    var answerLine = '내일 아침 알람은 ' + best.alarmClock + ' 딱 1개.';
    var caveat = (rec.known && best.diff !== 0)
      ? '희망 시각(' + clock(wake) + ')과 딱 맞는 사이클 끝이 없어 가장 가까운 ' + best.alarmClock + '을 골랐어요.'
      : '';

    var yearNote = (yearly >= 1440 ? '1년 = ' + durLong(yearly) + ' · ' : '') + '평일 264일(22일 × 12개월) 기준';

    return {
      wakeMinutes: wake, wakeClock: clock(wake),
      alarms: alarms, snooze: snooze,
      bedtime: bed, bedtimeClock: bed === null ? '' : clock(bed), bedtimeKnown: rec.known,
      // 하루 손해
      fragmented: fragmented, fragmentedLabel: dur(fragmented),
      awakenings: alarms,
      recoveryLoss: recoveryLoss, recoveryLossLabel: dur(recoveryLoss),
      daily: daily, dailyLabel: dur(daily),
      // 할부 누적
      monthDays: MONTH_DAYS, yearDays: YEAR_DAYS,
      monthly: monthly, monthlyLabel: dur(monthly),
      yearly: yearly, yearlyLabel: dur(yearly), yearlyLongLabel: durLong(yearly),
      // 등급
      gradeKey: grade.key, gradeLabel: grade.label, gradeTip: grade.tip,
      // 문장
      hook1: hook1, hook2: hook2, reason: reason, heroSub: heroSub,
      oneLine: oneLine, saveLine: saveLine, answerLine: answerLine, caveat: caveat, yearNote: yearNote,
      // 마지막 90분 타임라인
      cycle: cyc,
      // 최적 1개 알람
      rec: rec,
      bestAlarm: best.alarm,
      bestAlarmClock: best.alarmClock,
      bestBedtime: best.bedtime,
      bestBedtimeClock: best.bedtimeClock,
      bestCycles: best.cycles,
      bestSleepMin: best.sleepMin,
      bestSleepLabel: best.sleepLabel,
      bestDiff: best.diff,
      bestTag: best.tag,
      bestNote: best.note,
      // 조각 수
      pieceCount: cyc.pieceCount,
      fragPieces: cyc.fragPieces,
      intactMin: cyc.intactMin
    };
  }

  root.SnoozeTaxCalc = {
    CYCLE_MIN: CYCLE_MIN,
    ALARM_MIN: ALARM_MIN, ALARM_MAX: ALARM_MAX, DEFAULT_ALARMS: DEFAULT_ALARMS,
    SNOOZE_OPTIONS: SNOOZE_OPTIONS, DEFAULT_SNOOZE: DEFAULT_SNOOZE,
    WAKE_MIN: WAKE_MIN, WAKE_MAX: WAKE_MAX, WAKE_STEP: WAKE_STEP, DEFAULT_WAKE: DEFAULT_WAKE,
    WAKE_PRESETS: WAKE_PRESETS, BED_PRESETS: BED_PRESETS, DEFAULT_BED: DEFAULT_BED,
    FRAG_LOSS: FRAG_LOSS, MONTH_DAYS: MONTH_DAYS, YEAR_DAYS: YEAR_DAYS,
    GRADES: GRADES,
    clamp: clamp, pad2: pad2, mod: mod, clock: clock, dur: dur, durLong: durLong,
    gradeFor: gradeFor, buildCycle: buildCycle, recommend: recommend, compute: compute
  };
})(typeof window !== 'undefined' ? window : globalThis);
