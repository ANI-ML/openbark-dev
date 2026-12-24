import { describe, expect, it } from "vitest";
import { MESSAGES } from "../i18n/messages";
import { HELP_TOPICS, helpTopic, shownTopics, videoInfo, type HelpTopic } from "./topics";
import videos from "./videos.json";

/** The files that ship, by name. */
const files = Object.keys(import.meta.glob("../../public/help/*")).map((p) => p.split("/").pop());
const info = Object.entries(videos as Record<string, { seconds: number; light: number; dark: number }>);
const topics: readonly HelpTopic[] = HELP_TOPICS;

describe("Help's videos", () => {
  it("every topic shown has both recordings, and no other file ships", () => {
    const wanted = info.flatMap(([id]) => [`${id}.webm`, `${id}-dark.webm`]).sort();
    expect([...files].sort()).toEqual(wanted);
    for (const [id] of info) expect(topics.some((x) => x.id === id), id).toBe(true);
    expect(shownTopics.map((x) => x.id).sort()).toEqual(info.map(([id]) => id).sort());
  });

  it("a topic without a recording isn't shown", () => {
    expect(helpTopic("not-recorded")).toBeUndefined();
    expect(videoInfo("not-recorded")).toBeUndefined();
  });

  it("are short, and small in every installer and the iPhone app", () => {
    for (const [id, v] of info) expect(v.seconds, id).toBeLessThan(180);
    // About 30 MB for all of them together: a recording that wasn't made smaller
    // (e2e/help-encode.mjs) weighs five times what these do.
    for (const [id, v] of info) expect(Math.max(v.light, v.dark), id).toBeLessThan(5_000_000);
    const total = info.reduce((sum, [, v]) => sum + v.light + v.dark, 0);
    expect(total).toBeLessThan(40_000_000);
  });

  it("have their words in every language", () => {
    for (const topic of topics) {
      const words = [topic.title, topic.summary, ...(topic.notice ? [topic.notice] : []), ...topic.steps];
      for (const [lang, catalog] of Object.entries(MESSAGES)) for (const w of words) expect(catalog[w], `${lang}: ${w}`).toBeTruthy();
    }
  });

  it("lead to topics that exist", () => {
    for (const topic of topics) if (topic.next) expect(topics.some((x) => x.id === topic.next)).toBe(true);
  });
});
