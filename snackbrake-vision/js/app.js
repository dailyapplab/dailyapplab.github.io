/* 야식 브레이크 비전 (SnackBrake Vision) — 앱 UI · 사진 압축 · 비전 AI 판정 · 영수증 */
(function () {
  'use strict';

  var C = window.SnackBrakeCalc;
  var $ = function (id) { return document.getElementById(id); };

  var LS = {
    settings: 'snackbrakeVision.settings.v1',
    record: 'snackbrakeVision.record.v1',
    sound: 'snackbrakeVision.sound.v1',
    device: 'snackbrakeVision.device.v1'
  };

  var API_DEFAULT = 'https://www.activezero.co.kr';
  var MAX_SIDE = 1024;
  var JPEG_QUALITY = 0.82;

  var state = {
    settings: Object.assign({}, C.DEFAULTS),
    record: { totalKcal: 0, totalRunMin: 0, wins: 0, today: '', todayWins: 0, eatenCount: 0, eatenKcal: 0 },
    soundOn: false,
    deviceId: '',
    apiBase: API_DEFAULT,
    dailyLimit: 10,
    remaining: null,
    selectedDataUrl: '',
    selectedMeta: '',
    analyzing: false,
    analysis: null,
    mult: 1,
    kcalOverride: null,
    lastResult: null,
    audioCtx: null,
    resetArmed: false
  };

  var params = (function () {
    var out = {};
    var q = window.location.search.replace(/^\?/, '').split('&');
    for (var i = 0; i < q.length; i++) {
      if (!q[i]) continue;
      var kv = q[i].split('=');
      out[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
    }
    return out;
  })();
  var isDemo = params.demo === '1';
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  (function resolveApiBase() {
    var local = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
    var base = window.SNACKBRAKE_API || params.api || (local ? 'http://127.0.0.1:8000' : API_DEFAULT);
    state.apiBase = String(base).replace(/\/+$/, '');
  })();

  // ---------- 저장소 ----------
  function storageGet(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 불가 환경 */ }
  }

  function loadSettings() {
    var saved = storageGet(LS.settings);
    state.settings = C.sanitizeSettings(saved || C.DEFAULTS);
  }

  function saveSettings() { storageSet(LS.settings, state.settings); }

  function loadRecord() {
    var saved = storageGet(LS.record);
    var r = { totalKcal: 0, totalRunMin: 0, wins: 0, today: '', todayWins: 0, eatenCount: 0, eatenKcal: 0 };
    if (saved && typeof saved === 'object') {
      r.totalKcal = Math.max(0, Math.round(C.toNumber(saved.totalKcal) || 0));
      r.totalRunMin = Math.max(0, Math.round(C.toNumber(saved.totalRunMin) || 0));
      r.wins = Math.max(0, Math.round(C.toNumber(saved.wins) || 0));
      r.today = typeof saved.today === 'string' ? saved.today : '';
      r.todayWins = Math.max(0, Math.round(C.toNumber(saved.todayWins) || 0));
      r.eatenCount = Math.max(0, Math.round(C.toNumber(saved.eatenCount) || 0));
      r.eatenKcal = Math.max(0, Math.round(C.toNumber(saved.eatenKcal) || 0));
    }
    var today = C.dateKey(new Date());
    if (r.today !== today) { r.today = today; r.todayWins = 0; }
    state.record = r;
  }

  function saveRecord() { storageSet(LS.record, state.record); }

  function getDeviceId() {
    if (state.deviceId) return state.deviceId;
    var saved = storageGet(LS.device);
    if (saved && typeof saved === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) {
      state.deviceId = saved;
      return saved;
    }
    var id = '';
    try {
      if (window.crypto && window.crypto.randomUUID) id = window.crypto.randomUUID();
    } catch (e) { id = ''; }
    if (!id) {
      id = 'sbv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
    }
    id = id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
    state.deviceId = id;
    storageSet(LS.device, id);
    return id;
  }

  // ---------- 설정 UI ----------
  function renderSettings() {
    var s = state.settings;
    $('inBedtime').value = s.bedtime;
    $('inWake').value = s.wake;
    $('inWeight').value = s.weight;
    renderSettingsDerived();
  }

  function renderSettingsDerived() {
    var s = state.settings;
    $('settingsSummary').innerHTML =
      '취침 ' + s.bedtime + ' · 기상 ' + s.wake + ' · 체중 ' + s.weight + 'kg · 러닝 <span class="hl">' +
      C.RUN_KCAL_PER_KG_H.toFixed(1) + ' kcal/kg/h</span>';
    var kcal = state.lastResult ? state.lastResult.kcal : Math.round(C.toNumber($('inKcal').value) || 630);
    var run = Math.max(1, Math.round(kcal / (s.weight * C.RUN_KCAL_PER_KG_H) * 60));
    var walk = Math.max(1, Math.round(kcal / (s.weight * C.WALK_KCAL_PER_KG_H) * 60));
    $('formulaPreview').textContent = C.formatKcal(kcal) + 'kcal = 러닝 ' + run + '분 · 걷기 ' + walk + '분';
  }

  function onSettingsChange() {
    var prev = state.settings;
    var bed = C.parseTime($('inBedtime').value);
    var wake = C.parseTime($('inWake').value);
    var weight = C.toNumber($('inWeight').value);
    var next = {
      bedtime: isFinite(bed) ? C.formatTime(bed) : prev.bedtime,
      wake: isFinite(wake) ? C.formatTime(wake) : prev.wake,
      weight: Math.round(Math.max(30, Math.min(250, isFinite(weight) ? weight : prev.weight)))
    };
    state.settings = next;
    saveSettings();
    renderSettingsDerived();
    if (state.analysis) runSimulation({ silent: true, noScroll: true });
  }

  function resetSettings() {
    state.settings = Object.assign({}, C.DEFAULTS);
    saveSettings();
    renderSettings();
    if (state.analysis) runSimulation({ silent: true, noScroll: true });
    showToast('기본값(22:30 / 06:00 / 70kg)으로 되돌렸어요');
  }

  function toggleSettings() {
    var btn = $('settingsToggle');
    var panel = $('settingsPanel');
    var open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', open ? 'false' : 'true');
    panel.hidden = open;
  }

  // ---------- 시간 ----------
  function markTimeChip() {
    var cur = $('inTime').value;
    var nowStr = C.nowTimeString(new Date());
    var chips = document.querySelectorAll('#timeChips .time-chip');
    var anyActive = false;
    for (var i = 0; i < chips.length; i++) {
      var t = chips[i].getAttribute('data-time');
      var active = (t === 'now') ? (cur === nowStr) : (cur === t);
      chips[i].classList.toggle('active', active);
      if (active) anyActive = true;
    }
    if (!anyActive) {
      for (var j = 0; j < chips.length; j++) chips[j].classList.remove('active');
    }
  }

  function initTime() {
    var nowStr = C.nowTimeString(new Date());
    var t = params.time || (isDemo ? '23:00' : nowStr);
    if (!isFinite(C.parseTime(t))) t = isDemo ? '23:00' : nowStr;
    $('inTime').value = t;
    markTimeChip();
  }

  function onTimeChange() {
    markTimeChip();
    if (state.analysis) runSimulation({ silent: true, noScroll: true });
  }

  // ---------- 오류/토스트 ----------
  var toastTimer = null;
  function showToast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  function showPhotoError(msg) {
    var el = $('photoError');
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = msg;
    el.hidden = false;
  }

  // ---------- 사운드 ----------
  function ensureAudio() {
    if (state.audioCtx) return state.audioCtx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { state.audioCtx = new AC(); } catch (e) { state.audioCtx = null; }
    return state.audioCtx;
  }

  function playTone(freq, startOffset, dur, gainPeak, type) {
    var ctx = ensureAudio();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      var t0 = ctx.currentTime + startOffset;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.015);
      g.gain.setValueAtTime(gainPeak, t0 + dur - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (e) { /* 오디오 실패는 무시 */ }
  }

  function playDangerSound() {
    if (!state.soundOn) return;
    playTone(932, 0.0, 0.14, 0.12, 'square');
    playTone(932, 0.22, 0.14, 0.12, 'square');
    playTone(622, 0.44, 0.24, 0.10, 'square');
  }

  function playSuccessSound() {
    if (!state.soundOn) return;
    playTone(659, 0.0, 0.16, 0.09, 'sine');
    playTone(880, 0.10, 0.22, 0.09, 'sine');
  }

  function playEatenSound() {
    if (!state.soundOn) return;
    playTone(392, 0.0, 0.16, 0.08, 'sine');
    playTone(311, 0.12, 0.24, 0.08, 'sine');
  }

  function renderSoundToggle() {
    var b = $('soundToggle');
    b.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
    b.textContent = state.soundOn ? '🔔 경고음 ON' : '🔔 경고음 OFF';
  }

  function toggleSound() {
    state.soundOn = !state.soundOn;
    storageSet(LS.sound, state.soundOn);
    renderSoundToggle();
    if (state.soundOn) playSuccessSound();
  }

  // ---------- 사진 압축 ----------
  function loadImageSource(file) {
    if (window.createImageBitmap) {
      try {
        return window.createImageBitmap(file, { imageOrientation: 'from-image' })
          .then(function (bmp) {
            return { source: bmp, width: bmp.width, height: bmp.height, close: function () { if (bmp.close) bmp.close(); } };
          })
          .catch(function () { return loadViaImg(file); });
      } catch (e) { /* fall through */ }
    }
    return loadViaImg(file);
  }

  function loadViaImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, close: function () { URL.revokeObjectURL(url); } });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('이미지를 열지 못했어요.')); };
      img.src = url;
    });
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { reject(new Error('사진을 읽지 못했어요.')); };
      fr.readAsDataURL(blob);
    });
  }

  /** 사진 → 최대 1024px JPEG(품질 0.82) data URL. 전송 토큰·개인정보(EXIF) 최소화. */
  function compressImage(file) {
    return loadImageSource(file).then(function (src) {
      var w = src.width, h = src.height;
      var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
      var tw = Math.max(1, Math.round(w * scale));
      var th = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(src.source, 0, 0, tw, th);
      if (src.close) src.close();
      var toBlob = new Promise(function (resolve, reject) {
        if (!canvas.toBlob) { reject(new Error('이 브라우저에서는 사진을 압축할 수 없어요.')); return; }
        canvas.toBlob(function (blob) {
          if (!blob) { reject(new Error('사진을 압축하지 못했어요.')); return; }
          resolve(blob);
        }, 'image/jpeg', JPEG_QUALITY);
      });
      return toBlob.then(function (blob) {
        return blobToDataUrl(blob).then(function (dataUrl) {
          return { dataUrl: dataUrl, width: tw, height: th, bytes: blob.size };
        });
      });
    });
  }

  function onFilePicked(file) {
    if (!file) return;
    showPhotoError(null);
    var type = file.type || '';
    if (type && type.indexOf('image/') !== 0) {
      showPhotoError('사진 파일만 올릴 수 있어요 (JPG · PNG · WEBP).');
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      showPhotoError('사진이 너무 커요. 30MB 이하 사진을 올려 주세요.');
      return;
    }
    // 새 사진을 고르면 이전 사진의 판정 결과는 바로 숨긴다(옛 결과를 새 사진 결과로 오해하지 않게)
    state.analysis = null;
    state.lastResult = null;
    state.mult = 1;
    state.kcalOverride = null;
    $('resultCard').hidden = true;
    $('photoEmpty').hidden = true;
    $('photoPreviewWrap').hidden = false;
    $('previewMeta').textContent = '사진 준비 중…';
    compressImage(file).then(function (res) {
      state.selectedDataUrl = res.dataUrl;
      state.selectedMeta = res.width + '×' + res.height + ' · ' + Math.max(1, Math.round(res.bytes / 1024)) + 'KB JPEG (1024px 이하 자동 압축)';
      $('previewImg').src = res.dataUrl;
      $('previewMeta').textContent = state.selectedMeta;
      $('btnAnalyze').disabled = false;
      analyzeSelected();
    }).catch(function (err) {
      showPhotoError((err && err.message) || '사진을 읽지 못했어요. 다른 사진으로 다시 시도해 주세요.');
      $('previewMeta').textContent = '사진을 불러오지 못했어요';
    });
  }

  function setAnalyzing(on) {
    state.analyzing = on;
    $('scanOverlay').hidden = !on;
    $('btnAnalyze').disabled = on;
    $('btnAnalyze').textContent = on ? '🤖 AI가 읽는 중…' : (state.analysis ? '🔄 다시 판정하기' : '🔍 AI 판정하기');
  }

  function friendlyError(status, data) {
    if (data && data.message) return data.message;
    if (status === 429) return '오늘 무료 판정 횟수를 다 썼어요. 내일 다시 시도해 주세요.';
    if (status === 413) return '사진이 너무 커요. 다시 찍어서 올려 주세요.';
    if (status >= 500) return 'AI 서버가 잠시 바빠요. 잠깐 뒤에 다시 시도해 주세요.';
    return '판정에 실패했어요. 다시 시도해 주세요.';
  }

  function applyLimits(limits) {
    if (!limits) return;
    if (typeof limits.daily === 'number') state.dailyLimit = limits.daily;
    if (typeof limits.remaining === 'number') state.remaining = limits.remaining;
    renderLimitNote();
  }

  function renderLimitNote() {
    var el = $('dailyLimitNote');
    if (state.remaining === null) {
      el.textContent = '기기당 하루 ' + state.dailyLimit + '회 무료 테스트';
    } else {
      el.textContent = '오늘 남은 판정 ' + state.remaining + ' / ' + state.dailyLimit + '회';
    }
  }

  function analyzeSelected() {
    if (state.analyzing) return;
    if (!state.selectedDataUrl) {
      showPhotoError('사진을 먼저 올려 주세요.');
      return;
    }
    showPhotoError(null);
    setAnalyzing(true);
    var started = (window.performance && performance.now) ? performance.now() : Date.now();
    var url = state.apiBase + '/api/snackbrake/analyze';
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: state.selectedDataUrl, device_id: getDeviceId() })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, ok: res.ok, data: data };
      });
    }).then(function (r) {
      var elapsed = (((window.performance && performance.now) ? performance.now() : Date.now()) - started) / 1000;
      applyLimits(r.data && r.data.limits);
      if (r.data && r.data.limits && typeof r.data.limits.used === 'number') {
        state.remaining = Math.max(0, state.dailyLimit - r.data.limits.used);
        renderLimitNote();
      }
      if (!r.ok || !r.data || r.data.ok === false) {
        throw new Error(friendlyError(r.status, r.data));
      }
      if (!r.data.is_food) {
        state.analysis = null;
        $('resultCard').hidden = true;
        showPhotoError('🍽️ 사진에서 음식을 찾지 못했어요. 음식이 잘 보이게 다시 찍어서 올려 주세요.');
        $('previewMeta').textContent = state.selectedMeta + ' · 판정 ' + elapsed.toFixed(1) + '초';
        return;
      }
      state.analysis = C.sanitizeAnalysis(r.data);
      state.analysis.note = r.data.note || state.analysis.note;
      state.mult = 1;
      state.kcalOverride = null;
      $('inKcal').value = state.analysis.total_kcal;
      $('previewMeta').textContent = state.selectedMeta + ' · 판정 완료 ' + elapsed.toFixed(1) + '초 (' + r.data.model + ')';
      renderAnalysis();
      runSimulation({ silent: false, scroll: true });
    }).catch(function (err) {
      var msg = (err && err.message) || '';
      if (!msg) msg = 'AI 서버랑 연결이 안 돼요. 네트워크를 확인하고 다시 시도해 주세요.';
      if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(msg)) {
        msg = 'AI 서버랑 연결이 안 돼요. 잠시 후 다시 시도해 주세요.';
      }
      showPhotoError('⚠️ ' + msg);
    }).then(function () {
      setAnalyzing(false);
    });
  }

  // ---------- AI 인식 결과 ----------
  function escapeHtml(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderAnalysis() {
    var a = state.analysis;
    if (!a) return;
    var badge = $('aiBadge');
    badge.textContent = C.CONFIDENCE_LABEL[a.confidence] || '신뢰도 보통';
    badge.setAttribute('data-conf', a.confidence);
    $('aiSummary').textContent = a.summary || (a.items.map(function (i) { return i.name + ' ' + i.amount; }).join(' · '));
    var list = $('itemList');
    list.innerHTML = '';
    a.items.forEach(function (it) {
      var li = document.createElement('li');
      var name = document.createElement('span');
      name.className = 'it-name';
      var nm = document.createElement('span');
      nm.textContent = it.name;
      var am = document.createElement('span');
      am.className = 'it-amount';
      am.textContent = it.amount;
      name.appendChild(nm);
      name.appendChild(am);
      var kcal = document.createElement('span');
      kcal.className = 'it-kcal';
      kcal.setAttribute('data-base-kcal', String(it.kcal));
      kcal.textContent = C.formatKcal(it.kcal) + ' kcal';
      li.appendChild(name);
      li.appendChild(kcal);
      list.appendChild(li);
    });
    var noteEl = $('estimateNote');
    // AI note 가 아래 고정 안내와 같은 말(±15~25% 오차)이면 중복해서 쓰지 않는다
    var extraNote = (a.note && !/15\s*~\s*25|오차/.test(a.note)) ? '<br>💬 ' + escapeHtml(a.note) : '';
    noteEl.innerHTML = '⚠️ AI 추정치 · <b>±15~25% 오차 가능</b> (사진 속 기름·소스·양에 따라 달라요)' + extraNote;
    renderMult();
  }

  function renderMult() {
    var btns = document.querySelectorAll('#multSeg button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', Number(btns[i].getAttribute('data-mult')) === state.mult);
    }
    if (!state.analysis) return;
    var baseKcal = state.kcalOverride !== null ? state.kcalOverride : state.analysis.total_kcal;
    var scaled = C.scalePortion(baseKcal, state.analysis.digest_hours, state.mult);
    $('multNote').textContent = state.mult + 'x 기준 · ' + C.formatKcal(scaled.kcal) + ' kcal · 소화 ' + scaled.digest.toFixed(1) + '시간 · ' + state.analysis.items.length + '가지';
    var kcals = document.querySelectorAll('#itemList .it-kcal');
    for (var j = 0; j < kcals.length; j++) {
      var base = Number(kcals[j].getAttribute('data-base-kcal')) || 0;
      kcals[j].textContent = C.formatKcal(Math.round(base * state.mult)) + ' kcal';
    }
    $('btnKcalReset').hidden = state.kcalOverride === null;
    $('btnKcalReset').textContent = 'AI 추정값(' + C.formatKcal(state.analysis.total_kcal) + ')으로 되돌리기';
  }

  function onMultClick(e) {
    var v = C.toNumber(e.currentTarget.getAttribute('data-mult'));
    if (!isFinite(v)) return;
    state.mult = v;
    renderMult();
    if (state.analysis) runSimulation({ silent: true, noScroll: true });
  }

  function onKcalInput() {
    if (!state.analysis) return;
    var v = C.toNumber($('inKcal').value);
    if (isFinite(v) && v >= 1 && v <= 8000) {
      state.kcalOverride = Math.round(v);
    } else {
      state.kcalOverride = null;
    }
    renderMult();
    runSimulation({ silent: true, noScroll: true });
  }

  function resetKcalOverride() {
    if (!state.analysis) return;
    state.kcalOverride = null;
    $('inKcal').value = state.analysis.total_kcal;
    renderMult();
    runSimulation({ silent: true, noScroll: true });
  }

  // ---------- 결과 렌더 ----------
  function setCheckRow(rowId, level, valueText, ruleText) {
    var row = $(rowId);
    row.setAttribute('data-level', level);
    var val = row.querySelector('.c-value');
    if (val) val.textContent = valueText;
    var rule = row.querySelector('.c-rule');
    if (rule && ruleText !== undefined) rule.textContent = ruleText;
  }

  function renderResult(r, opts) {
    opts = opts || {};
    var resultCard = $('resultCard');
    resultCard.hidden = false;
    resultCard.setAttribute('data-signal', r.signal);
    $('signalBox').setAttribute('data-signal', r.signal);

    $('signalTitle').textContent = r.signalLabel;
    $('signalDesc').textContent = C.describeResult(r);

    setCheckRow('checkDigest', r.checks.digest.level, r.checks.digest.value, r.checks.digest.rule);
    setCheckRow('checkExercise', r.checks.exercise.level, r.checks.exercise.value, r.checks.exercise.rule);
    setCheckRow('checkSleep', r.checks.sleep.level, r.checks.sleep.value, r.checks.sleep.rule);

    $('billMenu').textContent = r.summary || '';
    $('billKcal').textContent = C.formatKcal(r.kcal) + ' kcal';
    $('billDigest').textContent = r.completionLabel + ' 완료';
    $('billRun').textContent = '약 ' + r.runMin + '분';
    $('billWalk').textContent = '약 ' + r.walkMin + '분';

    var sleepEl = $('billSleep');
    sleepEl.textContent = r.sleepText;
    sleepEl.className = r.signal === 'danger' ? 'hot' : (r.signal === 'caution' ? 'warm' : 'ok');

    $('billMeta').textContent = r.time + ' 기준 · 체중 ' + r.weight + 'kg · 러닝 ' +
      C.RUN_KCAL_PER_KG_H.toFixed(1) + ' kcal/kg/h · 걷기 ' + C.WALK_KCAL_PER_KG_H.toFixed(1) + ' kcal/kg/h' +
      (r.mult !== 1 ? ' · ' + r.mult + 'x 인분' : '') +
      (r.hasOverride ? ' · 칼로리 직접 수정' : '');

    renderSettingsDerived();
    if (r.signal === 'danger' && !opts.silent) triggerDanger();
  }

  var shakeTimer = null;
  function triggerDanger() {
    var card = $('resultCard');
    var vig = $('dangerVignette');
    card.classList.remove('shake');
    vig.classList.remove('on');
    void card.offsetWidth;
    if (!reduceMotion) card.classList.add('shake');
    vig.classList.add('on');
    playDangerSound();
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(function () {
      card.classList.remove('shake');
      vig.classList.remove('on');
    }, 820);
  }

  function runSimulation(opts) {
    opts = opts || {};
    if (!state.analysis) return null;
    var timeVal = $('inTime').value;
    if (!isFinite(C.parseTime(timeVal))) {
      showPhotoError('현재 시각을 입력해 주세요.');
      return null;
    }
    var result = C.simulate(state.analysis, state.settings, {
      time: timeVal,
      mult: state.mult,
      kcalOverride: state.kcalOverride
    });
    if (!result) return null;
    state.lastResult = result;
    renderResult(result, opts);
    if (!opts.noScroll) {
      try {
        var card = $('resultCard');
        var rect = card.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          card.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        }
      } catch (e) { /* noop */ }
    }
    return result;
  }

  // ---------- 방어 기록 ----------
  function renderRecord() {
    var r = state.record;
    $('totalSaved').textContent = C.formatKcal(r.totalKcal) + ' kcal';
    var sub = $('recordSub');
    if (r.wins === 0) {
      sub.textContent = '아직 0승 · 첫 야식을 참아보세요';
    } else {
      sub.textContent = '오늘 ' + r.todayWins + '승 · 총 ' + r.wins + '승 · 러닝 ' + r.totalRunMin + '분 세이브';
    }
    var eaten = $('recordEaten');
    if (r.eatenCount > 0) {
      eaten.textContent = '먹은 기록 ' + r.eatenCount + '회 · ' + C.formatKcal(r.eatenKcal) + ' kcal';
      eaten.hidden = false;
    } else {
      eaten.hidden = true;
      eaten.textContent = '';
    }
  }

  function disarmReset() {
    state.resetArmed = false;
    var b = $('btnResetRecord');
    b.classList.remove('confirm');
    b.textContent = '초기화';
  }

  function onResetClick() {
    var b = $('btnResetRecord');
    if (!state.resetArmed) {
      state.resetArmed = true;
      b.classList.add('confirm');
      b.textContent = '정말 초기화?';
      setTimeout(function () { if (state.resetArmed) disarmReset(); }, 3200);
      return;
    }
    state.record = { totalKcal: 0, totalRunMin: 0, wins: 0, today: C.dateKey(new Date()), todayWins: 0, eatenCount: 0, eatenKcal: 0 };
    saveRecord();
    renderRecord();
    disarmReset();
    showToast('방어 기록을 초기화했어요');
  }

  function recordBrake(r) {
    var rec = state.record;
    var today = C.dateKey(new Date());
    if (rec.today !== today) { rec.today = today; rec.todayWins = 0; }
    rec.totalKcal += r.kcal;
    rec.totalRunMin += r.runMin;
    rec.wins += 1;
    rec.todayWins += 1;
    state.record = rec;
    saveRecord();
    renderRecord();
  }

  function recordEaten(r) {
    var rec = state.record;
    rec.eatenCount += 1;
    rec.eatenKcal += r.kcal;
    state.record = rec;
    saveRecord();
    renderRecord();
  }

  // ---------- 영수증 (1080×1440 흑백 감열지) ----------
  function truncate(str, max) {
    str = (str || '').toString();
    if (str.length <= max) return str;
    return str.slice(0, max - 1) + '…';
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function sleepDefenseText(r) {
    if (r.untilBed < 0) return '취침 ' + r.bedtime + ' 초과 · 딥슬립 방어';
    return '취침 ' + r.bedtime + ' 지킴 · 딥슬립 방어';
  }

  function drawReceipt(data) {
    var canvas = $('receiptCanvas');
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var now = data.now || new Date();
    var ink = '#15171c';
    var sub = '#565b66';
    var lineCol = '#9a9da6';
    var F_SANS = '"Pretendard Variable", Pretendard, "Noto Sans CJK KR", "Apple SD Gothic Neo", "NanumGothic", sans-serif';
    var F_MONO = '"Noto Sans Mono CJK KR", "SF Mono", ui-monospace, Menlo, monospace';

    ctx.clearRect(0, 0, W, H);

    // ---- 감열지 (위아래 톱니 절단면) ----
    var x0 = 50, x1 = W - 50, top = 46, bottom = H - 46, tooth = 18;
    var grad = ctx.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, '#fbfaf6');
    grad.addColorStop(0.5, '#f5f4ee');
    grad.addColorStop(1, '#efeee7');
    ctx.beginPath();
    ctx.moveTo(x0, top);
    for (var x = x0; x < x1; x += tooth * 2) {
      ctx.lineTo(x + tooth, top - 12);
      ctx.lineTo(Math.min(x + tooth * 2, x1), top);
    }
    ctx.lineTo(x1, bottom);
    for (var x2 = x1; x2 > x0; x2 -= tooth * 2) {
      ctx.lineTo(x2 - tooth, bottom + 12);
      ctx.lineTo(Math.max(x2 - tooth * 2, x0), bottom);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(0,0,0,0.01)';
    ctx.fill();
    ctx.restore();

    var L = 112, R = W - 112;
    ctx.textBaseline = 'alphabetic';

    function centerText(text, y, font, fill, spacing) {
      ctx.font = font;
      ctx.fillStyle = fill;
      if (!spacing) {
        ctx.textAlign = 'center';
        ctx.fillText(text, W / 2, y);
        ctx.textAlign = 'left';
        return;
      }
      var widths = [];
      var total = 0;
      for (var i = 0; i < text.length; i++) {
        var w = ctx.measureText(text[i]).width;
        widths.push(w);
        total += w + (i < text.length - 1 ? spacing : 0);
      }
      var cx = (W - total) / 2;
      ctx.textAlign = 'left';
      for (var j = 0; j < text.length; j++) {
        ctx.fillText(text[j], cx, y);
        cx += widths[j] + spacing;
      }
    }

    function dashed(y, dash, gap) {
      ctx.save();
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 3;
      ctx.setLineDash([dash || 12, gap || 9]);
      ctx.beginPath();
      ctx.moveTo(L, y);
      ctx.lineTo(R, y);
      ctx.stroke();
      ctx.restore();
    }

    function row(label, value, y, opts) {
      opts = opts || {};
      ctx.font = '600 ' + (opts.labelSize || 28) + 'px ' + F_MONO;
      ctx.fillStyle = sub;
      ctx.textAlign = 'left';
      ctx.fillText(label, L, y);
      ctx.font = (opts.bold ? '900 ' : '800 ') + (opts.size || 32) + 'px ' + F_SANS;
      ctx.fillStyle = ink;
      ctx.textAlign = 'right';
      ctx.fillText(value, R, y);
      ctx.textAlign = 'left';
    }

    // ---- 헤더 ----
    centerText('✦ SNACKBRAKE VISION ✦', 100, '800 26px ' + F_MONO, sub, 2);
    centerText('참았다! 영수증', 170, '900 74px ' + F_SANS, ink);
    centerText('사진 한 장 야식 판정 · 오늘도 야식을 참았습니다', 210, '600 23px ' + F_SANS, sub);
    dashed(240);

    // ---- AI가 읽은 메뉴 (최대 4줄 + 외 N가지) ----
    centerText('— AI가 읽은 메뉴 —', 278, '700 21px ' + F_MONO, sub);
    var items = data.items || [];
    // 4줄을 넘으면 3개 + "… 외 N가지" 한 줄로 줄여 점선(486)과 겹치지 않게 한다
    var maxLines = items.length > 4 ? 3 : 4;
    var shown = items.slice(0, maxLines);
    var yItem = 322;
    for (var k = 0; k < shown.length; k++) {
      var it = shown[k];
      ctx.font = '600 24px ' + F_MONO;
      ctx.fillStyle = sub;
      ctx.textAlign = 'left';
      ctx.fillText(truncate(it.name + ' ' + it.amount, 26), L, yItem);
      ctx.font = '800 27px ' + F_SANS;
      ctx.fillStyle = ink;
      ctx.textAlign = 'right';
      ctx.fillText(C.formatKcal(it.kcal) + ' kcal', R, yItem);
      ctx.textAlign = 'left';
      yItem += 44;
    }
    if (items.length > maxLines) {
      var rest = items.slice(maxLines);
      var restKcal = 0;
      for (var k2 = 0; k2 < rest.length; k2++) restKcal += rest[k2].kcal;
      ctx.font = '600 24px ' + F_MONO;
      ctx.fillStyle = sub;
      ctx.textAlign = 'left';
      ctx.fillText('… 외 ' + rest.length + '가지', L, yItem);
      ctx.font = '800 27px ' + F_SANS;
      ctx.fillStyle = ink;
      ctx.textAlign = 'right';
      ctx.fillText(C.formatKcal(restKcal) + ' kcal', R, yItem);
      ctx.textAlign = 'left';
    }
    dashed(486);

    // ---- 판정 정보 ----
    var y = 534;
    var lh = 44;
    row('시각', data.time, y, { size: 30, labelSize: 26 }); y += lh;
    row('방어 칼로리', C.formatKcal(data.kcal) + ' kcal', y, { bold: true, size: 34, labelSize: 26 }); y += lh;
    row('소화 완료 예정', data.completionLabel + ' (' + Number(data.digest).toFixed(1) + '시간)', y, { size: 28, labelSize: 26 }); y += lh;
    row('아낀 러닝', '약 ' + data.runMin + '분', y, { size: 30, labelSize: 26 }); y += lh;
    row('빠르게 걷기', '약 ' + data.walkMin + '분', y, { size: 30, labelSize: 26 }); y += lh;
    row('결제', '안 함 — 참음', y, { bold: true, size: 34, labelSize: 26 });
    dashed(786);

    // ---- 오늘의 N승 도장 ----
    var stampY = 846;
    ctx.save();
    ctx.translate(W / 2, stampY);
    ctx.rotate(-5 * Math.PI / 180);
    var stampText = '오늘의 ' + data.todayWins + '승';
    ctx.font = '900 46px ' + F_SANS;
    var stW = ctx.measureText(stampText).width + 72;
    roundRectPath(ctx, -stW / 2, -44, stW, 88, 18);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stampText, 0, 4);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';

    // ---- 오늘 밤 방어 ----
    centerText('오늘 밤 ' + C.formatKcal(data.kcal) + 'kcal', 950, '900 58px ' + F_SANS, ink);
    centerText('러닝 ' + data.runMin + '분 방어!', 1010, '900 58px ' + F_SANS, ink);

    dashed(1046);

    // ---- 누적 ----
    var y2 = 1092;
    row('누적 방어 칼로리', C.formatKcal(data.totalKcal) + ' kcal', y2, { bold: true, size: 36, labelSize: 26 }); y2 += 46;
    row('누적 방어 기록', '총 ' + data.wins + '회 · ' + C.formatKcal(data.totalKcal) + ' kcal · 러닝 ' + data.totalRunMin + '분 세이브!', y2, { size: 23, labelSize: 23 }); y2 += 44;
    row('수면 방어', data.sleepDefense, y2, { size: 23, labelSize: 23 });

    dashed(1218);

    // ---- 날짜 / 바코드 ----
    var dateStr = now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate()) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    centerText(dateStr, 1252, '600 27px ' + F_MONO, sub);

    var bcY = 1262, bcH = 36;
    var seed = (data.kcal * 31 + data.wins * 17 + now.getDate() * 7 + 12345) % 2147483647;
    var bcX = 280;
    ctx.fillStyle = ink;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    while (bcX < W - 280) {
      var bw = 3 + Math.floor(rnd() * 5) * 2;
      if (bcX + bw > W - 280) break;
      ctx.fillRect(bcX, bcY, bw, bcH);
      bcX += bw + 3 + Math.floor(rnd() * 4) * 2;
    }
    centerText('SBV-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + String(data.wins).padStart(4, '0'), bcY + bcH + 20, '700 20px ' + F_MONO, sub, 1);

    // ---- 워터마크 ----
    centerText('@l.siheon_ · 제일 쉬운 웰니스', bottom - 42, '900 29px ' + F_SANS, ink);
    centerText('사진 한 장 야식 판정 · SnackBrake Vision', bottom - 12, '600 19px ' + F_SANS, sub);

    return canvas;
  }

  function openReceipt(r) {
    recordBrake(r);
    drawReceipt({
      items: state.analysis ? state.analysis.items.map(function (it) {
        return { name: it.name, amount: it.amount, kcal: Math.round(it.kcal * r.mult) };
      }) : [],
      kcal: r.kcal,
      time: r.time,
      digest: r.digest,
      completionLabel: r.completionLabel,
      runMin: r.runMin,
      walkMin: r.walkMin,
      sleepDefense: sleepDefenseText(r),
      todayWins: state.record.todayWins,
      totalKcal: state.record.totalKcal,
      totalRunMin: state.record.totalRunMin,
      wins: state.record.wins,
      now: new Date()
    });
    $('receiptModal').hidden = false;
    playSuccessSound();
    showToast('오늘 밤 ' + C.formatKcal(r.kcal) + 'kcal · 러닝 ' + r.runMin + '분 방어! 🎉');
    try { $('btnDownload').focus(); } catch (e) { /* noop */ }
  }

  function closeReceipt() {
    $('receiptModal').hidden = true;
  }

  function downloadReceipt() {
    var canvas = $('receiptCanvas');
    var now = new Date();
    var name = 'snackbrake-vision-receipt-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(now.getHours()) + pad2(now.getMinutes()) + '.png';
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
    showToast('영수증 PNG를 저장했어요');
  }

  function onBrakeClick() {
    if (!state.lastResult) { showToast('먼저 사진을 올려 판정해 보세요'); return; }
    openReceipt(state.lastResult);
  }

  function onEatenClick() {
    if (!state.lastResult) return;
    recordEaten(state.lastResult);
    playEatenSound();
    showToast('먹은 기록을 남겼어요. 내일은 꼭 참아봐요!');
  }

  // ---------- 설정 불러오기 ----------
  function loadConfig() {
    var url = state.apiBase + '/api/snackbrake/config';
    fetch(url, { method: 'GET' }).then(function (res) {
      if (!res.ok) throw new Error('config');
      return res.json();
    }).then(function (data) {
      if (data && data.limits && typeof data.limits.daily_per_device === 'number') {
        state.dailyLimit = data.limits.daily_per_device;
      }
      renderLimitNote();
    }).catch(function () {
      renderLimitNote();
    });
  }

  // ---------- 이벤트 연결 ----------
  function bind() {
    $('settingsToggle').addEventListener('click', toggleSettings);
    ['inBedtime', 'inWake', 'inWeight'].forEach(function (id) {
      $(id).addEventListener('change', onSettingsChange);
    });
    $('btnSettingsReset').addEventListener('click', resetSettings);
    $('soundToggle').addEventListener('click', toggleSound);

    $('inTime').addEventListener('change', onTimeChange);
    $('inTime').addEventListener('input', onTimeChange);
    var chips = document.querySelectorAll('#timeChips .time-chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function (e) {
        var t = e.currentTarget.getAttribute('data-time');
        $('inTime').value = (t === 'now') ? C.nowTimeString(new Date()) : t;
        onTimeChange();
      });
    }

    $('fileCamera').addEventListener('change', function (e) {
      onFilePicked(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    $('fileGallery').addEventListener('change', function (e) {
      onFilePicked(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    var zone = $('dropZone');
    ['dragenter', 'dragover'].forEach(function (ev) {
      zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove('dragover'); });
    });
    zone.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) onFilePicked(f);
    });
    $('btnAnalyze').addEventListener('click', analyzeSelected);

    var multBtns = document.querySelectorAll('#multSeg button');
    for (var j = 0; j < multBtns.length; j++) multBtns[j].addEventListener('click', onMultClick);
    $('inKcal').addEventListener('input', onKcalInput);
    $('inKcal').addEventListener('change', onKcalInput);
    $('btnKcalReset').addEventListener('click', resetKcalOverride);

    $('btnBrake').addEventListener('click', onBrakeClick);
    $('btnEaten').addEventListener('click', onEatenClick);
    $('btnResetRecord').addEventListener('click', onResetClick);

    $('btnDownload').addEventListener('click', downloadReceipt);
    var closes = document.querySelectorAll('#receiptModal [data-close]');
    for (var k = 0; k < closes.length; k++) closes[k].addEventListener('click', closeReceipt);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('receiptModal').hidden) closeReceipt();
    });
  }

  function init() {
    loadSettings();
    loadRecord();
    state.soundOn = storageGet(LS.sound) === true;
    getDeviceId();
    renderSettings();
    renderSoundToggle();
    renderRecord();
    initTime();
    renderLimitNote();
    bind();
    loadConfig();
    if ('serviceWorker' in navigator && window.location.protocol.indexOf('http') === 0) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* 오프라인 캐시 실패는 무시 */ });
      });
    }
    window.SnackBrakeApp = {
      getState: function () { return state; },
      getLastResult: function () { return state.lastResult; },
      analyzeSelected: analyzeSelected,
      onFilePicked: onFilePicked,
      compressImage: compressImage
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
