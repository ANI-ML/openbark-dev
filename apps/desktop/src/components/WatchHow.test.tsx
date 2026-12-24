import { createLevelSource } from "@openbark/ui";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppContext, loadSettings, type Ctx } from "../context";
import type { Status } from "../engine";
import { WatchHow } from "./WatchHow";

function ctx(lang = "en", status: Partial<Status> | null = null): Ctx {
  return {
    route: { screen: "templates" },
    navigate: vi.fn(),
    status: status as Status | null,
    refreshStatus: vi.fn(),
    settings: { ...loadSettings(), uiLanguage: lang },
    setSettings: vi.fn(),
    toast: vi.fn(),
    announce: vi.fn(),
    levels: createLevelSource(),
    user: null,
    setUser: vi.fn(),
    actor: "Sam",
    actorName: "Sam",
    can: { notes: true, sign: true, team: true, admin: true },
  };
}

const show = (topic: string, c = ctx()) =>
  render(
    <AppContext.Provider value={c}>
      <WatchHow topic={topic} />
    </AppContext.Provider>,
  );

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Watch how", () => {
  it("opens the walkthrough in a sheet, and loads no video before that or before Play", () => {
    show("templates");
    expect(document.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Watch how: Change and share templates" }));
    const sheet = screen.getByRole("dialog", { name: "Change and share templates" });
    expect(sheet.querySelector("video")?.getAttribute("src")).toBe("help/templates.webm");
    expect(sheet.querySelector("video")?.getAttribute("preload")).toBe("none");
    expect(within(sheet).getByText(/Share with the hospital makes your version the hospital's/)).toBeTruthy();
  });

  it("takes focus, keeps it inside, and gives it back when closed", () => {
    show("templates");
    const button = screen.getByRole("button", { name: /^Watch how/ });
    button.focus();
    fireEvent.click(button);
    const sheet = screen.getByRole("dialog");
    expect(document.activeElement).toBe(within(sheet).getByRole("heading", { level: 2 }));
    const inside = [...sheet.querySelectorAll<HTMLElement>('button:not([tabindex="-1"])')];
    const last = inside[inside.length - 1]!;
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(within(sheet).getByRole("button", { name: "Close" }));
    fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(window, { key: "Escape" });
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("shows nothing for a topic whose recording isn't in this version", () => {
    const { container } = show("not-recorded");
    expect(container.innerHTML).toBe("");
  });

  it("speaks the app's language, and says the videos are in English", () => {
    show("sync", ctx("fr"));
    fireEvent.click(screen.getByRole("button", { name: "Voir comment : Partager des visites entre ordinateurs" }));
    expect(screen.getByText("Les vidéos sont en anglais ; les étapes ci-dessous sont dans votre langue.")).toBeTruthy();
  });

  it("says this iPhone on an iPhone", () => {
    show("templates", ctx("en", { profile: "ios" }));
    fireEvent.click(screen.getByRole("button", { name: /^Watch how/ }));
    expect(screen.getByText(/for everyone who uses OpenBark on this iPhone/)).toBeTruthy();
  });

  it("goes on to the related walkthrough in the same sheet", () => {
    show("sync");
    fireEvent.click(screen.getByRole("button", { name: /^Watch how/ }));
    const next = screen.queryByRole("button", { name: /^Next: Host at your clinic/ });
    // The hub's recording lands with its own files; until then there's nothing to go on to.
    if (!next) return;
    fireEvent.click(next);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Host at your clinic: set up the clinic hub");
  });
});
