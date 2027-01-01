# Lightwave

Send a file from a laptop screen to a phone camera. The laptop displays a changing pattern of black and white cells. The phone reads the cells, recovers missing data and checks the file before you save it.

**No APK or pairing required.** Once both pages are loaded, the transfer can run with Wi-Fi and Bluetooth off.

> **Privacy and safety**
> Anyone who can see the pattern can copy the file. Lightwave checks for transmission errors but does not encrypt files or authenticate senders. Use non-sensitive files and only open files you trust. Avoid these apps if you are sensitive to rapidly changing patterns.

## Try Burst

[Download the repository ZIP](https://github.com/Sukheth/lightwave/archive/refs/heads/main.zip) and extract it, or clone it with Git. The three standalone HTML apps are included. No build step is needed to try them.

1. **Laptop** — Open [Burst.html](Burst.html) from the extracted folder in a browser. Leave the rate at 30 fps.
2. **Phone** — Open the same app over trusted HTTPS. To get a temporary link, install Node.js and [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/), then run the following in the extracted folder.

   ```sh
   node camera-link.cjs --burst
   ```

3. Open the printed URL in your phone browser. Tap **Start camera** and grant camera access. The link serves only the app. Anyone with the link can load it for up to one hour. Press Ctrl+C to stop the tunnel.
4. On the laptop, select **Try 1 MB sample** or choose a file up to 8,000,000 bytes. Click **Start transfer**.
5. Hold the phone sideways with all four green corners visible. Let the pattern fill about 80% of the camera view. Once the phone shows **SHA-256 verified**, tap **Save file**. Click the laptop pattern or press Escape to stop.

If progress stalls, steady the phone and reduce glare. Try 20 fps on the next attempt. Cancel and restart the receiver before changing files. See [phone setup](SETUP.md) for camera permission issues and alternatives to a tunnel.

## Choose an app

| App | Use it for | Temporary phone link command |
| --- | --- | --- |
| [Burst.html](Burst.html) | File transfer with error recovery | `node camera-link.cjs --burst` |
| [Speed.html](Speed.html) | A 21-second [optical speed test](#optical-speed-test) | `node camera-link.cjs --speed` |
| [Lightwave.html](Lightwave.html) | The [original QR prototype](#original-qr-prototype) with optional audio feedback | `node camera-link.cjs` |

## Performance

In a 1080p phone camera test at 30 fps, the 6 px binary pattern yielded **1.65 Mbps of error-free test blocks** over a three-second interval. The camera recovered 76 unique frames out of 90 scheduled. This benchmark uses known patterns. File transfers also pay for packet headers, error recovery and verification.

For actual file throughput, tap **Copy stats** after a Burst transfer. Timing runs from the first useful capture through verification and excludes setup and saving. The stats omit file names and contents. Single-capture transfers have no speed estimate.

## Burst file transfer

Each display frame has 60 tiles of 36 × 32 binary cells, yielding 8,640 bytes before framing. Two 72-byte packets per tile each contain a four-byte session tag, four-byte envelope length, 60-byte coded payload and CRC-32. Each group of up to 32 source packets starts with systematic packets, followed by Cauchy erasure redundancy. The receiver solves groups independently over GF(256). SHA-256 covers the filename length, filename and original bytes. The theoretical ceiling at 30 fps is 216,000 payload bytes/s before capture losses and recovery overhead. This mode uses no audio.

Run `npm run test:burst` for codec and simulated-camera tests. They require no real camera. Synthetic camera timing includes test harness overhead.

## Optical speed test

Open Speed.html on the computer. On the phone use Speed.html#scan under trusted HTTPS. For a temporary URL run `node camera-link.cjs --speed` with cloudflared installed. Anyone with that URL can load the app while the process runs (one hour maximum). Stop with Ctrl+C. It serves only the measurement app. No camera footage or scores are uploaded.

Use Optical Lab 03 on both devices. Start at 15 fps on the laptop and 1080p on the phone. Keep all corner markers visible, ideally with the phone in landscape on a stand. Repeat at 10 fps, then change camera mode. Record sender rate separately. Save measurements on the phone after each 21-second run. Avoid rapidly changing patterns if sensitive to them.

Each three-second mode uses a distinct, deterministic bit pattern per frame, on 60 tiles. At least two of six checksummed copies must agree. Conflicting valid copies invalidate the scan. The labels carry a 13-bit sequence and mode plus the selected sender rate. Each tile has green registration markers and gray reference patches. The decoder checks groups of up to 256 bits per tile and per layer using the known source. Repeated IDs score once, unreadable frames score zero. Clean bits divided by three seconds measures the optical test only. There is no actual file, audio exchange, error correction or retransmission in this test. Browser scaling and camera processing affect scores. Run `npm run test:speed` for the synthetic camera tests.

## Original QR prototype

Open **Lightwave.html** directly in a browser. No installation or server is needed for the self-test. For a real transfer, open the same file on both devices. See [phone setup](SETUP.md) for the optional download helper, USB and camera access.

1. On the phone choose **Receive → Start camera**. On the laptop choose **Send a sample note**. Hold the entire code in the camera view, including its white border. Click the code to expand it.
2. The sender repeats until you remove the file. On the phone choose **Save file** after verification. Keep the tab open while receiving. Switching modes or resetting discards partial data.
3. Optional experiment — turn on **Audio feedback** on the laptop. Tap **Slower**, **Shift timing** or **Faster** on the phone and check the laptop's last cue. Shift delays the next change by one animation callback. It does not synchronize the device clocks. Auto pace needs a live camera and at least eight frames. For a short test use a 10 KB file.

### QR limits

One file up to 1,000,000 bytes, 255 UTF-8 filename bytes. Each QR carries 200 raw bytes or less, the frame index, name, byte count and SHA-256. At the default four frames per second the ceiling is 800 bytes/s before missed scans, so a 1 MB pass takes at least 20 minutes 50 seconds. A single missed frame may require another pass. This build uses standard QR with medium error correction, not the higher-density Cimbar codec. There is no fountain coding.

The receiver locks to the first valid Lightwave file. SHA-256 detects accidental changes to the contents. Anyone with a camera can copy the file and a nearby speaker can change speed. Use non-sensitive test data. The app has no network requests and does not persist camera or microphone recordings.

Auto pace estimates gaps in the sequence across at least four seconds of reads. It requests a slowdown at 15% loss or above, and an increase after eight consecutive transitions without loss below eight observed frames per second. It cannot respond during complete signal loss. It does not confirm cue delivery. For testing, alternate fixed and automatic runs with the same file, phone position and lighting. Measure from the first displayed code to verification, including all passes. The receiver's timer starts only at the first successful read.

## Development

Use Node 22+ and run `npm ci`, then `npm run build` after source edits. The build produces all three standalone HTML files. Lightwave.html embeds the two runtime QR libraries and license notices. Development tests use Playwright Core. Run `npx playwright-core install chromium` or set CHROME_PATH to a local Chromium executable, then `npm test`. Tests simulate camera and audio, so physical-device checks remain necessary.
