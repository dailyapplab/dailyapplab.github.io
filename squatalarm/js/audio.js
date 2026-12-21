// 스쿼트 알람 — Web Audio API 알람 엔진
// 모바일 정책 대응: 사용자가 버튼을 누르는 순간 unlock()으로 오디오 잠금을 풀어 둔다.

export class AlarmAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.timer = 0;
    this.vibTimer = 0;
    this.ringing = false;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  // 사용자 제스처 안에서 호출: AudioContext를 깨우고 무음 버퍼를 한 번 재생
  async unlock() {
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') await ctx.resume();
    } catch (e) {}
    try {
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
    } catch (e) {}
  }

  _ready() {
    const ctx = this.ensure();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.012);
    return ctx;
  }

  _beep(freq, at, dur, type = 'square', vol = 0.2) {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    g.gain.setValueAtTime(vol, at + Math.max(0.02, dur - 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(at);
    o.stop(at + dur + 0.03);
  }

  _sweep(f0, f1, at, dur, type = 'triangle', vol = 0.22) {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(at);
    o.stop(at + dur + 0.03);
  }

  vibrate() {
    try {
      if (navigator.vibrate) navigator.vibrate([320, 120, 320, 220]);
    } catch (e) {}
  }

  start() {
    const ctx = this._ready();
    if (!ctx || this.ringing) return;
    this.ringing = true;

    const cycle = () => {
      if (!this.ringing || !this.ctx) return;
      const t = this.ctx.currentTime + 0.025;
      // 2음 사이렌: 삐-삐-빠-빠 + 저음 쿵
      this._beep(1046.5, t, 0.14, 'square', 0.22);
      this._beep(1046.5, t + 0.17, 0.14, 'square', 0.22);
      this._beep(1318.5, t + 0.34, 0.14, 'square', 0.22);
      this._beep(1318.5, t + 0.51, 0.14, 'square', 0.22);
      this._beep(196, t, 0.11, 'sine', 0.34);
      this._beep(196, t + 0.51, 0.11, 'sine', 0.34);
    };
    cycle();
    this.timer = setInterval(cycle, 1000);

    try {
      if (navigator.vibrate) {
        this.vibrate();
        this.vibTimer = setInterval(() => this.vibrate(), 1000);
      }
    } catch (e) {}
  }

  stop() {
    this.ringing = false;
    clearInterval(this.timer);
    this.timer = 0;
    clearInterval(this.vibTimer);
    this.vibTimer = 0;
    try {
      if (navigator.vibrate) navigator.vibrate(0);
    } catch (e) {}
    if (this.ctx && this.master) {
      const ctx = this.ctx;
      this.master.gain.cancelScheduledValues(ctx.currentTime);
      this.master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
    }
  }

  // 한 개 성공: 짧은 상승 딩동
  ding() {
    const ctx = this._ready();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    this._beep(880, t, 0.10, 'triangle', 0.24);
    this._beep(1318.5, t + 0.09, 0.24, 'triangle', 0.24);
  }

  // 5개 완료: 밝은 아르페지오
  success() {
    const ctx = this._ready();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._beep(f, t + i * 0.085, 0.5, 'triangle', 0.22);
    });
    this._sweep(1046.5, 2093, t + 0.34, 0.45, 'sine', 0.12);
  }
}
