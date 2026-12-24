// 거북목 블랙박스 (TurtleCam) — 온디바이스 자세 인식
//  MediaPipe Pose (CDN에서 로드, 추론은 100% 브라우저 안에서만 실행)로
//  귀(7·8) – 어깨(11·12) 랜드마크를 찾아 '고개 각도'를 계산한다.
//  영상·사진 프레임은 서버로 전송되지 않는다.

const VISION_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const VISION_BUNDLE = `${VISION_CDN}/vision_bundle.mjs`;
const VISION_WASM = `${VISION_CDN}/wasm`;
const POSE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let _vision = null;
let _fileset = null;

async function loadVision() {
  if (!_vision) {
    _vision = await import(/* webpackIgnore: true */ VISION_BUNDLE);
  }
  if (!_fileset) {
    _fileset = await _vision.FilesetResolver.forVisionTasks(VISION_WASM);
  }
  return { vision: _vision, fileset: _fileset };
}

function poseOptions(runningMode) {
  return function build(delegate) {
    return {
      baseOptions: { modelAssetPath: POSE_MODEL, delegate },
      runningMode,
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    };
  };
}

async function createLandmarker(runningMode) {
  const { vision, fileset } = await loadVision();
  const build = poseOptions(runningMode);
  try {
    return await vision.PoseLandmarker.createFromOptions(fileset, build('GPU'));
  } catch (e) {
    return await vision.PoseLandmarker.createFromOptions(fileset, build('CPU'));
  }
}

// 두 점(귀, 어깨)으로 '수직선에서 기울어진 각도'를 계산한다 (도).
// 좌표는 픽셀이거나, aspect(=width/height)를 곱해 정규화 좌표를 같은 단위로 맞춘 것.
export function angleFromPoints(ear, shoulder, aspect) {
  if (!ear || !shoulder) return null;
  const dx = Math.abs(ear.x - shoulder.x) * (aspect || 1);
  const dy = Math.abs(shoulder.y - ear.y);
  if (dx < 1e-6 && dy < 1e-6) return null;
  const deg = (Math.atan2(dx, Math.max(1e-6, dy)) * 180) / Math.PI;
  return Math.max(0, Math.min(90, deg));
}

// MediaPipe Pose 33개 랜드마크 → 귀–어깨 각도.
//  - lms: 정규화 좌표(0..1) 배열, aspect = 가로/세로 픽셀 비율
//  - 귀(7/8)가 잘 안 보이면 눈(2/5)으로 대신 측정(usedEye = true)
export function earShoulderAngle(lms, aspect) {
  if (!lms || lms.length < 13) return null;
  const vis = (i) => (lms[i] && typeof lms[i].visibility === 'number' ? lms[i].visibility : 0);
  const sides = [
    { ear: 7, shoulder: 11, usedEye: false },
    { ear: 8, shoulder: 12, usedEye: false },
    { ear: 2, shoulder: 11, usedEye: true },
    { ear: 5, shoulder: 12, usedEye: true },
  ];
  const pickBest = (usedEye) => {
    let best = null;
    for (const s of sides) {
      if (s.usedEye !== usedEye) continue;
      const ve = vis(s.ear);
      const vs = vis(s.shoulder);
      if (ve < 0.25 || vs < 0.3) continue;
      const score = (ve + vs) / 2;
      if (!best || score > best.score) best = { score, s };
    }
    return best;
  };
  const best = pickBest(false) || pickBest(true);
  if (!best) return null;
  const s = best.s;
  const ear = { x: lms[s.ear].x, y: lms[s.ear].y };
  const shoulder = { x: lms[s.shoulder].x, y: lms[s.shoulder].y };
  const angle = angleFromPoints(ear, shoulder, aspect);
  if (angle == null) return null;
  return { angle, ear, shoulder, usedEye: s.usedEye, visibility: best.score };
}

/* ============================================================
 * 실시간 카메라 추적기 (MediaPipe Pose · VIDEO 모드)
 * ============================================================ */
export class PoseCameraTracker {
  constructor({ video, onPose, onStatus }) {
    this.video = video;
    this.onPose = onPose || (() => {});
    this.onStatus = onStatus || (() => {});
    this.landmarker = null;
    this.running = false;
    this.destroyed = false;
    this.raf = 0;
    this.lastVideoTime = -1;
    this.ema = null;
    this.lastSeenAt = 0;
    this.startedAt = 0;
    this.lost = false;
    this.lastEmit = 0;
  }

  async init() {
    this.onStatus('AI 자세 모델 불러오는 중…', 'loading');
    this.landmarker = await createLandmarker('VIDEO');
    return true;
  }

  start() {
    if (this.running || this.destroyed || !this.landmarker) return;
    this.running = true;
    this.startedAt = performance.now();
    this.onStatus('고개 각도 인식 중 · 옆모습이 제일 정확해요', 'ready');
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
    } catch (e) { /* noop */ }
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
    const now = performance.now();
    const aspect = v.videoWidth / Math.max(1, v.videoHeight);
    const found = lms ? earShoulderAngle(lms, aspect) : null;

    if (!found) {
      if (this.lastSeenAt > 0 && now - this.lastSeenAt > 1200) {
        if (!this.lost) {
          this.lost = true;
          this.onStatus('몸이 잘 안 보여요 · 얼굴과 어깨가 화면에 들어오게 해 주세요', 'lost');
        }
        this.onPose({ hasPose: false });
      } else if (this.lastSeenAt === 0 && now - this.startedAt > 3500) {
        if (!this.lost) {
          this.lost = true;
          this.onStatus('사람을 못 찾았어요 · 카메라 앞에 서 주세요', 'lost');
        }
        this.onPose({ hasPose: false });
      }
      return;
    }

    this.lastSeenAt = now;
    if (this.lost) {
      this.lost = false;
      this.onStatus('고개 각도 인식 중 · 옆모습이 제일 정확해요', 'ready');
    }

    const raw = found.angle;
    this.ema = this.ema == null ? raw : this.ema * 0.55 + raw * 0.45;
    if (now - this.lastEmit > 45) {
      this.lastEmit = now;
      this.onPose({
        hasPose: true,
        angle: this.ema,
        raw: raw,
        ear: found.ear,
        shoulder: found.shoulder,
        usedEye: found.usedEye,
        aspect: aspect,
      });
    }
  }
}

/* ============================================================
 * 사진 1장 분석 (MediaPipe Pose · IMAGE 모드)
 * ============================================================ */
let _imageLandmarker = null;

export async function analyzePhoto(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const aspect = w / Math.max(1, h);
  try {
    if (!_imageLandmarker) _imageLandmarker = await createLandmarker('IMAGE');
    let result;
    try {
      result = _imageLandmarker.detect(img);
    } catch (e) {
      result = _imageLandmarker.detectForVideo(img, performance.now());
    }
    let lms = null;
    if (result && result.landmarks) {
      lms = Array.isArray(result.landmarks[0]) ? result.landmarks[0] : result.landmarks[0]?.[0] ?? null;
    }
    const found = lms ? earShoulderAngle(lms, aspect) : null;
    if (!found) return { ok: false, reason: 'no-pose' };
    return { ok: true, ...found, aspect };
  } catch (e) {
    return { ok: false, reason: 'model-error', message: String(e && e.message ? e.message : e) };
  }
}
