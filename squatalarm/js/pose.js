// 스쿼트 알람 — 온디바이스 자세 인식
//  1) PoseSquatDetector : MediaPipe Pose (CDN에서 로드, 추론은 100% 브라우저 안에서만 실행)
//  2) DemoSquatSimulator : 카메라 없이 흐름을 체험하는 데모 모션 시뮬레이터
// 영상 프레임은 서버로 전송되지 않는다.

const VISION_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const VISION_BUNDLE = `${VISION_CDN}/vision_bundle.mjs`;
const VISION_WASM = `${VISION_CDN}/wasm`;
const POSE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

// MediaPipe Pose 33개 랜드마크 중 화면에 그릴 뼈대 연결
const POSE_CONNECTIONS = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];

const THRESHOLDS = { down: 105, up: 160 }; // 무릎 각도(도)

export function angleDeg(a, b, c, aspect = 1) {
  if (!a || !b || !c) return null;
  const abx = (a.x - b.x) * aspect;
  const aby = a.y - b.y;
  const cbx = (c.x - b.x) * aspect;
  const cby = c.y - b.y;
  const m1 = Math.hypot(abx, aby);
  const m2 = Math.hypot(cbx, cby);
  if (!m1 || !m2) return null;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { w, h };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawAnglePill(ctx, x, y, text, k, accent = '#C8FF3D') {
  const fs = Math.round(15 * k);
  ctx.font = `800 ${fs}px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
  const tw = ctx.measureText(text).width;
  const pw = tw + 20 * k;
  const ph = fs + 12 * k;
  ctx.save();
  ctx.fillStyle = 'rgba(6, 8, 12, 0.82)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1.5, 1.6 * k);
  roundRect(ctx, x - pw / 2, y - ph / 2, pw, ph, ph / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

/* ============================================================
 * 1) MediaPipe Pose 기반 스쿼트 카운터
 * ============================================================ */
export class PoseSquatDetector {
  constructor({ video, canvas, onRep, onAngle, onState, onStatus }) {
    this.video = video;
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.onRep = onRep || (() => {});
    this.onAngle = onAngle || (() => {});
    this.onState = onState || (() => {});
    this.onStatus = onStatus || (() => {});

    this.landmarker = null;
    this.running = false;
    this.destroyed = false;
    this.raf = 0;
    this.lastVideoTime = -1;
    this.lastRepAt = 0;
    this.state = null;
    this.ema = null;
    this.repCount = 0;
    this.lastSeenAt = 0;
    this.startedAt = 0;
    this.lost = false;
    this.lastAngle = null;
    this.lastKneePx = null;
  }

  async init() {
    this.onStatus('AI 자세 모델 불러오는 중…', 'loading');
    const vision = await import(/* webpackIgnore: true */ VISION_BUNDLE);
    const fileset = await vision.FilesetResolver.forVisionTasks(VISION_WASM);
    const build = (delegate) => ({
      baseOptions: { modelAssetPath: POSE_MODEL, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      this.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, build('GPU'));
    } catch (e) {
      this.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, build('CPU'));
    }
    return true;
  }

  start() {
    if (this.running || this.destroyed || !this.landmarker) return;
    this.running = true;
    this.startedAt = performance.now();
    this.onStatus('AI 자세 인식 중 · 전신이 보이게 서 주세요', 'ready');
    const loop = () => {
      if (!this.running || this.destroyed) return;
      this.tick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  destroy() {
    this.stop();
    this.destroyed = true;
    try {
      this.landmarker?.close?.();
    } catch (e) {}
    this.landmarker = null;
  }

  tick() {
    const v = this.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    if (v.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = v.currentTime;

    let result;
    try {
      result = this.landmarker.detectForVideo(v, performance.now());
    } catch (e) {
      return;
    }
    const lms = result && result.landmarks && result.landmarks[0] ? result.landmarks[0] : null;
    this.draw(lms);

    const now = performance.now();
    if (!lms) {
      this.noteLost(now);
      return;
    }

    const angle = this.computeKneeAngle(lms);
    if (angle == null) {
      this.noteLost(now);
      return;
    }

    this.lastSeenAt = now;
    if (this.lost) {
      this.lost = false;
      this.onStatus('AI 자세 인식 중 · 전신이 보이게 서 주세요', 'ready');
    }

    this.ema = this.ema == null ? angle : this.ema * 0.6 + angle * 0.4;
    this.lastAngle = this.ema;
    this.onAngle(Math.round(this.ema));

    if (this.state == null) {
      if (this.ema > THRESHOLDS.up) this.state = 'up';
      else if (this.ema < THRESHOLDS.down) this.state = 'down';
      if (this.state) this.onState(this.state);
      return;
    }

    if (this.state === 'up' && this.ema < THRESHOLDS.down) {
      this.state = 'down';
      this.onState('down');
    } else if (this.state === 'down' && this.ema > THRESHOLDS.up) {
      this.state = 'up';
      this.onState('up');
      if (now - this.lastRepAt > 600) {
        this.lastRepAt = now;
        this.repCount += 1;
        this.onRep(this.repCount);
      }
    }
  }

  noteLost(now) {
    if (!this.lost && this.lastSeenAt > 0 && now - this.lastSeenAt > 1200) {
      this.lost = true;
      this.onStatus('몸이 잘 안 보여요 · 전신이 화면에 들어오게 해주세요', 'lost');
    } else if (this.lastSeenAt === 0 && !this.lost && now - this.startedAt > 3500) {
      this.lost = true;
      this.onStatus('사람을 못 찾았어요 · 카메라 앞에 서 주세요', 'lost');
    }
  }

  computeKneeAngle(lms) {
    const aspect = this.video.videoWidth / Math.max(1, this.video.videoHeight);
    const vis = (i) => (lms[i] && typeof lms[i].visibility === 'number' ? lms[i].visibility : 1);
    const avg = (arr) => arr.reduce((s, i) => s + vis(i), 0) / arr.length;
    const groups = [
      [23, 25, 27], // 왼쪽 엉덩이-무릎-발목
      [24, 26, 28], // 오른쪽 엉덩이-무릎-발목
    ];
    const pick = avg(groups[0]) >= avg(groups[1]) ? groups[0] : groups[1];
    if (avg(pick) < 0.4) return null;
    this.kneeSide = pick;
    return angleDeg(lms[pick[0]], lms[pick[1]], lms[pick[2]], aspect);
  }

  draw(lms) {
    const cv = this.canvas;
    const ctx = this.ctx;
    if (!cv || !ctx) return;
    const { w, h } = fitCanvas(cv);
    const k = w / 390;
    ctx.clearRect(0, 0, w, h);
    if (!lms) return;

    const vw = this.video.videoWidth || 640;
    const vh = this.video.videoHeight || 480;
    const scale = Math.max(w / vw, h / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const ox = (w - dw) / 2;
    const oy = (h - dh) / 2;
    // 셀피 카메라처럼 좌우 반전해서 그린다
    const P = (p) => [w - (ox + p.x * dw), oy + p.y * dh];

    const lineW = Math.max(3, w * 0.008);
    const active = this.state === 'down';

    // 뼈대 선
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineW;
    ctx.strokeStyle = active ? 'rgba(255, 154, 123, 0.96)' : 'rgba(200, 255, 61, 0.92)';
    ctx.shadowColor = active ? 'rgba(255, 90, 54, 0.8)' : 'rgba(200, 255, 61, 0.75)';
    ctx.shadowBlur = 14 * k;
    for (const [a, b] of POSE_CONNECTIONS) {
      if (!lms[a] || !lms[b]) continue;
      if ((lms[a].visibility ?? 1) < 0.35 || (lms[b].visibility ?? 1) < 0.35) continue;
      const [x1, y1] = P(lms[a]);
      const [x2, y2] = P(lms[b]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();

    // 관절 점: 기본 시안, 엉덩이 주황, 무릎 라임 강조
    const drawJoint = (idx, color, radius) => {
      if (!lms[idx]) return;
      if ((lms[idx].visibility ?? 1) < 0.35) return;
      const [x, y] = P(lms[idx]);
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12 * k;
      ctx.arc(x, y, radius * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    };

    for (const idx of [13, 14, 15, 16, 27, 28, 29, 30, 31, 32]) drawJoint(idx, '#4DF0D0', 4.2);
    drawJoint(23, '#FF9A7B', 6);
    drawJoint(24, '#FF9A7B', 6);
    drawJoint(25, '#C8FF3D', 7.5);
    drawJoint(26, '#C8FF3D', 7.5);
    drawJoint(11, '#4DF0D0', 5);
    drawJoint(12, '#4DF0D0', 5);

    // 무릎 각도 라벨
    if (this.lastAngle != null && this.kneeSide) {
      const knee = lms[this.kneeSide[1]];
      if (knee && (knee.visibility ?? 1) >= 0.4) {
        const [kx, ky] = P(knee);
        drawAnglePill(ctx, kx + 78 * k, ky - 36 * k, `${Math.round(this.lastAngle)}°`, k);
      }
    }
  }
}

/* ============================================================
 * 2) 데모 모션 시뮬레이터 — 카메라 없이 스켈레톤 스쿼트 5회
 * ============================================================ */
const STAND = {
  ankle: [0.0, 0.0],
  knee: [0.0, -0.27],
  hip: [0.0, -0.52],
  shoulder: [0.0, -0.83],
  neck: [0.0, -0.875],
  head: [0.035, -0.975],
  elbow: [0.17, -0.72],
  hand: [0.31, -0.70],
  toe: [0.095, 0.0],
};
const SQUAT = {
  ankle: [0.0, 0.0],
  knee: [0.14, -0.23],
  hip: [-0.10, -0.33],
  shoulder: [0.10, -0.60],
  neck: [0.125, -0.655],
  head: [0.165, -0.755],
  elbow: [0.28, -0.55],
  hand: [0.42, -0.55],
  toe: [0.095, 0.0],
};

function lerpPt(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export class DemoSquatSimulator {
  constructor({ canvas, onRep, onAngle, onState, cycleMs = 1400, maxReps = 5 }) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.onRep = onRep || (() => {});
    this.onAngle = onAngle || (() => {});
    this.onState = onState || (() => {});
    this.cycleMs = cycleMs;
    this.maxReps = maxReps;

    this.running = false;
    this.raf = 0;
    this.startedAt = 0;
    this.lastReps = 0;
    this.state = null;
    this.lastT = 0;
  }

  start() {
    if (this.running || !this.ctx) return;
    this.running = true;
    this.startedAt = performance.now();
    this.lastReps = 0;
    this.state = null;
    this.loop();
  }

  stop() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  destroy() {
    this.stop();
    this.canvas = null;
    this.ctx = null;
  }

  loop() {
    if (!this.running || !this.ctx) return;
    const now = performance.now();
    const elapsed = now - this.startedAt;
    const p = Math.min(0.999999, (elapsed % this.cycleMs) / this.cycleMs);
    const t = 0.5 - 0.5 * Math.cos(p * Math.PI * 2); // 0(선 자세) → 1(딥 스쿼트) → 0
    this.lastT = t;

    const pt = (key) => lerpPt(STAND[key], SQUAT[key], t);
    const hip = pt('hip');
    const knee = pt('knee');
    const ankle = pt('ankle');
    const torso = pt('shoulder');
    const neck = pt('neck');
    const head = pt('head');
    const elbow = pt('elbow');
    const hand = pt('hand');
    const toe = pt('toe');

    // 무릎 각도
    const v1 = [hip[0] - knee[0], hip[1] - knee[1]];
    const v2 = [ankle[0] - knee[0], ankle[1] - knee[1]];
    const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
    const angle = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    this.onAngle(Math.round(angle));

    // 상태 전환
    const state = t > 0.5 ? 'down' : 'up';
    if (state !== this.state) {
      this.state = state;
      this.onState(state);
    }

    // 횟수: 한 사이클(COS 0→1→0)을 완료할 때마다 1회
    const reps = Math.min(this.maxReps, Math.floor(elapsed / this.cycleMs));
    if (reps > this.lastReps) {
      this.lastReps = reps;
      this.onRep(reps);
      if (reps >= this.maxReps) {
        this.draw(t, angle, false);
        this.stop();
        return;
      }
    }

    this.draw(t, angle, true);
    this.raf = requestAnimationFrame(() => this.loop());
  }

  draw(t, angle, live) {
    const cv = this.canvas;
    const ctx = this.ctx;
    if (!cv || !ctx) return;
    const { w, h } = fitCanvas(cv);
    const k = w / 390;

    // 배경
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#12151F');
    bg.addColorStop(0.65, '#0B0E15');
    bg.addColorStop(1, '#06070B');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 그리드
    ctx.save();
    ctx.strokeStyle = 'rgba(200, 255, 61, 0.06)';
    ctx.lineWidth = 1;
    const gx = 34 * k;
    for (let x = gx; x < w; x += gx) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = gx; y < h; y += gx) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

    // 인물 배치
    const cx = w * 0.36;
    const groundY = h * 0.86;
    const s = h * 0.64;
    const X = (pt) => cx + pt[0] * s;
    const Y = (pt) => groundY + pt[1] * s;

    const pt = (key) => lerpPt(STAND[key], SQUAT[key], t);
    const hip = pt('hip');
    const knee = pt('knee');
    const ankle = pt('ankle');
    const shoulder = pt('shoulder');
    const neck = pt('neck');
    const head = pt('head');
    const elbow = pt('elbow');
    const hand = pt('hand');
    const toe = pt('toe');

    // 바닥 그림자
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(X(ankle) + 0.1 * s, Y(ankle) + 4 * k, 0.26 * s, 0.035 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // 바닥 라인
    ctx.strokeStyle = 'rgba(200, 255, 61, 0.35)';
    ctx.lineWidth = Math.max(2, 2 * k);
    ctx.beginPath();
    ctx.moveTo(w * 0.06, Y(ankle) + 2 * k);
    ctx.lineTo(w * 0.94, Y(ankle) + 2 * k);
    ctx.stroke();
    ctx.restore();

    const active = t > 0.5;
    const lineW = Math.max(4, 5.4 * k);

    // 뼈대 (글로우)
    const drawLine = (a, b, width = lineW, color) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = width;
      ctx.strokeStyle = color || (active ? 'rgba(255, 154, 123, 0.96)' : 'rgba(200, 255, 61, 0.94)');
      ctx.shadowColor = active ? 'rgba(255, 90, 54, 0.75)' : 'rgba(200, 255, 61, 0.75)';
      ctx.shadowBlur = 16 * k;
      ctx.beginPath();
      ctx.moveTo(X(a), Y(a));
      ctx.lineTo(X(b), Y(b));
      ctx.stroke();
      ctx.restore();
    };

    // 팔 (뒤쪽 톤)
    drawLine(shoulder, elbow, lineW * 0.8, 'rgba(77, 240, 208, 0.85)');
    drawLine(elbow, hand, lineW * 0.8, 'rgba(77, 240, 208, 0.85)');
    // 몸통·다리
    drawLine(shoulder, hip, lineW * 1.15);
    drawLine(hip, knee, lineW * 1.1);
    drawLine(knee, ankle, lineW * 1.1);
    drawLine(ankle, toe, lineW * 0.85, 'rgba(77, 240, 208, 0.9)');
    // 목
    drawLine(shoulder, neck, lineW * 0.8, active ? 'rgba(255, 154, 123, 0.9)' : 'rgba(200, 255, 61, 0.9)');

    // 머리
    ctx.save();
    ctx.fillStyle = '#0B0E15';
    ctx.strokeStyle = active ? '#FF9A7B' : '#C8FF3D';
    ctx.lineWidth = lineW * 0.85;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 14 * k;
    ctx.beginPath();
    ctx.arc(X(head), Y(head), 0.066 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 관절 점
    const joint = (p, color, r) => {
      ctx.save();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12 * k;
      ctx.beginPath();
      ctx.arc(X(p), Y(p), r * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    joint(shoulder, '#4DF0D0', 5);
    joint(elbow, '#4DF0D0', 4.5);
    joint(hand, '#4DF0D0', 4.5);
    joint(hip, '#FF9A7B', 6.5);
    joint(ankle, '#4DF0D0', 5);
    joint(toe, '#4DF0D0', 4.5);
    joint(knee, '#C8FF3D', 9);

    // 무릎 강조 링
    ctx.save();
    ctx.strokeStyle = 'rgba(200, 255, 61, 0.55)';
    ctx.lineWidth = Math.max(1.5, 1.8 * k);
    ctx.beginPath();
    ctx.arc(X(knee), Y(knee), 17 * k + Math.sin(performance.now() / 180) * 1.5 * k, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 무릎 각도 라벨
    drawAnglePill(ctx, X(knee) + 74 * k, Y(knee) - 40 * k, `${Math.round(angle)}°`, k);

    // 구간 라벨 (상단 왼쪽)
    ctx.save();
    const fs = Math.round(11 * k);
    ctx.font = `800 ${fs}px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
    ctx.fillStyle = 'rgba(200, 255, 61, 0.9)';
    ctx.textBaseline = 'top';
    ctx.fillText('AI SKELETON · DEMO', 14 * k, 46 * k);
    ctx.restore();
    if (!live) {
      // 마지막 프레임은 정지 상태로 유지
      ctx.fillStyle = 'rgba(0, 0, 0, 0.001)';
      ctx.fillRect(0, 0, 1, 1);
    }
  }
}
