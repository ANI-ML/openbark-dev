import { expect, it } from "vitest";
import links from "../../../../engine/os-app/src/links.rs?raw";
import { TWILIO_PAGES } from "./twilioPages";

it("the web links and the pages the desktop opens are the same list", () => {
  const list = links.slice(links.indexOf("pub const TWILIO_PAGES"), links.indexOf("];"));
  const engine = Object.fromEntries([...list.matchAll(/\("([a-z-]+)",\s*"([^"]+)"\)/g)].map((m) => [m[1], m[2]]));
  expect(engine).toEqual(TWILIO_PAGES);
  for (const url of Object.values(TWILIO_PAGES)) expect(url).toMatch(/^https:\/\/(www|console)\.twilio\.com\//);
});
