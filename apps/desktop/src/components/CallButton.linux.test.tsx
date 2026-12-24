import { createLevelSource } from "@openbark/ui";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppContext, loadSettings, type Ctx } from "../context";
import * as engine from "../engine";
import { CallButton } from "./CallButton";
import { PhoneSettings } from "./PhoneSettings";

// The Linux desktop app: its web view has no WebRTC, so calls are made in web mode.
vi.mock("../engine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../engine")>()),
  isDesktop: true,
  phone: vi.fn(),
}));

const mocked = vi.mocked(engine);
afterEach(cleanup);

const view = (ready: boolean) =>
  ({
    connected: ready,
    ready,
    linux: true,
    twilio: null,
    prefs: { enabled: ready, record_calls: true, announcement: "" },
  }) as unknown as engine.PhoneView;
const ctx = () =>
  ({
    navigate: vi.fn(),
    setSettings: vi.fn(),
    toast: vi.fn(),
    status: { profile: "desktop", platform: "linux" },
    settings: { ...loadSettings(), uiLanguage: "en" },
    levels: createLevelSource(),
    can: { notes: true, sign: true, team: true, admin: true },
  }) as unknown as Ctx;

it.each([
  [false, "Set up calls"],
  [true, "Calls in web mode"],
])("points to web mode whoever asks (ready there: %s)", async (ready, label) => {
  mocked.phone.mockResolvedValue(view(ready));
  const c = ctx();
  render(
    <AppContext.Provider value={c}>
      <CallButton offerSetup />
    </AppContext.Provider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: label }));
  expect(c.toast).toHaveBeenCalledWith(expect.stringContaining("Calls work in web mode on Linux"), undefined, expect.anything());
  expect(c.navigate).not.toHaveBeenCalled();
});

it.each([false, true])("can hide the button there too (ready in web mode: %s)", async (ready) => {
  mocked.phone.mockResolvedValue(view(ready));
  const c = ctx();
  render(
    <AppContext.Provider value={c}>
      <PhoneSettings />
    </AppContext.Provider>,
  );
  fireEvent.click(await screen.findByLabelText("Don't show Set up calls"));
  expect(c.setSettings).toHaveBeenCalledWith({ hideCallSetup: true });
});
