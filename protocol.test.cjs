// Run with node --test protocol.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const jsQR = require('jsqr');
globalThis.qrcode = require('qrcode-generator');
require('./protocol.js');

const data = n => Uint8Array.from({length: n}, (_, i) => i * 79 + 3);
const file = (n, name = '旅 🌊.bin') => new File([data(n)], name);

// Rasterize the actual draw calls into a monochrome RGBA canvas.
function scan(frame) {
  const canvas = {
    getContext() {
      const width = this.width;
      assert.equal(width, this.height);
      assert.ok(Math.abs(width - 850) < 75);
      this.pixels = new Uint8ClampedArray(width * width * 4);
      const pixels = new Uint32Array(this.pixels.buffer);
      return {
        fillRect(x, y, w, h) {
          const white = this.fillStyle === '#fff';
          if (!white) {
            assert.ok(x >= 4*w && y >= 4*h && x + 5*w <= width && y + 5*h <= width);
          }
          for (let j = y; j < y + h; j++) {
            pixels.fill(white ? 0xffffffff : 0xff000000, j * width + x, j * width + x + w);
          }
        }
      };
    }
  };
  Wire.draw(canvas, frame);
  const result = jsQR(canvas.pixels, canvas.width, canvas.height);
  assert.equal(result?.data, frame);
  return result.data;
}

test('real QR roundtrip, out of order, duplicate, unrelated and missing frames', async () => {
  const tx = await Wire.create(file(407)), rx = new Wire.Receiver();
  assert.equal(tx.count, 3);
  const frames = [0, 1, 2].map(i => scan(tx.frame(i)));
  const first = await rx.accept(frames[2]);
  assert.deepEqual(first, {id: tx.id, name: '旅 🌊.bin', size: 407, count: 3, received: 1, fresh: true});
  assert.deepEqual(await rx.accept(frames[2]), {...first, fresh: false});
  for (const other of [file(405), file(407, 'other')]) {
    assert.equal(await rx.accept((await Wire.create(other)).frame(0)), null);
  }
  assert.deepEqual(await rx.accept(frames[0]), {...first, received: 2});
  const [done, duplicate] = await Promise.all([rx.accept(frames[1]), rx.accept(frames[1])]);
  assert.deepEqual(done.bytes, data(407));
  assert.equal(duplicate.fresh, false);
  assert.deepEqual(duplicate.bytes, data(407));
});

test('empty QR and maximum length filename QR', async () => {
  for (const n of [0, 200]) {
    const tx = await Wire.create(file(n, 'a'.repeat(255)));
    assert.equal(tx.count, 1);
    assert.deepEqual((await new Wire.Receiver().accept(scan(tx.frame(0)))).bytes, data(n));
  }
});

test('bounds, malformed input and corrupted payload', async () => {
  await assert.rejects(Wire.create(file(1000001)), RangeError);
  const tx = await Wire.create(file(201)), rx = new Wire.Receiver();
  for (const i of [-1, 2, 0.5]) assert.throws(() => tx.frame(i), RangeError);
  const fields = tx.frame(0).split(':');
  const replace = (i, value) => fields.map((v, j) => j === i ? value : v).join(':');
  for (const bad of [null, 5, 'x'.repeat(10000), 'https://example.org', replace(1, '!'),
    replace(2, '1000001'), replace(2, '-1'), replace(3, btoa('../evil')), replace(3, '/w=='),
    replace(4, '2'), replace(4, '00'), replace(5, 'AA=='), tx.frame(1) + ':']) {
    assert.equal(await rx.accept(bad), null);
  }
  await rx.accept(tx.frame(0));
  await assert.rejects(rx.accept(tx.frame(1).slice(0, -4) + 'AA=='), /SHA-256/);
});

test('local HTTP fallback matches Node SHA-256 and transfers maximum file', async () => {
  const context = {TextEncoder, TextDecoder, btoa, atob, Uint8Array};
  vm.runInNewContext(readFileSync(require.resolve('./protocol.js'), 'utf8'), context);
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000000]) {
    const tx = await context.Wire.create(file(n));
    assert.equal(tx.id, createHash('sha256').update(data(n)).digest('base64'));
    const rx = new context.Wire.Receiver();
    let result;
    for (let i = tx.count - 1; i >= 0; i--) result = await rx.accept(tx.frame(i));
    assert.deepEqual(result.bytes, data(n));
  }
});
