import { Button } from "@openbark/ui";
import { Copy } from "lucide-react";
import { useState } from "react";
import { useApp } from "../context";
import * as engine from "../engine";
import { useT } from "../i18n";
import { formatPhone } from "../phone/format";
import { TwilioLink } from "./TwilioLink";

/** The text to paste into the clinic's TwiML Bin, with Copy. */
export function BinText({ text, onCopied }: { text: string; onCopied?: () => void }) {
  const app = useApp();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  async function copy() {
    setError(null);
    try {
      await navigator.clipboard.writeText(text);
      onCopied?.();
      app.toast(t("Twilio text copied"));
    } catch {
      setError(t("The clipboard isn't available here. Select the text and copy it instead."));
    }
  }
  return (
    <div className="phone-bin">
      <p className="label">{t("Text for your TwiML Bin")}</p>
      <pre className="phone-bin-text mono" role="group" tabIndex={0} aria-label={t("Text for your TwiML Bin")}>
        {text}
      </pre>
      <div className="phone-row">
        <Button size="compact" onClick={() => void copy()}>
          <Copy size={16} aria-hidden />
          {t("Copy")}
        </Button>
        <TwilioLink page="twilio-bins">{t("Open TwiML Bins in Twilio")}</TwilioLink>
      </div>
      {error && (
        <p className="small" role="alert">
          {error}
        </p>
      )}
      <p className="small muted">{t("This text doesn't ask Twilio to record. Recording happens on this computer.")}</p>
    </div>
  );
}

/**
 * A changed number that calls don't show yet: it's written in the clinic's
 * Bin, which OpenBark can neither read nor change. Saved by the engine, so
 * it's still here after closing the sheet or the app, until the clinic says
 * the Bin is updated or keeps the old number.
 */
export function PendingNumber({
  view,
  vet,
  onChange,
}: {
  view: engine.PhoneView;
  vet: boolean;
  onChange: (v: engine.PhoneView) => void;
}) {
  const app = useApp();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const old = view.twilio?.caller_id;
  const next = view.twilio?.pending_caller_id;
  if (!old || !next) return null;

  async function run(what: () => Promise<engine.PhoneView>, done: string) {
    setBusy(true);
    setError(null);
    try {
      const v = await what();
      app.toast(done);
      onChange(v);
    } catch (e) {
      setError(t(e instanceof Error ? e.message : String(e)));
      setBusy(false);
    }
  }

  return (
    <section className="phone-part phone-pending" aria-labelledby="phone-pending-title">
      <h3 id="phone-pending-title" className="label">
        {t("Finish changing the number in Twilio")}
      </h3>
      <p className="ob-notice">{t("Calls still show {number}.", { number: formatPhone(old) })}</p>
      <p className="small measure">
        {t(
          "The number is written in your TwiML Bin, and OpenBark can't read or change a Bin. To show {number}, replace the text in your OpenBark outgoing Bin with this, and save it there.",
          { number: formatPhone(next) },
        )}
      </p>
      {view.outgoing_bin && <BinText text={view.outgoing_bin} />}
      <p className="small muted measure">
        {t("Computers that share this Bin all show the number in it. Change the number in OpenBark on each of them too.")}{" "}
        {t("Keep the old number only if the Bin still has the old text.")}
      </p>
      {error && (
        <p className="ob-notice" data-tone="danger" role="alert">
          {error}
        </p>
      )}
      {vet ? (
        <div className="phone-row">
          <Button
            variant="primary"
            disabled={busy}
            onClick={() =>
              void run(() => engine.phoneBinUpdated(next), t("Calls now show {number}.", { number: formatPhone(next) }))
            }
          >
            {t("I've updated the Bin in Twilio")}
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(() => engine.phoneChangeNumber(old), t("Number not changed. Calls show {number}.", { number: formatPhone(old) }))
            }
          >
            {t("Keep {number}", { number: formatPhone(old) })}
          </Button>
        </div>
      ) : (
        <p className="small muted">{t("Only a veterinarian can finish this.")}</p>
      )}
    </section>
  );
}
