/* 할부 브레이크 (SplitBrake) — 계산 엔진 (순수 함수, 외부 전송 없음) */
(function (root) {
  'use strict';

  var DEFAULTS = Object.freeze({
    salary: 2500000,   // 월 실수령액 (더미값)
    fixed: 1100000,    // 월 고정지출 (더미값)
    existing: 150000,  // 기존 할부 월 납입액 (더미값)
    hours: 173         // 월 근무시간
  });

  // 신호등 3단계 임계치
  var SIGNAL_RULES = Object.freeze({
    burden: { caution: 0.55, danger: 0.65 },  // 총 고정 부담률 (고정지출+기존할부+새 할부) / 실수령
    hours: { caution: 1.5, danger: 3.0 },     // 매달(일시불은 이번 달) 공짜 근무 시간
    term: { caution: 7, danger: 13 }          // 묶이는 개월 (7~12개월 주의, 13개월+ 위험)
  });

  var LEVEL_LABEL = { safe: '안전', caution: '주의', danger: '위험' };
  var SIGNAL_LABEL = { safe: '안전', caution: '주의', danger: '위험' };

  function toNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    if (v === null || v === undefined) return NaN;
    var s = String(v).replace(/[,\s]/g, '');
    if (s === '') return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function clampInt(v, min, max, fallback) {
    var n = toNumber(v);
    if (!isFinite(n)) return fallback;
    n = Math.round(n);
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function sanitizeSettings(raw) {
    raw = raw || {};
    return {
      salary: clampInt(raw.salary, 0, 1000000000, DEFAULTS.salary),
      fixed: clampInt(raw.fixed, 0, 1000000000, DEFAULTS.fixed),
      existing: clampInt(raw.existing, 0, 1000000000, DEFAULTS.existing),
      hours: clampInt(raw.hours, 1, 744, DEFAULTS.hours)
    };
  }

  function hourlyWage(settings) {
    var s = sanitizeSettings(settings);
    if (!s.hours) return 0;
    return s.salary / s.hours;
  }

  function validateSettings(settings) {
    var s = sanitizeSettings(settings);
    if (s.salary <= 0) return '월 실수령액을 0원보다 크게 입력해 주세요.';
    if (s.hours <= 0) return '월 근무시간을 1시간 이상으로 입력해 주세요.';
    return null;
  }

  /**
   * 월 납입금 계산.
   * - 일시불(months <= 0): monthly = 0, total = price
   * - 무이자: price / months
   * - 유이자: 원리금균등 상환 공식 P * r(1+r)^n / ((1+r)^n - 1), r = 연이율/12/100
   */
  function monthlyPayment(price, months, interest, annualRate) {
    price = Math.max(0, toNumber(price) || 0);
    months = Math.max(0, Math.round(toNumber(months) || 0));
    if (months === 0) {
      return { isOneTime: true, monthlyExact: 0, monthly: 0, totalPaid: Math.round(price), interestAmount: 0 };
    }
    if (interest === 'yes') {
      var rate = Math.max(0, toNumber(annualRate) || 0);
      var r = rate / 100 / 12;
      var monthlyExact;
      if (r <= 0) {
        monthlyExact = price / months;
      } else {
        var pow = Math.pow(1 + r, months);
        monthlyExact = price * r * pow / (pow - 1);
      }
      var monthly = Math.round(monthlyExact);
      var totalPaid = monthly * months;
      return {
        isOneTime: false,
        monthlyExact: monthlyExact,
        monthly: monthly,
        totalPaid: totalPaid,
        interestAmount: totalPaid - Math.round(price)
      };
    }
    var m = price / months;
    return {
      isOneTime: false,
      monthlyExact: m,
      monthly: Math.round(m),
      totalPaid: Math.round(price),
      interestAmount: 0
    };
  }

  function addMonths(now, months) {
    var d = now instanceof Date ? now : new Date(now);
    var base = new Date(d.getFullYear(), d.getMonth() + months, 1);
    return { year: base.getFullYear(), month: base.getMonth() + 1 };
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

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function dateKey(now) {
    var d = now instanceof Date ? now : new Date(now);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /**
   * 결제 시뮬레이션.
   * input: { product, price, months, interest: 'none'|'yes', annualRate }
   */
  function simulate(input, settings, now) {
    input = input || {};
    var s = sanitizeSettings(settings);
    var nowDate = now ? (now instanceof Date ? now : new Date(now)) : new Date();

    var price = Math.max(0, Math.round(toNumber(input.price) || 0));
    var months = Math.max(0, Math.min(120, Math.round(toNumber(input.months) || 0)));
    var interest = input.interest === 'yes' ? 'yes' : 'none';
    var annualRate = clampInt(input.annualRate, 0, 100, 15);
    var product = (input.product || '').toString().trim() || '이름 없는 상품';

    var wage = hourlyWage(s);
    var pay = monthlyPayment(price, months, interest, annualRate);

    var newBurden = pay.isOneTime ? price : pay.monthlyExact;
    var totalObligation = s.fixed + s.existing + newBurden;
    var burdenRatio = s.salary > 0 ? totalObligation / s.salary : 1;
    var remaining = s.salary - s.fixed - s.existing - newBurden;
    var remainingRatio = s.salary > 0 ? remaining / s.salary : 0;

    var totalPaid = pay.isOneTime ? price : (interest === 'yes' ? pay.totalPaid : price);
    var totalHours = wage > 0 ? totalPaid / wage : 0;
    var monthlyHours = wage > 0 ? (pay.isOneTime ? price : pay.monthlyExact) / wage : 0;

    var end = addMonths(nowDate, months);
    var endLabel = pay.isOneTime
      ? '이번 달 일시불 · 묶임 없음'
      : end.year + '년 ' + end.month + '월까지 묶임';

    var burdenLevel = burdenRatio >= SIGNAL_RULES.burden.danger ? 'danger'
      : burdenRatio >= SIGNAL_RULES.burden.caution ? 'caution' : 'safe';
    if (remaining < 0) burdenLevel = 'danger';
    var hoursLevel = levelFor(monthlyHours, SIGNAL_RULES.hours);
    var termLevel = levelFor(months, SIGNAL_RULES.term);

    var signal = worst([burdenLevel, hoursLevel, termLevel]);

    return {
      product: product,
      price: price,
      months: months,
      interest: interest,
      annualRate: annualRate,
      isOneTime: pay.isOneTime,
      hourlyWage: wage,
      monthly: pay.monthly,
      monthlyExact: pay.monthlyExact,
      totalPaid: totalPaid,
      interestAmount: pay.interestAmount,
      endYear: end.year,
      endMonth: end.month,
      endLabel: endLabel,
      totalHours: totalHours,
      monthlyHours: monthlyHours,
      remaining: remaining,
      remainingRatio: remainingRatio,
      burdenRatio: burdenRatio,
      shares: {
        fixed: s.salary > 0 ? s.fixed / s.salary : 0,
        existing: s.salary > 0 ? s.existing / s.salary : 0,
        added: s.salary > 0 ? newBurden / s.salary : 0,
        remaining: remainingRatio
      },
      checks: {
        burden: { key: 'burden', level: burdenLevel, value: burdenRatio },
        hours: { key: 'hours', level: hoursLevel, value: monthlyHours },
        term: { key: 'term', level: termLevel, value: months }
      },
      signal: signal,
      signalLabel: SIGNAL_LABEL[signal]
    };
  }

  function formatWon(n) {
    var v = Math.round(toNumber(n) || 0);
    return v.toLocaleString('ko-KR') + '원';
  }

  function formatManwon(n) {
    var v = Math.round((toNumber(n) || 0) / 10000);
    return v.toLocaleString('ko-KR') + '만';
  }

  function formatHours(h) {
    return (Math.round((toNumber(h) || 0) * 10) / 10).toFixed(1);
  }

  root.SplitBrakeCalc = {
    DEFAULTS: DEFAULTS,
    SIGNAL_RULES: SIGNAL_RULES,
    LEVEL_LABEL: LEVEL_LABEL,
    sanitizeSettings: sanitizeSettings,
    validateSettings: validateSettings,
    hourlyWage: hourlyWage,
    monthlyPayment: monthlyPayment,
    addMonths: addMonths,
    simulate: simulate,
    formatWon: formatWon,
    formatManwon: formatManwon,
    formatHours: formatHours,
    dateKey: dateKey,
    toNumber: toNumber
  };
})(typeof window !== 'undefined' ? window : globalThis);
