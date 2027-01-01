(() => {
  'use strict';

  const LIMIT = 1_000_000, CHUNK = 200, MAX_NAME = 255;
  const countFor = size => Math.max(1, Math.ceil(size / CHUNK));
  const encode = bytes => btoa(String.fromCharCode(...bytes));
  const decode = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
  const validSize = n => Number.isInteger(n) && n >= 0 && n <= LIMIT;
  const validName = name => name && name !== '.' && name !== '..' &&
    !/[\/\\\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(name);

  // Local HTTP pages may lack SubtleCrypto. FIPS 180-4 SHA-256 for
  // bounded inputs (the bit length always fits in the low 32 bits).
  function localDigest(bytes) {
    const k = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    const state = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
      0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
    const padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64);
    padded.set(bytes);
    padded[bytes.length] = 128;
    const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 4, bytes.length * 8);
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    const w = new Uint32Array(64);
    for (let offset = 0; offset < padded.length; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15], y = w[i - 2];
        w[i] = w[i - 16] + (r(x,7) ^ r(x,18) ^ (x >>> 3)) +
          w[i - 7] + (r(y,17) ^ r(y,19) ^ (y >>> 10));
      }
      let [a,b,c,d,e,f,g,h] = state;
      for (let i = 0; i < 64; i++) {
        const t = h + (r(e,6) ^ r(e,11) ^ r(e,25)) + ((e & f) ^ (~e & g)) + k[i] + w[i];
        const u = (r(a,2) ^ r(a,13) ^ r(a,22)) + ((a & b) ^ (a & c) ^ (b & c));
        h = g; g = f; f = e; e = (d + t) | 0;
        d = c; c = b; b = a; a = (t + u) | 0;
      }
      [a,b,c,d,e,f,g,h].forEach((x, i) => { state[i] += x; });
    }
    state.forEach((x, i) => view.setUint32(i * 4, x));
    return padded.subarray(0, 32);
  }

  async function digest(bytes) {
    const subtle = globalThis.crypto?.subtle;
    return encode(subtle ? new Uint8Array(await subtle.digest('SHA-256', bytes)) : localDigest(bytes));
  }

  async function create(file) {
    if (!validSize(file.size)) throw new RangeError('File must be at most 1,000,000 bytes');
    const name = file.name || 'download';
    const utf8 = new TextEncoder().encode(name);
    if (!validName(name) || utf8.length > MAX_NAME) throw new Error('Invalid or too long filename');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length !== file.size) throw new Error('File size changed');
    const count = countFor(bytes.length), id = await digest(bytes);
    const prefix = ['LW1', id, bytes.length, encode(utf8)].join(':');
    return { count, id, frame(i) {
      if (!Number.isInteger(i) || i < 0 || i >= count) throw new RangeError('Invalid frame index');
      return prefix + ':' + i + ':' + encode(bytes.subarray(i * CHUNK, (i + 1) * CHUNK));
    }};
  }

  function draw(canvas, frame) {
    const qr = globalThis.qrcode(0, 'M');
    qr.addData(frame, 'Byte');
    qr.make();
    const n = qr.getModuleCount(), scale = Math.round(850 / (n + 8));
    canvas.width = canvas.height = (n + 8) * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (qr.isDark(y, x)) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
      }
    }
  }

  function parse(frame) {
    if (typeof frame !== 'string' || frame.length > 672) return null;
    const fields = frame.split(':');
    if (fields.length !== 6 || fields[0] !== 'LW1') return null;
    const [, id, length, filename, index, payload] = fields;
    const size = Number(length), i = Number(index), count = countFor(size);
    if (!validSize(size) || String(size) !== length || !Number.isInteger(i) ||
        String(i) !== index || i < 0 || i >= count || id.length !== 44) return null;
    try {
      const hash = decode(id), utf8 = decode(filename), chunk = decode(payload);
      if (hash.length !== 32 || utf8.length > MAX_NAME ||
          chunk.length !== Math.min(CHUNK, size - i * CHUNK) ||
          encode(hash) !== id || encode(utf8) !== filename || encode(chunk) !== payload) return null;
      const name = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(utf8);
      return validName(name) ? {id, name, size, count, i, chunk} : null;
    } catch {
      return null;
    }
  }

  class Receiver {
    async accept(frame) {
      const part = parse(frame);
      if (!part) return null;
      const {id, name, size, count, i, chunk} = part;
      if (!this.meta) {
        this.meta = {id, name, size, count};
        this.data = new Uint8Array(size);
        this.seen = new Uint8Array(count);
        this.received = 0;
      }
      if (id !== this.meta.id || name !== this.meta.name || size !== this.meta.size) return null;
      const fresh = !this.seen[i];
      if (fresh) {
        this.data.set(chunk, i * CHUNK);
        this.seen[i] = 1;
        this.received++;
      } else if (chunk.some((byte, j) => byte !== this.data[i * CHUNK + j])) {
        return null;
      }
      const result = {...this.meta, received: this.received, fresh};
      if (this.received === count) {
        this.verification ??= digest(this.data);
        if (await this.verification !== id) throw new Error('SHA-256 integrity check failed');
        result.bytes = this.data.slice();
      }
      return result;
    }
  }

  globalThis.Wire = {create, draw, Receiver};
})();
