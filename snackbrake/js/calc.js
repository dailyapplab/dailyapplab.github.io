/* 야식 브레이크 (SnackBrake) — 계산 엔진 (순수 함수, 외부 전송 없음) */
(function (root) {
  'use strict';

  var DEFAULTS = Object.freeze({
    bedtime: '22:30',  // 평소 취침 목표 (l.siheon_ 1화 "10시 반 취침")
    wake: '06:00',     // 평소 기상 목표
    weight: 70         // 내 체중 (kg)
  });

  // 야식 메뉴 원터치 칩 (칼로리·소화시간 자동 매핑, 직접 수정 가능)
  var MENUS = Object.freeze([
    { id: 'chicken', emoji: '🍗', name: '치킨 반마리', kcal: 920, digest: 4.5 },
    { id: 'ramen',   emoji: '🍜', name: '봉지라면 1개', kcal: 500, digest: 3.0 },
    { id: 'tteok',   emoji: '🌶️', name: '떡볶이 1인분', kcal: 680, digest: 3.5 },
    { id: 'mala',    emoji: '🥘', name: '마라탕 1인분', kcal: 780, digest: 4.0 },
    { id: 'pizza',   emoji: '🍕', name: '피자 2조각', kcal: 620, digest: 3.5 },
    { id: 'ice',     emoji: '🍨', name: '아이스크림 1통', kcal: 460, digest: 2.0 }
  ]);

  // 상쇄 운동 공식 (고정)
  var RUN_KCAL_PER_KG_H = 8.0;   // 러닝 ~8.0 kcal/kg/h
  var WALK_KCAL_PER_KG_H = 4.0;  // 빠르게 걷기 ~4.0 kcal/kg/h

  // 신호등 3단계 규칙 (앱 체크 줄에 그대로 표시)
  var RULES = Object.freeze({
    lateNightFrom: 22 * 60,   // 22:00 이후는 위험
    lateNightUntil: 5 * 60,   // 00:00~04:59도 위험
    highKcal: 700,            // 700 kcal 이상 = 고칼로리 위험
    lowKcalMax: 500,          // 500 kcal 이하 = 저칼로리
    greenMinUntilBed: 180,    // 목표 취침 3시간+ 전 + 저칼로리 → 초록
    dangerRunMin: 90,         // 상쇄 러닝 90분+ → 위험
    cautionRunMin: 60         // 상쇄 러닝 60분+ → 주의
  });

  var LEVEL_LABEL = { safe: '초록불', caution: '노랑불', danger: '빨간불' };

  function toNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    if (v === null || v === undefined) return NaN;
    var s = String(v).replace(/[,\s]/g, '');
    if (s === '') return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function clampNum(v, min, max, fallback) {
    var n = toNumber(v);
    if (!isFinite(n)) return fallback;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function pad2(n) { n = Math.floor(n); return n < 10 ? '0' + n : String(n); }

  function parseTime(str) {
    if (typeof str !== 'string') return NaN;
    var m = /^(\d{1,2}):(\d{2})$/.exec(str.trim());
    if (!m) return NaN;
    var h = Number(m[1]);
    var mi = Number(m[2]);
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return NaN;
    return h * 60 + mi;
  }

  function formatTime(minutes) {
    var n = ((Math.round(toNumber(minutes) || 0) % 1440) + 1440) % 1440;
    return pad2(Math.floor(n / 60)) + ':' + pad2(n % 60);
  }

  function periodLabel(hour) {
    if (hour < 5) return '새벽';
    if (hour < 12) return '오전';
    if (hour < 18) return '오후';
    return '밤';
  }

  /** 0~1439 분 → "새벽 02:00" 처럼 앞에 시간대를 붙인 표시 */
  function formatClockLabel(minutes) {
    var n = ((Math.round(toNumber(minutes) || 0) % 1440) + 1440) % 1440;
    var h = Math.floor(n / 60);
    return periodLabel(h) + ' ' + pad2(h) + ':' + pad2(n % 60);
  }

  /** 분 단위 차이 → "1시간 30분" / "30분" */
  function formatDuration(minutes) {
    var m = Math.max(1, Math.round(Math.abs(toNumber(minutes) || 0)));
    var h = Math.floor(m / 60);
    var mi = m % 60;
    if (h > 0 && mi > 0) return h + '시간 ' + mi + '분';
    if (h > 0) return h + '시간';
    return mi + '분';
  }

  function sanitizeSettings(raw) {
    raw = raw || {};
    var bed = parseTime(raw.bedtime);
    var wake = parseTime(raw.wake);
    return {
      bedtime: isFinite(bed) ? formatTime(bed) : DEFAULTS.bedtime,
      wake: isFinite(wake) ? formatTime(wake) : DEFAULTS.wake,
      weight: Math.round(clampNum(raw.weight, 30, 250, DEFAULTS.weight))
    };
  }

  function sanitizeMenu(raw) {
    raw = raw || {};
    var name = (raw.name === null || raw.name === undefined) ? '' : String(raw.name).trim();
    if (!name) name = '야식';
    if (name.length > 24) name = name.slice(0, 23) + '…';
    var kcal = Math.round(clampNum(raw.kcal, 1, 5000, 500));
    var digest = Math.round(clampNum(raw.digest, 0.5, 12, 3) * 10) / 10;
    return { name: name, kcal: kcal, digest: digest };
  }

  function menuById(id) {
    for (var i = 0; i < MENUS.length; i++) {
      if (MENUS[i].id === id) return MENUS[i];
    }
    return MENUS[1]; // 기본: 봉지라면 1개
  }

  /**
   * 목표 취침까지 남은 분.
   * - 00:00~04:59 에 목표 취침이 저녁(12시 이후)이면 이미 지난 어젯밤 취침 → 음수
   * - 저녁 시간대에 목표 취침이 새벽(예 01:00)이면 다음 날 새벽 → 양수
   */
  function untilBedMinutes(nowMin, bedMin) {
    var diff;
    if (nowMin < RULES.lateNightUntil && bedMin >= 12 * 60) {
      diff = bedMin - (nowMin + 1440);
    } else {
      diff = bedMin - nowMin;
      if (diff < -12 * 60) diff += 1440;
    }
    return diff;
  }

  function levelFor(value, rule) {
    if (value >= rule.danger) return 'danger';
    if (value >= rule.caution) return 'caution';
    return 'safe';
  }

  function worst(levels) {
    if (levels.indexOf('danger') !== -1) return 'danger';
    if (levels.indexOf('caution') !== -1) return 'caution';
    return 'safe';
  }

  /**
   * [시킬까?] 판정.
   * input: { time: 'HH:MM', name, kcal, digest (시간) }
   */
  function simulate(input, settings) {
    input = input || {};
    var s = sanitizeSettings(settings);
    var m = sanitizeMenu(input);

    var nowMin = parseTime(input.time);
    if (!isFinite(nowMin)) nowMin = parseTime(input.nowDefault || '23:00');
    var bedMin = parseTime(s.bedtime);
    var untilBed = untilBedMinutes(nowMin, bedMin);

    var digestMin = Math.round(m.digest * 60);
    var digestEndMin = nowMin + digestMin;             // 절대 분 (자정 넘어갈 수 있음)
    var digestEndClock = ((digestEndMin % 1440) + 1440) % 1440;
    var completionLabel = formatClockLabel(digestEndClock);

    var isLateNight = (nowMin >= RULES.lateNightFrom) || (nowMin < RULES.lateNightUntil);
    var highCal = m.kcal >= RULES.highKcal;
    var digestionAfterBed = untilBed <= 0 ? true : (digestMin > untilBed);

    // 상쇄 운동 시간 (러닝 8.0 kcal/kg/h, 빠르게 걷기 4.0 kcal/kg/h)
    var runMinExact = m.kcal / (s.weight * RUN_KCAL_PER_KG_H) * 60;
    var walkMinExact = m.kcal / (s.weight * WALK_KCAL_PER_KG_H) * 60;
    var runMin = Math.max(1, Math.round(runMinExact));
    var walkMin = Math.max(1, Math.round(walkMinExact));

    // 수면 타격
    var sleepLevel, sleepText, sleepShort;
    if (untilBed < 0) {
      sleepLevel = 'danger';
      sleepText = '목표 취침 ' + s.bedtime + ' 이미 ' + formatDuration(untilBed) + ' 초과 · 딥슬립 방해';
      sleepShort = '취침 ' + formatDuration(untilBed) + ' 초과';
    } else if (digestionAfterBed) {
      sleepLevel = 'danger';
      sleepText = '소화 완료 ' + completionLabel + ' · 목표 취침 ' + s.bedtime + ' 초과 · 딥슬립 방해';
      sleepShort = '소화 후 취침';
    } else if (untilBed < RULES.greenMinUntilBed) {
      sleepLevel = 'caution';
      sleepText = '취침까지 ' + formatDuration(untilBed) + ' · 딥슬립 위험';
      sleepShort = '취침 ' + formatDuration(untilBed) + ' 전';
    } else {
      sleepLevel = 'safe';
      sleepText = '목표 취침 ' + s.bedtime + ' 전 소화 완료 · 수면 방어 가능';
      sleepShort = '수면 방어 OK';
    }

    // 신호등 3단계
    var digestLevel = digestionAfterBed ? 'danger' : (untilBed < RULES.greenMinUntilBed ? 'caution' : 'safe');
    var exerciseLevel = levelFor(runMin, { caution: RULES.cautionRunMin, danger: RULES.dangerRunMin });

    var baseSignal;
    if (isLateNight || highCal || digestionAfterBed) {
      baseSignal = 'danger';
    } else if (m.kcal <= RULES.lowKcalMax && untilBed >= RULES.greenMinUntilBed) {
      baseSignal = 'safe';
    } else {
      baseSignal = 'caution';
    }
    // 체크 3줄 중 하나라도 빨강/노랑이면 전체 신호도 같은 단계
    var signal = worst([baseSignal, digestLevel, exerciseLevel, sleepLevel]);

    var reasons = [];
    if (isLateNight) reasons.push('late');
    if (highCal) reasons.push('high');
    if (digestionAfterBed) reasons.push('digest');
    if (untilBed < 0) reasons.push('over');

    return {
      time: formatTime(nowMin),
      timeLabel: formatClockLabel(nowMin),
      name: m.name,
      kcal: m.kcal,
      digest: m.digest,
      bedtime: s.bedtime,
      wake: s.wake,
      weight: s.weight,
      untilBed: untilBed,
      digestMin: digestMin,
      digestEndMin: digestEndMin,
      completionLabel: completionLabel,
      runMinExact: runMinExact,
      walkMinExact: walkMinExact,
      runMin: runMin,
      walkMin: walkMin,
      runFormula: RUN_KCAL_PER_KG_H,
      walkFormula: WALK_KCAL_PER_KG_H,
      isLateNight: isLateNight,
      highCal: highCal,
      digestionAfterBed: digestionAfterBed,
      sleepLevel: sleepLevel,
      sleepText: sleepText,
      sleepShort: sleepShort,
      checks: {
        digest: { level: digestLevel, value: completionLabel, rule: '취침 ' + s.bedtime },
        exercise: { level: exerciseLevel, value: '러닝 ' + runMin + '분', rule: '걷기 ' + walkMin + '분' },
        sleep: { level: sleepLevel, value: sleepShort, rule: '목표 ' + s.bedtime }
      },
      reasons: reasons,
      signal: signal,
      signalLabel: LEVEL_LABEL[signal]
    };
  }

  function describeResult(r) {
    if (!r) return '';
    if (r.signal === 'danger') {
      if (r.untilBed < 0 && r.digest) {
        return r.time + '은 이미 목표 취침 ' + r.bedtime + '보다 ' + formatDuration(r.untilBed) + ' 늦었어요. 소화는 ' + r.completionLabel + '에 끝나요. 오늘은 참자!';
      }
      if (r.highCal) {
        return r.kcal + ' kcal는 고칼로리 야식! 상쇄하려면 러닝 ' + r.runMin + '분이 필요해요.';
      }
      if (r.digestionAfterBed) {
        return '소화가 ' + r.completionLabel + '에 끝나 목표 취침 ' + r.bedtime + '을 넘어요.';
      }
      return r.time + ' 야식은 수면을 망쳐요. 오늘은 참자!';
    }
    if (r.signal === 'caution') {
      if (r.untilBed < RULES.greenMinUntilBed) {
        return '취침까지 ' + formatDuration(r.untilBed) + ' 남았어요. 조금만 먹거나 참아보세요.';
      }
      return r.kcal + ' kcal는 가볍지 않아요. 소화는 ' + r.completionLabel + '에 끝나요.';
    }
    return '취침 3시간 전이고 ' + r.kcal + ' kcal — 지금은 괜찮은 범위예요.';
  }

  function formatKcal(n) {
    var v = Math.round(toNumber(n) || 0);
    return v.toLocaleString('ko-KR');
  }

  /**
   * 인분/수량 배율 (0.5x / 1x / 1.5x / 2x).
   * - 칼로리: ×mult
   * - 소화 시간: ×(0.5 + 0.5×mult) — 양이 2배면 소화는 약 1.5배 (1x는 원값 그대로)
   */
  function scalePortion(kcal, digest, mult) {
    var m = clampNum(mult, 0.25, 4, 1);
    var k = Math.max(1, Math.round((toNumber(kcal) || 0) * m));
    var d = Math.round((toNumber(digest) || 0) * (0.5 + 0.5 * m) * 10) / 10;
    return { kcal: k, digest: d, mult: m };
  }

  function dateKey(now) {
    var d = now instanceof Date ? now : new Date(now);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function nowTimeString(now) {
    var d = now instanceof Date ? now : new Date(now);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  root.SnackBrakeCalc = {
    DEFAULTS: DEFAULTS,
    MENUS: MENUS,
    RULES: RULES,
    RUN_KCAL_PER_KG_H: RUN_KCAL_PER_KG_H,
    WALK_KCAL_PER_KG_H: WALK_KCAL_PER_KG_H,
    LEVEL_LABEL: LEVEL_LABEL,
    toNumber: toNumber,
    parseTime: parseTime,
    formatTime: formatTime,
    formatClockLabel: formatClockLabel,
    formatDuration: formatDuration,
    sanitizeSettings: sanitizeSettings,
    sanitizeMenu: sanitizeMenu,
    menuById: menuById,
    untilBedMinutes: untilBedMinutes,
    simulate: simulate,
    describeResult: describeResult,
    formatKcal: formatKcal,
    scalePortion: scalePortion,
    dateKey: dateKey,
    nowTimeString: nowTimeString
  };
})(typeof window !== 'undefined' ? window : globalThis);
