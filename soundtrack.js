// Original motifs. Notes are MIDI pitches, and a null beat leaves space for the ambience.
function createSoundtrack(button) {
  const scores = {
    wall:     {bpm: 56, voice: 'sine',     notes: [62, null, 69, 74, null, 71, 69, null], air: [480, 900], bass: 38},
    city:     {bpm: 96, voice: 'triangle', notes: [67, 71, 74, null, 76, 74, 71, 69], bells: true, bass: 43},
    palace:   {bpm: 68, voice: 'triangle', notes: [62, 69, 74, null, 76, 69, 66, null], bells: true, bass: 38},
    table:    {bpm: 88, voice: 'triangle', notes: [65, 69, null, 72, 74, null, 69, 67], clink: true, bass: 41},
    robots:   {bpm: 124, voice: 'square',  notes: [60, 72, 67, 75, null, 67, 70, 72], blip: true, bass: 36},
    taxi:     {bpm: 108, voice: 'sine',    notes: [55, 62, 67, null, 62, 69, 67, 62], air: [180, 520], bass: 31},
    ski:      {bpm: 116, voice: 'triangle', notes: [74, 78, 81, null, 83, 81, 78, 76], air: [3000, 700], bass: 50},
    lanes:    {bpm: 76, voice: 'triangle', notes: [67, null, 69, 74, 71, null, 69, 62], bass: 43},
    flight:   {bpm: 64, voice: 'sine',     notes: [57, 64, null, 69, 71, null, 76, null], air: [240, 140], bass: 33},
    reading:  {bpm: 52, voice: 'sine',     notes: [62, null, null, 69, null, null, 66, null], bass: 38},
    farewell: {bpm: 60, voice: 'sine',     notes: [74, 71, 69, null, 66, 64, 62, null], bells: true, bass: 38}
  };
  let ctx, noise, bus, timer, sceneTimer;
  let selected = 'wall', enabled = false, revision = 0;
  const fade = 0.28;

  function envelope(at, attack, length, level) {
    const gain = ctx.createGain();
    gain.connect(bus);
    gain.gain.setValueAtTime(0.00001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.00001, at + length);
    return gain;
  }

  function note(pitch, at, length, volume, voice = 'sine', attack = 0.012) {
    const osc = ctx.createOscillator();
    const gain = envelope(at, attack, length, volume);
    osc.type = voice;
    osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
    osc.connect(gain);
    osc.start(at);
    osc.stop(at + length);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }

  function air([from, to], at, length) {
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = envelope(at, length * 0.35, length, 0.12);
    source.buffer = noise;
    source.loop = true;
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    source.connect(filter).connect(gain);
    source.start(at);
    source.stop(at + length);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }

  function retire() {
    clearTimeout(timer);
    if (!bus) return;
    const previous = bus;
    previous.gain.setTargetAtTime(0, ctx.currentTime, fade / 5);
    setTimeout(() => previous.disconnect(), fade * 1000 + 50);
    bus = null;
  }

  function startScore() {
    retire();
    bus = ctx.createGain();
    bus.gain.setValueAtTime(0, ctx.currentTime);
    bus.gain.setTargetAtTime(0.65, ctx.currentTime, fade / 4);
    bus.connect(ctx.destination);
    const score = scores[selected];
    const beat = 60 / score.bpm;
    let step = 0;
    let next = ctx.currentTime + 0.025;
    function tick() {
      const at = Math.max(next, ctx.currentTime + 0.01);
      const pitch = score.notes[step % score.notes.length];
      if (pitch !== null) {
        const short = score.blip || score.clink;
        note(pitch, at, beat * (short ? 0.48 : 1.3), score.blip ? 0.036 : 0.12, score.voice);
        if (score.bells) note(pitch + 19, at, beat * 0.65, 0.027);
        if (score.blip && step % 2 === 0) note(pitch + 12, at + beat / 2, 0.08, 0.045);
      }
      if (step % 4 === 0) note(score.bass, at, beat * 2.4, 0.09, 'sine', 0.10);
      if (score.clink && step % 4 === 2) {
        note(91, at, 0.16, 0.052);
        note(99, at + 0.09, 0.12, 0.031);
      }
      if (score.air && step % 4 === 0) air(score.air, at, beat * 2.7);
      step++;
      next = at + beat;
      timer = setTimeout(tick, Math.max(0, (next - ctx.currentTime - 0.06) * 1000));
    }
    tick();
  }

  function select(name) {
    if (name === selected || !scores[name]) return;
    selected = name;
    clearTimeout(sceneTimer);
    if (enabled && ctx?.state === 'running') sceneTimer = setTimeout(startScore, 120);
  }

  function setEnabled(value) {
    enabled = value;
    button.textContent = value ? '♫ Sound on' : '♫ Sound off';
    button.setAttribute('aria-pressed', String(value));
  }

  function stop() {
    revision++;
    clearTimeout(sceneTimer);
    setEnabled(false);
    retire();
    if (ctx) ctx.suspend().catch(() => {});
  }

  async function play() {
    if (enabled) return;
    const request = ++revision;
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      setEnabled(true);
      await ctx.resume();
      if (revision === request) startScore();
    } catch {
      if (revision !== request) return;
      stop();
      button.textContent = 'Audio unavailable';
    }
  }

  button.onclick = () => enabled ? stop() : play();
  document.addEventListener('visibilitychange', () => { if (document.hidden && enabled) stop(); });
  return {select, play};
}
