import { createLevelSource } from "@openbark/ui";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppContext, loadSettings, type Ctx } from "../context";
import * as engine from "../engine";
import { CallButton } from "./CallButton";

// The Linux desktop app: its web view has no WebRTC, so calls are made in web mode.
vi.mock("../engine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../engine")>()),
  isDesktop: true,
  phone: vi.fn(),
}));

const mocked = vi.mocked(engine);
afterEach(cleanup);

it.each([
  [false, "Set up calls"],
  [true, "Calls in web mode"],
])("points to web mode whoever asks (ready there: %s)", async (ready, label) => {
  mocked.phone.mockResolvedValue({
    connected: ready,
    ready,
    linux: true,
    prefs: { enabled: ready, record_calls: true, announcement: "" },
  } as engine.PhoneView);
  const c = {
    navigate: vi.fn(),
    toast: vi.fn(),
    status: { profile: "desktop", platform: "linux" },
    settings: { ...loadSettings(), uiLanguage: "en" },
    levels: createLevelSource(),
    can: { notes: true, sign: true, team: true, admin: true },
  } as unknown as Ctx;
  render(
    <AppContext.Provider value={c}>
      <CallButton offerSetup />
    </AppContext.Provider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: label }));
  expect(c.toast).toHaveBeenCalledWith(expect.stringContaining("Calls work in web mode on Linux"), undefined, expect.anything());
  expect(c.navigate).not.toHaveBeenCalled();
});
