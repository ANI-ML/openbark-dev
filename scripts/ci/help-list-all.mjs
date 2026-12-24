// For the Help videos job only: list every topic in src/help/videos.json, so
// the app being recorded shows Watch how and Help as they'll be once the
// recordings are in it. Changes the runner's checkout; never committed.
import { readFileSync, writeFileSync } from "node:fs";

const at = (path) => new URL(`../../apps/desktop/src/help/${path}`, import.meta.url);
const list = JSON.parse(readFileSync(at("videos.json"), "utf8"));
const ids = [...readFileSync(at("topics.ts"), "utf8").matchAll(/^ {4}id: "([a-z-]+)"/gm)].map((m) => m[1]);
for (const id of ids) list[id] ??= { seconds: 60, light: 1, dark: 1 };
writeFileSync(at("videos.json"), JSON.stringify(list));
