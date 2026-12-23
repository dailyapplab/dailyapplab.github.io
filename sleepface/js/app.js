// 내일 얼굴 계산기 (SleepFace) — 앱 컨트롤러
// 카메라·사진·샘플 얼굴 + 취침 시각 슬라이더 → 실시간 Canvas 필터 + 수면 빚 영수증
(function () {
  'use strict';

  var C = window.SleepFaceCalc;
  var F = window.SleepFaceFilter;

  function $(id) { return document.getElementById(id); }

  var DEFAULT_NOTE = '카메라가 없어도 괜찮아요 — 샘플 얼굴로 바로 체험할 수 있어요. 사진·영상은 어디에도 업로드되지 않고 브라우저 안에서만 처리돼요.';
  var CAMERA_NOTE = '얼굴을 타원 가이드 안에 맞춰 주세요 — 슬라이더를 움직이면 실시간으로 변해요. 영상은 기기 밖으로 나가지 않아요.';
  var PHOTO_NOTE = '사진은 서버로 올라가지 않고 브라우저 안에서만 그려요. 얼굴이 가운데에 오도록 찍은 셀카가 제일 잘 어울려요.';

  var state = {
    step: 0,
    wakeMin: C.WAKE_DEFAULT,
    source: 'sample',   // sample | camera | photo
    photoImg: null,
    stream: null,
    rafId: 0,
    lastTs: 0,
    lastResult: null
  };

  var el = {
    app: $('app'),
    faceCanvas: $('faceCanvas'),
    camVideo: $('camVideo'),
    camLoading: $('camLoading'),
    guideOval: $('guideOval'),
    sourceBadge: $('sourceBadge'),
    bandBadge: $('bandBadge'),
    sourceNote: $('sourceNote'),
    camError: $('camError'),
    faceScore: $('faceScore'),
    sleepMini: $('sleepMini'),
    btnCamera: $('btnCamera'),
    btnSample: $('btnSample'),
    fileGallery: $('fileGallery'),
    bedSlider: $('bedSlider'),
    bedTime: $('bedTime'),
    wakeSelect: $('wakeSelect'),
    sleepTotal: $('sleepTotal'),
    debtMini: $('debtMini'),
    quickChips: document.querySelectorAll('.time-chip'),
    condScore: $('condScore'),
    condTitle: $('condTitle'),
    gaugeFg: $('gaugeFg'),
    gaugeEmoji: $('gaugeEmoji'),
    metricCoffee: $('metricCoffee'),
    metricCoffeeSub: $('metricCoffeeSub'),
    metricCraving: $('metricCraving'),
    metricCravingSub: $('metricCravingSub'),
    metricDebt: $('metricDebt'),
    metricDark: $('metricDark'),
    metricDarkSub: $('metricDarkSub'),
    verdictLine: $('verdictLine'),
    compareLine: $('compareLine'),
    btnReceipt: $('btnReceipt'),
    receiptModal: $('receiptModal'),
    receiptCanvas: $('receiptCanvas'),
    btnDownload: $('btnDownload'),
    toast: $('toast')
  };

  var ctx = el.faceCanvas.getContext('2d');
  var GAUGE_C = 2 * Math.PI * 50;
  var toastTimer = 0;

  /* ---------------- 유틸 ---------------- */
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2400);
  }

  function showError(msg) {
    el.camError.textContent = msg;
    el.camError.hidden = false;
  }

  function hideError() {
    el.camError.hidden = true;
    el.camError.textContent = '';
  }

  /* ---------------- 초기 상태 (URL 파라미터) ---------------- */
  function initFromParams() {
    try {
      var p = new URLSearchParams(location.search);
      var b = p.get('bed');
      if (b) {
        if (/^\d+$/.test(b)) {
          state.step = C.clamp(Number(b), 0, C.STEPS - 1);
        } else {
          var m = C.parseHM(b);
          if (m !== null) {
            var rel = ((m - C.BED_START) % 1440 + 1440) % 1440;
            if (rel <= (C.STEPS - 1) * 30 && rel % 30 === 0) state.step = rel / 30;
          }
        }
      }
      var w = p.get('wake');
      if (w) {
        var wm = C.parseHM(w);
        if (wm !== null) {
          state.wakeMin = wm;
          var has = Array.prototype.some.call(el.wakeSelect.options, function (o) { return Number(o.value) === wm; });
          if (!has) {
            var opt = document.createElement('option');
            opt.value = String(wm);
            opt.textContent = C.fmtHM(wm);
            el.wakeSelect.appendChild(opt);
          }
          el.wakeSelect.value = String(wm);
        }
      }
    } catch (e) { /* noop */ }
  }

  /* ---------------- 얼굴 렌더 ---------------- */
  function renderFace(r) {
    var W = F.W, H = F.H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);

    var eyes = F.SAMPLE_EYES;

    if (state.source === 'camera' && el.camVideo.readyState >= 2 && el.camVideo.videoWidth) {
      F.drawCover(ctx, el.camVideo, el.camVideo.videoWidth, el.camVideo.videoHeight, true);
      eyes = F.GUIDE_EYES;
    } else if (state.source === 'photo' && state.photoImg && state.photoImg.naturalWidth) {
      F.drawCover(ctx, state.photoImg, state.photoImg.naturalWidth, state.photoImg.naturalHeight, false);
      eyes = F.GUIDE_EYES;
    } else {
      ctx.drawImage(F.getSample(), 0, 0);
      eyes = F.SAMPLE_EYES;
    }

    F.drawOverlay(ctx, r, eyes);
    el.faceCanvas.style.filter = C.cssFilter(r);
  }

  /* ---------------- 전체 갱신 ---------------- */
  function renderAll() {
    var r = C.compute(state.step, state.wakeMin);
    state.lastResult = r;

    el.app.dataset.band = r.band;
    el.bedSlider.value = String(state.step);
    el.bedSlider.setAttribute('aria-valuetext', r.bedLabel.replace(':', '시 ') + '분 취침');
    el.bedTime.textContent = r.bedLabel;
    el.wakeSelect.value = String(state.wakeMin);

    Array.prototype.forEach.call(el.quickChips, function (c) {
      c.classList.toggle('active', Number(c.dataset.step) === state.step);
    });

    el.faceScore.textContent = String(r.score);
    el.sleepMini.textContent = '수면 ' + r.sleepLabel;
    el.sleepTotal.textContent = '총 수면 ' + r.sleepLabel;
    el.debtMini.textContent = r.debtMin > 0 ? '수면 빚 ' + r.debtLabel : '수면 빚 없음';

    el.bandBadge.textContent = r.bandEmoji + ' ' + r.bandLabel;
    el.condScore.textContent = String(r.score);
    el.condTitle.textContent = r.bandTitle;
    el.gaugeEmoji.textContent = r.bandEmoji;
    el.gaugeFg.style.strokeDashoffset = (GAUGE_C * (1 - r.score / 100)).toFixed(2);

    el.metricCoffee.textContent = r.coffeeLabel;
    el.metricCoffeeSub.textContent = r.coffeeSub;
    el.metricCraving.textContent = r.cravingLabel;
    el.metricCravingSub.textContent = r.cravingSub;
    el.metricDebt.textContent = r.debtLabel;
    el.metricDark.textContent = r.darkLabel;
    el.metricDarkSub.textContent = r.darkSub;

    el.verdictLine.textContent = r.verdict;
    if (r.diff > 0) {
      el.compareLine.hidden = false;
      el.compareLine.textContent = '같은 날 22:30에 잤다면 ' + r.base22 + '점 → 지금 ' + r.score + '점 (' + r.diff + '점 손해)';
    } else {
      el.compareLine.hidden = false;
      el.compareLine.textContent = '오늘은 가장 좋은 취침 시각이에요 · 22:30 취침과 같은 점수예요';
    }

    renderFace(r);
  }

  /* ---------------- 카메라 ---------------- */
  function stopCamera() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    if (state.stream) {
      try { state.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* noop */ }
      state.stream = null;
    }
    try {
      el.camVideo.pause();
      el.camVideo.srcObject = null;
    } catch (e) { /* noop */ }
    el.guideOval.hidden = true;
  }

  function camLoop(ts) {
    if (state.source !== 'camera') return;
    if (!state.lastTs || ts - state.lastTs > 40) {
      state.lastTs = ts;
      if (state.lastResult && el.camVideo.readyState >= 2) renderFace(state.lastResult);
    }
    state.rafId = requestAnimationFrame(camLoop);
  }

  function startCamera() {
    hideError();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('이 브라우저에서는 카메라를 열 수 없어요. "사진 올리기"나 샘플 얼굴을 이용해 주세요.');
      return;
    }
    stopCamera();
    el.camLoading.hidden = false;
    el.btnCamera.disabled = true;

    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'user' }, width: { ideal: 720 }, height: { ideal: 960 } }
    }).then(function (stream) {
      state.stream = stream;
      el.camVideo.srcObject = stream;
      var p = el.camVideo.play();
      var ready = p && p.then ? p : Promise.resolve();
      return ready.then(function () {
        state.source = 'camera';
        state.photoImg = null;
        el.camLoading.hidden = true;
        el.btnCamera.disabled = false;
        el.btnSample.hidden = false;
        el.guideOval.hidden = false;
        el.sourceBadge.textContent = '📷 전면 카메라';
        el.sourceNote.textContent = CAMERA_NOTE;
        state.lastTs = 0;
        state.rafId = requestAnimationFrame(camLoop);
        renderAll();
        showToast('전면 카메라 ON · 얼굴을 가이드 안에 맞춰 주세요');
      });
    }).catch(function (err) {
      el.camLoading.hidden = true;
      el.btnCamera.disabled = false;
      stopCamera();
      var name = err && err.name ? err.name : '';
      var msg;
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        msg = '카메라 권한이 거부됐어요. 브라우저 주소창의 카메라 권한을 허용하거나 "사진 올리기"·샘플 얼굴을 이용해 주세요.';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
        msg = '카메라를 찾지 못했어요. "사진 올리기"나 샘플 얼굴을 이용해 주세요.';
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        msg = '카메라가 다른 앱에서 쓰이고 있어요. 그 앱을 닫고 다시 시도해 주세요.';
      } else {
        msg = '카메라를 열지 못했어요' + (name ? ' (' + name + ')' : '') + '. "사진 올리기"나 샘플 얼굴을 이용해 주세요.';
      }
      showError(msg);
      if (state.source === 'camera') useSample(true);
    });
  }

  function useSample(silent) {
    stopCamera();
    state.source = 'sample';
    state.photoImg = null;
    el.btnSample.hidden = true;
    el.sourceBadge.textContent = '🙂 샘플 얼굴';
    el.sourceNote.textContent = DEFAULT_NOTE;
    renderAll();
    if (!silent) showToast('샘플 얼굴로 돌아왔어요');
  }

  function onFilePicked(e) {
    var file = e.target.files && e.target.files[0];
    el.fileGallery.value = '';
    if (!file) return;
    hideError();
    if (!/^image\//.test(file.type || '')) {
      showError('이미지 파일만 올릴 수 있어요 (JPG · PNG · HEIC 등).');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        stopCamera();
        state.source = 'photo';
        state.photoImg = img;
        el.btnSample.hidden = false;
        el.sourceBadge.textContent = '🖼️ 내 사진';
        el.sourceNote.textContent = PHOTO_NOTE;
        renderAll();
        showToast('사진을 불러왔어요 · 슬라이더를 밀어 보세요');
      };
      img.onerror = function () {
        showError('사진을 읽지 못했어요. 다른 사진으로 다시 시도해 주세요.');
      };
      img.src = reader.result;
    };
    reader.onerror = function () {
      showError('사진을 읽지 못했어요. 다시 시도해 주세요.');
    };
    reader.readAsDataURL(file);
  }

  /* ---------------- 수면 빚 영수증 (1080×1440 감열지) ---------------- */
  function roundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawReceipt(r, now) {
    var canvas = el.receiptCanvas;
    var c = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var ink = '#15171c';
    var sub = '#5b606c';
    var lineCol = '#9a9da6';
    var F_SANS = '"Pretendard Variable", Pretendard, "Noto Sans CJK KR", "Apple SD Gothic Neo", "NanumGothic", sans-serif';
    var F_MONO = '"SF Mono", ui-monospace, Menlo, Consolas, "Noto Sans Mono CJK KR", monospace';

    c.clearRect(0, 0, W, H);

    // 감열지 (위아래 톱니 절단면)
    var x0 = 50, x1 = W - 50, top = 46, bottom = H - 46, tooth = 18;
    var grad = c.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, '#fbfaf6');
    grad.addColorStop(0.5, '#f5f4ee');
    grad.addColorStop(1, '#efeee7');
    c.beginPath();
    c.moveTo(x0, top);
    for (var x = x0; x < x1; x += tooth * 2) {
      c.lineTo(x + tooth, top - 12);
      c.lineTo(Math.min(x + tooth * 2, x1), top);
    }
    c.lineTo(x1, bottom);
    for (var x2 = x1; x2 > x0; x2 -= tooth * 2) {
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

    var L = 112, R = W - 112;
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
      var widths = [], total = 0;
      for (var i = 0; i < text.length; i++) {
        var w = c.measureText(text[i]).width;
        widths.push(w);
        total += w + (i < text.length - 1 ? spacing : 0);
      }
      var cx = (W - total) / 2;
      c.textAlign = 'left';
      for (var j = 0; j < text.length; j++) {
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
    centerText('✦ SLEEPFACE ✦', 102, '800 26px ' + F_MONO, sub, 2);
    centerText('수면 빚 영수증', 180, '900 76px ' + F_SANS, ink);
    centerText('잘 자기 · ' + r.bedLabel + ' 취침 → ' + r.wakeLabel + ' 기상', 222, '600 24px ' + F_SANS, sub);
    dashed(252);

    // ---- 오늘 밤 수면 ----
    centerText('— 오늘 밤 수면 —', 292, '700 21px ' + F_SANS, sub);
    var y = 342;
    var lh = 44;
    row('취침 시각', r.bedLabel, y, { size: 31 }); y += lh;
    row('기상 시각', r.wakeLabel, y, { size: 31 }); y += lh;
    row('총 수면', r.sleepLabel, y, { size: 31 }); y += lh;
    row('권장 수면', '7시간 30분', y, { size: 28, labelSize: 25 }); y += lh;
    row('수면 빚', r.debtLabel, y, { bold: true, size: 36 }); // 342 + 4*44 = 518
    dashed(548);

    // ---- 내일 아침 예상 ----
    centerText('— 내일 아침 예상 —', 588, '700 21px ' + F_SANS, sub);
    y = 640;
    row('내일 컨디션', r.score + ' / 100', y, { bold: true, size: 38 }); y += 46;
    row('아메리카노', r.coffeeLabel, y, { size: 32 }); y += 46;
    row('야식 땡김', r.cravingLabel, y, { size: 32 }); y += 46;
    row('다크서클', r.darkLabel, y, { size: 32 }); // 640+3*46 = 778
    dashed(810);

    // ---- 22:30 비교 박스 ----
    c.save();
    roundRectPath(c, L, 832, R - L, 112, 16);
    c.fillStyle = 'rgba(0,0,0,0.035)';
    c.fill();
    c.strokeStyle = lineCol;
    c.lineWidth = 2.5;
    c.setLineDash([8, 7]);
    c.stroke();
    c.restore();
    centerText('22:30에 잤다면 ' + r.base22 + '점', 880, '700 27px ' + F_SANS, sub);
    centerText(r.diff > 0 ? r.score + '점 · ' + r.diff + '점 손해' : '수면 빚 없음 · 최고 컨디션', 928, '900 44px ' + F_SANS, ink);
    dashed(970);

    // ---- 큰 문구 ----
    centerText('내일 아침 컨디션 ' + r.score + '점', 1036, '900 58px ' + F_SANS, ink);
    centerText(r.bandEmoji + ' ' + r.bandTitle, 1094, '800 33px ' + F_SANS, ink);
    centerText('“오늘 밤 한 시간이 내일 얼굴 한 시간”', 1152, '700 28px ' + F_SANS, sub);
    dashed(1188);

    // ---- 날짜 / 바코드 ----
    var dateStr = now.getFullYear() + '.' + C.pad2(now.getMonth() + 1) + '.' + C.pad2(now.getDate()) + ' ' +
      C.pad2(now.getHours()) + ':' + C.pad2(now.getMinutes()) + ' · NO.SF-' + C.pad2(now.getMonth() + 1) + C.pad2(now.getDate()) + '-' + r.bedLabel.replace(':', '');
    centerText(dateStr, 1228, '700 24px ' + F_MONO, sub);

    var bcY = 1246, bcH = 34, bcX = 300;
    var seed = (r.score * 31 + r.step * 97 + now.getDate() * 7 + 4321) % 2147483647;
    c.fillStyle = ink;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    while (bcX < W - 300) {
      var bw = 3 + Math.floor(rnd() * 5) * 2;
      if (bcX + bw > W - 300) break;
      c.fillRect(bcX, bcY, bw, bcH);
      bcX += bw + 3 + Math.floor(rnd() * 4) * 2;
    }
    centerText('SF-' + now.getFullYear() + C.pad2(now.getMonth() + 1) + C.pad2(now.getDate()) + '-' + r.bedLabel.replace(':', ''), bcY + bcH + 26, '700 20px ' + F_MONO, sub, 1);

    // ---- 워터마크 ----
    centerText('@l.siheon_ · 제일 쉬운 웰니스', bottom - 52, '900 28px ' + F_SANS, ink);
    centerText('100% 기기 안 계산 · 참고용 추정치 · dailyapplab.github.io/sleepface', bottom - 22, '600 18px ' + F_SANS, sub);

    return canvas;
  }

  function openReceipt() {
    var r = state.lastResult || C.compute(state.step, state.wakeMin);
    drawReceipt(r, new Date());
    el.receiptModal.hidden = false;
    showToast('수면 빚 영수증이 찍혔어요 · 이미지로 저장해 보세요');
    try { el.btnDownload.focus(); } catch (e) { /* noop */ }
  }

  function closeReceipt() {
    el.receiptModal.hidden = true;
  }

  function downloadReceipt() {
    var canvas = el.receiptCanvas;
    var now = new Date();
    var name = 'sleepface-receipt-' + now.getFullYear() + C.pad2(now.getMonth() + 1) + C.pad2(now.getDate()) + '-' +
      C.pad2(now.getHours()) + C.pad2(now.getMinutes()) + '.png';
    function trigger(url, revoke) {
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (revoke) setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) { trigger(canvas.toDataURL('image/png'), false); return; }
        trigger(URL.createObjectURL(blob), true);
      }, 'image/png');
    } else {
      trigger(canvas.toDataURL('image/png'), false);
    }
    showToast('수면 빚 영수증 PNG를 저장했어요');
  }

  /* ---------------- 이벤트 ---------------- */
  el.bedSlider.addEventListener('input', function () {
    state.step = C.clamp(Number(el.bedSlider.value) || 0, 0, C.STEPS - 1);
    renderAll();
  });

  el.wakeSelect.addEventListener('change', function () {
    state.wakeMin = Number(el.wakeSelect.value) || C.WAKE_DEFAULT;
    renderAll();
  });

  Array.prototype.forEach.call(el.quickChips, function (chip) {
    chip.addEventListener('click', function () {
      state.step = C.clamp(Number(chip.dataset.step) || 0, 0, C.STEPS - 1);
      renderAll();
    });
  });

  el.btnCamera.addEventListener('click', startCamera);
  el.btnSample.addEventListener('click', function () { useSample(false); });
  el.fileGallery.addEventListener('change', onFilePicked);
  el.btnReceipt.addEventListener('click', openReceipt);
  el.btnDownload.addEventListener('click', downloadReceipt);

  Array.prototype.forEach.call(document.querySelectorAll('#receiptModal [data-close]'), function (node) {
    node.addEventListener('click', closeReceipt);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !el.receiptModal.hidden) closeReceipt();
  });

  /* ---------------- 시작 ---------------- */
  initFromParams();
  renderAll();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* noop */ });
    });
  }

  // 디버그용 (공개 정보만 · 개인정보 없음)
  window.SleepFaceDebug = {
    getState: function () { return { step: state.step, wakeMin: state.wakeMin, source: state.source, result: state.lastResult }; },
    setBedStep: function (s) { state.step = C.clamp(Number(s) || 0, 0, C.STEPS - 1); renderAll(); },
    openReceipt: openReceipt
  };
})();
