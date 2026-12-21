// 스쿼트 알람 — 로컬 저장소 (localStorage 전용 · 서버 전송 없음)

const KEY = 'squatalarm.v1';

export const DEFAULT = {
  alarmTime: '07:00',
  enabled: false,
  streak: 0,
  best: 0,
  lastDoneDate: null,
  totalReps: 0,
  totalDays: 0,
};

export function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function yesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return todayStr(d);
}

export function validTime(v) {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT };
    const p = JSON.parse(raw);
    return {
      ...DEFAULT,
      ...p,
      alarmTime: validTime(p.alarmTime) ? p.alarmTime : DEFAULT.alarmTime,
      enabled: !!p.enabled,
      streak: Math.max(0, Number(p.streak) || 0),
      best: Math.max(0, Number(p.best) || 0),
      totalReps: Math.max(0, Number(p.totalReps) || 0),
      totalDays: Math.max(0, Number(p.totalDays) || 0),
    };
  } catch (e) {
    return { ...DEFAULT };
  }
}

export function save(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch (e) {
    /* 저장 공간이 없으면 조용히 넘어간다 */
  }
}

// 하루 이상 건너뛴 연속 기록은 0으로 리셋
export function fixStreakOnLoad(s) {
  if (s.lastDoneDate && s.lastDoneDate !== todayStr() && s.lastDoneDate !== yesterdayStr()) {
    s.streak = 0;
  }
  return s;
}

// 오늘 미션 완료: 연속 일수(같은 날 중복 없음), 누적 스쿼트, 최고 기록 갱신
export function completeToday(s, reps = 5) {
  const today = todayStr();
  if (s.lastDoneDate !== today) {
    s.streak = s.lastDoneDate === yesterdayStr() ? (s.streak || 0) + 1 : 1;
    s.lastDoneDate = today;
    s.totalDays = (s.totalDays || 0) + 1;
  }
  s.best = Math.max(s.best || 0, s.streak || 0);
  s.totalReps = (s.totalReps || 0) + reps;
  save(s);
  return s;
}
