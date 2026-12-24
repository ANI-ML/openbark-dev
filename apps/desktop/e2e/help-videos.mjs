// Record the in-app help videos by driving the real app with captions and a
// visible pointer: target/help-video-raw/<topic>.webm (light theme) and
// <topic>-dark.webm (dark theme; Help picks it in dark mode). Then
// e2e/help-encode.mjs makes the small files the app ships (public/help).
//
// Run against a demo server with demo data, never a clinic's own (see
// docs/guide/README.md for the recipe, its neutral C:/OpenBark-demo paths and
// the seeded patients the topics expect):
//   OPENBARK_URL=http://localhost:4318 HELP_THEME=light node e2e/help-videos.mjs [topic ...]
// The "hub" and "sync" topics need two demo servers built with
// OPENBARK_SYNC_PREVIEW: OPENBARK_URL is the clinic computer that becomes the
// hub, OPENBARK_SYNC_URL a second computer that joins it, both fresh, with one
// synthetic visit on the first. Record them together, hub before sync.
// "make-template" needs a fresh demo without a team; "templates" a fresh one
// too (it makes its own team). scripts/ci/help-videos.sh starts them all.
// HELP_THEME is light (default) or dark. Topics share state in order (record
// adds Pepper's recheck that patients opens, review signs Mochi's consult that
// documents uses, team adds the first member), so reset the demo between the
// light and dark passes.
// The "record" topic plays FAKE_MIC (a WAV) as the microphone: the whole
// consult is captured, so give it a copy of smoke.wav with a few seconds of
// silence at the end (the browser loops the file).
//
// While recording it scans the page for anything that would show this
// computer's own paths (the user name, AppData, temp folders) and fails the
// topic if it finds one; it refuses to start if the server's folders aren't
// neutral. Drafts the videos show are checked too: a cut-off line or a note
// that's mostly "Not discussed" fails the topic. So does a caption that runs
// off the window or under a message. When each caption was shown goes in
// target/help-video-raw/<name>.json, for the frames to check.
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
const OLD_NAV = ["record", "patients", "templates", "models", "settings", "help"]; // nav by name (data-nav, ADR-0027)

const base = process.env.OPENBARK_URL ?? "http://localhost:4318";
const joiner = process.env.OPENBARK_SYNC_URL ?? "http://localhost:4319";
const outDir = resolve("../../target/help-video-raw");
const tmpDir = resolve("../../target/help-video-tmp");
const fakeMic = resolve(process.env.FAKE_MIC ?? "../../packages/eval/fixtures/audio/smoke.wav");
// 16:10 like the player, and as small as the app gets before the side
// navigation folds to icons (1200 px): the player is about 730 px wide, so
// the smaller the window, the more readable the app's small text is in it.
const size = { width: 1200, height: 750 };
const theme = process.env.HELP_THEME === "dark" ? "dark" : "light";
const suffix = theme === "dark" ? "-dark" : "";
const LLM = "gemma-4-e4b-it-q4_0";
mkdirSync(outDir, { recursive: true });

// Text that must never be on screen: this computer's user name and private folders.
const user = userInfo().username;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LEAK = new RegExp(
  [user.length > 2 ? escape(user) : null, "AppData", "\\bTemp\\b", "scratchpad", "[\\\\/]Users[\\\\/]"]
    .filter(Boolean)
    .join("|"),
  "i",
);

const SEEDED = {
  updateCheck: "off", consentAcknowledgedAt: "2026-10-17T20:00:00Z",
  setupDoneAt: "2026-10-17T20:00:00Z",
  signer: "Dr. Demo",
  clinicName: "Maple Street Animal Hospital",
  clinicLines: "12 Maple Street\n416-555-0134",
  uiLanguage: "en",
};

// Captions and a pointer drawn into the page (videos have no sound). Flat,
// Manrope, ink on light and a raised dark surface on dark (DESIGN.md §3, §4,
// §5.3); the pointer stays ink or white so amber is left to the app (§3.5).
function overlay(theme) {
  const dark = theme === "dark";
  const install = () => {
    if (document.getElementById("__help_overlay")) return;
    const style = document.createElement("style");
    const capLook = dark
      ? "background: #243040; color: #F5F7FA; border: 1px solid #34425A;"
      : "background: #182230; color: #FFFFFF; border: 1px solid #182230;";
    const ptrLine = dark ? "#F5F7FA" : "#182230";
    const ptrFill = dark ? "rgba(245,247,250,0.28)" : "rgba(24,34,48,0.22)";
    const ptrDown = dark ? "rgba(245,247,250,0.5)" : "rgba(24,34,48,0.45)";
    style.textContent = `
      #__help_caption { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 99999;
        width: max-content; max-width: min(860px, calc(100vw - 96px)); padding: 12px 20px; border-radius: 14px; ${capLook}
        font: 500 19px/1.45 "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif; text-align: center; text-wrap: balance;
        opacity: 0; transition: opacity 200ms cubic-bezier(0.2, 0, 0, 1); pointer-events: none; }
      #__help_where { position: fixed; left: 20px; top: 300px; z-index: 99998; padding: 6px 14px; border-radius: 9999px; ${capLook}
        font: 600 15px/1.45 "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif; pointer-events: none; }
      #__help_where:empty { display: none; }
      #__help_pointer { position: fixed; z-index: 100000; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%;
        background: ${ptrFill}; border: 2px solid ${ptrLine}; pointer-events: none; transition: transform 120ms; }
      #__help_pointer.down { transform: scale(0.7); background: ${ptrDown}; }`;
    document.head.appendChild(style);
    const cap = document.createElement("div");
    cap.id = "__help_caption";
    const ptr = document.createElement("div");
    ptr.id = "__help_pointer";
    ptr.style.left = "-40px";
    ptr.style.top = "-40px";
    // Which computer this is, in the videos that show two: in the empty
    // part of the side menu, clear of the screen and its sheets.
    const where = document.createElement("div");
    where.id = "__help_where";
    const wrap = document.createElement("div");
    wrap.id = "__help_overlay";
    wrap.append(cap, where, ptr);
    document.body.appendChild(wrap);
    addEventListener(
      "mousemove",
      (e) => {
        ptr.style.left = e.clientX + "px";
        ptr.style.top = e.clientY + "px";
      },
      true,
    );
    // Over a frame (the phone's window) that page draws the pointer, not this one.
    const away = () => (ptr.style.left = "-40px");
    addEventListener("mouseover", (e) => e.target instanceof HTMLIFrameElement && away(), true);
    document.documentElement.addEventListener("mouseleave", away);
    addEventListener("mousedown", () => ptr.classList.add("down"), true);
    addEventListener("mouseup", () => ptr.classList.remove("down"), true);
    window.__captionAt = (where, top) => {
      cap.style.bottom = where === "top" ? "auto" : "24px";
      cap.style.top = where === "top" ? `${top}px` : "auto";
    };
    window.__caption = (text) => {
      if (text) cap.textContent = text;
      cap.style.opacity = text ? "1" : "0";
    };
    window.__where = (text) => {
      where.textContent = text;
    };
    // What's wrong with where the caption is, if anything.
    window.__captionProblem = () => {
      const c = cap.getBoundingClientRect();
      if (c.left < 0 || c.top < 0 || c.right > innerWidth || c.bottom > innerHeight) return "runs off the window";
      if (cap.scrollWidth > cap.clientWidth + 1 || cap.scrollHeight > cap.clientHeight + 1) return "is cut off";
      const over = (el) => {
        const b = el.getBoundingClientRect();
        return b.width > 0 && b.left < c.right && b.right > c.left && b.top < c.bottom && b.bottom > c.top;
      };
      if ([...document.querySelectorAll(".ob-toast")].some(over)) return "covers a message";
      const p = ptr.getBoundingClientRect();
      if (p.left < c.right && p.right > c.left && p.top < c.bottom && p.bottom > c.top) return "covers the pointer";
      return null;
    };
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", install);
  else install();
}

/** Per page: when it was opened, its captions and when they were shown, and what was wrong with them. */
const reels = new WeakMap();

function helpers(page) {
  const reel = reels.get(page);
  const caption = async (text, ms = 2800) => {
    await page.evaluate((t) => window.__caption?.(t), text);
    const mark = { at: (Date.now() - reel.opened) / 1000, ms, text };
    reel.marks.push(mark);
    await page.waitForTimeout(Math.min(ms, 400));
    const problem = await page.evaluate(() => window.__captionProblem?.() ?? null).catch(() => null);
    if (problem) reel.problems.push(`caption "${text.slice(0, 50)}" ${problem}`);
    await page.waitForTimeout(Math.max(0, ms - 400));
  };
  /** Name the computer on screen ("" for none), until the page changes. */
  const where = (text) => page.evaluate((t) => window.__where?.(t), text);
  /** Hide the caption: a caption never carries over onto a screen it doesn't describe. */
  const clear = async () => {
    await page.evaluate(() => window.__caption?.(""));
    await page.waitForTimeout(250);
  };
  /** "bottom", or "top" at `top` px: 92 clears a screen header, 140 one whose buttons take a second row. */
  const captionAt = (where, top = 92) => page.evaluate(([w, y]) => window.__captionAt?.(w, y), [where, top]);
  const center = async (locator) => {
    await locator.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
    await page.waitForTimeout(700);
  };
  const point = async (locator) => {
    await locator.scrollIntoViewIfNeeded();
    let b = await locator.boundingBox();
    if (!b) return;
    // Keep the target clear of the screen header and the caption: centre it if it's near an edge.
    if (b.y < 96 || b.y + b.height > size.height - 110) {
      await center(locator);
      b = (await locator.boundingBox()) ?? b;
    }
    await page.mouse.move(b.x + Math.min(b.width / 2, 120), b.y + Math.min(b.height / 2, 18), { steps: 18 });
    await page.waitForTimeout(250);
  };
  const click = async (locator) => {
    await point(locator);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(350);
  };
  const type = async (locator, text) => {
    await click(locator);
    await page.keyboard.press("Control+A");
    await page.keyboard.type(text, { delay: 40 });
    await page.waitForTimeout(250);
  };
  const nav = (i) => page.locator(`.nav-item[data-nav="${OLD_NAV[i]}"]`);
  return { caption, clear, captionAt, center, point, click, type, nav, where };
}

/**
 * Refuse to show a draft that would teach the wrong thing: a statement cut
 * off mid-sentence ("The left ear can"), or a note where most headings are
 * empty. Drafted lines are short phrases without full stops, so a line counts
 * as cut off when it ends on a word no statement ends on.
 */
async function checkDraft(note, maxEmpty = 2) {
  const report = await note.first().evaluate((el) => {
    const DANGLING =
      /\b(a|an|the|and|or|but|to|of|with|for|from|by|is|are|was|were|be|been|can|could|will|would|should|may|might|has|have|had|that|which|who|if|as|than|their|your|my|very)$/i;
    const cut = [];
    for (const stmt of el.querySelectorAll(".stmt")) {
      const copy = stmt.cloneNode(true);
      for (const mark of copy.querySelectorAll(".vet-mark")) mark.remove();
      const text = copy.textContent
        .replace(/\[[^\]]*\]/g, "")
        .trim()
        .replace(/[\s.,;:]+$/, "");
      if (text && DANGLING.test(text)) cut.push(text);
    }
    return { cut, empty: el.querySelectorAll(".not-discussed").length, headings: el.querySelectorAll("h3").length };
  });
  if (report.cut.length) throw new Error(`draft has cut-off lines: ${report.cut.slice(0, 3).join(" / ")}`);
  if (report.empty > maxEmpty)
    throw new Error(`draft has ${report.empty} of ${report.headings} headings with nothing under them`);
}

/** Open a visit from Patients, Recent visits, by its patient's name. */
async function openVisit(page, h, name) {
  await h.click(h.nav(1));
  await h.click(page.locator('.nav-item[data-nav="visits"]'));
  await h.click(page.locator("tr.row-link", { hasText: name }).first());
  await page.locator(".note").waitFor();
}

/** A section of Settings, by its name: the list on a computer, a row on a phone. */
const settingsRow = (page, label) => page.locator(".settings-nav-item, .settings-row", { hasText: label }).first();

/**
 * What a topic needs on its fresh demo server (and in its browser context)
 * before it's recorded. Returns the team member using the app, if any.
 */
const SETUP = {
  async templates() {
    const post = async (body) => {
      const res = await fetch(`${base}/api/users`, {
        method: "POST",
        headers: { "content-type": "application/json", "X-OpenBark": "1" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`demo team: ${res.status} ${await res.text()}`);
      return res.json();
    };
    // The first member is the admin; the technician is the one using the app.
    const vet = await post({ name: "Dr Rivera", role: "dvm", pin: "2468" });
    return post({ name: "Sam Okafor", role: "rvt", pin: "1357", by: vet.id });
  },
  async phone(ctx) {
    const { spawn } = await import("node:child_process");
    const { readFileSync } = await import("node:fs");
    const fake = spawn(process.env.FAKE_TWILIO, ["4339", TWILIO.account, TWILIO.key, TWILIO.secret, TWILIO.caller, TWILIO.bought], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    process.on("exit", () => fake.kill());
    await new Promise((ok, fail) => {
      fake.stdout.once("data", ok);
      fake.once("exit", (code) => fail(new Error(`fake Twilio exited (${code})`)));
    });
    const headers = { "content-type": "application/json", "X-OpenBark": "1" };
    const res = await fetch(`${base}/api/patients`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Pepper", last_name: "Okonkwo", species: "canine" }),
    });
    if (!res.ok) throw new Error(`demo patient: ${res.status} ${await res.text()}`);
    const patient = await res.json();
    const details = await fetch(`${base}/api/patients/${encodeURIComponent(patient.id)}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Pepper", last_name: "Okonkwo", species: "canine", owner_phone: "+15555550142" }),
    });
    if (!details.ok) throw new Error(`demo owner's phone: ${details.status} ${await details.text()}`);
    await ctx.addInitScript(fakePhone);
    // The demo keeps the made-up secret in its own folder, never in a real
    // keychain. Show the card as an installed app shows it, as for the
    // Encryption card below.
    await ctx.route(/\/api\/phone(\/(connect|prefs))?$/, async (route) => {
      const res = await route.fetch();
      const body = await res.json().catch(() => null);
      for (const view of [body, body?.phone]) if (view?.secret?.location === "sealed_file") view.secret.location = "keychain";
      await route.fulfill(body ? { response: res, json: body } : { response: res });
    });
    await ctx.route("**/help-call/*.wav", (route) =>
      route.fulfill({ contentType: "audio/wav", body: readFileSync(`${process.env.CALL_DIR}/${new URL(route.request().url()).pathname.split("/").pop()}`) }),
    );
    // Nothing in this recording may leave the computer.
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort());
    return null;
  },
};

// The Recovery Kit's words and a new device's 6 words are drawn at random from
// a list of 2048. A few of them have no place in a clinic's video, so those
// are drawn again: this
// script then ends with code 3 (scripts/ci/help-videos.sh).
const HARSH =
  /\b(abuse|arrest|attack|blood|bomb|bullet|crime|cruel|danger|dead|death|demise|devil|die|evil|fatal|ghost|grief|gun|hurt|kill|knife|pain|pistol|poison|poverty|prison|punch|rifle|sad|shoot|sick|slave|suffer|swear|trap|ugly|victim|war|weapon|wreck)\b/i;
const OTHER_WORDS = "random words with one to leave out of a video";

/** Topics that need the second server, and the ones that need their own fresh demo. */
const TWO_SERVERS = ["hub", "sync"];
const OWN_DEMO = ["make-template", "templates", "phone"];

// The fake Twilio account of the phone topic. Made-up IDs, built from pieces
// so no credential-shaped string sits in the source (as in e2e/phone-calls.mjs).
const twilioId = (prefix, n) => `${prefix}${(0xfeed).toString(16).padStart(16, "0")}${n.toString(16).padStart(16, "0")}`;
const TWILIO = {
  account: twilioId("AC", 1),
  key: twilioId("SK", 2),
  secret: ["demo", "fake", "secret", "only", "0042"].join("-"),
  caller: "+15555550100",
  bought: "+12125550111",
  bin: `https://handler.twilio.com/twiml/${twilioId("EH", 3)}`,
};

/**
 * The demo server again, on a port of its own, for the phone topic: the phone
 * page refuses to be shown in a frame, and here alone it has to be. Everything
 * else passes through as it is, the call's WebSocket too. Returns its address.
 */
async function framedServer() {
  const { createServer, request } = await import("node:http");
  const { connect } = await import("node:net");
  const to = new URL(base);
  // The server answers this computer's own address only: speak to it as such.
  const own = (headers) => ({ ...headers, host: to.host, ...(headers.origin ? { origin: to.origin } : {}) });
  const server = createServer((req, res) => {
    const up = request({ host: "127.0.0.1", port: to.port, path: req.url, method: req.method, headers: own(req.headers) }, (from) => {
      const headers = { ...from.headers };
      if (req.url.startsWith("/phone.html")) delete headers["content-security-policy"];
      res.writeHead(from.statusCode, headers);
      from.pipe(res);
    });
    up.on("error", () => res.destroy());
    req.pipe(up);
  });
  server.on("upgrade", (req, socket, head) => {
    const up = connect(Number(to.port), "127.0.0.1", () => {
      const lines = Object.entries(own(req.headers)).map(([k, v]) => `${k}: ${v}`);
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
      up.write(head);
      up.pipe(socket).pipe(up);
    });
    for (const s of [up, socket]) s.on("error", () => (up.destroy(), socket.destroy()));
  });
  await new Promise((ok) => server.listen(Number(to.port) + 5, "127.0.0.1", ok));
  server.unref();
  return `http://localhost:${Number(to.port) + 5}`;
}

/**
 * In the page, for the phone topic: the phone's pop-up opens as a window
 * drawn over the app (a recording shows one page), and Twilio's Voice SDK is
 * replaced by a fake that answers and plays the two sides of a made-up call
 * (/help-call/clinic.wav and client.wav). Never anything of Twilio's own.
 */
function fakePhone() {
  if (window.top === window) {
    window.open = () => {
      document.getElementById("__help_phone")?.remove();
      const frame = document.createElement("iframe");
      frame.id = "__help_phone";
      frame.src = "/phone.html";
      frame.allow = "microphone; autoplay";
      frame.style.cssText =
        "position:fixed;right:32px;top:40px;width:380px;height:600px;z-index:9000;border:1px solid #5B6471;border-radius:14px;background:Canvas;box-shadow:0 24px 64px -16px rgba(0,0,0,0.45)";
      document.body.appendChild(frame);
      return { focus() {}, opener: null };
    };
    return;
  }
  class Call {
    constructor(device) {
      this.device = device;
      this.on_ = {};
      this.parameters = { CallSid: "CA" + "feed".padStart(16, "0") + "7".padStart(16, "0") };
      setTimeout(() => this.emit("ringing"), 300);
      setTimeout(() => this.answer(), 1800);
    }
    on(e, f) {
      (this.on_[e] ??= []).push(f);
    }
    emit(e, ...a) {
      for (const f of this.on_[e] ?? []) f(...a);
    }
    async answer() {
      const ctx = new AudioContext();
      const load = async (u) => ctx.decodeAudioData(await (await fetch(u)).arrayBuffer());
      const [clinic, client] = await Promise.all([load("/help-call/clinic.wav"), load("/help-call/client.wav")]);
      this.emit("accept");
      const at = ctx.currentTime + 1.5;
      for (const { processor, remote } of this.device.processors) {
        const source = ctx.createBufferSource();
        source.buffer = remote ? client : clinic;
        const out = ctx.createMediaStreamDestination();
        source.connect(out);
        source.start(at);
        await processor.createProcessedStream(out.stream);
      }
      setTimeout(() => (window.__fakeAudioDone = true), (clinic.duration + 2) * 1000);
    }
    disconnect() {
      if (this.done) return;
      this.done = true;
      this.emit("disconnect");
    }
    mute() {}
    sendDigits() {}
  }
  window.__openbarkFakeVoice = {
    Device: class {
      constructor() {
        this.processors = [];
        this.audio = { addProcessor: async (processor, remote) => void this.processors.push({ processor, remote: Boolean(remote) }) };
      }
      on() {}
      updateToken() {}
      destroy() {}
      async connect() {
        return new Call(this);
      }
    },
  };
}

const TOPICS = {
  async "getting-started"(page) {
    const { caption, clear, center, point, click, type, nav } = helpers(page);
    await page.goto(base);
    await page.locator(".dialog").waitFor();
    await caption("OpenBark records consultations and writes the medical record, all on this computer.", 3200);
    await caption("First, a one-time notice: you get each client's consent before recording.", 3200);
    await click(page.locator(".dialog input[type=checkbox]"));
    await click(page.locator(".dialog .ob-button"));
    // A demo without models opens the setup walkthrough (ADR-0034); this
    // video is about the app around it, so it's skipped here.
    const walk = page.locator(".setup-walk");
    if (await walk.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
      await click(walk.getByRole("button", { name: "Skip setup" }));
    }
    await point(nav(0));
    await caption("Record is where every consult starts.");
    await point(nav(1));
    await caption("Patients keeps every animal, and each visit's recording, transcript and note.");
    await point(nav(2));
    await caption("Templates holds your clinic's note templates.");
    await point(nav(3));
    await caption("Models lists the speech and note models. They download once; then OpenBark works offline.", 3400);
    await clear();
    await click(nav(4));
    await caption("In Settings, add your name for signing notes.", 1200);
    await type(page.locator(".settings input.ob-input").first(), "Dr. Demo");
    await page.waitForTimeout(800);
    await clear();
    // The Language section: both of its menus sit above the caption.
    const language = page.locator("section.group").filter({ has: page.locator("h2", { hasText: /^Language$/ }) });
    await center(language);
    await point(language.locator("select").first());
    await caption("Choose the app language,", 1600);
    await point(language.locator("select").nth(1));
    await caption("and the language notes are written in.", 2400);
    await clear();
    const storage = page.locator(".storage-row").first();
    await center(storage);
    await point(storage.getByRole("button", { name: "Change folder" }));
    await caption("In Storage, choose where visits and models are kept, such as another drive.", 3400);
    await clear();
    await point(nav(5));
    await caption("Help has these walkthroughs whenever you need them.", 3000);
  },

  async record(page) {
    const { caption, clear, captionAt, point, click, type } = helpers(page);
    await page.goto(base);
    await page.locator(".recorder").waitFor();
    const search = page.locator(".patient-search input");
    await point(search);
    await caption("Find a patient you've seen before, or enter a new one. These are optional.", 3000);
    await type(search, "Pepp");
    await click(page.locator(".patient-match").first());
    await page.locator(".picked-patient").waitFor();
    await caption("Choosing a patient fills in their details and links the visit to them.", 3000);
    await type(page.locator("#strip-reason"), "Ear infection recheck");
    await clear();
    // One Template choice beside the recorder (ADR-0027).
    const template = page.locator(".record-side select.opt-select");
    await point(template);
    await template.selectOption({ label: "Recheck" });
    await caption("Choose the template. Each has its own headings.", 2800);
    await point(page.locator(".ob-record"));
    await caption("Press Record, or the Space bar.", 2000);
    await click(page.locator(".ob-record"));
    await clear();
    // Captions start once the microphone is really recording.
    await page.locator(".recorder-meta", { hasText: "Recording" }).waitFor({ timeout: 20000 });
    // The live transcript grows under the button: keep its newest line in
    // view, with the caption at the top so it doesn't cover the words.
    await captionAt("top");
    const lines = page.locator(".recorder-transcript .transcript > li");
    const follow = async (text, ms, until) => {
      await page.evaluate((t) => window.__caption?.(t), text);
      const end = Date.now() + ms;
      while (Date.now() < end) {
        await lines
          .last()
          .evaluate((el) => el.scrollIntoView({ block: "end", behavior: "smooth" }), null, { timeout: 500 })
          .catch(() => {});
        if (until && (await until())) return;
        await page.waitForTimeout(600);
      }
    };
    await follow("Listening. Each sentence appears in the transcript as soon as it's finished.", 12000);
    await follow("The audio is saved, encrypted, as you go.", 12000);
    await follow("Keep the conversation natural; OpenBark listens in the background.", 12000);
    // The consult ends with the client's thanks; stop then.
    const thanked = async () => /thank you/i.test((await page.locator(".recorder-transcript").innerText()) ?? "");
    await follow("Talk through your findings and plan as you normally would.", 25000, thanked);
    await page.waitForTimeout(1200);
    await captionAt("bottom");
    await point(page.locator(".ob-record"));
    await caption("Press the button again to stop.", 1800);
    await click(page.locator(".ob-record"));
    await captionAt("top");
    await caption("The last words are transcribed, then the note is written, heading by heading.", 600);
    await page.locator(".review").waitFor({ timeout: 90000 });
    const sign = page.locator(".review-actions .ob-button[data-variant=primary]");
    await page.locator(".pane-note .stmt").first().waitFor({ timeout: 180000 });
    await page.locator(".board").waitFor({ state: "detached", timeout: 180000 });
    await sign.waitFor({ timeout: 30000 });
    await checkDraft(page.locator(".pane-note .note"), 3);
    await captionAt("bottom");
    await clear();
    await point(page.locator(".pane-note .stmt").nth(1));
    await caption("The note is drafted automatically. Every number is checked against the transcript.", 3600);
    await point(page.locator(".pane-note .stmt").nth(4));
    await caption("Next, read it through in Review.", 2400);
  },

  async patients(page) {
    const { caption, clear, point, click, type, nav } = helpers(page);
    await page.goto(base);
    await click(nav(1));
    await page.locator(".patient-list").waitFor();
    await caption("Patients lists every animal, most recently seen first.", 3000);
    await type(page.locator(".patient-filter input"), "Pepp");
    await caption("Type a name to find one.", 2200);
    await clear();
    await click(page.locator(".patient-row").first());
    await page.locator(".visit-list").waitFor();
    await point(page.locator(".visit-list > li").first());
    await caption("A patient's page has every visit, newest first, with its type and whether it's signed.", 3800);
    await clear();
    await click(page.getByRole("button", { name: "Edit details" }));
    const form = page.locator("form.patient-edit");
    await form.waitFor();
    await point(form.locator("select"));
    await caption("Edit details corrects the name or species. Past visits keep what was entered at the time.", 3800);
    await clear();
    await click(form.getByRole("button", { name: "Cancel" }));
    await click(page.locator(".head-actions").getByRole("button", { name: "New visit" }));
    await page.locator(".picked-patient").waitFor();
    await point(page.locator(".picked-patient"));
    await caption("New visit opens Record with the patient already filled in.", 3200);
    await clear();
    await click(nav(1));
    await click(page.locator('.nav-item[data-nav="visits"]'));
    await page.locator("tr.row-link").first().waitFor();
    await caption("Recent visits lists the day's recordings.", 3000);
  },

  async review(page) {
    const h = helpers(page);
    const { caption, clear, captionAt, center, point, click, type } = h;
    await page.goto(base);
    await openVisit(page, h, "Mochi Tanaka");
    await checkDraft(page.locator(".pane-note .note"));
    await caption("Review shows the transcript on the left and the draft note on the right.", 3200);
    const line = page.locator(".pane-note .stmt").nth(3);
    await point(line);
    await caption("Rest on any line to light up where it was said in the recording.", 3400);
    await click(line);
    await caption("Click it to hear that moment of the recording.");
    // Stop playback, so the transcript doesn't scroll along for the rest of the video.
    await page.locator("audio").first().evaluate((a) => a.pause()).catch(() => {});
    await clear();
    // A heading is a section (h3) or a part of one (h4); its tools sit beside the title.
    const title = page.locator(".note h3, .note h4").filter({ hasText: /^(Follow-up|Next recheck)$/ }).first();
    const head = title.locator("xpath=..");
    const part = head.locator("xpath=..");
    await point(head);
    await click(head.getByRole("button", { name: /^Ask for changes/ }));
    const ask = page.locator("form.ask");
    await captionAt("top");
    await type(ask.locator("textarea"), "Say when, and what to watch for at home");
    await caption("Ask tells the model what to change under this heading only.", 3000);
    await point(ask.locator("label.check"));
    await caption("Tick Save as a standard to make it the rule for every draft of this kind.", 3400);
    await clear();
    await click(ask.getByRole("button", { name: /^Redraft/ }));
    await caption("Only that heading is redrafted, from the recording.", 1000);
    await ask.waitFor({ state: "detached", timeout: 180000 });
    await page.locator(".board").waitFor({ state: "detached", timeout: 60000 });
    await page.waitForTimeout(400);
    await checkDraft(page.locator(".pane-note .note"));
    await center(title);
    await point(part.locator(".refined").first());
    await caption("The new draft notes what you asked for; the earlier one is kept.", 3400);
    await clear();
    await captionAt("bottom");
    await click(head.getByRole("button", { name: /^Edit / }));
    const edit = part.locator("form.edit-heading");
    await click(edit.getByRole("button", { name: "Add line" }));
    await type(edit.locator("textarea").last(), "Owner to call if she vomits again tonight");
    await caption("Or edit a heading yourself.", 2200);
    await clear();
    await click(edit.getByRole("button", { name: "Save changes" }));
    await edit.waitFor({ state: "detached" });
    await page.waitForTimeout(600);
    // Back to the heading just edited, so the mark is on screen with its caption.
    await center(title);
    const mark = part.locator(".vet-mark").first();
    await point(mark);
    await caption("Your lines are marked as yours.", 3200);
    await clear();
    const sign = page.locator(".review-actions .ob-button[data-variant=primary]");
    await point(sign);
    await caption("When it's right, Sign note locks it. Anything later goes in as an addendum.", 3200);
    await click(sign);
    await caption("Signed.", 2200);
  },

  async "make-template"(page) {
    const { caption, clear, center, point, click, type, nav } = helpers(page);
    const heading = (i) => page.locator(".tb-heading").nth(i);
    const kindOf = (h) => h.locator("select", { has: page.locator('option[value="medications"]') }).first();
    const add = page.locator(".builder-structure > .ob-button").last();
    await page.goto(base);
    await click(nav(2));
    await page.locator(".tpl-row").first().waitFor();
    await caption("A template is the headings of your notes. Here's how to make your own.", 3000);
    const start = page.getByRole("button", { name: "New template", exact: true });
    await point(start);
    await caption("Choose New template.", 1400);
    await clear();
    await click(start);
    await page.locator(".builder-meta").waitFor();
    await type(page.locator(".builder-meta input.ob-input").nth(0), "Senior wellness visit");
    await caption("Give it a name, and say who uses it and when.", 800);
    await type(page.locator(".builder-meta input.ob-input").nth(1), "Yearly check for older dogs and cats.");
    await page.waitForTimeout(900);
    await clear();

    // The headings: name, add, move, remove.
    await center(heading(0));
    await type(heading(0).locator("input.tb-title"), "History");
    await caption("Name the first heading,", 1300);
    await center(add);
    await point(add);
    await caption("then choose Add heading for each one you need.", 2000);
    await clear();
    await click(add);
    await type(heading(1).locator("input.tb-title"), "Medications");
    await clear();
    await point(kindOf(heading(1)));
    await kindOf(heading(1)).selectOption("medications");
    await caption("Choose what goes under each heading: bullet points, measurements, medications and more.", 3200);
    await clear();
    await click(add);
    await type(heading(2).locator("input.tb-title"), "Physical exam");
    await click(add);
    await type(heading(3).locator("input.tb-title"), "Other");
    await clear();
    await point(page.getByRole("button", { name: "Remove Other" }));
    await caption("Remove a heading you don't need,", 1500);
    await click(page.getByRole("button", { name: "Remove Other" }));
    const up = page.getByRole("button", { name: "Move Physical exam up" });
    await point(up);
    await caption("and move one with the arrows.", 1300);
    await click(up);
    await page.waitForTimeout(900);
    await clear();

    // An instruction, then an exam pasted where an instruction goes.
    await center(heading(0));
    await type(heading(0).locator("textarea.tb-text").first(), "Appetite, thirst, energy and weight at home, as the client describes them.");
    await caption("An instruction says in plain words what belongs under a heading.", 3000);
    await clear();
    const exam = heading(1);
    await center(exam);
    await click(exam.locator("textarea.tb-text").first());
    await page.keyboard.insertText("Eyes: Normal, no discharge\nEars: Normal, clean\nHeart: Normal, no murmur\nSkin: Normal, no masses");
    const warning = exam.locator(".lint-pasted");
    await warning.waitFor({ timeout: 10000 });
    await center(warning);
    await caption("Pasted a normal exam into an instruction? OpenBark warns you: the model could write it as if it was said.", 4600);
    const move = warning.getByRole("button", { name: "Move these lines into Normal findings" });
    await point(move);
    await caption("Move these lines into Normal findings.", 1600);
    await clear();
    await click(move);
    await warning.waitFor({ state: "detached" });
    const normal = exam.getByLabel("Normal findings for Physical exam");
    await center(normal);
    await click(normal);
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\nTeeth: Normal, no tartar", { delay: 40 });
    await caption("Add your own, one body system per line.", 2200);
    await caption("They're never sent to the model. A line is used only if nobody mentioned that system.", 3800);
    await caption("A veterinarian confirms or removes each one before signing.", 3000);
    await clear();

    // The preview, then Save.
    const preview = page.locator(".builder-preview");
    await point(preview.locator("[role=tab]").nth(0));
    await caption("Check how the note will look,", 2000);
    await click(preview.locator("[role=tab]").nth(1));
    await caption("and exactly what the model is told.", 2600);
    await clear();
    const save = page.locator(".head-actions .ob-button[data-variant=primary]");
    await point(save);
    await caption("Then choose Save.", 1300);
    await clear();
    await click(save);
    await page.locator(".ob-toast").waitFor();
    await page.waitForTimeout(1600);
    await click(page.locator(".builder-title .ob-button").first());
    const row = page.locator(".tpl-row", { hasText: "Senior wellness visit" });
    await row.waitFor();
    await page.locator(".ob-toast").waitFor({ state: "detached" });
    await point(row);
    await caption("It's in your templates now, ready to choose on Record.", 3200);
  },

  async templates(page) {
    const { caption, clear, captionAt, center, point, click, type, nav } = helpers(page);
    const row = () => page.locator(".tpl-row", { hasText: "Recheck" }).first();
    const back = () => click(page.locator(".builder-title .ob-button").first());
    await page.goto(base);
    await click(nav(2));
    await point(row());
    await caption("You can change any template, including the ones that come with OpenBark.", 3200);
    await clear();
    await click(row());
    await page.locator(".builder-notice").waitFor();
    await point(page.locator(".builder-notice"));
    await caption("With a team, your changes are saved as your version. Everyone else keeps the original.", 3800);
    await clear();
    const plan = page.getByLabel("Instruction for Plan", { exact: true });
    await center(plan);
    await type(plan, "Treatment first, then what the owner does at home.");
    await caption("Change a heading or its instruction.", 2000);
    await clear();
    const save = page.getByRole("button", { name: "Save my version" });
    await click(save);
    await page.locator(".ob-toast").waitFor();
    await captionAt("top", 140);
    await caption("Saved as your version. Only your drafts follow it.", 3000);
    await clear();

    // Yours and the original, side by side.
    await click(page.getByRole("button", { name: "Compare with original" }));
    const compare = page.locator(".compare-sheet");
    await compare.locator(".compare-list").first().waitFor();
    await page.waitForTimeout(500);
    await captionAt("bottom");
    await caption("Compare with original shows what you changed.", 3200);
    await clear();
    await click(compare.getByRole("button", { name: "Close" }));
    await compare.waitFor({ state: "detached" });

    // Back to the original, and Undo.
    const reset = page.getByRole("button", { name: "Reset to original" });
    await page.locator(".ob-toast").waitFor({ state: "detached" });
    await point(reset);
    await caption("Reset to original goes back to the original.", 2200);
    await clear();
    await captionAt("top");
    await click(reset);
    const undo = page.locator(".ob-toast").getByRole("button", { name: "Undo" });
    await undo.waitFor();
    await point(undo);
    await caption("Changed your mind? Undo brings your version back.", 3000);
    await clear();
    await click(undo);
    await reset.waitFor();
    await captionAt("bottom");
    await page.waitForTimeout(600);

    // The list tells yours from the hospital's.
    await back();
    await row().locator(".tpl-badges", { hasText: "Your version" }).waitFor();
    await point(row());
    await caption("The list marks it Your version.", 2400);
    await clear();
    await click(row());

    // Share it: an admin approves with their PIN.
    const share = page.getByRole("button", { name: "Share with the hospital" });
    await point(share);
    await caption("Want everyone to use it? Share with the hospital.", 2400);
    await clear();
    await click(share);
    const dialog = page.locator(".share-dialog");
    await dialog.waitFor();
    await captionAt("top");
    await point(dialog.locator(".share-choices label").first());
    await caption("Make it the hospital's template, or add it as a new one.", 2800);
    const admin = dialog.getByLabel("Admin approving");
    await point(admin);
    await admin.selectOption({ label: "Dr Rivera" });
    await caption("An admin approves with their PIN.", 1200);
    await type(dialog.getByLabel("Admin's PIN"), "2468");
    await page.waitForTimeout(700);
    await clear();
    await click(dialog.getByRole("button", { name: "Share with the hospital" }));
    await dialog.waitFor({ state: "detached" });
    await captionAt("bottom");
    const notice = page.locator(".builder-notice", { hasText: "hospital's version" });
    await notice.waitFor();
    await point(notice);
    await page.locator(".ob-toast").waitFor({ state: "detached" });
    await caption("Now it's the hospital's version, for everyone who uses OpenBark on this computer.", 3800);
    await caption("Anyone with their own version keeps it. An admin can go back to the built-in at any time.", 4000);
  },

  async documents(page) {
    const h = helpers(page);
    const { caption, clear, captionAt, point, click } = h;
    await page.goto(base);
    await openVisit(page, h, "Mochi Tanaka");
    const make = page.getByRole("button", { name: "Discharge instructions", exact: true });
    await point(make);
    await caption("Under a note: copy it, save a PDF, or make documents for the owner.", 3000);
    await clear();
    await click(make);
    await captionAt("top");
    await caption("They're written from your corrected note; this takes a few seconds.", 600);
    // Written by the note model: give it time.
    const sheet = page.locator(".ob-sheet");
    await sheet.locator(".note .stmt").first().waitFor({ timeout: 180000 });
    await sheet.locator(".board").waitFor({ state: "detached", timeout: 180000 });
    await checkDraft(sheet.locator(".note"));
    await caption("Discharge instructions are in plain language and follow your corrected note.", 3400);
    await sheet.locator(".sheet-body").evaluate((el) => el.scrollBy({ top: 420, behavior: "smooth" }));
    await page.waitForTimeout(1600);
    await clear();
    await point(sheet.locator(".output-row .ob-button").nth(0));
    await caption("Copy it,", 1400);
    await point(sheet.locator(".output-row .ob-button").nth(1));
    await caption("or save a PDF with your clinic's letterhead.", 2600);
    await clear();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    await captionAt("bottom");
    const copy = page.locator(".output-row .ob-button").first();
    await click(copy);
    await caption("Copy note pastes the note into your PIMS, as plain or formatted text (Settings).", 3400);
  },

  async team(page) {
    const { caption, clear, click, type, nav, point } = helpers(page);
    await page.goto(base);
    await click(nav(4));
    const team = page.locator("section.group", { hasText: "Team" }).first();
    await point(team.locator("h2"));
    await caption("Working with a team? Add everyone in Settings. The first member is a veterinarian.", 3400);
    await type(team.locator("input.ob-input").nth(0), "Dr. Demo");
    await type(team.locator("input.ob-input").nth(1), "2468");
    await click(team.locator(".team-add .ob-button").first());
    await clear();
    await page.locator(".user-picker").waitFor({ timeout: 10000 });
    await caption("Now each person picks their name and enters their PIN.");
    await click(page.locator(".user-picker .who").first());
    await type(page.locator(".user-picker input"), "2468");
    await click(page.locator(".user-picker .ob-button[data-variant=primary]"));
    await page.locator(".user-picker").waitFor({ state: "detached" });
    await clear();
    const team2 = page.locator("section.group", { hasText: "Team" }).first();
    await type(team2.locator(".team-add input.ob-input").nth(0), "Sam");
    await team2.locator(".team-add select").selectOption("rvt");
    await type(team2.locator(".team-add input.ob-input").nth(1), "1357");
    await click(team2.locator(".team-add .ob-button").first());
    await caption(
      "Veterinarians sign. Technicians draft and edit. Reception records. Every revision records who did it.",
      4000,
    );
    await clear();
    await point(page.locator("section.group", { hasText: "Encryption" }).locator("h2"));
    await caption(
      "Recordings, transcripts and notes are encrypted on this computer. Keep the recovery key safe.",
      4000,
    );
  },

  async hub(page) {
    const { caption, clear, center, click, type, point, where } = helpers(page);
    const there = "Front desk computer";
    await page.goto(`${base}/#/visits`);
    await where(there);
    await caption("Preview: use test data only until the independent security review is finished.", 3600);
    await caption("To share visits between computers, make one computer at the clinic the hub.", 3400);
    await clear();
    await click(page.locator('.nav-item[data-nav="settings"]'));
    await click(settingsRow(page, "Clinic hub"));
    await page.locator(".hub-section label.opt-row").first().waitFor();
    await caption("Open Settings, Clinic hub, on a staff-only computer that stays on.", 3400);
    await clear();
    const turnOn = page.locator("label.opt-row", { hasText: "Make this computer the clinic hub" });
    await point(turnOn);
    await caption("Turn on Make this computer the clinic hub. Until you do, nothing listens on the network.", 3800);
    await clear();
    await click(turnOn);
    await page.getByText(/Listening on port/).waitFor({ timeout: 20000 });
    await page.locator(".ob-toast").waitFor({ state: "detached" });

    // The hub computer's own visits sync too.
    const self = page.getByRole("button", { name: "Sync this computer through its hub" });
    await center(self);
    await point(self);
    await caption("To share this computer's own visits, sync it through its hub.", 3000);
    await clear();
    await click(self);
    const resume = page.getByRole("button", { name: "Continue setting up sync" });
    await resume.waitFor({ timeout: 30000 });
    await page.locator(".ob-toast").waitFor({ state: "detached" });
    await where(there);
    await click(resume);
    const words = page.locator(".kit-words li");
    await words.first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(500);
    if (HARSH.test((await words.allInnerTexts()).join(" "))) throw new Error(OTHER_WORDS);
    await point(words.first());
    await caption("Keep these 24 words, your Recovery Kit: printed, or in the clinic's password manager.", 4200);
    await clear();
    const kit = (await words.allInnerTexts()).map((w) => w.trim());
    await click(page.getByRole("button", { name: "I've kept it safe" }));
    const asked = page.locator("label.ob-field span.label", { hasText: /^Word \d+$/ });
    await asked.first().waitFor();
    for (const label of await asked.all()) {
      const n = Number((await label.innerText()).replace(/\D+/g, ""));
      await type(label.locator("xpath=..").locator("input"), kit[n - 1]);
    }
    await caption("Type the two words it asks for. Then syncing starts.", 2400);
    await clear();
    await click(page.getByRole("button", { name: "Check and start syncing" }));
    const done = page.getByRole("button", { name: "Done" });
    await done.waitFor({ timeout: 30000 });
    await click(done);

    // A join code for each other device.
    await click(settingsRow(page, "Clinic hub"));
    const code = page.getByRole("button", { name: "New join code" });
    await code.waitFor();
    await point(code);
    await caption("For each computer or iPhone that joins, choose New join code.", 2800);
    await clear();
    await click(code);
    const join = page.locator(".hub-join");
    await join.waitFor({ timeout: 20000 });
    await center(join);
    await point(join.locator(".pair-words"));
    await caption("The hub shows a code, its address and a certificate check. A code works once, for 30 minutes.", 4400);
    await caption("Transcripts, notes and patient details travel encrypted. Recordings never leave the computer that made them.", 4400);
    await caption("Next: Share visits between computers.", 2400);
  },

  async sync(page) {
    const { caption, clear, center, click, type, point, where } = helpers(page);
    const first = "Front desk computer";
    const second = "Exam room computer";
    /** Open Settings, <section> on one of the two computers, and say which one it is. */
    const open = async (server, name, section) => {
      await clear();
      await page.goto(`${server}/#/visits`);
      await where(name);
      await click(page.locator('.nav-item[data-nav="settings"]'));
      await click(settingsRow(page, section));
    };
    await page.goto(`${base}/#/visits`);
    await where(first);
    await caption("Preview: use test data only until the independent security review is finished.", 3600);
    await caption("This computer is the clinic hub, and it already syncs. Now add your second computer.", 3400);
    await clear();
    await click(page.locator('.nav-item[data-nav="settings"]'));
    await click(settingsRow(page, "Clinic hub"));
    const newCode = page.getByRole("button", { name: "New join code" });
    await newCode.waitFor();
    await click(newCode);
    // The last code, from the hub video, may still be on screen: wait for this one.
    await page.waitForTimeout(1200);
    const box = page.locator(".hub-join");
    await box.waitFor({ timeout: 20000 });
    await center(box);
    await point(box.locator(".pair-words"));
    await caption("On the hub, choose New join code.", 2800);
    const code = (await box.locator(".pair-words").innerText()).trim();
    const address = (await box.locator("p", { hasText: "Address" }).locator(".mono").innerText()).trim();
    const check = (await box.locator("p", { hasText: "Certificate check" }).locator(".mono").innerText()).trim();

    // The second computer joins, as another device of the same person.
    await open(joiner, second, "Encrypted sync");
    const start = page.getByRole("button", { name: "Join your clinic hub" });
    await start.waitFor();
    await point(start);
    await caption("On the second computer, open Settings, Encrypted sync, and choose Join your clinic hub.", 3600);
    await clear();
    await click(start);
    await type(page.locator('input[placeholder="ABCD-EFGH"]'), code);
    await caption("Type the code from the hub,", 1400);
    await type(page.locator("#hub-address"), address);
    await caption("its address, or choose Find on this network,", 2000);
    await type(page.locator('input[placeholder="XXXXX-XXXXX"]'), check);
    await caption("and the certificate check. It proves this is your clinic's hub.", 3000);
    await clear();
    const known = page.getByText("I already use OpenBark on another device", { exact: true });
    await click(known);
    await caption("Choose I already use OpenBark on another device.", 2400);
    await clear();
    await type(page.locator('input[placeholder="Front desk PC"]'), second);
    await click(page.getByRole("button", { name: "Join the hub" }));
    const six = page.locator(".sync-sheet .pair-words");
    await six.waitFor({ timeout: 30000 });
    await page.waitForTimeout(400);
    if (HARSH.test(await six.innerText())) throw new Error(OTHER_WORDS);
    await point(six);
    await caption("It shows 6 words. Type them on the computer that already syncs.", 3600);
    const words = (await six.innerText()).trim();

    // The first computer lets it in, and gives a code back.
    await open(base, first, "Encrypted sync");
    const addDevice = page.getByRole("button", { name: "Add a device" });
    await addDevice.waitFor();
    await point(addDevice);
    await caption("There, choose Add a device and type the 6 words.", 2400);
    await clear();
    await click(addDevice);
    const sheet = page.locator(".ob-sheet");
    await type(sheet.locator("input.ob-input"), words);
    await click(sheet.getByRole("button", { name: "Check", exact: true }));
    const approve = sheet.getByRole("button", { name: "Add device", exact: true });
    await approve.waitFor({ timeout: 30000 });
    await point(approve);
    await caption("Check the name, then choose Add device.", 2400);
    await clear();
    await click(approve);
    const reply = sheet.locator(".pair-words");
    await reply.waitFor({ timeout: 30000 });
    await point(reply);
    await caption("It shows a code to type on the second computer.", 2800);
    const confirm = (await reply.innerText()).trim();

    await open(joiner, second, "Encrypted sync");
    const field = page.locator('input[placeholder="XXXX-XXXX"]');
    await field.waitFor({ timeout: 60000 });
    await type(field, confirm);
    await caption("Type it, and choose Confirm and start syncing.", 2200);
    await clear();
    await click(page.getByRole("button", { name: "Confirm and start syncing" }));
    await page.getByText(/Syncing with the clinic hub/).first().waitFor({ timeout: 60000 });
    await page.locator(".ob-toast").waitFor({ state: "detached" });

    // The front desk's visit is here, without its recording.
    await click(page.locator('.nav-item[data-nav="visits"]'));
    const visit = page.locator("tr.row-link", { hasText: "Pepper" }).first();
    await visit.waitFor({ timeout: 90000 });
    await point(visit);
    await caption("The visits from the front desk computer are here now.", 3000);
    await clear();
    await click(visit);
    await page.locator(".note").first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(600);
    await caption("The transcript and the note came across, encrypted. The recording stays on the computer that made it.", 4600);
    await caption("Computers sync every 30 seconds while OpenBark is open and they're on the clinic network.", 3800);
  },

  // Needs a demo server built with `mock-twilio` and the fake Twilio account
  // from engine/os-connect (FAKE_TWILIO, started below), and a UI built with
  // `pnpm build:e2e`: only ever in the recording job. The IDs, numbers and
  // voices are made up, and nothing reaches Twilio.
  async phone(page) {
    const { caption, clear, captionAt, center, point, click, type } = helpers(page);
    const section = page.locator("section.phone-settings");
    await page.goto(`${await framedServer()}/#/settings/phone`);
    const connect = section.getByRole("button", { name: "Connect Twilio" });
    await connect.waitFor();
    await caption("Calling is still in testing. Try it on your own phones before you call clients.", 3600);
    await caption("Call clients through your clinic's own Twilio account. Your clinic pays Twilio directly.", 3600);
    await clear();
    await click(connect);
    const sheet = page.getByRole("dialog", { name: "Connect Twilio" });
    await sheet.waitFor();
    await page.waitForTimeout(500);
    const field = (label) => sheet.getByLabel(new RegExp(`^${label}`));
    await center(field("Account SID"));
    await caption("In Twilio's console, make a Standard API key for this computer. Then paste the details here.", 3600);
    await clear();
    await type(field("Account SID"), TWILIO.account);
    await type(field("API key SID"), TWILIO.key);
    await type(field("API key secret"), TWILIO.secret);
    await type(field("This computer's name"), "front-desk");
    const find = sheet.getByRole("button", { name: "Find my numbers" });
    await point(find);
    await caption("Find my numbers lists the numbers your account can show.", 2400);
    await clear();
    await click(find);
    const own = sheet.getByRole("radio", { name: /0100 Your verified number$/ });
    await own.waitFor();
    await center(own);
    await click(own);
    await caption("Choose the one clients see. It can be your clinic's own number, once Twilio has checked it.", 3800);
    await clear();
    const bin = sheet.locator("pre.phone-bin-text");
    await bin.waitFor();
    await center(bin);
    await point(bin);
    await caption("Copy this text. In Twilio's console, make a TwiML Bin, paste the text into it and save.", 4000);
    await clear();
    const url = field("Outgoing Bin URL");
    await center(url);
    await type(url, TWILIO.bin);
    await caption("Paste the Bin's URL here, then choose Connect.", 2200);
    await clear();
    await click(sheet.getByRole("button", { name: "Connect", exact: true }));
    await sheet.waitFor({ state: "detached" });
    const on = section.getByLabel("Turn on the phone on this computer");
    await on.waitFor();
    await page.locator(".ob-toast").waitFor({ state: "detached" });
    await center(on);
    await point(on);
    await caption("Turn on the phone on this computer.", 1800);
    await clear();
    await click(on);
    await page.locator(".ob-toast").waitFor();
    await page.locator(".ob-toast").waitFor({ state: "detached" });

    // A call, in the phone's own window.
    await click(page.locator('.nav-item[data-nav="patients"]'));
    await click(page.locator(".patient-row").first());
    const call = page.getByRole("button", { name: "Call", exact: true });
    await call.waitFor();
    await point(call);
    await caption("To call a client, choose Call on their pet's page.", 2600);
    await clear();
    await click(call);
    const phone = page.frameLocator("#__help_phone");
    const dial = phone.getByRole("button", { name: "Call", exact: true });
    await dial.waitFor({ timeout: 20000 });
    await point(dial);
    await caption("The phone opens in its own window. Check the number, and call.", 2800);
    await clear();
    await click(dial);
    const read = phone.getByRole("button", { name: "I've read it" });
    await read.waitFor({ timeout: 20000 });
    await point(read);
    await caption("When the client answers, read the announcement aloud, then choose I've read it.", 3800);
    await clear();
    await click(read);
    const yes = phone.getByRole("button", { name: "Yes, keep recording" });
    await yes.waitFor();
    await point(yes);
    await caption("Did they agree? If not, the recording so far is deleted and the call goes on.", 3800);
    await clear();
    await click(yes);
    await caption("The recording is made and kept on this computer. OpenBark never asks Twilio to record.", 4200);
    await point(phone.getByRole("button", { name: "Mute" }));
    await caption("Mute, Hold and Keypad are here while you talk.", 2800);
    await clear();
    // Until the made-up call has been heard to its end.
    await phone.locator("body").evaluate(
      () =>
        new Promise((ok) => {
          const id = setInterval(() => window.__fakeAudioDone && (clearInterval(id), ok()), 200);
        }),
    );
    await click(phone.getByRole("button", { name: "Hang up" }));
    await page.locator(".review-meta").first().waitFor({ timeout: 120000 });
    await page.evaluate(() => document.getElementById("__help_phone")?.remove());
    await page.waitForTimeout(800);
    await captionAt("bottom");
    await caption("Hang up, and the call becomes a visit, transcribed on this computer.", 3600);
    await caption("OpenBark writes a Phone call note for you to check and sign.", 3200);
  },
};

// The topics of the seeded demo by default; the others are named, each with its own servers.
const wanted = process.argv.slice(2).length
  ? process.argv.slice(2)
  : Object.keys(TOPICS).filter((id) => !TWO_SERVERS.includes(id) && !OWN_DEMO.includes(id));
const unknown = wanted.filter((id) => !TOPICS[id]);
if (unknown.length) throw new Error(`unknown topics: ${unknown.join(", ")}`);

// The folders shown in Settings, Storage must be neutral demo folders (on
// both servers when a topic shows two).
const servers = wanted.some((id) => TWO_SERVERS.includes(id)) ? [base, joiner] : [base];
for (const path of servers.flatMap((server) => ["/api/storage", "/api/status"].map((p) => `${server}${p}`))) {
  const text = await fetch(path).then((r) => r.text());
  const hit = text.match(LEAK);
  if (hit) {
    console.error(`Refusing to record: ${path} shows "${hit[0]}". Start the demo server with neutral folders (docs/guide/README.md).`);
    process.exit(2);
  }
}

// Load the note model before any video, so "Loading the note model" (only the
// first draft after starting OpenBark) never shows. Drafting a template from
// an example loads it and saves nothing.
if (wanted.some((id) => ["record", "review", "documents"].includes(id))) {
  const res = await fetch(`${base}/api/templates/from-example`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-OpenBark": "1" },
    body: JSON.stringify({ llm: LLM, text: "Subjective\nObjective\nAssessment\nPlan" }),
  });
  if (!res.ok) console.warn(`Couldn't load the note model first (${res.status}); the first draft will show it loading.`);
}

// Runs in the page: report any visible text, field value or label that would show private paths.
function leakWatch(source) {
  const re = new RegExp(source, "i");
  const scan = () => {
    if (!document.body) return;
    const parts = [document.title, document.body.innerText];
    for (const el of document.querySelectorAll("input, textarea, select")) parts.push(el.value);
    for (const el of document.querySelectorAll("[title], [aria-label], [placeholder], [aria-valuetext]"))
      parts.push(el.getAttribute("title"), el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.getAttribute("aria-valuetext"));
    for (const text of parts) {
      const m = text && text.match(re);
      if (m) {
        const at = text.indexOf(m[0]);
        window.__helpLeak?.(text.slice(Math.max(0, at - 40), at + 60));
      }
    }
  };
  setInterval(scan, 400);
  addEventListener("DOMContentLoaded", scan);
}

const failedDir = resolve("../../target/help-video-failed");
const browser = await chromium.launch({
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${fakeMic}`,
  ],
});
let failures = 0;
for (const id of wanted) {
  rmSync(tmpDir, { recursive: true, force: true });
  const ctx = await browser.newContext({
    viewport: size,
    colorScheme: theme,
    recordVideo: { dir: tmpDir, size },
    permissions: ["microphone", "clipboard-read", "clipboard-write"],
    acceptDownloads: true,
  });
  const member = SETUP[id] ? await SETUP[id](ctx) : null;
  // The demo server takes its throwaway key from OPENBARK_DATA_KEY, because
  // its own keychain entry would be this computer's real key. Show the
  // Encryption card as an installed app shows it (key in the keychain).
  await ctx.route("**/api/status", async (route) => {
    const res = await route.fetch();
    const body = await res.json().catch(() => null);
    if (body?.encryption?.source === "environment") body.encryption.source = "keychain";
    await route.fulfill(body ? { response: res, json: body } : { response: res });
  });
  const leaks = new Set();
  await ctx.exposeBinding("__helpLeak", (_source, text) => leaks.add(text));
  const fresh = id === "getting-started";
  await ctx.addInitScript(
    ({ seed, fresh, theme, member }) => {
      try {
        localStorage.setItem("openbark.theme", theme);
        if (!fresh && !localStorage.getItem("openbark.settings"))
          localStorage.setItem("openbark.settings", JSON.stringify(seed));
        if (member) localStorage.setItem("openbark.user", JSON.stringify(member));
      } catch {
        // Storage can be unavailable; the theme still follows colorScheme.
      }
    },
    { seed: SEEDED, fresh, theme, member },
  );
  await ctx.addInitScript(overlay, theme);
  await ctx.addInitScript(leakWatch, LEAK.source);
  const page = await ctx.newPage();
  const reel = { opened: Date.now(), marks: [], problems: [] };
  reels.set(page, reel);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  try {
    await TOPICS[id](page);
    await page.waitForTimeout(500);
  } catch (e) {
    errors.push(String(e).split("\n")[0]);
  }
  errors.push(...reel.problems);
  // Nothing to keep or look at: start again with fresh servers.
  if (errors.some((e) => e.includes(OTHER_WORDS))) {
    await ctx.close();
    await browser.close();
    console.log(`${id}: ${OTHER_WORDS}`);
    process.exit(3);
  }
  const video = page.video();
  // What was on screen when a topic stopped, beside its recording.
  if (errors.length) {
    mkdirSync(failedDir, { recursive: true });
    await page.screenshot({ path: `${failedDir}/${id}${suffix}.png` }).catch(() => {});
  }
  await ctx.close();
  const path = await video.path();
  const name = `${id}${suffix}.webm`;
  if (leaks.size) errors.push(`private text on screen: ${[...leaks].slice(0, 3).join(" / ")}`);
  writeFileSync(`${errors.length ? (mkdirSync(failedDir, { recursive: true }), failedDir) : outDir}/${id}${suffix}.json`, JSON.stringify(reel.marks, null, 1));
  if (errors.length) {
    // Never ship a broken or leaking video: keep it aside to look at.
    failures++;
    mkdirSync(failedDir, { recursive: true });
    renameSync(path, `${failedDir}/${name}`);
    console.log(`${name}: FAILED ${errors.join(" | ")}`);
  } else {
    renameSync(path, `${outDir}/${name}`);
    console.log(`${name}: ok`);
  }
}
await browser.close();
rmSync(tmpDir, { recursive: true, force: true });
// At once: the phone topic's made-up Twilio account would keep this waiting.
process.exit(failures ? 1 : 0);
