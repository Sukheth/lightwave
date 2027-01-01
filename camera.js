(() => {
  'use strict';

  let active = null;
  let detector;
  let context;
  let pending = Promise.resolve();

  async function decode(source) {
    const width = source.videoWidth ?? source.naturalWidth ?? source.width;
    const height = source.videoHeight ?? source.naturalHeight ?? source.height;
    if (!width || !height || source.readyState < 2) return null;

    if (detector === undefined) {
      try {
        detector = new globalThis.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }
    if (detector) {
      try {
        const codes = await detector.detect(source);
        if (codes[0]?.rawValue != null) return codes[0].rawValue;
      } catch (error) {
        // Some browsers expose the API without a working QR backend.
        if (error.name === 'NotSupportedError') detector = null;
      }
    }

    // Preserve the entire perspective-distorted symbol, including its quiet zone.
    // Bound pixel work on high-resolution phones and reuse the readback buffer.
    const scale = Math.min(1, 1600 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    context ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const canvas = context.canvas;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    context.fillStyle = 'white';
    context.fillRect(0, 0, w, h);
    context.drawImage(source, 0, 0, w, h);
    const pixels = context.getImageData(0, 0, w, h);
    return globalThis.jsQR(pixels.data, w, h, { inversionAttempts: 'attemptBoth' })?.data ?? null;
  }

  // Serialize manual reads with camera reads, even across a stop/start.
  function read(source) {
    const result = pending.then(() => decode(source));
    pending = result.catch(() => {});
    return result;
  }

  function release(stream) {
    for (const track of stream.getTracks()) track.stop();
  }

  function stop() {
    const session = active;
    active = null;
    if (!session) return;
    const { video, stream, timer } = session;
    clearTimeout(timer);
    if (!stream) return;
    release(stream);
    if (video.srcObject === stream) {
      video.pause();
      video.srcObject = null;
    }
  }

  async function start(video, onFrame, onError) {
    stop();
    const session = { video };
    active = session;

    function fail(error) {
      if (active !== session) return;
      stop();
      if (onError) onError(error);
      else console.error(error);
    }

    let lastTime = -1;
    async function scan() {
      if (active !== session) return;
      const began = performance.now();
      try {
        if (video.readyState >= 2 && video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          const text = await read(video);
          if (active === session && text !== null) await onFrame(text);
        }
      } catch (error) {
        if (active === session) {
          if (onError) onError(error);
          else console.error(error);
        }
      }
      if (active === session) {
        // Cap at 12 scans/s and yield between expensive software decodes.
        session.timer = setTimeout(scan, Math.max(8, 84 - (performance.now() - began)));
      }
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access requires HTTPS or localhost and a supported browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      });
      if (active !== session) {
        release(stream);
        return;
      }
      session.stream = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => fail(new Error('Camera stream ended.')), { once: true });
      }
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (active === session) void scan();
    } catch (error) {
      if (active !== session) return;
      stop();
      throw error;
    }
  }

  globalThis.Optics = { start, stop, read };
})();
