'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const qrcode = require('qrcode-generator');

const addresses = Object.values(os.networkInterfaces()).flat()
  .filter(entry => entry.family === 'IPv4' && !entry.internal)
  .map(entry => entry.address);
const args = process.argv.slice(2);
const host = args.length === 0 ? addresses[0] :
  args.length === 2 && args[0] === '--host' ? args[1] : undefined;
if (!host || ![...addresses, '127.0.0.1'].includes(host)) {
  console.error('Usage: node setup.cjs [--host LOCAL_IPV4_ADDRESS]');
  console.error('Available addresses:', ...addresses, '127.0.0.1');
  process.exit(1);
}

const file = path.join(__dirname, 'Lightwave.html');
if (!fs.existsSync(file)) {
  console.error('Run node build.cjs first.');
  process.exit(1);
}
const html = fs.readFileSync(file);
const local = host === '127.0.0.1';
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
  }
  if (req.url !== '/' && req.url !== '/Lightwave.html') {
    return res.writeHead(404).end();
  }
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Disposition': `${local ? 'inline' : 'attachment'}; filename="Lightwave.html"`,
    'Content-Length': html.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(html);
});
server.on('error', error => {
  console.error(`Cannot serve Lightwave on ${host}:8881 (${error.message})`);
  process.exitCode = 1;
});
server.listen(8881, host, () => {
  const url = `http://${host}:8881/Lightwave.html`;
  if (local) {
    console.log('Run adb reverse tcp:8881 tcp:8881 and open', url, 'in Android Chrome.');
  } else {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    console.log('On the same trusted Wi-Fi, scan to download or visit', url);
    console.log(qr.createASCII(1, 4));
    console.log('Open the downloaded Lightwave.html in Android Chrome for offline use.');
    console.log('If camera access is blocked, see SETUP.md for localhost or trusted HTTPS.');
  }
  console.log('Press Ctrl+C to stop serving.');
});
