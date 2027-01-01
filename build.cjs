'use strict';

const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');

const shell = read('shell.html');
for (const marker of ['<!--STYLE-->', '<!--SCRIPTS-->']) {
  if (shell.split(marker).length !== 2) throw new Error(`Expected exactly one ${marker} in shell.html`);
}

// qrcode-generator 1.4.4 ships the copyright and license link without the MIT text.
const licenses = `qrcode-generator
Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

jsQR
${read('node_modules/jsqr/LICENSE')}`;

const scripts = [
  'node_modules/qrcode-generator/qrcode.js',
  'node_modules/jsqr/dist/jsQR.js',
  'protocol.js', 'audio.js', 'camera.js', 'app.js',
].map(file => `<script>\n${read(file).replace(/<\/script/gi, '<\\/script')}\n</script>`).join('\n');

const html = shell.replace(/<!--STYLE-->|<!--SCRIPTS-->/g, marker =>
  marker === '<!--STYLE-->' ? `<style>\n${read('style.css')}\n</style>` :
    `<!--\n${licenses}\n-->\n${scripts}`);
fs.writeFileSync(path.join(__dirname, 'Lightwave.html'), html);
console.log('Built Lightwave.html');

const lab = read('speed.shell.html').replace('<!--LAB-->', () =>
  ['speed.js', 'capture.js', 'speed-ui.js'].map(f => '<script>\n' + read(f) + '\n</script>').join('\n'));
fs.writeFileSync(path.join(__dirname, 'Speed.html'), lab);
console.log('Built Speed.html');

const burst = read('burst.shell.html').replace('<!--BURST-->', () =>
  ['burst-code.js', 'speed.js', 'capture.js', 'burst-ui.js'].map(f => '<script>\n' + read(f) + '\n</script>').join('\n'));
fs.writeFileSync(path.join(__dirname, 'Burst.html'), burst);
console.log('Built Burst.html');
