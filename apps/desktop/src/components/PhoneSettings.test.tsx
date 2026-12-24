import { createLevelSource } from "@openbark/ui";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppContext, loadSettings, type Ctx } from "../context";
import * as engine from "../engine";
import { CallButton } from "./CallButton";
import { CallerNameGuide } from "./CallerNameGuide";
import { VERIFY_POLL_MS, VERIFY_TIMEOUT_MS } from "./PhoneNumberPicker";
import { PhoneSettings } from "./PhoneSettings";

vi.mock("../engine", async (importOriginal) => {
  const real = await importOriginal<typeof import("../engine")>();
  return {
    ...real,
    phone: vi.fn(),
    phoneBin: vi.fn(),
    phoneConnect: vi.fn(),
    phoneDisconnect: vi.fn(),
    phoneSetPrefs: vi.fn(),
    phoneCheck: vi.fn(),
    phoneNumbers: vi.fn(),
    phoneVerify: vi.fn(),
    phoneVerifyCheck: vi.fn(),
    phoneChangeNumber: vi.fn(),
    phoneBinUpdated: vi.fn(),
    openPhone: vi.fn(),
  };
});

const mocked = vi.mocked(engine);
const PREFS: engine.PhonePrefs = {
  enabled: false,
  record_calls: true,
  announcement:
    "This call is recorded for your pet's medical record. The recording stays at the clinic. Is that all right with you?",
};
const OFF: engine.PhoneView = { connected: false, twilio: null, secret: null, prefs: PREFS, ready: false, linux: false, outgoing_bin: null };
const ON: engine.PhoneView = {
  connected: true,
  twilio: {
    account_sid: "AC-made-up",
    api_key_hint: "SK…cdef",
    api_key_sid: "SK-made-up",
    computer_name: "front-desk",
    identity: "openbark_front_desk",
    caller_id: "+15555550100",
    caller_id_kind: "verified",
    pending_caller_id: null,
    pending_caller_id_kind: null,
    outgoing_bin_url: "https://handler.twilio.com/twiml/EH-made-up",
    twiml_app_sid: "AP-made-up",
  },
  secret: { location: "keychain", hint: "****0042" },
  prefs: { ...PREFS, enabled: true },
  ready: true,
  linux: false,
  outgoing_bin: "<Response/>",
};

/** Connected, with another number chosen that the Bin doesn't have yet. */
const PENDING: engine.PhoneView = {
  ...ON,
  twilio: { ...ON.twilio!, pending_caller_id: "+15555550142", pending_caller_id_kind: "twilio_number" },
  outgoing_bin: '<Response>\n  <Dial callerId="+15555550142">',
};
const COMPUTER = { profile: "desktop", platform: "windows" } as unknown as engine.Status;
const IPHONE = { profile: "ios", platform: "ios" } as unknown as engine.Status;

function ctx(team = true, status: engine.Status | null = COMPUTER): Ctx {
  return {
    route: { screen: "settings" },
    navigate: vi.fn(),
    status,
    refreshStatus: vi.fn(),
    settings: { ...loadSettings(), uiLanguage: "en" },
    setSettings: vi.fn(),
    toast: vi.fn(),
    announce: vi.fn(),
    levels: createLevelSource(),
    user: null,
    setUser: vi.fn(),
    actor: "Dr Lee",
    actorName: "Dr Lee",
    can: { notes: true, sign: team, team, admin: team },
  };
}

function show(node: React.ReactNode, c = ctx()) {
  render(<AppContext.Provider value={c}>{node}</AppContext.Provider>);
  return c;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value } });
/** Fill in Connect Twilio's account, so the account can be asked. */
function account() {
  type("Account SID", "AC-made-up");
  type("API key SID", "SK-made-up");
  type("API key secret", "pasted-secret");
}
const ACCOUNT = { account_sid: "AC-made-up", api_key_sid: "SK-made-up", api_key_secret: "pasted-secret" };
const writeText = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  mocked.phoneBin.mockImplementation(async (n) => `<Response>\n  <Dial callerId="${n}">`);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Settings > Phone calls", () => {
  it("offers Connect Twilio to a veterinarian, and says who can to everyone else", async () => {
    mocked.phone.mockResolvedValue(OFF);
    show(<PhoneSettings />);
    expect(await screen.findByRole("button", { name: "Connect Twilio" })).toBeTruthy();
    cleanup();
    show(<PhoneSettings />, ctx(false));
    expect(await screen.findByText("Only a veterinarian can connect accounts.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connect Twilio" })).toBeNull();
  });

  it("says what calling is, what it needs and the steps before anything is connected", async () => {
    mocked.phone.mockResolvedValue(OFF);
    show(<PhoneSettings />);
    for (const title of ["What you get", "What it needs", "The steps"]) {
      expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    }
    expect(screen.getByText(/Twilio account, upgraded/)).toBeTruthy();
    expect(screen.getByText(/Your clinic pays Twilio directly/)).toBeTruthy();
    expect(screen.getByText(/Calling is still in testing/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "See Twilio's prices" }).getAttribute("href")).toBe(
      "https://www.twilio.com/en-us/voice/pricing",
    );
  });

  it("hides Set up calls when asked, and only offers that while calls can't be made", async () => {
    mocked.phone.mockResolvedValue(OFF);
    const c = show(<PhoneSettings />, ctx(false));
    fireEvent.click(await screen.findByLabelText("Don't show Set up calls"));
    expect(c.setSettings).toHaveBeenCalledWith({ hideCallSetup: true });
    cleanup();
    mocked.phone.mockResolvedValue(ON);
    show(<PhoneSettings />);
    await screen.findByText("Twilio · connected");
    expect(screen.queryByLabelText("Don't show Set up calls")).toBeNull();
  });

  it("connects with a number found in the account, shows the Bin text, and never shows the secret again", async () => {
    mocked.phone.mockResolvedValue(OFF);
    mocked.phoneNumbers.mockResolvedValue([
      { phone_number: "+15555550111", friendly_name: "Main", kind: "twilio_number" },
      { phone_number: "+15555550100", friendly_name: "", kind: "verified" },
    ]);
    mocked.phoneConnect.mockResolvedValue({ phone: ON });
    const c = show(<PhoneSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect Twilio" }));
    expect(button("Find my numbers").disabled).toBe(true);
    account();
    type("This computer's name", "Front desk");
    fireEvent.click(button("Find my numbers"));
    const bought = await screen.findByRole("radio", { name: "+1 555 555 0111 Twilio number" });
    const own = screen.getByRole("radio", { name: "+1 555 555 0100 Your verified number" });
    expect(mocked.phoneNumbers).toHaveBeenCalledWith(ACCOUNT);
    fireEvent.click(bought);
    expect(await screen.findByText(/callerId="\+15555550111"/)).toBeTruthy();
    fireEvent.click(button("Copy"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("+15555550111")));
    // Another number after copying: the text follows it, and says to paste again.
    fireEvent.click(own);
    expect(await screen.findByText(/callerId="\+15555550100"/)).toBeTruthy();
    expect(screen.queryByText(/callerId="\+15555550111"/)).toBeNull();
    expect(screen.getByText(/You chose another number after copying/)).toBeTruthy();
    expect(screen.getByText("Chosen: +1 555 555 0100, Your verified number")).toBeTruthy();
    type("Outgoing Bin URL", "https://handler.twilio.com/twiml/EH-made-up");
    fireEvent.click(button("Connect"));
    await waitFor(() =>
      expect(mocked.phoneConnect).toHaveBeenCalledWith({
        ...ACCOUNT,
        computer_name: "Front desk",
        caller_id: "+15555550100",
        outgoing_bin_url: "https://handler.twilio.com/twiml/EH-made-up",
      }),
    );
    await waitFor(() => expect(c.toast).toHaveBeenCalledWith("Connected to Twilio. Calls show +1 555 555 0100."));
    expect(await screen.findByText("Twilio · connected")).toBeTruthy();
    expect(screen.getByText("SK…cdef")).toBeTruthy();
    expect(document.body.textContent).not.toContain("pasted-secret");
  });

  it("still takes a typed number", async () => {
    mocked.phone.mockResolvedValue(OFF);
    mocked.phoneConnect.mockRejectedValue(new Error("no"));
    show(<PhoneSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect Twilio" }));
    fireEvent.click(button("Type a number instead"));
    type("Caller ID", "(555) 555-0100");
    expect(await screen.findByText(/callerId="\+15555550100"/)).toBeTruthy();
    expect(screen.getByText("Chosen: +1 555 555 0100")).toBeTruthy();
    fireEvent.click(button("Connect"));
    await waitFor(() => expect(mocked.phoneConnect).toHaveBeenCalledWith(expect.objectContaining({ caller_id: "+15555550100" })));
  });

  it("says when the account has no numbers, and why it couldn't be asked", async () => {
    mocked.phone.mockResolvedValue(OFF);
    mocked.phoneNumbers.mockResolvedValueOnce([]);
    show(<PhoneSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect Twilio" }));
    account();
    fireEvent.click(button("Find my numbers"));
    expect(await screen.findByText(/no number that can make calls yet/)).toBeTruthy();
    mocked.phoneNumbers.mockRejectedValueOnce(new Error("Twilio didn't accept this key."));
    fireEvent.click(button("Find my numbers"));
    expect((await screen.findByRole("alert")).textContent).toContain("Twilio didn't accept this key");
  });

  it("shows Twilio's refusal in plain words and keeps the form", async () => {
    mocked.phone.mockResolvedValue(OFF);
    mocked.phoneConnect.mockRejectedValue(
      new Error("Twilio didn't accept this key. Check the SID and secret, or make a new key in your Twilio console."),
    );
    show(<PhoneSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect Twilio" }));
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Twilio didn't accept this key");
    expect(screen.getByLabelText(/^Account SID/)).toBeTruthy();
  });

  it("turns the phone on, runs the checks, and disconnects with the reminder", async () => {
    mocked.phone.mockResolvedValue({ ...ON, prefs: PREFS, ready: false });
    mocked.phoneSetPrefs.mockResolvedValue(ON);
    mocked.phoneCheck.mockResolvedValue([
      { id: "key", ok: true, message: "Twilio accepts this computer's key." },
      { id: "trial", ok: null, message: "Real calls need an upgraded Twilio account. Trials can't connect calls through OpenBark." },
    ]);
    mocked.phoneDisconnect.mockResolvedValue({ note: "Also delete this key in your Twilio console, so it can't be used anywhere else." });
    const c = show(<PhoneSettings />);
    fireEvent.click(await screen.findByLabelText("Turn on the phone on this computer"));
    await waitFor(() => expect(mocked.phoneSetPrefs).toHaveBeenCalledWith({ ...PREFS, enabled: true }));
    fireEvent.click(screen.getByRole("button", { name: "Check setup" }));
    expect(await screen.findByText(/upgraded Twilio account/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Also delete it in your Twilio console");
    fireEvent.click(screen.getAllByRole("button", { name: "Disconnect" })[1]!);
    await waitFor(() => expect(c.toast).toHaveBeenCalledWith(expect.stringContaining("Also delete this key")));
  });

  it("shows where the number comes from once Check setup has found out, and keeps an announcement being edited", async () => {
    mocked.phone.mockResolvedValue({ ...ON, twilio: { ...ON.twilio!, caller_id_kind: null } });
    mocked.phoneCheck.mockResolvedValue([]);
    show(<PhoneSettings />);
    expect(await screen.findByText(/OpenBark isn't sure where this number comes from/)).toBeTruthy();
    type("Announcement", "We record calls. Is that all right?");
    mocked.phone.mockResolvedValue(ON);
    fireEvent.click(button("Check setup"));
    await waitFor(() => expect(screen.queryByText(/OpenBark isn't sure/)).toBeNull());
    expect(screen.getByText("Your verified number")).toBeTruthy();
    expect((screen.getByLabelText(/^Announcement/) as HTMLTextAreaElement).value).toBe("We record calls. Is that all right?");
  });

  it("can't be changed by someone who isn't a veterinarian", async () => {
    mocked.phone.mockResolvedValue(ON);
    show(<PhoneSettings />, ctx(false));
    expect(((await screen.findByLabelText("Turn on the phone on this computer")) as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
  });
});

describe("Verifying the clinic's own number", () => {
  /** Connect Twilio with the account typed and "Use my clinic's own number" open. */
  async function open() {
    mocked.phone.mockResolvedValue(OFF);
    show(<PhoneSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect Twilio" }));
    account();
    fireEvent.click(button("Use my clinic's own number"));
    type("Your clinic's number", "555 555 0142");
    vi.useFakeTimers();
  }
  const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("shows the code to type and a timer, and moves on once Twilio lists the number", async () => {
    await open();
    type("Extension", "204");
    mocked.phoneVerify.mockResolvedValue({ phone_number: "+15555550142", code: "042042", ready: null });
    mocked.phoneVerifyCheck.mockResolvedValueOnce(false).mockResolvedValue(true);
    fireEvent.click(button("Have Twilio call this number"));
    await settle();
    expect(mocked.phoneVerify).toHaveBeenCalledWith(ACCOUNT, "555 555 0142", "204");
    expect(screen.getByText(/Twilio is calling \+1 555 555 0142/)).toBeTruthy();
    expect(screen.getByLabelText("0 4 2 0 4 2").textContent).toBe("042 042");
    expect(screen.getByRole("timer").textContent).toBe("Waiting 00:00 of 03:00");
    await settle(VERIFY_POLL_MS);
    expect(screen.getByRole("timer").textContent).toBe("Waiting 00:04 of 03:00");
    expect(mocked.phoneVerifyCheck).toHaveBeenCalledWith(ACCOUNT, "+15555550142");
    await settle(VERIFY_POLL_MS);
    expect(screen.getByText("Chosen: +1 555 555 0142, Your verified number")).toBeTruthy();
    expect(screen.queryByLabelText("0 4 2 0 4 2")).toBeNull();
    // It stops asking, and Twilio was asked to call once.
    await settle(VERIFY_POLL_MS * 5);
    expect(mocked.phoneVerifyCheck).toHaveBeenCalledTimes(2);
    expect(mocked.phoneVerify).toHaveBeenCalledTimes(1);
  });

  it("stops after three minutes, and can check again without another call or try again", async () => {
    await open();
    mocked.phoneVerify.mockResolvedValue({ phone_number: "+15555550142", code: "042042", ready: null });
    mocked.phoneVerifyCheck.mockResolvedValue(false);
    fireEvent.click(button("Have Twilio call this number"));
    await settle(VERIFY_TIMEOUT_MS + VERIFY_POLL_MS);
    expect(screen.getByText(/\+1 555 555 0142 isn't verified yet/)).toBeTruthy();
    fireEvent.click(button("The code was typed, check again"));
    await settle();
    expect(screen.getByText("Not verified yet.")).toBeTruthy();
    expect(mocked.phoneVerify).toHaveBeenCalledTimes(1);
    fireEvent.click(button("Try again"));
    await settle();
    expect(mocked.phoneVerify).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("0 4 2 0 4 2")).toBeTruthy();
  });

  it("cancels: it stops asking, and says Twilio may still call", async () => {
    await open();
    mocked.phoneVerify.mockResolvedValue({ phone_number: "+15555550142", code: "042042", ready: null });
    mocked.phoneVerifyCheck.mockResolvedValue(true);
    fireEvent.click(button("Have Twilio call this number"));
    await settle();
    fireEvent.click(within(screen.getByRole("group", { name: "Use my clinic's own number" })).getByRole("button", { name: "Cancel" }));
    expect(screen.getByText(/Twilio may still call that phone/)).toBeTruthy();
    await settle(VERIFY_POLL_MS * 3);
    expect(mocked.phoneVerifyCheck).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Chosen/)).toBeNull();
  });

  it("needs no call for a number that's verified already", async () => {
    await open();
    mocked.phoneVerify.mockResolvedValue({ phone_number: "+15555550142", code: null, ready: "verified" });
    fireEvent.click(button("Have Twilio call this number"));
    await settle();
    expect(screen.getByText("Chosen: +1 555 555 0142, Your verified number")).toBeTruthy();
    expect(mocked.phoneVerifyCheck).not.toHaveBeenCalled();
  });

  it("gives the manual way when Twilio refuses", async () => {
    await open();
    mocked.phoneVerify.mockRejectedValue(
      new Error(
        "Twilio didn't let this API key start the verification call. Verify the number in your Twilio console instead, under Phone Numbers > Verified Caller IDs, then choose Find my numbers.",
      ),
    );
    fireEvent.click(button("Have Twilio call this number"));
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("Phone Numbers > Verified Caller IDs");
    expect(screen.getByRole("link", { name: "Open verified caller IDs in Twilio" }).getAttribute("href")).toBe(
      "https://www.twilio.com/console/phone-numbers/verified",
    );
    expect(screen.getByLabelText(/^Your clinic's number/)).toBeTruthy();
  });

  it("stops waiting when Twilio can't be asked three times in a row", async () => {
    await open();
    mocked.phoneVerify.mockResolvedValue({ phone_number: "+15555550142", code: "042042", ready: null });
    mocked.phoneVerifyCheck.mockRejectedValue(new Error("Can't reach Twilio."));
    fireEvent.click(button("Have Twilio call this number"));
    await settle(VERIFY_POLL_MS * 2);
    expect(screen.queryByRole("alert")).toBeNull();
    await settle(VERIFY_POLL_MS);
    expect(screen.getByRole("alert").textContent).toContain("Can't reach Twilio.");
    expect(button("Try again")).toBeTruthy();
  });
});

describe("Changing the number on a connected computer", () => {
  it("needs no key, and calls show the old number until the Bin is confirmed", async () => {
    mocked.phone.mockResolvedValue(ON);
    mocked.phoneNumbers.mockResolvedValue([
      { phone_number: "+15555550142", friendly_name: "", kind: "twilio_number" },
      { phone_number: "+15555550100", friendly_name: "", kind: "verified" },
    ]);
    mocked.phoneChangeNumber.mockResolvedValue(PENDING);
    const c = show(<PhoneSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Change number" }));
    const sheet = within(screen.getByRole("dialog", { name: "Change number" }));
    expect(sheet.queryByLabelText(/^API key secret/)).toBeNull();
    fireEvent.click(sheet.getByRole("button", { name: "Find my numbers" }));
    expect(mocked.phoneNumbers).toHaveBeenCalledWith(undefined);
    // The number in use now can't be "changed" to.
    fireEvent.click(await sheet.findByRole("radio", { name: /0100/ }));
    expect((sheet.getByRole("button", { name: "Use this number" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(sheet.getByRole("radio", { name: /0142/ }));
    fireEvent.click(sheet.getByRole("button", { name: "Use this number" }));
    await waitFor(() => expect(mocked.phoneChangeNumber).toHaveBeenCalledWith("+15555550142"));
    // The next step is the Bin: the new text, and the old number named as what calls show.
    expect(await sheet.findByText("Calls still show +1 555 555 0100.")).toBeTruthy();
    expect(sheet.getByText(/callerId="\+15555550142"/)).toBeTruthy();
    expect(c.toast).not.toHaveBeenCalled();
    // Closing the sheet loses nothing.
    fireEvent.click(sheet.getByRole("button", { name: "Finish later" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Calls still show +1 555 555 0100.")).toBeTruthy();

    const done = { ...ON, twilio: { ...ON.twilio!, caller_id: "+15555550142", caller_id_kind: "twilio_number" as const } };
    mocked.phoneBinUpdated.mockResolvedValue(done);
    fireEvent.click(button("I've updated the Bin in Twilio"));
    await waitFor(() => expect(mocked.phoneBinUpdated).toHaveBeenCalledWith("+15555550142"));
    await waitFor(() => expect(c.toast).toHaveBeenCalledWith("Calls now show +1 555 555 0142."));
    expect(screen.queryByText(/^Calls still show/)).toBeNull();
  });

  it("is still waiting after a restart, and can be dropped", async () => {
    mocked.phone.mockResolvedValue(PENDING);
    mocked.phoneChangeNumber.mockResolvedValue(ON);
    show(<PhoneSettings />);
    expect(await screen.findByRole("heading", { name: "Finish changing the number in Twilio" })).toBeTruthy();
    fireEvent.click(button("Copy"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(PENDING.outgoing_bin));
    fireEvent.click(button("Keep +1 555 555 0100"));
    await waitFor(() => expect(mocked.phoneChangeNumber).toHaveBeenCalledWith("+15555550100"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Finish changing the number in Twilio" })).toBeNull());
  });

  it("keeps the waiting number when the key is changed, and doesn't claim it", async () => {
    mocked.phone.mockResolvedValue(PENDING);
    mocked.phoneConnect.mockResolvedValue({ phone: PENDING });
    const c = show(<PhoneSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Change key or Bin" }));
    const sheet = within(screen.getByRole("dialog", { name: "Change key or Bin" }));
    expect(sheet.getByText("Calls still show +1 555 555 0100 until your Bin has +1 555 555 0142.")).toBeTruthy();
    fireEvent.click(sheet.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(mocked.phoneConnect).toHaveBeenCalledWith(expect.objectContaining({ caller_id: "+15555550142" })));
    await waitFor(() => expect(c.toast).toHaveBeenCalledWith("Connected to Twilio. Calls still show +1 555 555 0100."));
  });

  it("shows the waiting number to everyone, and only a veterinarian can finish it", async () => {
    mocked.phone.mockResolvedValue(PENDING);
    show(<PhoneSettings />, ctx(false));
    expect(await screen.findByText("Calls still show +1 555 555 0100.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "I've updated the Bin in Twilio" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change number" })).toBeNull();
  });
});

describe("The name clients see", () => {
  const guide = (number: string, kind: engine.CallerIdKind | null) => {
    show(<CallerNameGuide number={number} kind={kind} />);
    // Always: no promise, the friendly name isn't it, and the practical tip.
    expect(screen.getByText(/a name may not show on every phone/)).toBeTruthy();
    expect(screen.getByText(/friendly name in your Twilio console is only a label/)).toBeTruthy();
    expect(screen.getByText(/Ask clients to save your clinic's number/)).toBeTruthy();
    return screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent);
  };

  it("US number from Twilio: caller name registration, with a checker that sends nothing", async () => {
    expect(guide("+12125550100", "twilio_number")).toEqual(["A US number bought from Twilio"]);
    expect(screen.getByText(/EIN or DUNS number/)).toBeTruthy();
    expect(screen.getByText(/Caller Name Lookup to Enabled/)).toBeTruthy();
    expect(screen.getByText(/isn't saved or sent anywhere/)).toBeTruthy();
    const copy = button("Copy the name");
    expect(copy.disabled).toBe(true);
    type("Check a name", "24 Hour Vets & Co");
    expect(screen.getByText("17 of 15 characters")).toBeTruthy();
    for (const why of ["Too long. Use 15 characters or fewer.", "Start with a letter.", "Use only letters, numbers, periods, commas and spaces."]) {
      expect(screen.getByText(why)).toBeTruthy();
    }
    expect(copy.disabled).toBe(true);
    type("Check a name", "MAPLE ST VET");
    expect(screen.getByText("12 of 15 characters")).toBeTruthy();
    expect(screen.getByText(/The format fits\. Twilio also refuses/)).toBeTruthy();
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("MAPLE ST VET"));
  });

  it("Canadian number from Twilio: no registration, Branded Calling in beta", () => {
    expect(guide("+14165550100", "twilio_number")).toEqual(["A Canadian number bought from Twilio"]);
    expect(screen.getByText(/can't register a caller name for Canadian numbers/)).toBeTruthy();
    expect(screen.getByText(/public beta in Canada/)).toBeTruthy();
    expect(screen.queryByLabelText("Check a name")).toBeNull();
  });

  it("the clinic's own number: its phone company, and nothing promised", () => {
    expect(guide("+12125550100", "verified")).toEqual(["Your clinic's own number"]);
    expect(screen.getByText(/comes from the phone company that gives you this number, not from Twilio/)).toBeTruthy();
    expect(screen.getByText(/It isn't confirmed whether that name shows/)).toBeTruthy();
    expect(screen.queryByLabelText("Check a name")).toBeNull();
  });

  it("toll-free and other countries: clients see the number", () => {
    expect(guide("+18005550100", "twilio_number")).toEqual(["A toll-free number bought from Twilio"]);
    cleanup();
    expect(guide("+442079460100", "twilio_number")).toEqual(["A number from another country, bought from Twilio"]);
  });

  it("shows each case when it can't tell", () => {
    expect(guide("+15555550100", null)).toEqual([
      "A US number bought from Twilio",
      "A Canadian number bought from Twilio",
      "Your clinic's own number",
    ]);
    expect(screen.getByText(/OpenBark isn't sure where this number comes from/)).toBeTruthy();
  });
});

describe("Call", () => {
  /** The button's name once the phone's state is known, or null when there's none. */
  async function name(view: engine.PhoneView, c: Ctx, offerSetup = true) {
    cleanup();
    mocked.phone.mockClear();
    mocked.phone.mockResolvedValue(view);
    show(<CallButton patientId="p-bella" offerSetup={offerSetup} />, c);
    await waitFor(() => expect(mocked.phone).toHaveBeenCalled());
    await act(async () => {});
    return screen.queryByRole("button")?.textContent ?? null;
  }
  const PHONE_OFF: engine.PhoneView = { ...ON, prefs: PREFS, ready: false };
  const UNFINISHED: engine.PhoneView = { ...ON, ready: false };

  it("tells not connected, turned off, unfinished and ready apart", async () => {
    expect(await name(OFF, ctx())).toBe("Set up calls");
    expect(await name(PHONE_OFF, ctx())).toBe("Turn on calls");
    expect(await name(UNFINISHED, ctx())).toBe("Set up calls");
    expect(await name(ON, ctx())).toBe("Call");
  });

  it("offers nothing where setup isn't offered (Review), when hidden, on the iPhone, or before the device is known", async () => {
    expect(await name(OFF, ctx(), false)).toBeNull();
    expect(await name(PHONE_OFF, ctx(), false)).toBeNull();
    const hidden = ctx();
    hidden.settings = { ...hidden.settings, hideCallSetup: true };
    expect(await name(OFF, hidden)).toBeNull();
    expect(await name(ON, hidden)).toBe("Call");
    expect(await name(OFF, ctx(true, IPHONE))).toBeNull();
    expect(await name(OFF, ctx(true, null))).toBeNull();
    mocked.phone.mockRejectedValue(new Error("no"));
    cleanup();
    show(<CallButton offerSetup />);
    await act(async () => {});
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("takes a veterinarian to the settings, and tells anyone else who can", async () => {
    const vet = ctx();
    await name(OFF, vet);
    fireEvent.click(button("Set up calls"));
    expect(vet.navigate).toHaveBeenCalledWith({ screen: "settings", section: "phone" });
    const tech = ctx(false);
    await name(OFF, tech);
    fireEvent.click(button("Set up calls"));
    expect(tech.navigate).not.toHaveBeenCalled();
    expect(tech.toast).toHaveBeenLastCalledWith("A veterinarian sets up calls, in Settings, Phone calls.", undefined, expect.anything());
    await name(PHONE_OFF, tech);
    fireEvent.click(button("Turn on calls"));
    expect(tech.toast).toHaveBeenLastCalledWith(
      expect.stringContaining("The phone is off on this computer. A veterinarian can turn it on"),
      undefined,
      expect.anything(),
    );
  });

  it("appears only when the phone is ready, and opens the phone window for the patient", async () => {
    mocked.phone.mockResolvedValue(OFF);
    show(<CallButton patientId="p-bella" />);
    await waitFor(() => expect(mocked.phone).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Call" })).toBeNull();
    cleanup();
    mocked.phone.mockResolvedValue(ON);
    mocked.openPhone.mockResolvedValue(false);
    const c = show(<CallButton patientId="p-bella" />);
    fireEvent.click(await screen.findByRole("button", { name: "Call" }));
    await waitFor(() => expect(mocked.openPhone).toHaveBeenCalledWith({ patient_id: "p-bella" }));
    await waitFor(() => expect(c.toast).toHaveBeenCalledWith("Allow pop-ups for this page to make calls."));
  });
});
