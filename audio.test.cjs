'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const script = require('node:fs').readFileSync(__dirname + '/audio.js', 'utf8');

function setup(rate, permission) {
  const env = { packets: [], requests: 0, stopped: 0 };
  const stream = { getTracks: () => [{ stop() { env.stopped++; } }] };
  const node = () => ({ connect() {}, disconnect() {} });
  class AudioContext {
    sampleRate = rate;
    currentTime = 0;
    resume() { this.state = 'running'; }
    close() { this.state = 'closed'; }
    createMediaStreamSource() { return node(); }
    createScriptProcessor() { return env.processor = node(); }
    createBuffer(channels, n) {
      const data = new Float32Array(n);
      return { duration: n / rate, getChannelData: () => data };
    }
    createBufferSource() {
      return { ...node(), start(when) {
        env.packets.push({ when, data: this.buffer.getChannelData() });
        queueMicrotask(() => this.onended?.());
      }, stop() {} };
    }
  }
  const sandbox = { AudioContext, navigator: { mediaDevices: {
    async getUserMedia() { env.requests++; await permission; return stream; }
  } } };
  vm.runInNewContext(script, sandbox);
  env.link = sandbox.SoundLink;
  env.feed = data => {
    for (let i = 0; i < data.length; i += 1024) {
      env.processor.onaudioprocess({ inputBuffer: { getChannelData: () => data.subarray(i, i + 1024) } });
    }
  };
  return env;
}

function noise() {
  let seed = 123;
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 31 - 1);
}

for (const rate of [44100, 48000]) test('noisy speaker loopback at ' + rate, async () => {
  const env = setup(rate);
  const heard = [], commands = ['slower', 'faster', 'shift', 'shift'];
  await env.link.enable();
  await Promise.all([env.link.listen(() => assert.fail()), env.link.listen(c => heard.push(c))]);
  assert.equal(env.requests, 1);
  await Promise.all(commands.map(c => env.link.send(c)));
  const random = noise();
  let end = 0;
  for (const { data, when } of env.packets) {
    assert.ok(when >= end);
    end = when + data.length / rate;
    env.feed(new Float32Array(4173));
    env.feed(data.map((x, i) => 0.12 * x + 0.025 * (data[i - 216] || 0) + 0.007 * random()));
  }
  assert.deepEqual(heard, commands);
  env.link.close();
  env.link.close();
  assert.equal(env.stopped, 1);
});

test('rejects noise, sustained tones, missing prefix, wrong timing and corrupted payload', async () => {
  const env = setup(48000), heard = [], random = noise();
  await env.link.listen(c => heard.push(c));
  env.feed(Float32Array.from({ length: 96000 }, random));
  const play = (digits, n = 3840) => {
    for (const d of digits) {
      const f = [900, 1200, 1500, 1800][d];
      env.feed(Float32Array.from({ length: n }, (_, i) => 0.1 * Math.sin(2 * Math.PI * f * i / 48000)));
    }
    env.feed(new Float32Array(4800));
  };
  play('000000000');
  play('023');
  play('031023', 5760);
  play('031020');
  assert.deepEqual(heard, []);
  play('031230');
  assert.deepEqual(heard, ['faster']);
  env.link.close();
});

test('late microphone permission releases tracks and leaves a new session intact', async () => {
  let grant;
  const env = setup(48000, new Promise(resolve => { grant = resolve; }));
  const pending = env.link.listen(() => {});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(env.requests, 1);
  env.link.close();
  env.link.close();
  const next = env.link.listen(() => {});
  grant();
  await assert.rejects(pending, /closed/);
  await next;
  assert.equal(env.stopped, 1);
  env.link.close();
  assert.equal(env.stopped, 2);
});
