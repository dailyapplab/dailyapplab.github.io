// 엉덩이 월세 계산기 (ChairRent) — 계산 로직
// 100% 기기 안에서 도는 참고용 추정치. 의학적 진단이 아니다.
(function (root) {
  'use strict';

  var MIN_H = 1, MAX_H = 12, DEFAULT_H = 8;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function fmt(n) { return Number(n).toLocaleString('ko-KR'); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // 좌식 요금표 (원/시간) — 4시간 초과 할증, 8시간 초과 야근 할증
  // 1h 500 · 4h 2,000 · 8h 6,000 · 10h 10,000 · 12h 14,000 (하루 기준)
  function hourlyRate(hour) {
    if (hour <= 4) return 500;
    if (hour <= 8) return 1000;
    return 2000;
  }

  function rateTier(h) {
    if (h <= 4) return { rate: 500, label: '기본 요금 500원/h' };
    if (h <= 8) return { rate: 1000, label: '4h 초과 할증 1,000원/h' };
    return { rate: 2000, label: '8h 초과 야근 할증 2,000원/h' };
  }

  function gradeFor(h) {
    if (h <= 2) return { grade: '가벼움', emoji: '🙂', line: '잠깐 앉은 정도 — 아직 의자와 남이에요.' };
    if (h <= 4) return { grade: '무난', emoji: '😌', line: '앉은 편이에요 — 1시간마다 일어나면 충분해요.' };
    if (h <= 6) return { grade: '직장인', emoji: '😐', line: '평범한 직장인 — 허리가 먼저 알아요.' };
    if (h <= 8) return { grade: '의자와 한 몸', emoji: '🪑', line: '의자와 한 몸 — 엉덩이가 월세를 냅니다.' };
    if (h <= 10) return { grade: '야근 할증', emoji: '🥴', line: '야근 할증 구간 — 엉덩이가 퇴근을 거부해요.' };
    return { grade: '의자 국가대표', emoji: '🫠', line: '의자 국가대표 — 오늘 월세 체납 확정.' };
  }

  function waistStatus(v) {
    if (v >= 100) return '응급';
    if (v >= 70) return '위험';
    if (v >= 40) return '주의';
    return '괜찮음';
  }

  function circStatus(v) {
    if (v >= 80) return '원활';
    if (v >= 40) return '저하';
    if (v >= 20) return '위험';
    return '응급';
  }

  function compute(rawHours) {
    var h = clamp(Math.round(Number(rawHours) || DEFAULT_H), MIN_H, MAX_H);

    var dayRate = 0;
    for (var i = 1; i <= h; i++) dayRate += hourlyRate(i);
    var monthly = dayRate * 30;

    var tier = rateTier(h);
    var g = gradeFor(h);

    var age = 20 + Math.round(h * 4.25);            // 8h → 54세
    var waistYears = round1(h / 8);                 // 8h → 1.0년
    var waist = clamp(Math.round(h * 11.5), 0, 100); // 8h → 92%
    var circ = clamp(100 - Math.round(h * 7.5), 0, 100); // 8h → 40%
    var steps = h * 500;                            // 8h → 4,000걸음
    var kcal = Math.round(h * 22);                  // 8h → 176 kcal

    var wStatus = waistStatus(waist);
    var cStatus = circStatus(circ);

    return {
      hours: h,
      dayRate: dayRate,
      monthly: monthly,
      rate: tier.rate,
      rateLabel: tier.label,
      age: age,
      waistYears: waistYears,
      waistYearsLabel: '−' + waistYears.toFixed(1) + '년',
      waist: waist,
      waistStatus: wStatus,
      circ: circ,
      circStatus: cStatus,
      steps: steps,
      stepsLabel: fmt(steps) + '걸음',
      kcal: kcal,
      kcalLabel: fmt(kcal) + ' kcal',
      grade: g.grade,
      gradeEmoji: g.emoji,
      gradeLine: g.line,
      dayRateLabel: fmt(dayRate) + '원',
      monthlyLabel: fmt(monthly) + '원',
      verdict: h + '시간이면 「' + g.grade + '」 — 엉덩이 나이 ' + age + '세, 이번 달 미납 월세 ' + fmt(monthly) + '원.',
      saveLine: '지금 1시간만 덜 앉으면 월세 ' + fmt(tier.rate * 30) + '원 아껴요.',
      rateLine: '오늘 청구액 ' + fmt(dayRate) + '원 · ' + tier.label
    };
  }

  root.ChairRentCalc = {
    MIN_H: MIN_H,
    MAX_H: MAX_H,
    DEFAULT_H: DEFAULT_H,
    clamp: clamp,
    fmt: fmt,
    pad2: pad2,
    hourlyRate: hourlyRate,
    compute: compute
  };
})(typeof window !== 'undefined' ? window : globalThis);
