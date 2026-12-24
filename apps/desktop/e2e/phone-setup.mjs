// End-to-end test of setting up calls through the clinic's own Twilio account
// (ADR-0023, 2026-12-24), in web mode, against a MOCK Twilio only: finding
// the button, choosing the number, verifying the clinic's own by a call with a
// code, changing the number and confirming the Bin, and the guide to the name
// clients see. No call is made (phone-calls.mjs does those), so it needs no
// models. Screenshots go to OUT_DIR.
//
//   FAKE_TWILIO=<path to the fake-twilio example> OPENBARK_URL=http://localhost:4330 \
//     SERVER_LOG=<the demo server's log> node e2e/phone-setup.mjs <demo folder>
//
// The demo is started as phone-calls.mjs describes: `openbark serve --port
// 4330`, built with `--features mock-twilio`, every folder in scratch, an
// OPENBARK-DEMO marker, and OPENBARK_TWILIO_API_BASE=http://127.0.0.1:4339.
// The Phone setup workflow does all that on a runner.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { chromium } from "@playwright/test";

const base = process.env.OPENBARK_URL ?? "http://localhost:4330";
const demo = process.argv[2] ? resolve(process.argv[2]) : null;
const out = process.env.OUT_DIR ?? (demo ? join(demo, "out") : ".");
const fakeTwilio = process.env.FAKE_TWILIO;
const FAKE_PORT = 4339;

function refuse(why) {
  console.error(`REFUSING TO RUN: ${why}`);
  process.exit(2);
}
const url = new URL(base);
if (url.port !== "4330") refuse("the phone demo runs on port 4330 (4317 is the clinic's own server)");
if (!["localhost", "127.0.0.1"].includes(url.hostname)) refuse("only this computer's demo can be used");
if (!demo || !existsSync(join(demo, "OPENBARK-DEMO"))) refuse("usage: node e2e/phone-setup.mjs <demo folder with OPENBARK-DEMO>");
if (/[\\/]AppData[\\/]Local[\\/]OpenBark/i.test(demo)) refuse("that's inside OpenBark's own data folder");
if (!fakeTwilio || !existsSync(fakeTwilio)) refuse("FAKE_TWILIO must name the fake-twilio example binary");
const storage = await fetch(`${base}/api/storage`).then((r) => r.json());
if (relative(join(demo, "visits"), resolve(storage.visits.path)) !== "") refuse("the server's visits folder isn't the demo's");
const now = () => fetch(`${base}/api/phone`).then((r) => r.json());
if ((await now()).connected) refuse("Twilio is already connected on this demo; start a fresh one");

mkdirSync(out, { recursive: true });
const problems = [];
const check = (ok, what) => {
  if (!ok) problems.push(what);
  console.log(`  ${ok ? "ok" : "FAIL"}: ${what}`);
};
const step = (what) => console.log(`- ${what}`);

// Made-up IDs, built from pieces so no credential-shaped string sits in the source.
const sid = (prefix, n) => `${prefix}${(0xfeed).toString(16).padStart(16, "0")}${n.toString(16).padStart(16, "0")}`;
const ACCOUNT = sid("AC", 1);
const KEY = sid("SK", 2);
const SECRET = ["e2e", "fake", "secret", "only", "0042"].join("-");
const CALLER = "+15555550100";
const BOUGHT = "+12125550111";
const BIN = `https://handler.twilio.com/twiml/${sid("EH", 3)}`;

const fake = spawn(fakeTwilio, [String(FAKE_PORT), ACCOUNT, KEY, SECRET, CALLER, BOUGHT], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((ok, fail) => {
  fake.stdout.once("data", ok);
  fake.once("exit", (code) => fail(new Error(`fake Twilio exited (${code})`)));
});

await fetch(`${base}/api/patients`, {
  method: "POST",
  headers: { "x-openbark": "1", "content-type": "application/json" },
  body: JSON.stringify({ name: "Bella", last_name: "Patel", species: "canine" }),
});

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
await context.addInitScript(() => {
  if (!localStorage.getItem("openbark.settings")) {
    localStorage.setItem(
      "openbark.settings",
      JSON.stringify({ updateCheck: "off", consentAcknowledgedAt: "2026-12-24T10:00:00Z", setupDoneAt: "2026-12-24T10:00:00Z", signer: "Dr Lee", uiLanguage: "en" }),
    );
  }
});
const remote = new Set();
await context.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => {
  remote.add(new URL(route.request().url()).host);
  return route.abort();
});
const page = await context.newPage();
page.setDefaultTimeout(20000);
page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));

const section = page.locator("section.phone-settings");
const go = async (hash) => {
  await page.goto(`${base}/#/${hash}`);
  await page.reload();
};
const shot = async (name, target = page, full = true) => {
  await page.waitForTimeout(700);
  await target.screenshot({ path: join(out, `${name}.png`), ...(target === page ? { fullPage: full } : {}) });
};
const PHONE_SIZE = { width: 360, height: 800 };
const DESKTOP_SIZE = { width: 1280, height: 900 };
async function resize(size, colorScheme) {
  await page.setViewportSize(size);
  await page.emulateMedia({ colorScheme });
}
async function fits(name) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  check(width <= 360, `${name}: no sideways scroll at 360 px (${width})`);
}
/** The same Settings page on a phone-sized window in the dark. (An open sheet closes: the two sizes have their own layouts.) */
async function narrow(name) {
  await resize(PHONE_SIZE, "dark");
  await shot(`${name}-360-dark`);
  await fits(name);
  await resize(DESKTOP_SIZE, "light");
}

try {
  // ---- 1. Calling can be found before it's set up ---------------------------------
  step("Set up calls on Patients and on a patient's page");
  await go("patients");
  await page.getByRole("button", { name: "Set up calls" }).waitFor();
  await shot("patients-setup");
  await page.getByText("Bella", { exact: false }).first().click();
  await page.getByRole("button", { name: "Edit details" }).waitFor();
  check(await page.getByRole("button", { name: "Set up calls" }).isVisible(), "a patient's page offers it too");
  await shot("patient-setup");
  await page.getByRole("button", { name: "Set up calls" }).click();
  await section.getByRole("heading", { name: "What it needs" }).waitFor();
  check(page.url().endsWith("#/settings/phone"), "it opens Settings, Phone calls");
  await shot("settings-not-connected");
  await narrow("settings-not-connected");
  await section.getByLabel("Don't show Set up calls").check();
  await go("patients");
  await page.getByText("Bella", { exact: false }).first().waitFor();
  await page.waitForTimeout(800);
  check((await page.getByRole("button", { name: "Set up calls" }).count()) === 0, "and stays away when asked to");
  await go("settings/phone");
  await section.getByLabel("Don't show Set up calls").uncheck();

  // ---- 2. Connect, choosing a number the account has ------------------------------
  step("Connect Twilio with a number found in the account");
  await section.getByRole("button", { name: "Connect Twilio" }).click();
  const sheet = page.getByRole("dialog", { name: "Connect Twilio" });
  const fill = (label, value) => sheet.getByLabel(new RegExp(`^${label}`)).fill(value);
  check(await sheet.getByRole("button", { name: "Find my numbers" }).isDisabled(), "numbers wait for the key");
  await fill("Account SID", ACCOUNT);
  await fill("API key SID", KEY);
  await fill("API key secret", "not-the-right-secret-000000");
  await fill("This computer's name", "Front desk");
  await sheet.getByRole("button", { name: "Find my numbers" }).click();
  check((await sheet.getByRole("alert").textContent()).includes("Twilio didn't accept this key"), "a wrong key is named at once");
  await fill("API key secret", SECRET);
  await sheet.getByRole("button", { name: "Find my numbers" }).click();
  const own = sheet.getByRole("radio", { name: /0100 Your verified number$/ });
  await own.waitFor();
  check(await sheet.getByRole("radio", { name: /0111 Twilio number$/ }).isVisible(), "each number says where it comes from");
  await own.check();
  const bin = sheet.locator("pre.phone-bin-text");
  await bin.waitFor();
  check((await bin.textContent()).includes(`callerId="${CALLER}"`), "the Bin's text has the chosen number");
  await fill("Outgoing Bin URL", BIN);
  await shot("connect-sheet", sheet);
  await sheet.getByRole("button", { name: "Connect", exact: true }).click();
  await section.getByText("Twilio · connected").waitFor();
  await sheet.waitFor({ state: "detached" });
  await go("patients");
  await page.getByRole("button", { name: "Turn on calls" }).waitFor();
  check(true, "connected with the phone off: Turn on calls");
  await page.getByRole("button", { name: "Turn on calls" }).click();
  await section.getByLabel("Turn on the phone on this computer").click();
  await page.getByText("Phone settings saved").waitFor();
  await shot("settings-connected-own-number");
  await go("patients");
  await page.getByRole("button", { name: "Call a number" }).waitFor();
  check(true, "on: Call a number");

  // ---- 3. Change to the clinic's own number, verified by a call -------------------
  step("Change number: Twilio refuses one, then verifies another");
  await go("settings/phone");
  await section.getByRole("button", { name: "Change number" }).click();
  const change = page.getByRole("dialog", { name: "Change number" });
  await change.getByRole("button", { name: "Use my clinic's own number" }).click();
  await change.getByLabel(/^Your clinic's number/).fill("+1 555 555 0177");
  await change.getByRole("button", { name: "Have Twilio call this number" }).click();
  check((await change.getByRole("alert").textContent()).includes("Phone Numbers > Verified Caller IDs"), "a refusal gives the manual way");
  await shot("verify-refused", change);
  await change.getByLabel(/^Your clinic's number/).fill("(555) 555-0142");
  await change.getByLabel(/^Extension/).fill("204");
  await change.getByLabel(/^Extension/).press("Enter");
  await change.locator(".phone-code").waitFor();
  check((await change.locator(".phone-code").textContent()) === "042 042", "the code to type is shown");
  await page.waitForTimeout(1500);
  await shot("verify-code", change);
  await change.getByText("Chosen: +1 555 555 0142, Your verified number").waitFor({ timeout: 30000 });
  check(true, "it moves on by itself once Twilio lists the number");
  await change.getByRole("button", { name: "Use this number" }).click();
  await change.getByText("Calls still show +1 555 555 0100.").waitFor();
  check((await change.locator("pre.phone-bin-text").textContent()).includes('callerId="+15555550142"'), "the new text for the Bin");
  await change.getByRole("button", { name: "Copy", exact: true }).click();
  await page.getByText("Twilio text copied").waitFor();
  check((await page.evaluate(() => navigator.clipboard.readText())).includes('callerId="+15555550142"'), "Copy copies it");
  await shot("change-bin", change);
  await change.getByRole("button", { name: "Finish later" }).click();
  await change.waitFor({ state: "detached" });

  step("The change waits until the Bin is confirmed");
  await go("settings/phone");
  await section.getByRole("heading", { name: "Finish changing the number in Twilio" }).waitFor();
  let view = await now();
  check(view.twilio.caller_id === CALLER && view.twilio.pending_caller_id === "+15555550142", "after a reload, calls still show the old number");
  await section.getByRole("button", { name: "Check setup" }).click();
  await section.getByText(/Calls still show the old number\. Update your Bin/).waitFor();
  await shot("settings-pending");
  await narrow("settings-pending");
  await section.getByRole("button", { name: "I've updated the Bin in Twilio" }).click();
  await page.getByText("Calls now show +1 555 555 0142.").waitFor();
  view = await now();
  check(view.twilio.caller_id === "+15555550142" && !view.twilio.pending_caller_id, "confirmed: calls show the new number");

  // ---- 4. The name clients see ----------------------------------------------------
  step("The name clients see");
  check(await section.getByRole("heading", { name: "Your clinic's own number" }).isVisible(), "the clinic's own number: ask its phone company");
  await section.getByRole("button", { name: "Change number" }).click();
  await change.getByRole("button", { name: "Find my numbers" }).click();
  await change.getByRole("radio", { name: /0111 Twilio number$/ }).check();
  await change.getByRole("button", { name: "Use this number" }).click();
  await change.getByRole("button", { name: "I've updated the Bin in Twilio" }).click();
  await change.waitFor({ state: "detached" });
  await section.getByRole("heading", { name: "A US number bought from Twilio" }).waitFor();
  await section.getByLabel(/^Check a name/).fill("24 Hour Vets & Co");
  check(await section.getByText("17 of 15 characters").isVisible(), "the checker counts to 15");
  await section.getByLabel(/^Check a name/).fill("MAPLE ST VET");
  await section.getByText(/^The format fits\./).waitFor();
  await shot("settings-name-guide");
  await narrow("settings-name-guide");

  // ---- 5. The sheets on a phone-sized window --------------------------------------
  step("Change number at 360 px, dark");
  await resize(PHONE_SIZE, "dark");
  await go("settings/phone");
  await section.getByRole("button", { name: "Change number" }).click();
  await change.getByRole("button", { name: "Find my numbers" }).click();
  await change.locator("label.phone-number").first().waitFor();
  await shot("change-number-360-dark", page, false);
  await fits("change-number");
  await change.getByRole("button", { name: "Use my clinic's own number" }).click();
  for (const [what, locator] of Object.entries({
    "a number": change.locator("label.phone-number").first(),
    "a Twilio link": change.locator("a.phone-link").first(),
    "Type a number instead": change.getByRole("button", { name: "Type a number instead" }),
  })) {
    const box = await locator.boundingBox();
    check(Boolean(box && box.height >= 44), `${what} is at least 44 px tall (${box?.height})`);
  }
  await change.getByLabel(/^Your clinic's number/).fill("555 555 0143");
  await change.getByRole("button", { name: "Have Twilio call this number" }).click();
  await change.locator(".phone-code").waitFor();
  await change.locator(".phone-code").scrollIntoViewIfNeeded();
  await shot("verify-code-360-dark", page, false);
  await fits("verify-code");
  await change.locator(".phone-verify").getByRole("button", { name: "Cancel" }).click();
  await change.getByText(/Twilio may still call that phone/).waitFor();
  check(true, "Cancel stops the wait and says Twilio may still call");

  // ---- 6. Nothing private in the log, nothing sent elsewhere ----------------------
  step("the log and the network");
  if (process.env.SERVER_LOG) {
    const log = readFileSync(process.env.SERVER_LOG, "utf8");
    check(log.includes("OutgoingCallerIds.json"), "the log covers the verification request");
    for (const [what, text] of Object.entries({ "a phone number": /555\)?[ -]?555-?0|5555550\d|2125550/, "the code": /042042/, "the secret": new RegExp(SECRET) })) {
      check(!text.test(log), `the server's log doesn't hold ${what}`);
    }
  }
  check(remote.size === 0, `no request left this computer${remote.size ? `: ${[...remote].join(", ")}` : ""}`);
} catch (e) {
  problems.push(`stopped: ${e.message.split("\n")[0]}`);
  await page.screenshot({ path: join(out, "failure.png"), fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  fake.kill();
}
console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join("\n")}` : "\nall phone setup checks passed");
process.exit(problems.length ? 1 : 0);
