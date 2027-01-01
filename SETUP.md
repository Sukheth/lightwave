# Lightwave on Android

From the Lightwave directory, run `npm ci` if dependencies are missing, then run
`node build.cjs`. The resulting `Lightwave.html` contains the app and both QR libraries.

1. Connect the computer and phone to the same trusted Wi-Fi. Run `node setup.cjs`.
   If it picks the wrong network, use `node setup.cjs --host 192.168.1.20` with
   the computer’s actual Wi-Fi IPv4 address.
2. Scan the terminal QR code or enter the printed URL in Android Chrome.
   Anyone who can reach that address on port 8881 can download the app while
   the server runs. It serves only the built file and accepts no uploads.
3. Once the download finishes, press Ctrl+C on the computer. Open
   `Lightwave.html` from Downloads in Chrome and allow camera access when prompted.
   Keep the file for offline use. You can also copy it over USB.

## If Chrome blocks the camera

Plain HTTP on a LAN address is for downloading. Some Android file viewers also
restrict camera access. With USB debugging enabled and the phone authorized for
ADB, run `node setup.cjs --host 127.0.0.1` on the computer. In another terminal
run `adb reverse tcp:8881 tcp:8881`. Open
`http://127.0.0.1:8881/Lightwave.html` in Chrome on the phone. Keep the server
and USB connection active for reloads. When finished, stop the server and run
`adb reverse --remove tcp:8881`.

Alternatively, serve the file inline from a trusted HTTPS origin with a certificate
the phone accepts.
