;(() => {
  'use strict';
  const tones = [900, 1200, 1500, 1800];
  const prefix = '031';
  const codes = { slower: '023', faster: '230', shift: '302' };
  const symbol = 0.080;

  function packet(ctx, command) {
    const digits = prefix + codes[command];
    const rate = ctx.sampleRate;
    const n = Math.round(rate * symbol);
    const buffer = ctx.createBuffer(1, digits.length * n, rate);
    const samples = buffer.getChannelData(0);
    for (let k = 0; k < digits.length; k++) {
      const step = 2 * Math.PI * tones[digits[k]] / rate;
      for (let i = 0; i < n; i++) {
        const ramp = Math.min(1, Math.min(i, n - 1 - i) / (rate * 0.008));
        samples[k * n + i] = 0.16 * ramp * Math.sin(i * step);
      }
    }
    return buffer;
  }

  function detector(rate, emit) {
    // Measure narrow-band power over 20 ms, advancing by 10 ms per decision.
    const hop = Math.round(rate / 100);
    const frame = new Float32Array(2 * hop);
    const coeff = tones.map(f => 2 * Math.cos(2 * Math.PI * f / rate));
    let used = 0, tick = 0, previous = -1, run = 0;
    let word = '', start = 0;

    function classify() {
      let energy = 0;
      for (const x of frame) energy += x * x;
      if (energy < frame.length * 1e-7) return -1;
      let best = -1, peak = 0;
      for (let j = 0; j < coeff.length; j++) {
        let a = 0, b = 0;
        for (let i = 0; i < frame.length; i++) {
          const v = frame[i] + coeff[j] * a - b;
          b = a;
          a = v;
        }
        const power = a * a + b * b - coeff[j] * a * b;
        if (power > peak) { peak = power; best = j; }
      }
      // Require one tone to explain most of the total microphone power.
      return 2 * peak > 0.60 * energy * frame.length ? best : -1;
    }

    function advance(tone) {
      tick++;
      run = tone === previous ? run + 1 : 1;
      previous = tone;
      if (run !== 3 || tone < 0) return;
      const digit = String(tone);
      const expected = start + word.length * symbol * rate / hop;
      if (word && Math.abs(tick - expected) > 2.5) word = '';
      if (!word) start = tick;
      word += digit;
      for (const command of Object.keys(codes)) {
        const full = prefix + codes[command];
        if (word === full) {
          word = '';
          emit(command);
          return;
        }
        if (full.startsWith(word)) return;
      }
      word = digit === prefix[0] ? digit : '';
      if (word) start = tick;
    }

    return samples => {
      for (let i = 0; i < samples.length; i++) {
        frame[used++] = samples[i];
        if (used === frame.length) {
          const tone = classify();
          frame.copyWithin(0, hop);
          used = hop;
          advance(tone);
        }
      }
    };
  }

  let current;
  function session() {
    if (!current) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) throw new Error('Web Audio is unavailable');
      current = { ctx: new Context(), playing: new Set() };
    }
    return current;
  }

  async function resume(s) {
    if (s.ctx.state !== 'running') await s.ctx.resume();
    if (s !== current) throw new Error('Audio closed');
  }

  async function enable() {
    await resume(session());
  }

  function stopInput(s) {
    if (s.processor) {
      s.processor.onaudioprocess = null;
      s.processor.disconnect();
    }
    s.source?.disconnect();
    s.stream?.getTracks().forEach(track => track.stop());
    s.processor = s.source = s.stream = null;
  }

  async function startInput(s) {
    await resume(s);
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone requires HTTPS or localhost');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    if (s !== current) {
      stream.getTracks().forEach(track => track.stop());
      throw new Error('Audio closed');
    }
    s.stream = stream;
    const feed = detector(s.ctx.sampleRate, cmd => {
      if (s === current) s.callback(cmd);
    });
    s.source = s.ctx.createMediaStreamSource(stream);
    // A silent output keeps the graph pulling without a separate worklet URL.
    s.processor = s.ctx.createScriptProcessor(1024, 1, 1);
    s.processor.onaudioprocess = event => feed(event.inputBuffer.getChannelData(0));
    s.source.connect(s.processor);
    s.processor.connect(s.ctx.destination);
  }

  async function listen(onCommand) {
    if (typeof onCommand !== 'function') throw new TypeError('Expected a command callback');
    const s = session();
    s.callback = onCommand;
    if (!s.input) {
      s.input = startInput(s).catch(error => {
        stopInput(s);
        s.input = null;
        throw error;
      });
    } else if (s.processor) await resume(s);
    return s.input;
  }

  async function send(command) {
    if (typeof command !== 'string' || !Object.hasOwn(codes, command)) throw new TypeError('Unknown command');
    const s = session();
    await resume(s);
    if (s !== current) return;
    const source = s.ctx.createBufferSource();
    source.buffer = packet(s.ctx, command);
    source.connect(s.ctx.destination);
    const when = Math.max(s.ctx.currentTime, s.next || 0);
    return new Promise((resolve, reject) => {
      function finish() {
        source.onended = null;
        source.disconnect();
        s.playing.delete(cancel);
        resolve();
      }
      function cancel() {
        source.stop();
        finish();
      }
      source.onended = finish;
      s.playing.add(cancel);
      try {
        source.start(when);
        s.next = when + source.buffer.duration + 0.080;
      } catch (error) {
        reject(error);
        finish();
      }
    });
  }

  function close() {
    const s = current;
    current = null;
    if (!s) return;
    stopInput(s);
    for (const cancel of s.playing) cancel();
    return s.ctx.close();
  }

  globalThis.SoundLink = { listen, enable, send, close };
})();
