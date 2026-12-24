// Help and Watch how in the real app: the list, and the sheet opened from
// Templates, the template editor, and Settings > Encrypted sync, Clinic hub
// and Phone calls. Checks that a video loads only once it's played, that focus
// goes in, stays in and comes back, that unsaved edits survive, the size of
// the targets, and that nothing leaves this computer. Saves screenshots.
//   OPENBARK_URL=http://localhost:4370 OUT_DIR=... node e2e/help-check.mjs
// Against a fresh demo server built with OPENBARK_SYNC_PREVIEW only.
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const base = process.env.OPENBARK_URL ?? "http://localhost:4370";
const out = process.env.OUT_DIR ?? "../../target/help-check";
mkdirSync(out, { recursive: true });
const variants = [
  { name: "desktop-light", viewport: { width: 1440, height: 900 }, colorScheme: "light" },
  { name: "desktop-dark", viewport: { width: 1440, height: 900 }, colorScheme: "dark" },
  { name: "tablet-reduced", viewport: { width: 900, height: 1000 }, colorScheme: "light", reducedMotion: "reduce" },
  { name: "phone-light", viewport: { width: 390, height: 844 }, colorScheme: "light", isMobile: true, hasTouch: true },
  { name: "phone-de", viewport: { width: 360, height: 780 }, colorScheme: "dark", isMobile: true, hasTouch: true, lang: "de" },
];
const problems = [];
const browser = await chromium.launch();
for (const v of variants) {
  const { name, lang, ...options } = v;
  const check = (ok, what) => {
    if (!ok) problems.push(`${name}: ${what}`);
    console.log(`  ${ok ? "ok" : "FAIL"}: ${what}`);
  };
  console.log(`- ${name}`);
  const ctx = await browser.newContext(options);
  await ctx.addInitScript((uiLanguage) => {
    localStorage.setItem(
      "openbark.settings",
      JSON.stringify({ updateCheck: "off", consentAcknowledgedAt: "2026-10-17T20:00:00Z", setupDoneAt: "2026-10-17T20:00:00Z", setupCardDismissedAt: "2026-10-17T20:00:00Z", uiLanguage }),
    );
  }, lang ?? "en");
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${name}: ${e}`));
  const videos = [];
  page.on("request", (r) => {
    if (r.url().includes(".webm")) videos.push(r.url());
    if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) problems.push(`${name}: a request to ${r.url()}`);
  });
  const go = async (hash) => {
    await page.goto(`${base}/${hash}`);
    await page.reload();
    await page.locator(".screen h1").first().waitFor();
  };
  const shot = async (what) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${out}/${name}-${what}.png` });
    check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${what} doesn't scroll sideways`);
  };
  /** Open Watch how here, look, play, and close it with the keyboard. */
  const watch = async (what, play) => {
    const button = page.locator(".watch-how").first();
    await button.waitFor();
    const box = await button.boundingBox();
    check(box.height >= 44 && box.width >= 44, `${what}: the button is ${Math.round(box.width)} by ${Math.round(box.height)}`);
    await button.scrollIntoViewIfNeeded();
    await shot(`${what}-button`);
    const before = videos.length;
    await button.focus();
    await page.keyboard.press("Enter");
    const sheet = page.locator(".help-sheet");
    await sheet.waitFor();
    await page.waitForTimeout(500);
    check(await sheet.locator("h2").evaluate((el) => el === document.activeElement), `${what}: focus is on the title`);
    check(videos.length === before, `${what}: no video loaded on opening`);
    await shot(`${what}-sheet`);
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      if (!(await sheet.evaluate((el) => el.contains(document.activeElement)))) {
        check(false, `${what}: Tab left the sheet`);
        break;
      }
    }
    if (play) {
      await sheet.locator(".help-cover button").click();
      await page.waitForFunction(() => (document.querySelector(".help-sheet video")?.currentTime ?? 0) > 2, null, { timeout: 20000 });
      check(videos.length > before, `${what}: the video plays`);
      check(videos.at(-1).includes("-dark.webm") === (options.colorScheme === "dark"), `${what}: it's the recording for the theme`);
      await shot(`${what}-playing`);
      await sheet.locator(".help-scrub").fill("20");
      await page.waitForFunction(() => (document.querySelector(".help-sheet video")?.currentTime ?? 0) >= 19.5, null, { timeout: 10000 });
      check(true, `${what}: the scrub bar moves the video`);
      await sheet.locator(".help-steps li").last().scrollIntoViewIfNeeded();
      await shot(`${what}-steps`);
    }
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    check(await button.evaluate((el) => el === document.activeElement), `${what}: focus came back to the button`);
  };

  await go("#/templates");
  await watch("templates", true);
  await go("#/templates/soap");
  const edit = page.locator(".tb-heading textarea").first();
  await edit.fill("An unsaved change.");
  await watch("editor", false);
  check((await edit.inputValue()) === "An unsaved change.", "the unsaved change is still there");
  await go("#/settings/sync");
  await watch("sync", name === "desktop-light");
  await go("#/settings/hub");
  await watch("hub", name === "desktop-dark");
  await go("#/settings/phone");
  await watch("phone", name === "phone-light");

  await go("#/help");
  await shot("help");
  const topics = page.locator(".help-topic");
  const n = await topics.count();
  const wide = options.viewport.width >= 1024;
  for (let i = 0; i < n; i++) {
    const topic = topics.nth(i);
    const title = (await topic.locator(".help-topic-title").innerText()).trim();
    check(/^\d+:\d\d$/.test((await topic.locator(".help-topic-time").innerText()).trim()), `Help says how long "${title}" is`);
    if (!wide && i > 1) continue;
    await topic.click();
    const area = page.locator(wide ? ".help-body" : ".help-sheet");
    await area.locator(".help-cover button").click();
    await area.locator("video").evaluate(
      (video) =>
        new Promise((ok, no) => {
          setTimeout(() => no(new Error("it didn't play")), 20000);
          const id = setInterval(() => video.currentTime > 0.5 && (clearInterval(id), ok()), 50);
        }),
    );
    check(true, `"${title}" plays in Help`);
    if (!wide) {
      await page.keyboard.press("Escape");
      await area.waitFor({ state: "detached" });
    }
  }
  await shot("help-after");
  await ctx.close();
}
await browser.close();
if (problems.length) {
  console.error(`\n${problems.length} problems:\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`screenshots in ${out}`);
