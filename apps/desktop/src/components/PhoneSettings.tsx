import { Button, Sheet, StatusDot } from "@openbark/ui";
import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../context";
import * as engine from "../engine";
import { useT } from "../i18n";
import { formatPhone, toE164 } from "../phone/format";
import { phoneState } from "./CallButton";
import { CallerNameGuide } from "./CallerNameGuide";
import { BinText, PendingNumber } from "./PhoneBin";
import { PhoneNumberPicker, type ChosenNumber } from "./PhoneNumberPicker";
import { TwilioLink } from "./TwilioLink";
import { WatchHow } from "./WatchHow";

const DEFAULT_ANNOUNCEMENT =
  "This call is recorded for your pet's medical record. The recording stays at the clinic. Is that all right with you?";

/**
 * Settings > Phone calls (ADR-0023, docs/plans/telephony.md "UI flows and
 * copy"): what calling is and what it needs, connecting the clinic's own
 * Twilio account, the number clients see (and the name, a guide), turning the
 * phone on, and the announcement. Only a veterinarian changes these; anyone
 * can call.
 */
export function PhoneSettings() {
  const app = useApp();
  const t = useT();
  const [view, setView] = useState<engine.PhoneView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [changing, setChanging] = useState(false);
  const [checks, setChecks] = useState<engine.SetupCheck[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [script, setScript] = useState("");
  const vet = app.can.team;

  const load = useCallback(() => {
    engine.phone().then(
      (v) => {
        setView(v);
        setScript(v.prefs.announcement);
      },
      (e) => setError(String(e?.message ?? e)),
    );
  }, []);
  useEffect(load, [load]);

  async function savePrefs(prefs: engine.PhonePrefs) {
    setError(null);
    try {
      const v = await engine.phoneSetPrefs(prefs);
      setView(v);
      setScript(v.prefs.announcement);
      app.toast(t("Phone settings saved"));
    } catch (e) {
      setError(t(e instanceof Error ? e.message : String(e)));
    }
  }

  async function check() {
    setChecking(true);
    setError(null);
    try {
      setChecks(await engine.phoneCheck());
      // The check may have learned where the number comes from. Only the view:
      // an announcement being edited stays as it is.
      await engine.phone().then(setView, () => {});
    } catch (e) {
      setError(t(e instanceof Error ? e.message : String(e)));
    } finally {
      setChecking(false);
    }
  }

  async function disconnect() {
    setConfirmOff(false);
    try {
      const out = await engine.phoneDisconnect();
      setChecks(null);
      load();
      app.toast(t(out.note));
    } catch (e) {
      setError(t(e instanceof Error ? e.message : String(e)));
    }
  }

  const tw = view?.twilio;
  const prefs = view?.prefs;
  return (
    <section className="group phone-settings" aria-labelledby="phone-settings-title">
      <h2 id="phone-settings-title">{t("Phone calls")}</h2>
      <p className="small muted measure">
        {t(
          "Call clients from OpenBark through your own Twilio account. You pay Twilio directly. ANI.ML Health never sees your keys or calls.",
        )}
      </p>
      <div className="watch-row">
        <WatchHow topic="phone" />
      </div>
      {error && (
        <p className="ob-notice" data-tone="danger" role="alert">
          {error}
        </p>
      )}
      {view?.linux && engine.isDesktop && (
        <p className="ob-notice">{t("Calls work in web mode on Linux. Run `openbark serve`, then open OpenBark in Chrome or Firefox.")}</p>
      )}
      {view === null ? (
        <div className="ob-skeleton" style={{ height: 80 }} />
      ) : !view.connected ? (
        <NotConnected vet={vet} onConnect={() => setConnecting(true)} />
      ) : (
        <>
          <div className="phone-card">
            <StatusDot tone="ok">{t("Twilio · connected")}</StatusDot>
            <dl className="phone-facts">
              <div>
                <dt className="small muted">{t("Caller ID")}</dt>
                <dd>
                  <span className="mono">{formatPhone(tw?.caller_id)}</span>
                  {tw?.caller_id_kind && (
                    <span className="small muted">
                      {tw.caller_id_kind === "verified" ? t("Your verified number") : t("Twilio number")}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="small muted">{t("This computer")}</dt>
                <dd className="mono">{tw?.computer_name}</dd>
              </div>
              <div>
                <dt className="small muted">{t("Key")}</dt>
                <dd className="mono">{tw?.api_key_hint}</dd>
              </div>
            </dl>
            {view.secret?.location === "sealed_file" && (
              <p className="small muted measure">
                {t(
                  "This computer's keychain isn't available, so the key secret is kept in a file sealed with OpenBark's encryption key.",
                )}
              </p>
            )}
            {vet && !tw?.pending_caller_id && (
              <div className="phone-row">
                <Button onClick={() => setChanging(true)}>{t("Change number")}</Button>
              </div>
            )}
          </div>
          <p className="small muted measure">{t("Calling is still in testing. Try it on your own phones before you call clients.")}</p>
          {/* The Change number sheet shows this itself while it's open. */}
          {tw?.pending_caller_id && !changing && (
            <PendingNumber
              view={view}
              vet={vet}
              onChange={(v) => {
                setView(v);
                setChecks(null);
              }}
            />
          )}
          {!prefs?.enabled && (
            <p className="ob-notice">{t("Twilio is connected, but the phone is off, so nobody can call from here yet.")}</p>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(prefs?.enabled)}
              disabled={!vet}
              onChange={(e) => prefs && void savePrefs({ ...prefs, enabled: e.target.checked })}
            />
            <span>{t("Turn on the phone on this computer")}</span>
          </label>
          <p className="small muted measure phone-helper">
            {t("While it's on, this computer can make calls, and Twilio's calling service is connected during each call.")}
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(prefs?.record_calls)}
              disabled={!vet}
              onChange={(e) => prefs && void savePrefs({ ...prefs, record_calls: e.target.checked })}
            />
            <span>{t("Record calls")}</span>
          </label>
          <p className="small muted measure phone-helper">
            {t("Recorded calls start with an announcement and become visits. You can choose not to record a call.")}
          </p>
          <label className="ob-field">
            <span className="label">{t("Announcement")}</span>
            <textarea
              className="ob-input tb-text measure"
              rows={3}
              value={script}
              disabled={!vet}
              onChange={(e) => setScript(e.target.value)}
            />
            <span className="ob-help">
              {t("On calls you make, you read the announcement yourself. It's shown on screen when the client answers.")}
            </span>
          </label>
          {vet && prefs && (
            <div className="phone-row">
              <Button size="compact" disabled={script === prefs.announcement} onClick={() => void savePrefs({ ...prefs, announcement: script })}>
                {t("Save announcement")}
              </Button>
              {script !== DEFAULT_ANNOUNCEMENT && (
                <button type="button" className="link small" onClick={() => setScript(DEFAULT_ANNOUNCEMENT)}>
                  {t("Use the default wording")}
                </button>
              )}
            </div>
          )}
          <ul className="phone-notes small muted measure">
            <li>
              {t(
                "We announce every recorded call, whatever your clinic's consent rule, because a client may be somewhere that needs everyone's agreement.",
              )}
            </li>
            <li>
              {t(
                "Twilio carries your calls, like any phone company, and keeps call logs (numbers, times, durations) in your account. Twilio has no Canadian data centre, so those logs are kept in the United States. It doesn't keep the audio, because OpenBark never asks it to record.",
              )}
            </li>
            <li>{t("During a call, Twilio's calling software sends call-quality figures (no audio) to your Twilio account.")}</li>
          </ul>
          {(tw?.pending_caller_id ?? tw?.caller_id) && (
            <CallerNameGuide
              number={tw?.pending_caller_id ?? tw?.caller_id ?? ""}
              kind={tw?.pending_caller_id ? tw.pending_caller_id_kind : tw?.caller_id_kind}
            />
          )}
          {checks && (
            <ul className="phone-checks" aria-label={t("Check setup")}>
              {checks.map((c) => (
                <li key={c.id}>
                  <StatusDot tone={c.ok === null ? "neutral" : c.ok ? "ok" : "danger"}>{t(c.message)}</StatusDot>
                </li>
              ))}
            </ul>
          )}
          {vet && (
            <div className="phone-row">
              <Button onClick={() => void check()} disabled={checking}>
                {checking ? t("Checking your Twilio account…") : t("Check setup")}
              </Button>
              <Button variant="ghost" onClick={() => setConnecting(true)}>
                {t("Change key or Bin")}
              </Button>
              <Button variant="danger" onClick={() => setConfirmOff(true)}>
                {t("Disconnect")}
              </Button>
            </div>
          )}
          {confirmOff && (
            <div className="ob-notice" role="alertdialog" aria-label={t("Disconnect")}>
              <span>
                {t(
                  "Disconnect Twilio? This removes the key from this computer. Also delete it in your Twilio console, so it can't be used anywhere else.",
                )}
              </span>
              <span className="notice-actions">
                <Button size="compact" variant="danger" onClick={() => void disconnect()}>
                  {t("Disconnect")}
                </Button>
                <Button size="compact" variant="ghost" onClick={() => setConfirmOff(false)}>
                  {t("Cancel")}
                </Button>
              </span>
            </div>
          )}
        </>
      )}
      {view && phoneState(view) !== "ready" && (
        <div className="phone-part">
          <label className="check">
            <input
              type="checkbox"
              checked={app.settings.hideCallSetup}
              onChange={(e) => app.setSettings({ hideCallSetup: e.target.checked })}
            />
            <span>{t("Don't show Set up calls")}</span>
          </label>
          <p className="small muted measure phone-helper">
            {t("Hides the button on Patients and on a patient's page, on this computer.")}
          </p>
        </div>
      )}
      {changing && view && (
        <ChangeNumberSheet
          view={view}
          onClose={() => setChanging(false)}
          onChange={(v) => {
            setView(v);
            setChecks(null);
          }}
        />
      )}
      {connecting && (
        <ConnectTwilioSheet
          current={view}
          onClose={() => setConnecting(false)}
          onConnected={(v) => {
            setView(v);
            setScript(v.prefs.announcement);
            setChecks(null);
            const number = formatPhone(v.twilio?.caller_id);
            app.toast(
              v.twilio?.pending_caller_id
                ? t("Connected to Twilio. Calls still show {number}.", { number })
                : t("Connected to Twilio. Calls show {number}.", { number }),
            );
          }}
        />
      )}
    </section>
  );
}

/** Nothing connected yet: what calling gives, what it needs, and the steps. */
function NotConnected({ vet, onConnect }: { vet: boolean; onConnect: () => void }) {
  const t = useT();
  return (
    <div className="phone-card phone-intro measure">
      <p>{t("Calls aren't set up on this computer yet.")}</p>
      <h3 className="label">{t("What you get")}</h3>
      <ul className="phone-notes small">
        <li>{t("Call an owner from their pet's page or from a visit, with your clinic's number showing.")}</li>
        <li>{t("Recorded calls are recorded on this computer and become visits, with a transcript and a Phone call note.")}</li>
      </ul>
      <h3 className="label">{t("What it needs")}</h3>
      <ul className="phone-notes small">
        <li>{t("Your clinic's own Twilio account, upgraded. A trial account can't connect calls through OpenBark.")}</li>
        <li>{t("Your clinic pays Twilio directly, for each minute and for a number if you buy one.")}</li>
        <li>{t("About 15 minutes of a veterinarian's time.")}</li>
      </ul>
      <TwilioLink page="twilio-pricing">{t("See Twilio's prices")}</TwilioLink>
      <h3 className="label">{t("The steps")}</h3>
      <ol className="phone-steps small">
        <li>{t("Make an API key in Twilio and paste it here.")}</li>
        <li>{t("Choose the number clients see: one from Twilio, or your clinic's own.")}</li>
        <li>{t("Paste a short text from OpenBark into Twilio.")}</li>
        <li>{t("Turn on the phone here, and call your own mobile to try it.")}</li>
      </ol>
      <p className="small muted">{t("Calling is still in testing. Try it on your own phones before you call clients.")}</p>
      {vet ? (
        <div>
          <Button variant="primary" onClick={onConnect}>
            {t("Connect Twilio")}
          </Button>
        </div>
      ) : (
        <p className="ob-notice">{t("Only a veterinarian can connect accounts.")}</p>
      )}
      <p className="small muted">{t("Email through your own SendGrid account comes in a later release.")}</p>
    </div>
  );
}

/**
 * Change number, on a connected computer and without its key: choose the
 * number, then put the new text in the Bin. Closing before the last step
 * loses nothing: Settings keeps showing it until it's done.
 */
export function ChangeNumberSheet({
  view,
  onClose,
  onChange,
}: {
  view: engine.PhoneView;
  onClose: () => void;
  onChange: (v: engine.PhoneView) => void;
}) {
  const t = useT();
  const [chosen, setChosen] = useState<ChosenNumber | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = view.twilio?.caller_id;
  const pending = Boolean(view.twilio?.pending_caller_id);
  const same = chosen !== null && toE164(chosen.number) === current;

  async function use() {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await engine.phoneChangeNumber(chosen.number));
    } catch (e) {
      setError(t(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet label={t("Change number")} onClose={onClose} dismissible={!busy}>
      {(close) => (
        <div className="sheet-form">
          <header className="sheet-head">
            <h2>{t("Change number")}</h2>
            <button type="button" className="icon-btn" aria-label={t("Close")} onClick={close} disabled={busy}>
              <X size={20} aria-hidden />
            </button>
          </header>
          <div className="sheet-body phone-connect">
            {pending ? (
              <PendingNumber
                view={view}
                vet
                onChange={(v) => {
                  onChange(v);
                  close();
                }}
              />
            ) : (
              <>
                <p>{t("Calls show {number} now.", { number: formatPhone(current) })}</p>
                <PhoneNumberPicker canAsk value={chosen} onChange={setChosen} />
                {same && <p className="small muted">{t("Calls already show this number.")}</p>}
                {error && (
                  <p className="ob-notice" data-tone="danger" role="alert">
                    {error}
                  </p>
                )}
              </>
            )}
          </div>
          <footer className="sheet-foot phone-row">
            {pending ? (
              <Button variant="ghost" onClick={close}>
                {t("Finish later")}
              </Button>
            ) : (
              <>
                <Button variant="primary" onClick={() => void use()} disabled={busy || !chosen || same}>
                  {busy ? t("Checking your Twilio account…") : t("Use this number")}
                </Button>
                <Button variant="ghost" onClick={close} disabled={busy}>
                  {t("Cancel")}
                </Button>
              </>
            )}
          </footer>
        </div>
      )}
    </Sheet>
  );
}

/** The outgoing Bin's text for a number, or null until it's a full one. */
function useBinText(number: string | null): string | null {
  const [text, setText] = useState<{ number: string; bin: string } | null>(null);
  useEffect(() => {
    if (!number) return;
    let live = true;
    engine.phoneBin(number).then(
      (bin) => live && setText({ number, bin }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [number]);
  // Never the text for another number than the one chosen.
  return text && text.number === number ? text.bin : null;
}

/**
 * Connect Twilio: the clinic's own account, key, number and Bin (ADR-0023
 * section 3). On a connected computer it changes the key or the Bin; the
 * number has its own sheet, so it's only shown here.
 */
export function ConnectTwilioSheet({
  current,
  onClose,
  onConnected,
}: {
  current: engine.PhoneView | null;
  onClose: () => void;
  onConnected: (v: engine.PhoneView) => void;
}) {
  const t = useT();
  const tw = current?.twilio;
  const connected = Boolean(current?.connected && tw?.caller_id);
  const [form, setForm] = useState({
    account_sid: tw?.account_sid ?? "",
    api_key_sid: tw?.api_key_sid ?? "",
    api_key_secret: "",
    computer_name: tw?.computer_name ?? "",
    outgoing_bin_url: tw?.outgoing_bin_url ?? "",
  });
  // The number the Bin should have: one still waiting to be put there, or the current one.
  const [chosen, setChosen] = useState<ChosenNumber | null>(() => {
    const number = tw?.pending_caller_id ?? tw?.caller_id;
    return number ? { number, kind: (tw?.pending_caller_id ? tw.pending_caller_id_kind : tw?.caller_id_kind) ?? null } : null;
  });
  const number = chosen ? toE164(chosen.number) : null;
  const bin = useBinText(number);
  /** The number in the text last copied: another one since means pasting again. */
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const keepSecret = Boolean(tw && tw.api_key_sid === form.api_key_sid.trim());
  const account = {
    account_sid: form.account_sid,
    api_key_sid: form.api_key_sid,
    api_key_secret: form.api_key_secret,
  };
  const canAsk = Boolean(form.account_sid.trim() && form.api_key_sid.trim() && (form.api_key_secret.trim() || keepSecret));

  async function connect(close: () => void) {
    setBusy(true);
    setError(null);
    try {
      const out = await engine.phoneConnect({ ...form, caller_id: number ?? chosen?.number ?? "" });
      // The secret is with the engine now; the form forgets it.
      setForm((f) => ({ ...f, api_key_secret: "" }));
      onConnected(out.phone);
      close();
    } catch (e) {
      setError(t(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  const title = connected ? t("Change key or Bin") : t("Connect Twilio");
  return (
    <Sheet label={title} onClose={onClose} dismissible={!busy}>
      {(close) => (
        <form
          className="sheet-form"
          onSubmit={(e) => {
            e.preventDefault();
            void connect(close);
          }}
        >
          <header className="sheet-head">
            <h2>{title}</h2>
            <button type="button" className="icon-btn" aria-label={t("Close")} onClick={close} disabled={busy}>
              <X size={20} aria-hidden />
            </button>
          </header>
          <div className="sheet-body phone-connect">
            {!connected && (
              <p className="small muted">
                {t("About 15 minutes in your Twilio console. You pay Twilio directly; OpenBark only uses what you paste here.")}
              </p>
            )}

            <section className="phone-part" aria-labelledby="phone-step-key">
              <h3 id="phone-step-key" className="label">
                {t("1. Your account and key")}
              </h3>
              <ol className="phone-steps small">
                <li>{t("Upgrade your Twilio account (add a payment method). A trial account can't connect calls through OpenBark.")}</li>
                <li>
                  {t(
                    "Make an API key for this computer: Account > API keys & tokens > Create API key, in the United States (US1) region, type Standard. Copy the SID and the secret now: Twilio shows the secret only once.",
                  )}
                </li>
              </ol>
              <TwilioLink page="twilio-api-keys">{t("Open API keys in Twilio")}</TwilioLink>
              <label className="ob-field">
                <span className="label">{t("Account SID")}</span>
                <input className="ob-input mono" value={form.account_sid} onChange={set("account_sid")} autoComplete="off" spellCheck={false} />
                <span className="ob-help">{t("On your Twilio console's home page. Starts with AC.")}</span>
              </label>
              <label className="ob-field">
                <span className="label">{t("API key SID")}</span>
                <input className="ob-input mono" value={form.api_key_sid} onChange={set("api_key_sid")} autoComplete="off" spellCheck={false} />
                <span className="ob-help">{t("Starts with SK. Use a Standard key made for this computer.")}</span>
              </label>
              <label className="ob-field">
                <span className="label">{t("API key secret")}</span>
                <input
                  className="ob-input mono"
                  type="password"
                  value={form.api_key_secret}
                  onChange={set("api_key_secret")}
                  autoComplete="off"
                  placeholder={keepSecret ? current?.secret?.hint : undefined}
                />
                <span className="ob-help">
                  {keepSecret
                    ? t("Leave empty to keep the saved secret.")
                    : t("Kept in this computer's keychain. It's only sent to Twilio.")}
                </span>
              </label>
              <label className="ob-field">
                <span className="label">{t("This computer's name")}</span>
                <input className="ob-input" value={form.computer_name} onChange={set("computer_name")} placeholder="front-desk" autoComplete="off" />
                <span className="ob-help">{t("Use a place, not a person: \"front-desk\".")}</span>
              </label>
            </section>

            <section className="phone-part" aria-labelledby="phone-step-number">
              <h3 id="phone-step-number" className="label">
                {t("2. The number clients see")}
              </h3>
              {connected ? (
                <p className="small">
                  {tw?.pending_caller_id
                    ? t("Calls still show {old} until your Bin has {new}.", {
                        old: formatPhone(tw.caller_id),
                        new: formatPhone(tw.pending_caller_id),
                      })
                    : t("Calls show {number}. To change it, close this and choose Change number.", {
                        number: formatPhone(tw?.caller_id),
                      })}
                </p>
              ) : (
                <PhoneNumberPicker account={account} canAsk={canAsk} value={chosen} onChange={setChosen} />
              )}
            </section>

            <section className="phone-part" aria-labelledby="phone-step-bin">
              <h3 id="phone-step-bin" className="label">
                {t("3. The text Twilio follows")}
              </h3>
              <p className="small">
                {t(
                  "In Twilio, make a TwiML Bin named OpenBark outgoing, paste this text into it and save. Calls show the number in that text. OpenBark can't make the Bin or read it.",
                )}
              </p>
              {bin ? (
                <BinText text={bin} onCopied={() => setCopied(number)} />
              ) : (
                <p className="small muted">{t("Choose the number first. The text to paste shows here.")}</p>
              )}
              {copied && number && copied !== number && (
                <p className="ob-notice" role="status">
                  {t("You chose another number after copying. Copy the text again and replace what's in your Bin.")}
                </p>
              )}
              <label className="ob-field">
                <span className="label">{t("Outgoing Bin URL")}</span>
                <input
                  className="ob-input mono"
                  value={form.outgoing_bin_url}
                  onChange={set("outgoing_bin_url")}
                  placeholder="https://handler.twilio.com/twiml/EH…"
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="ob-help">{t("Copy it from the Bin's own page once it's saved.")}</span>
              </label>
            </section>

            {!connected && (
              <section className="phone-part" aria-labelledby="phone-step-safe">
                <h3 id="phone-step-safe" className="label">
                  {t("4. Two limits worth setting in Twilio")}
                </h3>
                <ul className="phone-notes small">
                  <li>{t("Limit where calls can go: Voice > Settings > Geo permissions. Turn on only the countries you call.")}</li>
                  <li>{t("Set a usage alert: Billing > Usage triggers.")}</li>
                </ul>
              </section>
            )}
            {error && (
              <p className="ob-notice" data-tone="danger" role="alert">
                {error}
              </p>
            )}
          </div>
          <footer className="sheet-foot phone-row">
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? t("Checking your Twilio account…") : t("Connect")}
            </Button>
            <Button variant="ghost" onClick={close} disabled={busy}>
              {t("Cancel")}
            </Button>
          </footer>
        </form>
      )}
    </Sheet>
  );
}
