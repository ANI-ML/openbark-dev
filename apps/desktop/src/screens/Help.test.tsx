import { createLevelSource } from "@openbark/ui";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppContext, loadSettings, type Ctx } from "../context";
import { HELP_TOPICS, shownTopics } from "../help/topics";
import { Help } from "./Help";

function ctx(): Ctx {
  return {
    route: { screen: "help" },
    navigate: vi.fn(),
    status: null,
    refreshStatus: vi.fn(),
    settings: { ...loadSettings(), uiLanguage: "en" },
    setSettings: vi.fn(),
    toast: vi.fn(),
    announce: vi.fn(),
    levels: createLevelSource(),
    user: null,
    setUser: vi.fn(),
    actor: "Dr Rivera",
    actorName: "Dr Rivera",
    can: { notes: true, sign: true, team: true, admin: true },
  } as Ctx;
}

function systemDark(dark: boolean, narrow = false) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: (dark && query.includes("dark")) || (narrow && query.includes("1023px")),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function videoSrc(container: HTMLElement) {
  return container.querySelector("video")?.getAttribute("src");
}

function show() {
  return render(
    <AppContext.Provider value={ctx()}>
      <Help />
    </AppContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-theme");
});

describe("Help videos follow the theme", () => {
  it("plays the light recording in the light theme", () => {
    systemDark(false);
    const { container } = show();
    expect(videoSrc(container)).toBe("help/getting-started.webm");
  });

  it("plays the dark recording when the system is dark and no theme is chosen", () => {
    systemDark(true);
    const { container } = show();
    expect(videoSrc(container)).toBe("help/getting-started-dark.webm");
  });

  it("an explicit choice on <html> wins over the system, and changes follow it", async () => {
    systemDark(true);
    document.documentElement.setAttribute("data-theme", "light");
    const { container } = show();
    expect(videoSrc(container)).toBe("help/getting-started.webm");
    await act(async () => {
      document.documentElement.setAttribute("data-theme", "dark");
      await Promise.resolve();
    });
    expect(videoSrc(container)).toBe("help/getting-started-dark.webm");
  });

  it("falls back to the light recording if the dark one can't load", () => {
    systemDark(false);
    document.documentElement.setAttribute("data-theme", "dark");
    const { container } = show();
    const video = container.querySelector("video");
    expect(video?.getAttribute("src")).toBe("help/getting-started-dark.webm");
    fireEvent.error(video as HTMLVideoElement);
    expect(videoSrc(container)).toBe("help/getting-started.webm");
  });

  it("says so if neither recording can play, and keeps the steps", () => {
    systemDark(false);
    const { container, getByText } = show();
    fireEvent.error(container.querySelector("video") as HTMLVideoElement);
    expect(container.querySelector("video")).toBeNull();
    expect(getByText("This video can't play here. The steps below cover the same things.")).toBeTruthy();
    expect(getByText(/Read the consent notice and accept it/)).toBeTruthy();
  });

  it("loads nothing until it's played", () => {
    systemDark(false);
    const { container } = show();
    expect(container.querySelector("video")?.getAttribute("preload")).toBe("none");
    expect(container.querySelector("video")?.hasAttribute("autoplay")).toBe(false);
  });
});

describe("Playing a video", () => {
  // jsdom plays nothing, and says so.
  const canPlay = (answer: CanPlayTypeResult) => vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue(answer);
  afterEach(() => vi.restoreAllMocks());

  it("says at once that it can't on a device without a decoder, and keeps the steps", () => {
    systemDark(false);
    canPlay("");
    const { getAllByRole, getByText } = show();
    fireEvent.click(getAllByRole("button", { name: "Play video" })[0]!);
    expect(getByText("This video can't play here. The steps below cover the same things.")).toBeTruthy();
    expect(getByText(/Read the consent notice and accept it/)).toBeTruthy();
  });

  it("reads the whole file first, so the scrub bar works where parts of files can't be asked for", async () => {
    systemDark(false);
    canPlay("probably");
    const get = vi.fn().mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    vi.stubGlobal("fetch", get);
    const made = vi.fn(() => "blob:help");
    const freed = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: made, revokeObjectURL: freed }));
    const playing = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const { container, getAllByRole, unmount } = show();
    expect(get).not.toHaveBeenCalled();
    fireEvent.click(getAllByRole("button", { name: "Play video" })[0]!);
    await waitFor(() => expect(playing).toHaveBeenCalled());
    expect(get.mock.calls[0]?.[0]).toBe("help/getting-started.webm");
    expect(videoSrc(container)).toBe("blob:help");
    unmount();
    expect(freed).toHaveBeenCalledWith("blob:help");
    playing.mockRestore();
  });

  it("tries the file itself when it can't be read into memory", async () => {
    systemDark(false);
    canPlay("probably");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("not here")));
    const playing = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const { container, getAllByRole } = show();
    fireEvent.click(getAllByRole("button", { name: "Play video" })[0]!);
    await waitFor(() => expect(playing).toHaveBeenCalled());
    expect(videoSrc(container)).toBe("help/getting-started.webm");
    playing.mockRestore();
  });
});

describe("The list of walkthroughs", () => {
  it("says what each one covers and how long it is", () => {
    systemDark(false);
    const { getByRole } = show();
    const list = within(getByRole("navigation", { name: "Help topics" }));
    const rows = list.getAllByRole("button");
    expect(rows).toHaveLength(shownTopics.length);
    rows.forEach((row, i) => {
      const topic = shownTopics[i]!;
      expect(row.textContent).toContain(topic.title);
      expect(row.textContent).toContain(topic.summary);
      expect(row.textContent).toMatch(/\d:\d\d$/);
    });
  });

  it("opens a walkthrough in a sheet on a phone", () => {
    systemDark(false, true);
    const { container, getByRole } = show();
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(getByRole("button", { name: /Reviewing and signing/ }));
    expect(getByRole("dialog", { name: "Reviewing and signing" }).querySelector("video")?.getAttribute("src")).toBe("help/review.webm");
  });
});

describe("Help, sharing visits through the clinic hub", () => {
  it("has the test-data warning before the video, and says recordings stay where they were made", () => {
    systemDark(false);
    const { container, getByRole, getByText } = show();
    fireEvent.click(getByRole("button", { name: /Share visits between computers/ }));
    expect(videoSrc(container)).toBe("help/sync.webm");
    const notice = getByText("Preview: use test data only until the independent security review is finished.");
    expect(notice.compareDocumentPosition(container.querySelector("video")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(getByText(/Settings, Encrypted sync, and choose Join your clinic hub/)).toBeTruthy();
    expect(getByText(/It shows 6 words/)).toBeTruthy();
    expect(getByText(/Recordings never leave the device that made them/)).toBeTruthy();
  });

  it("explains hosting: the hub, and that a browser elsewhere can't open OpenBark", () => {
    const hub = HELP_TOPICS.find((x) => x.id === "hub")!;
    expect(hub.notice).toMatch(/test data only/);
    expect(hub.steps.join(" ")).toMatch(/turn on Make this computer the clinic hub/);
    expect(hub.steps.join(" ")).toMatch(/opens only on the computer it runs on, never from another one/);
  });

  it("says sharing templates stays on this computer", () => {
    const templates = HELP_TOPICS.find((x) => x.id === "templates")!;
    expect(templates.steps.join(" ")).toMatch(/Encrypted sync doesn't carry templates to other computers/);
  });
});
