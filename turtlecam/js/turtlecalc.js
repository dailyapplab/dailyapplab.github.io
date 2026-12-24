// 거북목 블랙박스 (TurtleCam) — 고개 각도 → 목 하중(kg) · 목 나이 계산
// 100% 브라우저 안에서 계산한다. 서버 호출 없음.
//
// 기준점(참고치): Hansraj 2014 경추 하중 모델 기반
//   0° ≈ 5kg · 15° ≈ 12kg · 30° ≈ 18kg · 45° ≈ 22kg · 60° ≈ 27kg
//   (프리셋 기준점 5° = 5.5kg, 10° = 7kg 포함) — 기준점 사이 선형 보간.
// 의료 진단이 아닌 참고용 추정치다.

export const ANGLE_MIN = 0;
export const ANGLE_MAX = 60;
export const NORMAL_ANGLE = 10; // 정상 자세 기준

export const LOAD_ANCHORS = [
  [0, 5],
  [5, 5.5],
  [10, 7],
  [15, 12],
  [30, 18],
  [45, 22],
  [60, 27],
];

export const AGE_ANCHORS = [
  [0, 20],
  [5, 21],
  [10, 23],
  [15, 26],
  [30, 34],
  [45, 44],
  [60, 52],
];

// 데모 샘플 프리셋 3종
export const PRESETS = [
  { id: 'turtle', name: '폰 내려다보는 거북목', short: '거북목', angle: 45, emoji: '📱' },
  { id: 'normal', name: '정상 자세', short: '정상', angle: 10, emoji: '🙂' },
  { id: 'tucked', name: '턱 당기기 완료', short: '턱 당기기', angle: 5, emoji: '✅' },
];

export const BANDS = {
  good: {
    key: 'good',
    label: '정상',
    badge: '🟢 정상',
    title: '목이 가벼워요',
    receiptHeadline: '목이 가벼워요 — 이 자세 유지',
    advice: '지금 자세가 좋아요 · 한 시간마다 30초 턱 당기기',
    tone: 'good',
  },
  warn: {
    key: 'warn',
    label: '주의',
    badge: '🟡 주의',
    title: '슬슬 무거워져요',
    receiptHeadline: '슬슬 무거워져요 — 턱 당기기',
    advice: '턱을 살짝 뒤로 당겨 귀를 어깨 위로 올려 보세요',
    tone: 'warn',
  },
  turtle: {
    key: 'turtle',
    label: '거북목',
    badge: '🟠 거북목',
    title: '거북목 진행 중',
    receiptHeadline: '거북목 진행 중 — 지금 바로 펴기',
    advice: '폰을 눈높이로 올리고 턱을 뒤로 당겨요',
    tone: 'turtle',
  },
  danger: {
    key: 'danger',
    label: '위험',
    badge: '🔴 위험',
    title: '목이 무거운 아령을 들고 있어요',
    receiptHeadline: '목이 아령을 들고 있어요',
    advice: '지금 바로 고개를 들고 30초 턱 당기기',
    tone: 'danger',
  },
};

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

export function fmtKg(v) {
  const r = Math.round(v * 10) / 10;
  return (Math.abs(r - Math.round(r)) < 0.05 ? String(Math.round(r)) : r.toFixed(1));
}

function interp(anchors, x) {
  const v = clamp(Number(x) || 0, ANGLE_MIN, ANGLE_MAX);
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (v <= b[0]) {
      const t = (v - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return anchors[anchors.length - 1][1];
}

export function angleToLoad(angle) {
  return Math.round(interp(LOAD_ANCHORS, angle) * 10) / 10;
}

export function angleToNeckAge(angle) {
  return Math.round(interp(AGE_ANCHORS, angle));
}

export function bandForAngle(angle) {
  const a = Number(angle) || 0;
  if (a >= 45) return BANDS.danger;
  if (a >= 30) return BANDS.turtle;
  if (a >= 15) return BANDS.warn;
  return BANDS.good;
}

export function compute(angleRaw) {
  const angle = clamp(Math.round(Number(angleRaw) || 0), ANGLE_MIN, ANGLE_MAX);
  const loadKg = angleToLoad(angle);
  const neckAge = angleToNeckAge(angle);
  const band = bandForAngle(angle);
  const normalLoad = angleToLoad(NORMAL_ANGLE); // 7
  const normalAge = angleToNeckAge(NORMAL_ANGLE); // 23
  const diffKg = Math.round((loadKg - normalLoad) * 10) / 10;
  const diffAge = neckAge - normalAge;
  const loadLabel = fmtKg(loadKg);

  let bandTitle = band.title;
  let receiptHeadline = band.receiptHeadline;
  if (band.key === 'danger') {
    bandTitle = '목이 ' + loadLabel + 'kg 아령 드는 중';
    receiptHeadline = '목이 ' + loadLabel + 'kg 아령을 들고 있어요';
  }

  return {
    angle: angle,
    angleLabel: angle + '°',
    loadKg: loadKg,
    loadLabel: loadLabel,
    loadText: loadLabel + ' kg',
    neckAge: neckAge,
    neckAgeLabel: neckAge + '세',
    band: band.key,
    bandLabel: band.label,
    bandBadge: band.badge,
    bandTitle: bandTitle,
    bandAdvice: band.advice,
    receiptHeadline: receiptHeadline,
    normalAngle: NORMAL_ANGLE,
    normalLoad: normalLoad,
    normalLoadLabel: fmtKg(normalLoad),
    normalAge: normalAge,
    diffKg: diffKg,
    diffKgLabel: (diffKg > 0 ? '+' : '') + fmtKg(diffKg) + ' kg',
    diffAge: diffAge,
    diffAgeLabel: (diffAge > 0 ? '+' : '') + diffAge + '세',
    verdict:
      band.key === 'danger'
        ? '지금 고개 ' + angle + '° — 목이 ' + loadLabel + 'kg 아령을 들고 있어요.'
        : band.key === 'turtle'
        ? '지금 고개 ' + angle + '° — 거북목 단계예요. 턱을 뒤로 당겨요.'
        : band.key === 'warn'
        ? '지금 고개 ' + angle + '° — 슬슬 무거워져요.'
        : '지금 고개 ' + angle + '° — 목이 가벼워요(' + loadLabel + 'kg).',
    compareLine:
      diffKg > 0
        ? '정상 자세(10°) ' + fmtKg(normalLoad) + 'kg · ' + normalAge + '세 대비 목 하중 ' + (diffKg > 0 ? '+' : '') + fmtKg(diffKg) + 'kg, 목 나이 ' + (diffAge > 0 ? '+' : '') + diffAge + '세'
        : diffKg === 0
        ? '정상 자세(10°)와 같은 각도 · 목 하중 ' + fmtKg(normalLoad) + 'kg · 목 나이 ' + normalAge + '세'
        : '정상 자세(10°) ' + fmtKg(normalLoad) + 'kg · ' + normalAge + '세보다 ' + fmtKg(-diffKg) + 'kg 가볍고 ' + (-diffAge) + '살 어려요',
  };
}

export function copyText(r, checked) {
  return (
    '오늘의 척추 청구서 (TurtleCam)\n' +
    '고개 각도 ' + r.angleLabel + ' · 목 하중 ' + r.loadLabel + 'kg · 목 나이 ' + r.neckAgeLabel + ' · 상태 ' + r.bandLabel + '\n' +
    '정상 자세(10°) ' + r.normalLoadLabel + 'kg·' + r.normalAge + '세 대비 목 하중 ' + r.diffKgLabel + '\n' +
    (checked ? '✅ 오늘 30초 턱 당기기 완료' : '⬜ 오늘 30초 턱 당기기 아직') + '\n' +
    'dailyapplab.github.io/turtlecam'
  );
}
