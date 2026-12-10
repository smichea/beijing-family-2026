// The excerpts are mixed to a common loudness. Keep the quiet reading scenes softer.
function createSoundtrack(button) {
  const scenes = {
    wall: 'river', palace: 'second-spring', lanes: 'rain-on-plantains',
    city: 'pop-pipa', flight: 'guzheng-morning', farewell: 'second-spring',
    robots: 'machines', taxi: 'machines', ski: 'snow-tracks',
    table: 'at-the-table', reading: 'guzheng-morning'
  };
  const positions = new Map();
  const fade = 0.85;
  const fadingSources = new Set();
  let ctx, current, pending, timer;
  let selected = 'wall', enabled = false;

  function volume() {
    return selected === 'reading' ? 0.42 : 0.85;
  }

  function retire(duration) {
    if (!current) return;
    const {source, gain, name, started, offset} = current;
    const now = ctx.currentTime;
    positions.set(name, (offset + now - started) % source.buffer.duration);
    const level = gain.gain.value;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(level, now);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    fadingSources.add(source);
    source.stop(now + duration);
    current = null;
  }

  function setEnabled(value) {
    enabled = value;
    button.textContent = value ? '♫ Sound on' : '♫ Sound off';
    button.setAttribute('aria-pressed', String(value));
  }

  function stop() {
    clearTimeout(timer);
    pending?.abort();
    pending = null;
    setEnabled(false);
    retire(0);
    for (const source of fadingSources) source.stop();
    if (ctx) ctx.suspend().catch(() => {});
  }

  function unavailable() {
    stop();
    button.textContent = 'Audio unavailable · retry';
  }

  async function update() {
    if (!enabled || ctx.state !== 'running') return;
    const name = scenes[selected];
    if (current?.name === name) {
      current.gain.gain.setTargetAtTime(volume(), ctx.currentTime, 0.18);
      return;
    }
    const request = new AbortController();
    pending = request;
    try {
      const response = await fetch('audio/' + name + '.mp3', {signal: request.signal});
      if (!response.ok) throw new Error('Recording unavailable');
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (request.signal.aborted || !enabled || scenes[selected] !== name) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const offset = positions.get(name) || 0;
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain).connect(ctx.destination);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume(), now + (current ? fade : 0.16));
      source.onended = () => {
        fadingSources.delete(source);
        source.disconnect();
        gain.disconnect();
      };
      source.start(now, offset);
      retire(fade);
      current = {name, source, gain, started: now, offset};
    } catch {
      if (!request.signal.aborted) unavailable();
    } finally {
      if (pending === request) pending = null;
    }
  }

  function select(scene) {
    if (!scenes[scene] || selected === scene) return;
    const previousTrack = scenes[selected];
    selected = scene;
    if (!enabled || ctx.state !== 'running') return;
    if (previousTrack === scenes[scene] && pending) return;
    pending?.abort();
    clearTimeout(timer);
    timer = setTimeout(update, 170);
  }

  async function play() {
    if (enabled) return;
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      setEnabled(true);
      await ctx.resume();
      if (enabled && !pending && !current) {
        clearTimeout(timer);
        update();
      }
    } catch {
      unavailable();
    }
  }

  button.onclick = () => enabled ? stop() : play();
  document.addEventListener('visibilitychange', () => { if (document.hidden && enabled) stop(); });
  return {select, play};
}
