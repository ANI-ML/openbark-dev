// Do the Help videos play in the browsers people use? Edge is also what the
// Windows app's window runs on (WebView2). Every file must load, play, seek
// to its middle and draw a real picture.
//   node e2e/help-play.mjs [msedge chrome chromium]
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const dir = resolve("public/help");
const files = readdirSync(dir).filter((f) => f.endsWith(".webm"));
const server = createServer((req, res) => {
  const f = files.find((x) => req.url === `/${x}`);
  if (!f) return res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><body></body>");
  // The whole file whatever was asked for, as the desktop app's own scheme answers.
  const body = readFileSync(join(dir, f));
  res.writeHead(200, { "content-type": "video/webm", "content-length": body.length }).end(body);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;

let bad = 0;
for (const channel of process.argv.slice(2).length ? process.argv.slice(2) : ["chromium"]) {
  const browser = await chromium.launch(channel === "chromium" ? {} : { channel });
  const page = await browser.newPage();
  await page.goto(base);
  console.log(`${channel} ${browser.version()}`);
  for (const f of files) {
    const r = await page.evaluate(async (src) => {
      const v = document.createElement("video");
      const until = (name) =>
        new Promise((ok, no) => {
          setTimeout(() => no(new Error(`no ${name}`)), 20000);
          v.addEventListener(name, ok, { once: true });
          v.addEventListener("error", () => no(new Error(`media error ${v.error?.message}`)), { once: true });
        });
      try {
        v.muted = true;
        // From memory, as the app plays it (components/HelpVideo.tsx).
        v.src = URL.createObjectURL(new Blob([await (await fetch(src)).arrayBuffer()], { type: "video/webm" }));
        document.body.replaceChildren(v);
        await until("loadedmetadata");
        await v.play();
        while (v.currentTime < 1) await new Promise((ok) => setTimeout(ok, 50));
        const seeked = until("seeked");
        v.currentTime = v.duration / 2;
        await seeked;
        const c = document.createElement("canvas");
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        const g = c.getContext("2d");
        g.drawImage(v, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const seen = new Set();
        for (let i = 0; i < d.length; i += 4 * 997) seen.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`);
        const ok = v.videoWidth === 1200 && Math.abs(v.currentTime - v.duration / 2) < 1 && seen.size > 5;
        return { ok, seconds: v.duration, width: v.videoWidth, colours: seen.size };
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    }, `/${f}`);
    if (!r.ok) bad++;
    console.log(`  ${r.ok ? "plays" : "FAILS"}: ${f} ${JSON.stringify(r)}`);
  }
  await browser.close();
}
server.close();
if (bad || !files.length) process.exit(1);
