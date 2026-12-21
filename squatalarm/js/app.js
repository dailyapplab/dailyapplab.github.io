// 스쿼트 알람 (SquatAlarm) — 앱 컨트롤러
// 버튼으로 못 끄는 알람: 스쿼트 5개를 카메라 앞에서 마쳐야 알람이 꺼진다.
import * as store from './store.js';
import { AlarmAudio } from './audio.js';
import { PoseSquatDetector, DemoSquatSimulator } from './pose.js';

const $ = (sel, el = document) => el.querySelector(sel);
const GOAL = 5;
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const params = new URLSearchParams(location.search);
const DEMO_CYCLE = Math.min(3000, Math.max(600, Number(params.get('cycle')) || 1400));

const audio = new AlarmAudio();
let S = store.fixStreakOnLoad(store.load());
let view = 'home';
let mission = null; // { source, reps, remaining, detector, demo, stream, active }
let firedKey = '';
let toastTimer = 0;
let wakeLock = null;

const el = {
  views: { home: $('#view-home'), alarm: $('#view-alarm'), done: $('#view-done') },
  brandBtn: $('#brandBtn'),
  todayLabel: $('#todayLabel'),
  nowClock: $('#nowClock'),
  alarmTimeInput: $('#alarmTime'),
  alarmTimeDisplay: $('#alarmTimeDisplay'),
  alarmEnabled: $('#alarmEnabled'),
  alarmHint: $('#alarmHint'),
  btnSaveAlarm: $('#btnSaveAlarm'),
  btnTestAlarm: $('#btnTestAlarm'),
  streakChip: $('#streakChip'),
  proChip: $('#proChip'),
  statStreak: $('#statStreak'),
  statReps: $('#statReps'),
  statBest: $('#statBest'),
  btnProBanner: $('#btnProBanner'),
  btnDemoFromHome: $('#btnDemoFromHome'),

  alarmClock: $('#alarmClock'),
  alarmMode: $('#alarmMode'),
  remainingNum: $('#remainingNum'),
  alarmDots: $('#alarmDots'),
  cameraStage: $('#cameraStage'),
  cam: $('#cam'),
  poseCanvas: $('#poseCanvas'),
  demoBadge: $('#demoBadge'),
  repPop: $('#repPop'),
  cameraStatus: $('#cameraStatus'),
  cameraFallback: $('#cameraFallback'),
  fallbackTitle: $('#fallbackTitle'),
  fallbackText: $('#fallbackText'),
  btnFallbackRetry: $('#btnFallbackRetry'),
  kneeVal: $('#kneeVal'),
  missionCue: $('#missionCue'),
  missionBar: $('#missionBar'),
  btnDemoToggle: $('#btnDemoToggle'),
  btnRetryCam: $('#btnRetryCam'),

  doneStreak: $('#doneStreak'),
  doneSummary: $('#doneSummary'),
  btnDoneHome: $('#btnDoneHome'),

  proModal: $('#proModal'),
  proClose: $('#proClose'),
  proCloseBtn: $('#proCloseBtn'),
  toast: $('#toast'),
};

/* ============================================================
 * 유틸
 * ============================================================ */
const pad2 = (n) => String(n).padStart(2, '0');
const nowHM = (d = new Date()) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const fmtDateKR = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일`;

function setView(v) {
  view = v;
  document.body.dataset.view = v;
  Object.entries(el.views).forEach(([name, node]) => {
    node.classList.toggle('active', name === v);
  });
}

function showToast(msg, ms = 2300) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
}

function renderHome() {
  const now = new Date();
  el.todayLabel.textContent = fmtDateKR(now);
  el.nowClock.textContent = nowHM(now);
  el.alarmTimeInput.value = S.alarmTime;
  el.alarmTimeDisplay.textContent = S.alarmTime;
  el.alarmEnabled.checked = S.enabled;
  el.alarmHint.innerHTML = S.enabled
    ? `매일 <b>${S.alarmTime}</b>에 알람이 울려요. 끄려면 <b>스쿼트 ${GOAL}개</b>!`
    : `알람 시간을 정하고 켜 두세요. <b>끄기 버튼은 없습니다.</b>`;
  el.streakChip.textContent = `🔥 ${S.streak}일`;
  el.statStreak.textContent = `${S.streak}일`;
  el.statReps.textContent = `${S.totalReps}회`;
  el.statBest.textContent = `${S.best}일`;
}

/* ============================================================
 * 화면 잠금 방지 (알람 중 화면 꺼짐 방지)
 * ============================================================ */
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener?.('release', () => {
        wakeLock = null;
      });
    }
  } catch (e) {}
}

function releaseWakeLock() {
  try {
    wakeLock?.release?.();
  } catch (e) {}
  wakeLock = null;
}

/* ============================================================
 * 알람 미션
 * ============================================================ */
function renderMission() {
  if (!mission) return;
  el.remainingNum.textContent = String(mission.remaining);
  el.missionBar.style.width = `${(mission.reps / GOAL) * 100}%`;
  let dots = '';
  for (let i = 0; i < GOAL; i++) {
    const cls = i < mission.reps ? 'done' : i === mission.reps ? 'now' : '';
    dots += `<span class="dot ${cls}"></span>`;
  }
  el.alarmDots.innerHTML = dots;
}

function popRep(text) {
  el.repPop.textContent = text;
  el.repPop.classList.remove('show');
  void el.repPop.offsetWidth;
  el.repPop.classList.add('show');
}

function handleRep(n) {
  if (!mission || !mission.active) return;
  const reps = Math.min(GOAL, n);
  if (reps <= mission.reps) return;
  mission.reps = reps;
  mission.remaining = GOAL - reps;
  renderMission();
  if (reps >= GOAL) {
    completeMission();
    return;
  }
  audio.ding();
  popRep(String(mission.remaining));
}

function handleAngle(deg) {
  if (!mission) return;
  el.kneeVal.textContent = `${deg}°`;
}

function handleState(state) {
  if (!mission) return;
  if (state === 'down') el.missionCue.textContent = '좋아요, 다시 일어나세요!';
  else if (state === 'up') el.missionCue.textContent = '무릎을 굽혀 내려가세요';
}

function handleStatus(text, level) {
  if (!mission || mission.demo) return;
  if (level === 'lost' || level === 'ready' || level === 'loading') {
    el.cameraStatus.textContent = text;
  }
}

function stopVision() {
  if (!mission) return;
  try {
    mission.detector?.destroy();
  } catch (e) {}
  mission.detector = null;
  try {
    mission.demo?.destroy();
  } catch (e) {}
  mission.demo = null;
  if (mission.stream) {
    mission.stream.getTracks().forEach((t) => t.stop());
    mission.stream = null;
  }
  try {
    el.cam.srcObject = null;
  } catch (e) {}
  el.cameraStage.classList.remove('demo-on');
}

function stopDemoOnly() {
  if (!mission) return;
  try {
    mission.demo?.destroy();
  } catch (e) {}
  mission.demo = null;
  el.demoBadge.hidden = true;
  el.cameraStage.classList.remove('demo-on');
  el.btnDemoToggle.classList.remove('active');
  el.btnDemoToggle.textContent = '데모 모션 시뮬레이터';
}

function stopCameraOnly() {
  if (!mission) return;
  try {
    mission.detector?.destroy();
  } catch (e) {}
  mission.detector = null;
  if (mission.stream) {
    mission.stream.getTracks().forEach((t) => t.stop());
    mission.stream = null;
  }
  try {
    el.cam.srcObject = null;
  } catch (e) {}
}

function showCameraFallback(title, text) {
  el.fallbackTitle.textContent = title;
  el.fallbackText.textContent = text;
  el.cameraStatus.hidden = true;
  el.cameraFallback.hidden = false;
  el.missionCue.textContent = '데모 모션 시뮬레이터로 체험해 보세요';
}

function startDemo() {
  if (!mission || !mission.active) return;
  stopVision();
  el.cameraFallback.hidden = true;
  el.cameraStatus.hidden = true;
  el.demoBadge.hidden = false;
  el.cameraStage.classList.add('demo-on');
  el.btnDemoToggle.classList.add('active');
  el.btnDemoToggle.textContent = '데모 중지';
  el.missionCue.textContent = '데모 모션 · 스쿼트를 자동으로 셉니다';
  el.kneeVal.textContent = '--°';

  const demo = new DemoSquatSimulator({
    canvas: el.poseCanvas,
    cycleMs: DEMO_CYCLE,
    maxReps: GOAL,
    onRep: handleRep,
    onAngle: handleAngle,
    onState: handleState,
  });
  mission.demo = demo;
  demo.start();
}

async function startCamera() {
  if (!mission || !mission.active) return;
  const m = mission;
  stopDemoOnly();
  el.cameraFallback.hidden = true;
  el.cameraStatus.hidden = false;
  el.cameraStatus.textContent = '카메라 권한 확인 중…';
  el.missionCue.textContent = `카메라 앞에서 스쿼트 ${GOAL}개!`;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showCameraFallback(
      '카메라를 쓸 수 없어요',
      '이 브라우저에서는 카메라 접근이 지원되지 않아요. 아래 데모 모션 시뮬레이터로 체험해 보세요.'
    );
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } },
      audio: false,
    });
    if (mission !== m || !m.active) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    m.stream = stream;
    el.cam.srcObject = stream;
    try {
      await el.cam.play();
    } catch (e) {}

    el.cameraStatus.textContent = 'AI 자세 모델 불러오는 중…';
    const detector = new PoseSquatDetector({
      video: el.cam,
      canvas: el.poseCanvas,
      onRep: handleRep,
      onAngle: handleAngle,
      onState: handleState,
      onStatus: handleStatus,
    });
    await detector.init();
    if (mission !== m || !m.active) {
      detector.destroy();
      return;
    }
    m.detector = detector;
    detector.start();
  } catch (err) {
    if (mission !== m || !m.active) return;
    stopCameraOnly();
    const name = (err && err.name) || '';
    let title = '카메라를 켤 수 없어요';
    let text = '카메라 권한을 허용하거나, 아래 데모 모션 시뮬레이터로 바로 체험해 보세요.';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      title = '카메라 권한이 필요해요';
      text = '주소창의 카메라 권한을 허용한 뒤 다시 시도해 주세요. 데모 모션 시뮬레이터로도 체험할 수 있어요.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      title = '카메라를 찾을 수 없어요';
      text = '이 기기에 카메라가 없어요. 아래 데모 모션 시뮬레이터로 체험해 보세요.';
    } else {
      text = '카메라 또는 AI 자세 모델을 불러오지 못했어요. 다시 시도하거나 데모 모션 시뮬레이터로 체험해 보세요.';
    }
    showCameraFallback(title, text);
  }
}

function startAlarm(source) {
  if (mission) cleanupMission();
  mission = {
    source,
    reps: 0,
    remaining: GOAL,
    detector: null,
    demo: null,
    stream: null,
    active: true,
  };
  el.alarmMode.textContent = source === 'test' ? '테스트 알람' : source === 'demo' ? '데모 체험' : '알람 울림';
  el.alarmClock.textContent = source === 'scheduled' ? S.alarmTime : nowHM();
  el.repPop.classList.remove('show');
  el.kneeVal.textContent = '--°';
  el.cameraFallback.hidden = true;
  el.cameraStatus.hidden = false;
  el.cameraStatus.textContent = '카메라 준비 중…';
  el.demoBadge.hidden = true;
  el.btnDemoToggle.classList.remove('active');
  el.btnDemoToggle.textContent = '데모 모션 시뮬레이터';
  el.missionCue.textContent = `카메라 앞에서 스쿼트 ${GOAL}개!`;
  el.poseCanvas.getContext('2d')?.clearRect(0, 0, el.poseCanvas.width, el.poseCanvas.height);
  renderMission();
  setView('alarm');
  requestWakeLock();
  audio.start();
  if (source === 'demo') startDemo();
  else startCamera();
}

function cleanupMission() {
  if (!mission) return;
  mission.active = false;
  stopVision();
  mission = null;
  releaseWakeLock();
}

function completeMission() {
  if (!mission) return;
  mission.active = false;
  audio.stop();
  audio.success();
  stopVision();
  mission = null;
  releaseWakeLock();

  store.completeToday(S, GOAL);
  el.doneStreak.textContent = String(S.streak);
  el.doneSummary.textContent = `오늘 ${S.alarmTime} 알람 · 스쿼트 ${GOAL}/${GOAL} 완료 · 누적 ${S.totalReps}회`;
  renderHome();
  setView('done');
}

/* ============================================================
 * Pro 모달 (허위 결제 없음 · 출시 안내)
 * ============================================================ */
function openPro() {
  el.proModal.classList.add('open');
}
function closePro() {
  el.proModal.classList.remove('open');
}

/* ============================================================
 * 이벤트
 * ============================================================ */
el.brandBtn.addEventListener('click', () => {
  if (!mission) {
    setView('home');
    renderHome();
  }
});

el.alarmTimeInput.addEventListener('input', () => {
  const v = el.alarmTimeInput.value;
  if (store.validTime(v)) {
    S.alarmTime = v;
    el.alarmTimeDisplay.textContent = v;
    store.save(S);
    firedKey = '';
  }
});

el.alarmTimeInput.addEventListener('change', () => {
  const v = el.alarmTimeInput.value;
  if (store.validTime(v) && v !== S.alarmTime) {
    S.alarmTime = v;
    store.save(S);
    firedKey = '';
  }
  el.alarmTimeDisplay.textContent = S.alarmTime;
  renderHome();
});

el.alarmEnabled.addEventListener('change', () => {
  audio.unlock();
  S.enabled = el.alarmEnabled.checked;
  firedKey = '';
  store.save(S);
  renderHome();
  showToast(S.enabled ? `알람 켜짐 · 매일 ${S.alarmTime}` : '알람 꺼짐 (울리기 전에는 끌 수 있어요)');
});

el.btnSaveAlarm.addEventListener('click', () => {
  audio.unlock();
  const v = el.alarmTimeInput.value;
  if (store.validTime(v)) S.alarmTime = v;
  S.enabled = true;
  firedKey = '';
  store.save(S);
  renderHome();
  showToast(`${S.alarmTime} 알람 설정 완료 · 끄려면 스쿼트 ${GOAL}개`);
});

el.btnTestAlarm.addEventListener('click', () => {
  audio.unlock();
  startAlarm('test');
});

el.btnDemoFromHome.addEventListener('click', () => {
  audio.unlock();
  startAlarm('demo');
});

el.btnDemoToggle.addEventListener('click', () => {
  audio.unlock();
  if (!mission) return;
  if (mission.demo) {
    stopDemoOnly();
    el.missionCue.textContent = `카메라 앞에서 스쿼트 ${GOAL}개!`;
    startCamera();
  } else {
    startDemo();
  }
});

el.btnRetryCam.addEventListener('click', () => {
  audio.unlock();
  startCamera();
});
el.btnFallbackRetry.addEventListener('click', () => {
  audio.unlock();
  startCamera();
});

el.btnDoneHome.addEventListener('click', () => {
  setView('home');
  renderHome();
});

el.btnProBanner.addEventListener('click', openPro);
el.proChip.addEventListener('click', openPro);
el.proClose.addEventListener('click', closePro);
el.proCloseBtn.addEventListener('click', closePro);
el.proModal.addEventListener('click', (e) => {
  if (e.target === el.proModal) closePro();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePro();
});

/* ============================================================
 * 시계 · 예약 알람 체크
 * ============================================================ */
function tick() {
  const now = new Date();
  if (view === 'home') {
    el.nowClock.textContent = nowHM(now);
    el.todayLabel.textContent = fmtDateKR(now);
  }
  if (view === 'alarm' && mission) el.alarmClock.textContent = nowHM(now);

  if (view === 'home' && S.enabled && !mission) {
    const hm = nowHM(now);
    const key = `${store.todayStr(now)} ${S.alarmTime}`;
    if (hm === S.alarmTime && firedKey !== key) {
      firedKey = key;
      audio.unlock().then(() => startAlarm('scheduled'));
    }
  }
}

/* ============================================================
 * 시작
 * ============================================================ */
function init() {
  renderHome();
  tick();
  setInterval(tick, 1000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tick();
      if (view === 'alarm' && mission) requestWakeLock();
    }
  });

  // 바로 데모 체험 (?demo=1 · ?cycle=1000)
  if (params.get('demo') === '1') {
    setTimeout(() => {
      audio.unlock();
      startAlarm('demo');
    }, 250);
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

init();
