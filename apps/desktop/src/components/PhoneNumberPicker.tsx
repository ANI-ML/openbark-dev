import { Button, StatusDot } from "@openbark/ui";
import { Phone, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import * as engine from "../engine";
import { useT } from "../i18n";
import { callTimer, formatPhone, toE164 } from "../phone/format";
import { TwilioLink } from "./TwilioLink";

/** The number calls will show. `kind` is null when it was typed and Twilio hasn't been asked yet. */
export interface ChosenNumber {
  /** E.164, or as typed while it isn't a full number. */
  number: string;
  kind: engine.CallerIdKind | null;
}

/** While the code is on screen, Twilio is asked this often whether the number is verified. */
export const VERIFY_POLL_MS = 4000;
/** After this long, OpenBark stops asking and offers to try again. */
export const VERIFY_TIMEOUT_MS = 180_000;
/** This many failed checks in a row stop the wait, with the reason. */
const VERIFY_MAX_MISSES = 3;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Choosing the number clients see (ADR-0023, 2026-12-24): one the account
 * already has, the clinic's own number verified by a call from Twilio, or a
 * number typed by hand. `account` is what's typed in Connect Twilio; left
 * out, the connected account is used, without its key.
 */
export function PhoneNumberPicker({
  account,
  canAsk,
  value,
  onChange,
}: {
  account?: engine.TwilioAccount;
  /** The account can be asked: its fields are filled in. */
  canAsk: boolean;
  value: ChosenNumber | null;
  onChange: (n: ChosenNumber | null) => void;
}) {
  const t = useT();
  const id = useId();
  const [found, setFound] = useState<engine.CallerIdOption[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"own" | "type" | null>(null);

  // Another account's numbers aren't this one's.
  useEffect(() => setFound(null), [account?.account_sid, account?.api_key_sid]);

  async function find() {
    setFinding(true);
    setError(null);
    try {
      setFound(await engine.phoneNumbers(account));
    } catch (e) {
      setFound(null);
      setError(t(message(e)));
    } finally {
      setFinding(false);
    }
  }

  const kindName = (kind: engine.CallerIdKind) => (kind === "verified" ? t("Your verified number") : t("Twilio number"));
  const full = value ? toE164(value.number) : null;

  return (
    <div className="phone-picker">
      <p className="small muted">
        {t("Use a number you bought from Twilio, or your clinic's own number once Twilio has verified it.")}
      </p>
      <div className="phone-row">
        <Button onClick={() => void find()} disabled={!canAsk || finding}>
          <Search size={18} aria-hidden />
          {finding ? t("Asking Twilio…") : t("Find my numbers")}
        </Button>
        <Button aria-expanded={mode === "own"} onClick={() => setMode(mode === "own" ? null : "own")} disabled={!canAsk}>
          <Phone size={18} aria-hidden />
          {t("Use my clinic's own number")}
        </Button>
      </div>
      {!canAsk && <p className="small muted">{t("Fill in the Account SID, API key SID and API key secret first.")}</p>}
      {error && (
        <p className="ob-notice" data-tone="danger" role="alert">
          {error}
        </p>
      )}
      {found && found.length === 0 && (
        <p className="small" role="status">
          {t("This Twilio account has no number that can make calls yet. Buy one in Twilio, or use your clinic's own number.")}{" "}
          <TwilioLink page="twilio-numbers">{t("Open your numbers in Twilio")}</TwilioLink>
        </p>
      )}
      {found && found.length > 0 && (
        <fieldset className="phone-numbers">
          <legend className="small muted">{t("Numbers this account can show")}</legend>
          {found.map((o) => (
            <label key={o.phone_number} className="phone-number">
              <input
                type="radio"
                name={`${id}-number`}
                checked={full === o.phone_number}
                onChange={() => {
                  setMode(null);
                  onChange({ number: o.phone_number, kind: o.kind });
                }}
              />
              <span className="phone-number-text">
                <span className="mono">{formatPhone(o.phone_number)}</span>{" "}
                <span className="small muted">{kindName(o.kind)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {mode === "own" && (
        <VerifyNumber
          account={account}
          onVerified={(n) => {
            setMode(null);
            // It's in the account now: show it with the rest.
            setFound((list) =>
              list && !list.some((o) => o.phone_number === n.number)
                ? [...list, { phone_number: n.number, friendly_name: "", kind: n.kind ?? "verified" }]
                : list,
            );
            onChange(n);
          }}
        />
      )}
      <button type="button" className="link small phone-type" aria-expanded={mode === "type"} onClick={() => setMode(mode === "type" ? null : "type")}>
        {t("Type a number instead")}
      </button>
      {mode === "type" && (
        <label className="ob-field">
          <span className="label">{t("Caller ID")}</span>
          <input
            className="ob-input mono"
            value={value?.number ?? ""}
            onChange={(e) => onChange(e.target.value.trim() ? { number: e.target.value, kind: null } : null)}
            placeholder="+1 555 555 0100"
            inputMode="tel"
            autoComplete="off"
          />
          <span className="ob-help">{t("It has to be a number in this Twilio account, bought or verified.")}</span>
        </label>
      )}
      <div role="status">
        {full && (
          <StatusDot tone={value?.kind ? "ok" : "neutral"}>
            {value?.kind
              ? t("Chosen: {number}, {kind}", { number: formatPhone(full), kind: kindName(value.kind) })
              : t("Chosen: {number}", { number: formatPhone(full) })}
          </StatusDot>
        )}
      </div>
    </div>
  );
}

type Phase =
  | { at: "form" }
  | { at: "asking" }
  | { at: "waiting"; number: string; code: string; since: number }
  | { at: "timeout"; number: string };

/**
 * "Use my clinic's own number": Twilio calls it, whoever answers types the
 * code shown here, and OpenBark asks every few seconds until the number is
 * in the account's verified caller IDs. The call is only ever asked for by
 * pressing the button. Cancelling stops the wait; it can't call Twilio off.
 */
function VerifyNumber({ account, onVerified }: { account?: engine.TwilioAccount; onVerified: (n: ChosenNumber) => void }) {
  const t = useT();
  const [number, setNumber] = useState("");
  const [extension, setExtension] = useState("");
  const [phase, setPhase] = useState<Phase>({ at: "form" });
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  /** The current attempt: anything still running for an older one stops. */
  const attempt = useRef(0);
  useEffect(
    () => () => {
      attempt.current += 1;
    },
    [],
  );

  const waiting = phase.at === "waiting";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  async function start() {
    const mine = ++attempt.current;
    setError(null);
    setNote(null);
    setPhase({ at: "asking" });
    try {
      const s = await engine.phoneVerify(account, number, extension);
      if (attempt.current !== mine) return;
      if (!s.code) {
        onVerified({ number: s.phone_number, kind: s.ready ?? "verified" });
        return;
      }
      const since = Date.now();
      setNow(since);
      setPhase({ at: "waiting", number: s.phone_number, code: s.code, since });
      void wait(mine, s.phone_number, since);
    } catch (e) {
      if (attempt.current !== mine) return;
      setError(t(message(e)));
      setPhase({ at: "form" });
    }
  }

  async function wait(mine: number, e164: string, since: number) {
    let misses = 0;
    for (;;) {
      await new Promise((r) => setTimeout(r, VERIFY_POLL_MS));
      if (attempt.current !== mine) return;
      try {
        const verified = await engine.phoneVerifyCheck(account, e164);
        if (attempt.current !== mine) return;
        if (verified) {
          onVerified({ number: e164, kind: "verified" });
          return;
        }
        misses = 0;
      } catch (e) {
        if (attempt.current !== mine) return;
        misses += 1;
        if (misses >= VERIFY_MAX_MISSES) {
          setError(t(message(e)));
          setPhase({ at: "timeout", number: e164 });
          return;
        }
      }
      if (Date.now() - since >= VERIFY_TIMEOUT_MS) {
        setPhase({ at: "timeout", number: e164 });
        return;
      }
    }
  }

  /** Once more, without another call: the code may have been typed late. */
  async function checkAgain(e164: string) {
    const mine = ++attempt.current;
    setError(null);
    setNote(null);
    try {
      const verified = await engine.phoneVerifyCheck(account, e164);
      if (attempt.current !== mine) return;
      if (verified) onVerified({ number: e164, kind: "verified" });
      else setNote(t("Not verified yet."));
    } catch (e) {
      if (attempt.current === mine) setError(t(message(e)));
    }
  }

  function cancel() {
    attempt.current += 1;
    setError(null);
    setNote(t("Stopped waiting. Twilio may still call that phone; you can hang up on it."));
    setPhase({ at: "form" });
  }

  const enter = (e: React.KeyboardEvent) => {
    // Enter asks Twilio to call; it doesn't send the sheet's own form.
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (number.trim()) void start();
  };

  return (
    <div className="phone-bin phone-verify" role="group" aria-label={t("Use my clinic's own number")}>
      {phase.at === "waiting" ? (
        <>
          <div role="status">
            <p>{t("Twilio is calling {number}. Answer it, and type this code on that phone:", { number: formatPhone(phase.number) })}</p>
            <p className="phone-code mono" aria-label={phase.code.split("").join(" ")}>
              {phase.code.length === 6 ? `${phase.code.slice(0, 3)} ${phase.code.slice(3)}` : phase.code}
            </p>
          </div>
          <p className="small muted">{t("The call is in English. This page moves on by itself once the code is typed.")}</p>
          <p className="small mono" role="timer">
            {t("Waiting {time} of {limit}", {
              time: callTimer((now - phase.since) / 1000),
              limit: callTimer(VERIFY_TIMEOUT_MS / 1000),
            })}
          </p>
          <div className="phone-row">
            <Button onClick={cancel}>{t("Cancel")}</Button>
          </div>
        </>
      ) : phase.at === "timeout" ? (
        <>
          <p role="status">
            {t("{number} isn't verified yet. If nobody could answer or type the code, try again.", {
              number: formatPhone(phase.number),
            })}
          </p>
          <div className="phone-row">
            <Button onClick={() => void start()}>{t("Try again")}</Button>
            <Button variant="ghost" onClick={() => void checkAgain(phase.number)}>
              {t("The code was typed, check again")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                attempt.current += 1;
                setError(null);
                setNote(null);
                setPhase({ at: "form" });
              }}
            >
              {t("Use another number")}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="small">
            {t(
              "Twilio calls your clinic's number, in English, and asks for a 6-digit code that OpenBark shows here. Have someone ready to answer. Clients who call back still reach your usual phones.",
            )}
          </p>
          <label className="ob-field">
            <span className="label">{t("Your clinic's number")}</span>
            <input
              className="ob-input mono"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              onKeyDown={enter}
              placeholder="+1 555 555 0100"
              inputMode="tel"
              autoComplete="off"
            />
          </label>
          <label className="ob-field">
            <span className="label">{t("Extension (optional)")}</span>
            <input
              className="ob-input mono"
              value={extension}
              onChange={(e) => setExtension(e.target.value)}
              onKeyDown={enter}
              inputMode="numeric"
              autoComplete="off"
            />
            <span className="ob-help">{t("Digits Twilio dials after your phone system answers.")}</span>
          </label>
          <div className="phone-row">
            <Button onClick={() => void start()} disabled={!number.trim() || phase.at === "asking"}>
              {phase.at === "asking" ? t("Asking Twilio…") : t("Have Twilio call this number")}
            </Button>
          </div>
        </>
      )}
      {note && (
        <p className="small muted" role="status">
          {note}
        </p>
      )}
      {error && (
        <div className="ob-notice" data-tone="danger" role="alert">
          <span>{error}</span>
        </div>
      )}
      <p className="small muted">{t("You can also verify the number in Twilio yourself, then choose Find my numbers.")}</p>
      <TwilioLink page="twilio-verified">{t("Open verified caller IDs in Twilio")}</TwilioLink>
    </div>
  );
}
