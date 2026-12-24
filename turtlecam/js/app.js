// 거북목 블랙박스 (TurtleCam) — 앱 컨트롤러
// 샘플 자세 3단계 · 실시간 카메라(MediaPipe Pose) · 옆모습 사진 분석 · 귀·어깨 직접 찍기
// → 실시간 목 하중(kg)·목 나이 + 〈오늘의 척추 청구서〉 영수증 PNG (100% 기기 안)
import {
  compute, clamp, pad2, fmtKg, PRESETS, ANGLE_MIN, ANGLE_MAX, copyText,
} from './turtlecalc.js';
import { PoseCameraTracker, analyzePhoto, angleFromPoints } from './turtlepose.js';

const $ = (id) => document.getElementById(id);

const CW = 720;
const CH = 900;
const EAR_D = 180;      // 어깨 → 귀 거리(px)
const NECK_LEN = 150;   // 어깨 → 목 끝
const HEAD_R = 62;
const FONT_STACK = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
const FONT_MONO = '"SF Mono", ui-monospace, Menlo, Consolas, "Noto Sans Mono CJK KR", monospace';

const DEFAULT_NOTE = '카메라가 없어도 괜찮아요 — 샘플 자세 3단계로 바로 체험할 수 있어요. 사진·영상은 어디에도 업로드되지 않고 브라우저 안에서만 처리돼요.';
const CAMERA_NOTE = '고개 각도 인식 중 · 옆모습이 제일 정확해요. 영상은 기기 밖으로 나가지 않아요.';
const PHOTO_NOTE = '사진은 서버로 올라가지 않고 브라우저 안에서만 분석해요. 옆모습 사진이 제일 정확해요.';

const state = {
  source: 'sample',   // sample | camera | photo | pin
  fromSlider: false,
  angle: 45,
  presetIdx: 0,
  checked: false,
  photoImg: null,
  photoPts: null,     // { ear:{x,y}, shoulder:{x,y}, aspect, usedEye } 정규화 좌표
  photoAnalyzing: false,
  camPts: null,       // { ear, shoulder, usedEye } 정규화 좌표
  pins: null,         // { ear:{x,y}, shoulder:{x,y} } 캔버스 픽셀
  stream: null,
  tracker: null,
  lastResult: null,
};

const el = {
  app: $('app'),
  stage: $('neckStage'),
  neckCanvas: $('neckCanvas'),
  camVideo: $('camVideo'),
  camLoading: $('camLoading'),
  sourceBadge: $('sourceBadge'),
  bandBadge: $('bandBadge'),
  sourceNote: $('sourceNote'),
  camError: $('camError'),
  stageLoad: $('stageLoad'),
  neckMini: $('neckMini'),
  btnCamera: $('btnCamera'),
  btnPin: $('btnPin'),
  btnSample: $('btnSample'),
  fileGallery: $('fileGallery'),
  angleSlider: $('angleSlider'),
  angleBig: $('angleBig'),
  presetStatus: $('presetStatus'),
  presetChips: $('presetChips'),
  sliderLoad: $('sliderLoad'),
  sliderAge: $('sliderAge'),
  hookAccent: $('hookAccent'),
  condLoad: $('condLoad'),
  condTitle: $('condTitle'),
  bandBig: $('bandBig'),
  bandAge: $('bandAge'),
  metricAngle: $('metricAngle'),
  metricLoad: $('metricLoad'),
  metricAge: $('metricAge'),
  meterMarker: $('meterMarker'),
  verdictLine: $('verdictLine'),
  compareLine: $('compareLine'),
  chkTucked: $('chkTucked'),
  btnReceipt: $('btnReceipt'),
  btnCopy: $('btnCopy'),
  btnProInterest: $('btnProInterest'),
  receiptModal: $('receiptModal'),
  receiptCanvas: $('receiptCanvas'),
  btnDownload: $('btnDownload'),
  btnCopy2: $('btnCopy2'),
  toast: $('toast'),
};

const ctx = el.neckCanvas.getContext('2d');
let toastTimer = 0;

/* ============================================================
 * 유틸
 * ============================================================ */
function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2400);
}

function showError(msg) {
  el.camError.textContent = msg;
  el.camError.hidden = false;
}

function hideError() {
  el.camError.hidden = true;
  el.camError.textContent = '';
}

function bandColor(key) {
  return { good: '#c8ff3d', warn: '#ffc44d', turtle: '#ff9a4d', danger: '#ff6b6b' }[key] || '#c8ff3d';
}

function hexA(hex, a) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
}

function roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/* ============================================================
 * 캔버스 조각
 * ============================================================ */
function drawPill(c, cx, cy, text, size, fg, bg, border) {
  c.save();
  c.font = '800 ' + size + 'px ' + FONT_STACK;
  const tw = c.measureText(text).width;
  const pw = tw + size * 1.0;
  const ph = size * 1.5;
  roundRectPath(c, cx - pw / 2, cy - ph / 2, pw, ph, ph / 2);
  c.fillStyle = bg;
  c.fill();
  if (border) {
    c.strokeStyle = border;
    c.lineWidth = Math.max(2, size * 0.08);
    c.stroke();
  }
  c.fillStyle = fg;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, cx, cy + 1);
  c.restore();
}

function drawTag(c, x, y, text, size, color, align) {
  c.save();
  c.font = '800 ' + size + 'px ' + FONT_STACK;
  c.textAlign = align || 'left';
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  c.lineWidth = size * 0.32;
  c.strokeStyle = 'rgba(6, 9, 16, 0.88)';
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
  c.restore();
}

// 귀(E)–어깨(S) 각도선 오버레이: 수직 기준선 · 빨간/초록 선 · 각도 호 · 각도 알약
function drawOverlay(c, S, E, r, opts) {
  opts = opts || {};
  const showEarLabel = opts.labels !== false;
  const col = bandColor(r.band);
  const dx = E.x - S.x;
  const dy = E.y - S.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  // 수직 기준선 (0°)
  c.save();
  c.setLineDash([12, 10]);
  c.strokeStyle = 'rgba(255,255,255,0.46)';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(S.x, S.y);
  c.lineTo(S.x, S.y - len * 1.12);
  c.stroke();
  c.restore();
  if (r.angle >= 3) {
    drawPill(c, S.x, S.y - len * 1.12 - 26, '0°', 24, '#e8edf7', 'rgba(8,12,20,0.82)', 'rgba(255,255,255,0.35)');
  }

  // 각도 호
  const a = Math.atan2(dy, dx);
  c.save();
  c.strokeStyle = hexA(col, 0.95);
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(S.x, S.y, Math.min(92, len * 0.46), Math.min(a, -Math.PI / 2), Math.max(a, -Math.PI / 2));
  c.stroke();
  c.restore();

  // 귀–어깨 선 (글로우)
  c.save();
  c.lineCap = 'round';
  c.shadowColor = col;
  c.shadowBlur = 26;
  c.strokeStyle = col;
  c.lineWidth = 11;
  c.beginPath();
  c.moveTo(S.x, S.y);
  c.lineTo(E.x, E.y);
  c.stroke();
  c.restore();

  // 점: 어깨(흰색) · 귀(밴드색)
  c.save();
  c.shadowColor = col;
  c.shadowBlur = 18;
  c.fillStyle = '#f4f6fa';
  c.beginPath();
  c.arc(S.x, S.y, 14, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = col;
  c.beginPath();
  c.arc(E.x, E.y, 16, 0, Math.PI * 2);
  c.fill();
  c.restore();
  c.save();
  c.fillStyle = '#0b1120';
  c.beginPath();
  c.arc(S.x, S.y, 6, 0, Math.PI * 2);
  c.fill();
  c.restore();

  // 라벨
  if (showEarLabel) drawTag(c, E.x + (ux >= 0 ? 26 : -26), E.y - 26, '귀', 26, '#ffffff', ux >= 0 ? 'left' : 'right');
  drawTag(c, S.x - 30, S.y + 46, '어깨', 26, '#bfe9ff', 'right');

  // 각도 알약 (귀 바깥쪽 · 머리와 겹치지 않게)
  const px = E.x + ux * 150;
  const py = E.y + uy * 150 - 6;
  drawPill(c, px, py, r.angleLabel, 42, col, 'rgba(8,12,20,0.88)', col);
}

function drawHintBanner(c, text) {
  c.save();
  c.font = '800 28px ' + FONT_STACK;
  const tw = c.measureText(text).width;
  const pw = tw + 56;
  const ph = 58;
  const bx = (CW - pw) / 2;
  const by = CH - 92;
  roundRectPath(c, bx, by, pw, ph, ph / 2);
  c.fillStyle = 'rgba(8,12,20,0.86)';
  c.fill();
  c.strokeStyle = 'rgba(200,255,61,0.7)';
  c.lineWidth = 3;
  c.stroke();
  c.fillStyle = '#c8ff3d';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, CW / 2, by + ph / 2 + 1);
  c.restore();
}

function drawWaiting(c, text) {
  drawPill(c, CW / 2, CH / 2, text, 30, '#e8edf7', 'rgba(8,12,20,0.86)', 'rgba(255,255,255,0.3)');
}

/* ---------- 샘플 옆모습 일러스트 ---------- */
function drawSampleScene(c, r, withOverlay) {
  const col = bandColor(r.band);

  const g = c.createLinearGradient(0, 0, 0, CH);
  g.addColorStop(0, '#121a2e');
  g.addColorStop(0.62, '#0b1120');
  g.addColorStop(1, '#06090f');
  c.fillStyle = g;
  c.fillRect(0, 0, CW, CH);

  // 밴드 글로우
  const rg = c.createRadialGradient(CW * 0.62, CH * 0.34, 10, CW * 0.62, CH * 0.34, CW * 0.74);
  rg.addColorStop(0, hexA(col, 0.24));
  rg.addColorStop(1, hexA(col, 0));
  c.fillStyle = rg;
  c.fillRect(0, 0, CW, CH);

  // 그리드
  c.save();
  c.strokeStyle = 'rgba(255,255,255,0.035)';
  c.lineWidth = 1;
  for (let x = 60; x < CW; x += 60) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, CH); c.stroke(); }
  for (let y = 60; y < CH; y += 60) { c.beginPath(); c.moveTo(0, y); c.lineTo(CW, y); c.stroke(); }
  c.restore();

  // 바닥
  c.save();
  c.fillStyle = 'rgba(0,0,0,0.4)';
  c.beginPath();
  c.ellipse(CW * 0.42, CH * 0.962, 220, 22, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(77,240,208,0.3)';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(40, CH * 0.965);
  c.lineTo(CW - 40, CH * 0.965);
  c.stroke();
  c.restore();

  // 기하: 어깨 S, 고개 각도 θ만큼 앞으로 기울어진 귀 E
  const S = { x: CW * 0.44, y: CH * 0.70 };
  const th = (r.angle * Math.PI) / 180;
  const dir = { x: Math.sin(th), y: -Math.cos(th) };
  const E = { x: S.x + dir.x * EAR_D, y: S.y + dir.y * EAR_D };
  const hc = { x: S.x + dir.x * (NECK_LEN + HEAD_R * 0.8), y: S.y + dir.y * (NECK_LEN + HEAD_R * 0.8) };

  // 상체 (어깨 → 엉덩이)
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(77,240,208,0.92)';
  c.shadowColor = 'rgba(77,240,208,0.7)';
  c.shadowBlur = 22;
  c.lineWidth = 54;
  c.beginPath();
  c.moveTo(S.x - 8, S.y + 14);
  c.lineTo(CW * 0.37, CH * 0.95);
  c.stroke();
  c.restore();
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = '#0d1726';
  c.lineWidth = 30;
  c.beginPath();
  c.moveTo(S.x - 8, S.y + 26);
  c.lineTo(CW * 0.37, CH * 0.93);
  c.stroke();
  c.restore();

  // 어깨 관절
  c.save();
  c.fillStyle = '#4df0d0';
  c.shadowColor = '#4df0d0';
  c.shadowBlur = 18;
  c.beginPath();
  c.arc(S.x, S.y, 26, 0, Math.PI * 2);
  c.fill();
  c.restore();
  c.save();
  c.fillStyle = '#0b1120';
  c.beginPath();
  c.arc(S.x, S.y, 10, 0, Math.PI * 2);
  c.fill();
  c.restore();

  // 목
  const neckEnd = { x: S.x + dir.x * (NECK_LEN + 10), y: S.y + dir.y * (NECK_LEN + 10) };
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = '#0b1120';
  c.lineWidth = 60;
  c.beginPath();
  c.moveTo(S.x, S.y);
  c.lineTo(neckEnd.x, neckEnd.y);
  c.stroke();
  c.strokeStyle = '#e8b48f';
  c.lineWidth = 46;
  c.beginPath();
  c.moveTo(S.x, S.y);
  c.lineTo(neckEnd.x, neckEnd.y);
  c.stroke();
  c.restore();

  // 머리 (θ만큼 회전)
  c.save();
  c.translate(hc.x, hc.y);
  c.rotate(th);
  c.fillStyle = '#f3cba8';
  c.strokeStyle = '#0b1120';
  c.lineWidth = 9;
  c.beginPath();
  c.arc(0, 0, HEAD_R, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  // 코
  c.fillStyle = '#f3cba8';
  c.beginPath();
  c.moveTo(HEAD_R * 0.84, -10);
  c.lineTo(HEAD_R * 1.08, 10);
  c.lineTo(HEAD_R * 0.82, 20);
  c.closePath();
  c.fill();
  // 머리카락
  c.fillStyle = '#232640';
  c.beginPath();
  c.arc(0, 0, HEAD_R, Math.PI * 0.92, Math.PI * 1.86);
  c.arc(0, 0, HEAD_R * 0.66, Math.PI * 1.86, Math.PI * 0.92, true);
  c.closePath();
  c.fill();
  // 눈
  c.fillStyle = '#181a2c';
  c.beginPath();
  c.arc(HEAD_R * 0.36, -HEAD_R * 0.10, 8, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(HEAD_R * 0.40, -HEAD_R * 0.14, 3, 0, Math.PI * 2);
  c.fill();
  // 눈썹
  c.strokeStyle = '#232640';
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(HEAD_R * 0.18, -HEAD_R * 0.34);
  c.lineTo(HEAD_R * 0.56, -HEAD_R * 0.30);
  c.stroke();
  // 입
  c.strokeStyle = '#8d4e57';
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(HEAD_R * 0.42, HEAD_R * 0.42);
  c.lineTo(HEAD_R * 0.72, HEAD_R * 0.40);
  c.stroke();
  c.restore();

  if (withOverlay !== false) drawOverlay(c, S, E, r, { labels: false });
}

/* ---------- 이미지 cover 그리기 + 좌표 매핑 ---------- */
function drawCover(c, src, sw, sh, mirror) {
  const scale = Math.max(CW / sw, CH / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const ox = (CW - dw) / 2;
  const oy = (CH - dh) / 2;
  c.save();
  if (mirror) {
    c.translate(CW, 0);
    c.scale(-1, 1);
  }
  c.drawImage(src, ox, oy, dw, dh);
  c.restore();
  return { ox, oy, dw, dh, mirror };
}

function mapPt(p, box) {
  let x = box.ox + p.x * box.dw;
  if (box.mirror) x = CW - x;
  const y = box.oy + p.y * box.dh;
  return { x, y };
}

/* ---------- 스테이지 그리기 ---------- */
function drawStage(r) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, CW, CH);

  if (state.source === 'camera' && el.camVideo.readyState >= 2 && el.camVideo.videoWidth) {
    const box = drawCover(ctx, el.camVideo, el.camVideo.videoWidth, el.camVideo.videoHeight, true);
    if (state.camPts) {
      const S = mapPt(state.camPts.shoulder, box);
      const E = mapPt(state.camPts.ear, box);
      drawOverlay(ctx, S, E, r);
    } else {
      drawWaiting(ctx, state.tracker ? '자세 인식 중…' : '카메라 준비 중…');
    }
    return;
  }

  if ((state.source === 'photo' || (state.source === 'pin' && state.photoImg)) && state.photoImg) {
    const img = state.photoImg;
    const box = drawCover(ctx, img, img.naturalWidth || img.width, img.naturalHeight || img.height, false);
    if (state.source === 'photo') {
      if (state.photoPts) {
        const S = mapPt(state.photoPts.shoulder, box);
        const E = mapPt(state.photoPts.ear, box);
        drawOverlay(ctx, S, E, r);
      } else {
        drawWaiting(ctx, state.photoAnalyzing ? '사진에서 귀·어깨 찾는 중…' : '귀·어깨를 찾지 못했어요 — 직접 찍기로 탭');
      }
    } else {
      drawPinLayer(r);
    }
    return;
  }

  if (state.source === 'pin') {
    // 사진이 없으면 샘플 그림(0° 기준) 위에 핀을 찍는다
    drawSampleScene(ctx, compute(0), false);
    drawPinLayer(r);
    return;
  }

  drawSampleScene(ctx, r);
}

function drawPinLayer(r) {
  const pins = state.pins;
  if (!pins || !pins.ear) {
    drawHintBanner(ctx, '귀를 먼저 탭하세요');
    return;
  }
  if (!pins.shoulder) {
    ctx.save();
    ctx.strokeStyle = '#c8ff3d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(pins.ear.x, pins.ear.y, 22 + Math.sin(performance.now() / 220) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    drawTag(ctx, pins.ear.x + 28, pins.ear.y - 22, '귀 ✓', 26, '#ffffff', 'left');
    drawHintBanner(ctx, '이제 어깨를 탭하세요');
    return;
  }
  drawOverlay(ctx, pins.shoulder, pins.ear, r);
}

/* ============================================================
 * 전체 렌더 (DOM + 캔버스)
 * ============================================================ */
function sourceBadgeText() {
  if (state.source === 'camera') return '📷 실시간 카메라';
  if (state.source === 'photo') return '🖼️ 옆모습 사진';
  if (state.source === 'pin') return '🎯 직접 찍기';
  return state.fromSlider ? '🎚️ 직접 조정' : '🐢 샘플 자세';
}

function presetStatusText() {
  if (state.source === 'camera') return '실시간 카메라';
  if (state.source === 'photo') return '사진 분석';
  if (state.source === 'pin') return '직접 찍기';
  if (state.fromSlider) return '직접 조정';
  if (state.presetIdx >= 0) return PRESETS[state.presetIdx].short;
  return '샘플 자세';
}

function render() {
  const r = compute(state.angle);
  state.lastResult = r;

  el.app.dataset.band = r.band;
  el.sourceBadge.textContent = sourceBadgeText();
  el.bandBadge.textContent = r.bandBadge;

  // 훅 헤드라인
  if (r.band === 'good') {
    el.hookAccent.textContent = '목이 ' + r.loadLabel + 'kg — 가벼워요';
  } else {
    el.hookAccent.textContent = '목이 ' + r.loadLabel + 'kg 아령';
  }

  // 스테이지
  el.stageLoad.textContent = r.loadLabel;
  el.neckMini.textContent = '목 나이 ' + r.neckAgeLabel + ' · ' + r.angleLabel;

  // 슬라이더
  el.angleBig.textContent = r.angleLabel;
  el.presetStatus.textContent = presetStatusText();
  if (Number(el.angleSlider.value) !== r.angle) el.angleSlider.value = String(r.angle);
  el.angleSlider.setAttribute('aria-valuetext', r.angle + '도');
  el.angleSlider.setAttribute('aria-label', '고개 각도 슬라이더 (' + r.angle + '도)');
  el.sliderLoad.textContent = '목 하중 ' + r.loadLabel + 'kg';
  el.sliderAge.textContent = '목 나이 ' + r.neckAgeLabel;

  const chips = el.presetChips.querySelectorAll('.preset-chip');
  Array.prototype.forEach.call(chips, (chip, i) => {
    const active = state.source === 'sample' && !state.fromSlider && i === state.presetIdx;
    chip.classList.toggle('active', active);
    chip.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  // 결과 카드
  el.condLoad.textContent = r.loadLabel;
  el.condTitle.textContent = r.bandTitle;
  el.bandBig.textContent = r.bandBadge;
  el.bandAge.textContent = '목 나이 ' + r.neckAgeLabel;
  el.metricAngle.textContent = r.angleLabel;
  el.metricLoad.textContent = r.loadText;
  el.metricAge.textContent = r.neckAgeLabel;
  el.meterMarker.style.left = (r.angle / ANGLE_MAX) * 100 + '%';
  el.verdictLine.textContent = r.verdict;
  el.compareLine.textContent = r.compareLine;

  el.btnSample.hidden = state.source === 'sample';
  el.btnPin.classList.toggle('active', state.source === 'pin');
  el.stage.classList.toggle('pin-mode', state.source === 'pin');

  drawStage(r);
}

/* ============================================================
 * 모드 전환
 * ============================================================ */
function stopCamera() {
  if (state.tracker) {
    try { state.tracker.destroy(); } catch (e) { /* noop */ }
    state.tracker = null;
  }
  if (state.stream) {
    try { state.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ }
    state.stream = null;
  }
  state.camPts = null;
  try {
    el.camVideo.pause();
    el.camVideo.srcObject = null;
  } catch (e) { /* noop */ }
}

function useSample(silent) {
  stopCamera();
  state.source = 'sample';
  state.fromSlider = false;
  state.photoImg = null;
  state.photoPts = null;
  state.photoAnalyzing = false;
  state.pins = null;
  if (state.presetIdx < 0) {
    state.presetIdx = 0;
    state.angle = PRESETS[0].angle;
  }
  el.sourceNote.textContent = DEFAULT_NOTE;
  el.btnPin.classList.remove('active');
  render();
  if (!silent) showToast('샘플 자세로 돌아왔어요');
}

function applyPreset(i) {
  const p = PRESETS[clamp(i, 0, PRESETS.length - 1)];
  if (!p) return;
  stopCamera();
  state.source = 'sample';
  state.fromSlider = false;
  state.presetIdx = i;
  state.angle = p.angle;
  state.photoImg = null;
  state.photoPts = null;
  state.photoAnalyzing = false;
  state.pins = null;
  el.sourceNote.textContent = DEFAULT_NOTE;
  el.btnPin.classList.remove('active');
  render();
}

function enterPinMode(auto) {
  stopCamera();
  state.source = 'pin';
  state.pins = null;
  state.presetIdx = -1;
  state.fromSlider = false;
  state.photoAnalyzing = false;
  el.sourceBadge.textContent = '🎯 직접 찍기';
  el.sourceNote.textContent = '사진(또는 샘플 그림) 위에 귀를 먼저, 어깨를 두 번째로 탭하세요. 두 점 사이 각도로 계산해요.';
  render();
  if (!auto) showToast('귀를 먼저, 어깨를 두 번째로 탭해 주세요');
}

/* ============================================================
 * 실시간 카메라 (MediaPipe Pose)
 * ============================================================ */
function onCamPose(res) {
  if (state.source !== 'camera') return;
  if (!res.hasPose) {
    if (state.camPts) {
      state.camPts = null;
      render();
    }
    return;
  }
  state.camPts = { ear: res.ear, shoulder: res.shoulder, usedEye: res.usedEye };
  state.angle = clamp(Math.round(res.angle), ANGLE_MIN, ANGLE_MAX);
  state.presetIdx = -1;
  render();
}

function onCamStatus(msg, kind) {
  if (state.source !== 'camera') return;
  if (kind === 'lost' || kind === 'loading') el.sourceNote.textContent = msg + ' · 영상은 기기 밖으로 나가지 않아요.';
  else el.sourceNote.textContent = CAMERA_NOTE;
}

function startCamera() {
  hideError();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showError('이 브라우저에서는 카메라를 열 수 없어요. "옆모습 사진"이나 샘플 자세를 이용해 주세요.');
    return;
  }
  stopCamera();
  el.camLoading.hidden = false;
  el.btnCamera.disabled = true;

  navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } },
  }).then((stream) => {
    state.stream = stream;
    el.camVideo.srcObject = stream;
    const p = el.camVideo.play();
    const ready = p && p.then ? p : Promise.resolve();
    return ready.then(() => {
      state.source = 'camera';
      state.fromSlider = false;
      state.presetIdx = -1;
      state.photoPts = null;
      state.pins = null;
      state.photoAnalyzing = false;
      el.camLoading.hidden = true;
      el.btnCamera.disabled = false;
      el.sourceNote.textContent = CAMERA_NOTE;
      render();

      const tracker = new PoseCameraTracker({ video: el.camVideo, onPose: onCamPose, onStatus: onCamStatus });
      state.tracker = tracker;
      return tracker.init().then(() => {
        if (state.tracker !== tracker) { tracker.destroy(); return; }
        tracker.start();
        showToast('실시간 카메라 ON · 얼굴과 어깨가 화면에 들어오게 해 주세요');
      });
    });
  }).catch((err) => {
    el.camLoading.hidden = true;
    el.btnCamera.disabled = false;
    const name = err && err.name ? err.name : '';
    const wasCamera = state.source === 'camera' || !!state.stream;
    stopCamera();
    let msg;
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
      msg = '카메라 권한이 거부됐어요. 브라우저 주소창의 카메라 권한을 허용하거나 "옆모습 사진"·샘플 자세를 이용해 주세요.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
      msg = '카메라를 찾지 못했어요. "옆모습 사진"이나 샘플 자세를 이용해 주세요.';
    } else if (name === 'NotReadableError' || name === 'TrackStartError') {
      msg = '카메라가 다른 앱에서 쓰이고 있어요. 그 앱을 닫고 다시 시도해 주세요.';
    } else if (wasCamera) {
      msg = 'AI 자세 모델을 불러오지 못했어요(네트워크 확인). "옆모습 사진"·"직접 찍기"·샘플 자세로 체험할 수 있어요.';
    } else {
      msg = '카메라를 열지 못했어요' + (name ? ' (' + name + ')' : '') + '. "옆모습 사진"이나 샘플 자세를 이용해 주세요.';
    }
    if (wasCamera) useSample(true);
    showError(msg);
  });
}

/* ============================================================
 * 옆모습 사진 업로드
 * ============================================================ */
function onFilePicked(e) {
  const file = e.target.files && e.target.files[0];
  el.fileGallery.value = '';
  if (!file) return;
  hideError();
  if (!/^image\//.test(file.type || '')) {
    showError('이미지 파일만 올릴 수 있어요 (JPG · PNG · HEIC 등).');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      stopCamera();
      state.source = 'photo';
      state.fromSlider = false;
      state.presetIdx = -1;
      state.photoImg = img;
      state.photoPts = null;
      state.pins = null;
      state.photoAnalyzing = true;
      el.sourceNote.textContent = '사진에서 귀·어깨를 찾는 중… 사진은 기기 밖으로 나가지 않아요.';
      render();
      showToast('사진 분석 중…');

      analyzePhoto(img).then((res) => {
        if (state.source !== 'photo' || state.photoImg !== img) return;
        state.photoAnalyzing = false;
        if (res && res.ok) {
          state.photoPts = { ear: res.ear, shoulder: res.shoulder, aspect: res.aspect, usedEye: res.usedEye };
          state.angle = clamp(Math.round(res.angle), ANGLE_MIN, ANGLE_MAX);
          el.sourceNote.textContent =
            '사진에서 ' + (res.usedEye ? '눈–어깨' : '귀–어깨') + '를 찾아 ' + state.angle + '°로 계산했어요 · 사진은 서버로 보내지 않았어요. ' +
            '결과가 이상하면 "🎯 귀·어깨 직접 찍기"로 보정하세요.';
          render();
          showToast('사진 분석 완료 · 고개 ' + state.angle + '°');
        } else {
          enterPinMode(true);
          el.sourceNote.textContent = '사진에서 귀·어깨를 자동으로 못 찾았어요 — 귀를 먼저, 어깨를 두 번째로 탭해 주세요.';
          showToast('자동 인식 실패 · 귀와 어깨를 직접 탭해 주세요');
        }
      });
    };
    img.onerror = () => showError('사진을 읽지 못했어요. 다른 사진으로 다시 시도해 주세요.');
    img.src = reader.result;
  };
  reader.onerror = () => showError('사진을 읽지 못했어요. 다시 시도해 주세요.');
  reader.readAsDataURL(file);
}

/* ---------- 직접 찍기(터치 핀) ---------- */
function onCanvasPointer(e) {
  if (state.source !== 'pin') return;
  const rect = el.neckCanvas.getBoundingClientRect();
  const x = clamp(((e.clientX - rect.left) / rect.width) * CW, 0, CW);
  const y = clamp(((e.clientY - rect.top) / rect.height) * CH, 0, CH);
  if (!state.pins || (state.pins.ear && state.pins.shoulder)) {
    state.pins = { ear: { x, y }, shoulder: null };
    showToast('귀를 찍었어요 · 이제 어깨를 탭하세요');
  } else if (state.pins.ear && !state.pins.shoulder) {
    state.pins.shoulder = { x, y };
    const ang = angleFromPoints(state.pins.ear, state.pins.shoulder, 1);
    if (ang != null) state.angle = clamp(Math.round(ang), ANGLE_MIN, ANGLE_MAX);
    showToast('각도 계산 완료 · 고개 ' + state.angle + '°');
  }
  render();
}

/* ============================================================
 * 오늘의 척추 청구서 (1080×1440 감열지)
 * ============================================================ */
function drawReceipt(r, now, checked) {
  const canvas = el.receiptCanvas;
  const c = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const ink = '#15171c';
  const sub = '#5b606c';
  const lineCol = '#9a9da6';
  const F_SANS = '"Pretendard Variable", Pretendard, "Noto Sans CJK KR", "Apple SD Gothic Neo", "NanumGothic", sans-serif';
  const F_MONO = '"SF Mono", ui-monospace, Menlo, Consolas, "Noto Sans Mono CJK KR", monospace';

  c.clearRect(0, 0, W, H);

  // 감열지 (위아래 톱니 절단면)
  const x0 = 50, x1 = W - 50, top = 46, bottom = H - 46, tooth = 18;
  const grad = c.createLinearGradient(0, top, 0, bottom);
  grad.addColorStop(0, '#fbfaf6');
  grad.addColorStop(0.5, '#f5f4ee');
  grad.addColorStop(1, '#efeee7');
  c.beginPath();
  c.moveTo(x0, top);
  for (let x = x0; x < x1; x += tooth * 2) {
    c.lineTo(x + tooth, top - 12);
    c.lineTo(Math.min(x + tooth * 2, x1), top);
  }
  c.lineTo(x1, bottom);
  for (let x2 = x1; x2 > x0; x2 -= tooth * 2) {
    c.lineTo(x2 - tooth, bottom + 12);
    c.lineTo(Math.max(x2 - tooth * 2, x0), bottom);
  }
  c.closePath();
  c.fillStyle = grad;
  c.fill();
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.45)';
  c.shadowBlur = 30;
  c.shadowOffsetY = 12;
  c.fillStyle = 'rgba(0,0,0,0.01)';
  c.fill();
  c.restore();

  const L = 112, R = W - 112;
  c.textBaseline = 'alphabetic';

  function centerText(text, y, font, fill, spacing) {
    c.font = font;
    c.fillStyle = fill;
    if (!spacing) {
      c.textAlign = 'center';
      c.fillText(text, W / 2, y);
      c.textAlign = 'left';
      return;
    }
    const widths = [];
    let total = 0;
    for (let i = 0; i < text.length; i++) {
      const w = c.measureText(text[i]).width;
      widths.push(w);
      total += w + (i < text.length - 1 ? spacing : 0);
    }
    let cx = (W - total) / 2;
    c.textAlign = 'left';
    for (let j = 0; j < text.length; j++) {
      c.fillText(text[j], cx, y);
      cx += widths[j] + spacing;
    }
  }

  function dashed(y) {
    c.save();
    c.strokeStyle = lineCol;
    c.lineWidth = 3;
    c.setLineDash([12, 9]);
    c.beginPath();
    c.moveTo(L, y);
    c.lineTo(R, y);
    c.stroke();
    c.restore();
  }

  function row(label, value, y, opts) {
    opts = opts || {};
    c.font = '700 ' + (opts.labelSize || 27) + 'px ' + F_SANS;
    c.fillStyle = sub;
    c.textAlign = 'left';
    c.fillText(label, L, y);
    c.font = (opts.bold ? '900 ' : '800 ') + (opts.size || 31) + 'px ' + F_SANS;
    c.fillStyle = ink;
    c.textAlign = 'right';
    c.fillText(value, R, y);
    c.textAlign = 'left';
  }

  // ---- 헤더 ----
  centerText('✦ TURTLECAM ✦', 102, '800 26px ' + F_MONO, sub, 2);
  centerText('오늘의 척추 청구서', 180, '900 76px ' + F_SANS, ink);
  centerText('잘 움직이기 · 고개 ' + r.angleLabel + ' · 목 하중 ' + r.loadLabel + 'kg', 222, '600 24px ' + F_SANS, sub);
  dashed(252);

  // ---- 오늘의 목 상태 ----
  centerText('— 오늘의 목 상태 —', 292, '700 21px ' + F_SANS, sub);
  let y = 342;
  const lh = 44;
  row('고개 각도', r.angleLabel, y, { size: 31 }); y += lh;
  row('목 하중', r.loadText, y, { size: 31 }); y += lh;
  row('목 나이', r.neckAgeLabel, y, { size: 31 }); y += lh;
  row('상태', r.bandLabel, y, { size: 31 }); y += lh;
  row('정상(10°) 대비', r.diffKgLabel, y, { bold: true, size: 33 });
  dashed(548);

  // ---- 오늘의 처방 ----
  centerText('— 오늘의 처방 —', 588, '700 21px ' + F_SANS, sub);

  // 체크박스 + 30초 턱 당기기
  const bx = L, by = 622, bs = 34;
  c.save();
  c.strokeStyle = checked ? ink : lineCol;
  c.lineWidth = 3.5;
  c.setLineDash(checked ? [] : [5, 4]);
  roundRectPath(c, bx, by, bs, bs, 7);
  c.stroke();
  if (checked) {
    c.setLineDash([]);
    c.strokeStyle = ink;
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(bx + 7, by + 18);
    c.lineTo(bx + 15, by + 26);
    c.lineTo(bx + 28, by + 9);
    c.stroke();
  }
  c.restore();
  c.font = '900 34px ' + F_SANS;
  c.fillStyle = checked ? ink : sub;
  c.textAlign = 'left';
  c.fillText(checked ? '오늘 30초 턱 당기기 완료' : '오늘 30초 턱 당기기 아직', bx + 50, by + 29);

  c.font = '700 26px ' + F_SANS;
  c.fillStyle = sub;
  c.fillText('턱을 뒤로 당겨 귀를 어깨 위에 올리기', L, 704);

  row('정상 자세(10°)', r.normalLoadLabel + 'kg · ' + r.normalAge + '세', 758, { size: 29, labelSize: 26 });
  row('지금 내 자세(' + r.angleLabel + ')', r.loadLabel + 'kg · ' + r.neckAgeLabel, 802, { bold: true, size: 31, labelSize: 26 });
  dashed(836);

  // ---- 비교 박스 ----
  c.save();
  roundRectPath(c, L, 856, R - L, 116, 16);
  c.fillStyle = 'rgba(0,0,0,0.035)';
  c.fill();
  c.strokeStyle = lineCol;
  c.lineWidth = 2.5;
  c.setLineDash([8, 7]);
  c.stroke();
  c.restore();
  centerText('고개 0° 5kg · 30° 18kg · 60° 27kg', 896, '700 24px ' + F_SANS, sub);
  centerText(r.receiptHeadline, 944, '900 44px ' + F_SANS, ink);
  dashed(992);

  // ---- 큰 문구 ----
  centerText('목 나이 ' + r.neckAgeLabel + ' · 목 하중 ' + r.loadLabel + 'kg', 1062, '900 58px ' + F_SANS, ink);
  centerText(r.bandBadge + ' · ' + r.bandTitle, 1118, '800 32px ' + F_SANS, ink);
  centerText('“폰 내릴 때마다 턱을 뒤로 당기기”', 1174, '700 28px ' + F_SANS, sub);
  dashed(1208);

  // ---- 날짜 / 바코드 ----
  const dateStr = now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate()) + ' ' +
    pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ' · NO.TC-' + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(r.angle);
  centerText(dateStr, 1236, '700 24px ' + F_MONO, sub);

  const bcY = 1252, bcH = 30, bcX0 = 300, bcX1 = W - 300;
  let bx2 = bcX0;
  let seed = (r.angle * 31 + r.loadKg * 97 + now.getDate() * 7 + 4321) % 2147483647;
  c.fillStyle = ink;
  function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  while (bx2 < bcX1) {
    const bw = 3 + Math.floor(rnd() * 5) * 2;
    if (bx2 + bw > bcX1) break;
    c.fillRect(bx2, bcY, bw, bcH);
    bx2 += bw + 3 + Math.floor(rnd() * 4) * 2;
  }
  centerText('TC-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(r.angle), bcY + bcH + 22, '700 19px ' + F_MONO, sub, 1);

  // ---- 워터마크 ----
  centerText('@l.siheon_ · 제일 쉬운 웰니스', bottom - 44, '900 28px ' + F_SANS, ink);
  centerText('100% 기기 안 계산 · 참고용 추정치(의료 진단 아님) · dailyapplab.github.io/turtlecam', bottom - 16, '600 18px ' + F_SANS, sub);

  return canvas;
}

function openReceipt() {
  const r = state.lastResult || compute(state.angle);
  drawReceipt(r, new Date(), state.checked);
  el.receiptModal.hidden = false;
  showToast('오늘의 척추 청구서가 찍혔어요 · 이미지로 저장해 보세요');
  try { el.btnDownload.focus(); } catch (e) { /* noop */ }
}

function closeReceipt() {
  el.receiptModal.hidden = true;
}

function downloadReceipt() {
  const canvas = el.receiptCanvas;
  const now = new Date();
  const name = 'turtlecam-receipt-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' +
    pad2(now.getHours()) + pad2(now.getMinutes()) + '.png';
  function trigger(url, revoke) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (revoke) setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  if (canvas.toBlob) {
    canvas.toBlob((blob) => {
      if (!blob) { trigger(canvas.toDataURL('image/png'), false); return; }
      trigger(URL.createObjectURL(blob), true);
    }, 'image/png');
  } else {
    trigger(canvas.toDataURL('image/png'), false);
  }
  showToast('오늘의 척추 청구서 PNG를 저장했어요');
}

/* ---------- 결과 복사 ---------- */
function copySummary() {
  const r = state.lastResult || compute(state.angle);
  const text = copyText(r, state.checked);
  const done = () => showToast('결과를 복사했어요 — 댓글에 붙여 넣어 보세요');
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) done();
      else showToast('복사가 막혔어요 — 길게 눌러 직접 복사해 주세요');
    } catch (e) {
      showToast('복사가 막혔어요 — 길게 눌러 직접 복사해 주세요');
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  } else {
    fallback();
  }
}

/* ============================================================
 * 이벤트
 * ============================================================ */
function buildPresetChips() {
  let html = '';
  PRESETS.forEach((p, i) => {
    const r = compute(p.angle);
    html += '<button type="button" class="preset-chip" data-preset="' + i + '" aria-pressed="false">' +
      '<b>' + p.emoji + ' ' + p.short + ' · ' + p.angle + '°</b>' +
      '<small>' + r.loadLabel + 'kg · ' + r.neckAgeLabel + '</small></button>';
  });
  el.presetChips.innerHTML = html;
  Array.prototype.forEach.call(el.presetChips.querySelectorAll('.preset-chip'), (btn) => {
    btn.addEventListener('click', () => applyPreset(Number(btn.dataset.preset)));
  });
}

el.angleSlider.addEventListener('input', () => {
  if (state.source !== 'sample' || state.photoImg) {
    stopCamera();
    state.source = 'sample';
    state.photoImg = null;
    state.photoPts = null;
    state.photoAnalyzing = false;
    state.pins = null;
    el.sourceNote.textContent = DEFAULT_NOTE;
    el.btnPin.classList.remove('active');
  }
  state.fromSlider = true;
  state.angle = clamp(Number(el.angleSlider.value) || 0, ANGLE_MIN, ANGLE_MAX);
  state.presetIdx = -1;
  render();
});

el.chkTucked.addEventListener('change', () => {
  state.checked = !!el.chkTucked.checked;
  if (!el.receiptModal.hidden) drawReceipt(state.lastResult || compute(state.angle), new Date(), state.checked);
  if (state.checked) showToast('오늘 30초 턱 당기기 완료! 청구서에 찍혀요');
});

el.btnCamera.addEventListener('click', startCamera);
el.btnPin.addEventListener('click', () => enterPinMode(false));
el.btnSample.addEventListener('click', () => useSample(false));
el.fileGallery.addEventListener('change', onFilePicked);
el.neckCanvas.addEventListener('pointerdown', onCanvasPointer);
el.btnReceipt.addEventListener('click', openReceipt);
el.btnDownload.addEventListener('click', downloadReceipt);
el.btnCopy.addEventListener('click', copySummary);
el.btnCopy2.addEventListener('click', copySummary);

Array.prototype.forEach.call(document.querySelectorAll('#receiptModal [data-close]'), (node) => {
  node.addEventListener('click', closeReceipt);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el.receiptModal.hidden) closeReceipt();
});

/* Pro 알림 모드 관심 표시 (결제 없음 · localStorage만) */
function loadProInterest() {
  let v = '';
  try { v = localStorage.getItem('turtlecam_pro_interest') || ''; } catch (e) { /* noop */ }
  if (v) {
    el.btnProInterest.textContent = '관심 표시 완료 ✓ (결제는 아직 준비 중)';
    el.btnProInterest.classList.add('done');
  }
}

el.btnProInterest.addEventListener('click', () => {
  try { localStorage.setItem('turtlecam_pro_interest', new Date().toISOString()); } catch (e) { /* noop */ }
  el.btnProInterest.textContent = '관심 표시 완료 ✓ (결제는 아직 준비 중)';
  el.btnProInterest.classList.add('done');
  showToast('관심 표시 완료 — 결제는 아직 열리지 않았어요. 출시되면 알려 드릴게요');
});

/* ============================================================
 * 시작
 * ============================================================ */
function initFromParams() {
  try {
    const p = new URLSearchParams(location.search);
    const pr = p.get('preset');
    if (pr != null && pr !== '') {
      if (/^\d+$/.test(pr)) {
        applyPreset(Number(pr));
      } else {
        const idx = PRESETS.findIndex((x) => x.id === pr);
        if (idx >= 0) applyPreset(idx);
      }
    }
    const a = p.get('angle');
    if (a != null && a !== '' && !isNaN(Number(a))) {
      state.source = 'sample';
      state.fromSlider = true;
      state.photoImg = null;
      state.presetIdx = -1;
      state.angle = clamp(Math.round(Number(a)), ANGLE_MIN, ANGLE_MAX);
    }
    if (p.get('tucked') === '1') {
      state.checked = true;
      el.chkTucked.checked = true;
    }
  } catch (e) { /* noop */ }
}

buildPresetChips();
loadProInterest();
initFromParams();
render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* noop */ });
  });
}

// 디버그용 (공개 정보만 · 개인정보 없음)
window.TurtleCamDebug = {
  getState: () => ({
    source: state.source,
    fromSlider: state.fromSlider,
    angle: state.angle,
    presetIdx: state.presetIdx,
    checked: state.checked,
    pins: state.pins,
    result: state.lastResult,
  }),
  setAngle: (deg) => {
    stopCamera();
    state.source = 'sample';
    state.fromSlider = true;
    state.photoImg = null;
    state.photoPts = null;
    state.pins = null;
    state.angle = clamp(Math.round(Number(deg) || 0), ANGLE_MIN, ANGLE_MAX);
    state.presetIdx = -1;
    render();
    return state.lastResult;
  },
  setPreset: (i) => {
    applyPreset(Number(i));
    return state.lastResult;
  },
  setChecked: (b) => {
    state.checked = !!b;
    el.chkTucked.checked = !!b;
    if (!el.receiptModal.hidden) drawReceipt(state.lastResult || compute(state.angle), new Date(), state.checked);
    render();
    return state.checked;
  },
  enterPinMode: () => enterPinMode(true),
  setPins: (ex, ey, sx, sy) => {
    if (state.source !== 'pin') enterPinMode(true);
    state.pins = {
      ear: { x: clamp(Number(ex), 0, CW), y: clamp(Number(ey), 0, CH) },
      shoulder: { x: clamp(Number(sx), 0, CW), y: clamp(Number(sy), 0, CH) },
    };
    const ang = angleFromPoints(state.pins.ear, state.pins.shoulder, 1);
    if (ang != null) state.angle = clamp(Math.round(ang), ANGLE_MIN, ANGLE_MAX);
    render();
    return state.lastResult;
  },
  openReceipt,
  closeReceipt,
  copySummary,
};
