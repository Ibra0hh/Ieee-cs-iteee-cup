/* The correct / wrong sound. Used by the audience screen and by the sound page; control only draws the buttons. */
self.Cue = (name) => { // name: where this device remembers its on / off
  const custom = {}; // sounds/correct.wav and sounds/wrong.wav; the tones below play only if a file did not load
  let ctx, out, allowed = false, muted = Cup.store.get(name) === '1';
  function tone(freq, start, dur, type, peak) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + start;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + .012);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + .05);
  }
  return {
    get muted() { return muted; },
    get ready() { return allowed; }, // the browser allows sound only after one press on the page
    get gain() { return out ? out.gain.value : null; },
    // call on load to find out, and again on a press; onReady fires once sound is allowed
    start(onReady) {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
        out = ctx.createGain(); out.gain.value = muted ? 0 : 1; out.connect(ctx.destination);
        const check = () => { if (!allowed && ctx.state === 'running') { allowed = true; onReady(); } };
        ctx.onstatechange = check; check();
        const load = (t, tries) => fetch('sounds/' + t + '.wav').then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b)).then((b) => { custom[t] = b; })
          .catch(() => { if (tries) setTimeout(load, 3000, t, tries - 1); });
        load('correct', 20); load('wrong', 20);
      }
      ctx.resume();
    },
    mute(on) { muted = !!on; Cup.store.set(name, muted ? '1' : '0'); if (out) out.gain.value = muted ? 0 : 1; }, // cuts a cue that is already playing
    play(type) {
      if (!allowed || muted) return;
      ctx.resume();
      if (custom[type]) { const s = ctx.createBufferSource(); s.buffer = custom[type]; s.connect(out); s.start(); return; }
      if (type === 'correct') [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { tone(f, i * .085, i === 3 ? .9 : .3, 'triangle', .5); tone(f * 2, i * .085, .25, 'sine', .12); });
      else [0, .26].forEach((s) => { const d = s ? .62 : .2; tone(147, s, d, 'sawtooth', .34); tone(155.5, s, d, 'square', .2); });
    },
  };
};
// a sound button: st is on, off (mute), wait (needs one press on that device) or none (not connected)
Cue.paint = (b, label, st) => {
  if (b.dataset.st === st) return;
  b.dataset.st = st; b.disabled = st === 'none'; b.setAttribute('aria-pressed', st === 'off');
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor"/>' + (st === 'on' ? '<path d="M16.5 8.5a5 5 0 0 1 0 7M19.3 5.7a9 9 0 0 1 0 12.6"/>' : '<path d="M17 9l5 6M22 9l-5 6"/>') + '</svg><span><small></small><b></b></span>';
  b.querySelector('small').textContent = label; b.querySelector('b').textContent = { on: 'شغّال', off: 'ميوت', wait: 'بدّه كبسة', none: 'مش متصل' }[st];
};