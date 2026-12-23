// 내일 얼굴 계산기 (SleepFace) — 얼굴 캔버스 렌더링 + 수면 부족 오버레이
// 샘플 얼굴(카메라 없는 환경) · 전면 카메라 프레임 · 업로드 사진을 같은 캔버스에 그린다.
// 무거운 색조(누런기·칙칙함)는 캔버스 요소의 CSS filter로, 다크서클·부기·광채는 Canvas 2D 오버레이로 그린다.
(function (root) {
  'use strict';

  var W = 720, H = 900;

  // 샘플 얼굴의 눈 중심 (캔버스 좌표)
  var SAMPLE_EYES = [{ x: 282, y: 402 }, { x: 438, y: 402 }];
  // 카메라·사진 모드: 타원 가이드 안에 얼굴을 맞추면 이 위치에 다크서클이 찍힌다
  var GUIDE_EYES = [{ x: W * 0.375, y: H * 0.455 }, { x: W * 0.625, y: H * 0.455 }];

  var sampleCanvas = null;

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---------- 샘플 얼굴 (일러스트) ----------
  function paintSampleFace(ctx) {
    // 침실 밤 배경
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#28345A');
    bg.addColorStop(0.55, '#151E38');
    bg.addColorStop(1, '#0A0F1F');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 창문 + 달
    ctx.save();
    rr(ctx, W * 0.665, H * 0.065, W * 0.25, H * 0.19, 20);
    ctx.fillStyle = 'rgba(20, 30, 58, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 160, 210, 0.35)';
    ctx.lineWidth = 5;
    ctx.stroke();
    // 창틀 십자
    ctx.beginPath();
    ctx.moveTo(W * 0.79, H * 0.065); ctx.lineTo(W * 0.79, H * 0.255);
    ctx.moveTo(W * 0.665, H * 0.16); ctx.lineTo(W * 0.915, H * 0.16);
    ctx.strokeStyle = 'rgba(140, 160, 210, 0.28)';
    ctx.lineWidth = 4;
    ctx.stroke();
    // 초승달
    ctx.beginPath();
    ctx.arc(W * 0.845, H * 0.125, W * 0.042, 0, Math.PI * 2);
    ctx.fillStyle = '#FFE27A';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W * 0.862, H * 0.112, W * 0.038, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 30, 58, 1)';
    ctx.fill();
    // 별
    var stars = [[0.70, 0.10, 3], [0.74, 0.21, 2], [0.88, 0.22, 2.5], [0.68, 0.19, 2], [0.90, 0.09, 2.5]];
    ctx.fillStyle = 'rgba(255, 244, 200, 0.85)';
    stars.forEach(function (s) {
      ctx.beginPath();
      ctx.arc(W * s[0], H * s[1], s[2], 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    // 왼쪽 무드등 글로우
    var lamp = ctx.createRadialGradient(W * 0.08, H * 0.26, 6, W * 0.08, H * 0.26, W * 0.46);
    lamp.addColorStop(0, 'rgba(255, 190, 110, 0.42)');
    lamp.addColorStop(0.5, 'rgba(255, 170, 100, 0.14)');
    lamp.addColorStop(1, 'rgba(255, 170, 100, 0)');
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, W, H);

    // 보케
    var bokeh = [[0.14, 0.42, 46, 0.10], [0.06, 0.58, 30, 0.09], [0.92, 0.46, 38, 0.08], [0.86, 0.62, 24, 0.07]];
    bokeh.forEach(function (b) {
      ctx.beginPath();
      ctx.arc(W * b[0], H * b[1], b[2], 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 214, 150, ' + b[3] + ')';
      ctx.fill();
    });

    // 후드티 어깨
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 1.10, W * 0.66, H * 0.37, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#34476F';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 1.06, W * 0.56, H * 0.30, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#3D5280';
    ctx.fill();
    // 후드 끈
    ctx.strokeStyle = '#AFC3EA';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.42, H * 0.82); ctx.lineTo(W * 0.41, H * 0.96);
    ctx.moveTo(W * 0.58, H * 0.82); ctx.lineTo(W * 0.59, H * 0.96);
    ctx.stroke();

    // 목
    rr(ctx, W * 0.5 - 74, H * 0.60, 148, 250, 46);
    ctx.fillStyle = '#E2B48D';
    ctx.fill();
    // 목 그림자
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.665, 74, 30, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(150, 100, 70, 0.35)';
    ctx.fill();

    // 귀
    [-1, 1].forEach(function (s) {
      ctx.beginPath();
      ctx.ellipse(W * 0.5 + s * 196, H * 0.445, 30, 52, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#EEC29E';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(W * 0.5 + s * 200, H * 0.445, 14, 28, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(190, 130, 100, 0.4)';
      ctx.fill();
    });

    // 얼굴 (살구빛 피부)
    var skin = ctx.createLinearGradient(0, H * 0.16, 0, H * 0.68);
    skin.addColorStop(0, '#F8D6B6');
    skin.addColorStop(1, '#EEC29E');
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.42, 194, 232, 0, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();

    // 턱 밑 그림자
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.655, 130, 34, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(150, 100, 70, 0.16)';
    ctx.fill();

    // 머리카락
    ctx.beginPath();
    ctx.moveTo(158, 398);
    ctx.bezierCurveTo(126, 226, 228, 104, 360, 104);
    ctx.bezierCurveTo(492, 104, 594, 226, 562, 398);
    ctx.bezierCurveTo(548, 318, 502, 262, 430, 250);
    ctx.bezierCurveTo(394, 294, 326, 294, 290, 250);
    ctx.bezierCurveTo(218, 262, 172, 318, 158, 398);
    ctx.closePath();
    ctx.fillStyle = '#1B1C2D';
    ctx.fill();
    // 머리카락 하이라이트
    ctx.beginPath();
    ctx.moveTo(250, 196);
    ctx.bezierCurveTo(300, 140, 420, 140, 470, 196);
    ctx.strokeStyle = 'rgba(90, 96, 140, 0.55)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 눈썹
    ctx.strokeStyle = '#2A2438';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(238, 340); ctx.quadraticCurveTo(284, 324, 330, 336);
    ctx.moveTo(390, 336); ctx.quadraticCurveTo(436, 324, 482, 340);
    ctx.stroke();

    // 눈 (흰자 + 홍채 + 하이라이트)
    [282, 438].forEach(function (cx) {
      ctx.beginPath();
      ctx.ellipse(cx, 402, 42, 24, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 1, 402, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#3E3028';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 1, 402, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#111111';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - 6, 394, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      // 윗눈꺼풀
      ctx.beginPath();
      ctx.ellipse(cx, 402, 42, 24, 0, Math.PI * 1.04, Math.PI * 1.96);
      ctx.strokeStyle = '#2A2438';
      ctx.lineWidth = 6;
      ctx.stroke();
    });

    // 코
    ctx.strokeStyle = '#C08C6B';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(362, 420);
    ctx.bezierCurveTo(356, 448, 348, 470, 352, 482);
    ctx.bezierCurveTo(356, 492, 370, 492, 376, 484);
    ctx.stroke();

    // 입 (옅은 미소)
    ctx.beginPath();
    ctx.moveTo(312, 546);
    ctx.quadraticCurveTo(360, 528, 408, 546);
    ctx.quadraticCurveTo(360, 592, 312, 546);
    ctx.closePath();
    ctx.fillStyle = '#C4706B';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(318, 548);
    ctx.quadraticCurveTo(360, 560, 402, 548);
    ctx.strokeStyle = 'rgba(120, 50, 50, 0.55)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // 볼터치
    [[216, 492], [504, 492]].forEach(function (p) {
      ctx.beginPath();
      ctx.ellipse(p[0], p[1], 42, 22, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 128, 118, 0.26)';
      ctx.fill();
    });
  }

  function getSample() {
    if (sampleCanvas) return sampleCanvas;
    sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = W;
    sampleCanvas.height = H;
    paintSampleFace(sampleCanvas.getContext('2d'));
    return sampleCanvas;
  }

  // ---------- 배경 소스 그리기 (cover) ----------
  function drawCover(ctx, src, sw, sh, mirror) {
    if (!sw || !sh) return;
    var scale = Math.max(W / sw, H / sh);
    var dw = sw * scale, dh = sh * scale;
    var dx = (W - dw) / 2, dy = (H - dh) / 2;
    ctx.save();
    if (mirror) {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src, dx, dy, dw, dh);
    ctx.restore();
  }

  // ---------- 수면 부족 오버레이 ----------
  function drawOverlay(ctx, r, eyes) {
    var bag = r.bag, sallow = r.sallow, puff = r.puff, glow = r.glow;
    var rx = W * 0.086;          // 다크서클 가로 반지름
    var anc = eyes || SAMPLE_EYES;

    // 1) 누런기·칙칙함 베일 (Canvas 쪽은 약하게, 나머지는 CSS filter)
    if (sallow > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgba(232, 208, 118, ' + (0.42 * sallow).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      var vg = ctx.createRadialGradient(W * 0.5, H * 0.42, W * 0.16, W * 0.5, H * 0.5, W * 0.8);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(46, 32, 12, ' + (0.55 * sallow).toFixed(3) + ')');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 2) 다크서클
    if (bag > 0.02) {
      anc.forEach(function (e) {
        // 눈두덩 전체가 꺼져 보이는 소켓 그림자
        ctx.save();
        ctx.translate(e.x, e.y + H * 0.012);
        ctx.scale(1, 0.62);
        var R = rx * 2.05;
        var rg = ctx.createRadialGradient(0, 0, rx * 0.25, 0, 0, R);
        rg.addColorStop(0, 'rgba(48, 28, 58, ' + (0.72 * bag).toFixed(3) + ')');
        rg.addColorStop(0.55, 'rgba(74, 46, 82, ' + (0.42 * bag).toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(74, 46, 82, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 눈 밑 짙은 다크서클 (초승달 모양)
        ctx.save();
        ctx.translate(e.x, e.y + H * 0.030);
        ctx.scale(1, 0.44);
        var rg2 = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx * 1.2);
        rg2.addColorStop(0, 'rgba(52, 28, 62, ' + (0.9 * bag).toFixed(3) + ')');
        rg2.addColorStop(0.55, 'rgba(88, 50, 84, ' + (0.55 * bag).toFixed(3) + ')');
        rg2.addColorStop(1, 'rgba(88, 50, 84, 0)');
        ctx.fillStyle = rg2;
        ctx.beginPath();
        ctx.arc(0, 0, rx * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 검붉은 핏줄 느낌의 얇은 선
        if (bag > 0.7) {
          ctx.save();
          ctx.strokeStyle = 'rgba(92, 36, 56, ' + (0.45 * bag).toFixed(3) + ')';
          ctx.lineWidth = W * 0.006;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(e.x - rx * 0.55, e.y + H * 0.036);
          ctx.quadraticCurveTo(e.x, e.y + H * 0.052, e.x + rx * 0.55, e.y + H * 0.036);
          ctx.stroke();
          ctx.restore();
        }

        // 부기: 붓고 처진 눈두덩 라인
        if (puff > 0.02) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 234, 216, ' + (0.30 * puff).toFixed(3) + ')';
          ctx.lineWidth = W * 0.013;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.ellipse(e.x, e.y + H * 0.020, rx * 0.86, H * 0.048, 0, Math.PI * 0.10, Math.PI * 0.90);
          ctx.stroke();
          ctx.restore();
        }
      });

      // 얼굴 전체 처진 기운 (눈 아래·볼 쪽 그늘)
      if (puff > 0.3) {
        ctx.save();
        ctx.fillStyle = 'rgba(14, 10, 26, ' + (0.15 * puff).toFixed(3) + ')';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    // 3) 맑은 날의 생기 광채
    if (glow > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      [[-1, 0.20], [1, 0.20]].forEach(function (s) {
        var cx = W * 0.5 + s[0] * W * s[1];
        var cy = H * 0.56;
        var g = ctx.createRadialGradient(cx, cy, 2, cx, cy, W * 0.16);
        g.addColorStop(0, 'rgba(255, 148, 128, ' + (0.5 * glow).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255, 148, 128, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, W * 0.16, 0, Math.PI * 2);
        ctx.fill();
      });
      var fh = ctx.createRadialGradient(W * 0.46, H * 0.215, 2, W * 0.46, H * 0.215, W * 0.19);
      fh.addColorStop(0, 'rgba(255, 241, 212, ' + (0.34 * glow).toFixed(3) + ')');
      fh.addColorStop(1, 'rgba(255, 241, 212, 0)');
      ctx.fillStyle = fh;
      ctx.beginPath();
      ctx.arc(W * 0.46, H * 0.215, W * 0.19, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  root.SleepFaceFilter = {
    W: W,
    H: H,
    SAMPLE_EYES: SAMPLE_EYES,
    GUIDE_EYES: GUIDE_EYES,
    getSample: getSample,
    drawCover: drawCover,
    drawOverlay: drawOverlay
  };
})(window);
