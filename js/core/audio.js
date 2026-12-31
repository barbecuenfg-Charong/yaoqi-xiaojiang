/* 腰旗小将 · 音效与语音
 * 全部用 WebAudio 现场合成，不带音频文件；语音用系统 TTS 读规则（可在设置里关）。
 * 第一次触摸后才建立 AudioContext（浏览器的自动播放限制）。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});

  class Audio {
    constructor() {
      this.ctx = null;
      this.on = true;
      this.voice = false;
      this.master = null;
      this.lastPlay = {};
    }
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
      return true;
    }
    gate(name, gap) {
      if (!this.on || !this.ensure()) return false;
      const now = performance.now();
      if (this.lastPlay[name] && now - this.lastPlay[name] < (gap || 60)) return false;
      this.lastPlay[name] = now;
      return true;
    }
    tone(freq, dur, type, vol, when, slide) {
      const c = this.ctx, t0 = c.currentTime + (when || 0);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol == null ? 0.3 : vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + dur + 0.02);
    }
    noise(dur, vol, when, freq, q) {
      const c = this.ctx, t0 = c.currentTime + (when || 0);
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource(); src.buffer = buf;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 2400; f.Q.value = q || 0.8;
      const g = c.createGain(); g.gain.value = vol == null ? 0.3 : vol;
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t0);
    }
    // 哨子：两声短 + 一声长（犯规 / 死球），或单声
    whistle(long) {
      if (!this.gate('whistle', 250)) return;
      const v = 0.16;
      if (long) {
        for (let i = 0; i < 3; i++) { this.tone(2350, 0.13, 'square', v, i * 0.17, 2500); this.tone(2950, 0.13, 'square', v * 0.5, i * 0.17); }
        this.tone(2350, 0.6, 'square', v, 0.52, 2250); this.tone(2950, 0.6, 'square', v * 0.5, 0.52);
      } else { this.tone(2350, 0.22, 'square', v, 0, 2500); this.tone(2950, 0.22, 'square', v * 0.5); }
    }
    rip() { if (this.gate('rip')) { this.noise(0.2, 0.58, 0, 3400, 0.7); this.noise(0.08, 0.32, 0.01, 6200, 1.2); this.tone(520, 0.09, 'triangle', 0.12, 0, 300); } }
    // 低频冲击（拔旗那一下的“闷响”）：vol 可传 0..1，开球时用较轻的 0.4
    thud(vol) {
      if (!this.gate('thud', 45)) return;
      const v = vol == null ? 1 : vol;
      this.tone(135, 0.18, 'sine', 0.55 * v, 0, 42);
      this.tone(92, 0.14, 'triangle', 0.3 * v, 0.01, 48);
      this.noise(0.1, 0.28 * v, 0, 420, 1.1);
    }
    // 观众欢呼底噪（达阵/抄截回攻）
    crowd() {
      if (!this.gate('crowd', 800)) return;
      this.noise(1.3, 0.24, 0, 750, 0.45);
      this.noise(1.1, 0.16, 0.18, 1500, 0.6);
      this.tone(660, 0.18, 'triangle', 0.1, 0.1, 880);
    }
    catch() { if (this.gate('catch')) { this.tone(660, 0.08, 'triangle', 0.22); this.tone(880, 0.1, 'triangle', 0.18, 0.05); } }
    drop() { if (this.gate('drop')) { this.tone(220, 0.16, 'sawtooth', 0.12, 0, 120); } }
    throw() { if (this.gate('throw')) this.noise(0.12, 0.18, 0, 1500, 1.5); }
    td() {
      if (!this.gate('td', 800)) return;
      const seq = [523, 659, 784, 1047];
      seq.forEach((f, i) => { this.tone(f, 0.2, 'triangle', 0.26, i * 0.11); this.tone(f * 2, 0.2, 'sine', 0.1, i * 0.11); });
      this.tone(1047, 0.55, 'triangle', 0.24, 0.46);
      this.noise(0.9, 0.14, 0.05, 900, 0.4); this.noise(0.9, 0.12, 0.35, 1200, 0.4);
    }
    int() { if (this.gate('int')) { this.tone(880, 0.12, 'square', 0.14); this.tone(660, 0.12, 'square', 0.14, 0.1); this.tone(990, 0.3, 'square', 0.14, 0.2); } }
    click() { if (this.gate('click')) this.tone(900, 0.045, 'triangle', 0.12); }
    tap() { if (this.gate('tap')) this.tone(600, 0.05, 'sine', 0.1); }
    ding() { if (this.gate('ding', 200)) { this.tone(988, 0.12, 'sine', 0.22); this.tone(1319, 0.3, 'sine', 0.2, 0.09); } }
    bad() { if (this.gate('bad', 200)) { this.tone(196, 0.2, 'sawtooth', 0.12); this.tone(147, 0.3, 'sawtooth', 0.12, 0.14); } }
    buzz() { if (this.gate('buzz', 400)) this.tone(110, 0.5, 'sawtooth', 0.14); }
    tick() { if (this.gate('tick')) this.tone(1500, 0.04, 'square', 0.08); }
    cheer() { if (this.gate('cheer', 600)) this.noise(0.8, 0.16, 0, 800, 0.35); }
    swoosh() { if (this.gate('swoosh', 150)) this.noise(0.25, 0.2, 0, 700, 0.6); }

    speak(text) {
      if (!this.voice || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'zh-CN'; u.rate = 1.05; u.pitch = 1.1;
        window.speechSynthesis.speak(u);
      } catch (err) { /* 没有 TTS 就静默 */ }
    }
    hush() { if ('speechSynthesis' in window) try { window.speechSynthesis.cancel(); } catch (err) { /* 忽略 */ } }
  }

  YQ.audio = new Audio();
})();
