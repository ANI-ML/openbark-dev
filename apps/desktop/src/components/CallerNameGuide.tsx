import { Button } from "@openbark/ui";
import { Copy } from "lucide-react";
import { useState } from "react";
import { useApp } from "../context";
import type { CallerIdKind } from "../engine";
import { useT } from "../i18n";
import { nameRoutes, type NameRoute } from "../phone/area";
import { checkCallerName, MAX_CALLER_NAME } from "../phone/callerName";
import { formatPhone } from "../phone/format";
import { TwilioLink } from "./TwilioLink";

/**
 * "The name clients see" (ADR-0023, 2026-12-24): a guide, not a setting.
 * Phone companies decide the name, so this says who to ask for the number the
 * clinic chose: Twilio's caller name registration (US numbers bought from
 * Twilio), Branded Calling (Canada), or the clinic's own phone company.
 */
export function CallerNameGuide({ number, kind }: { number: string; kind: CallerIdKind | null | undefined }) {
  const t = useT();
  const routes = nameRoutes(number, kind);
  return (
    <section className="phone-part phone-name" aria-labelledby="phone-name-title">
      <h3 id="phone-name-title" className="label">
        {t("The name clients see")}
      </h3>
      <p className="small measure">
        {t(
          "This guide is for {number}. OpenBark can't set a name beside it: phone companies decide that, and a name may not show on every phone.",
          { number: formatPhone(number) },
        )}
      </p>
      {routes.length > 1 && (
        <p className="small muted measure">
          {t("OpenBark isn't sure where this number comes from, so here is each case. Use the one that fits.")}
        </p>
      )}
      {routes.map((r) => (
        <Route key={r} route={r} />
      ))}
      <ul className="phone-notes small muted measure">
        <li>{t("Ask clients to save your clinic's number in their phone. Then it shows the name they saved.")}</li>
        <li>{t("The friendly name in your Twilio console is only a label for you. Clients never see it.")}</li>
      </ul>
    </section>
  );
}

function Route({ route }: { route: NameRoute }) {
  const t = useT();
  switch (route) {
    case "us":
      return (
        <div className="phone-route measure">
          <h4>{t("A US number bought from Twilio")}</h4>
          <p className="small">
            {t("You can register a caller name (CNAM) for it with Twilio. Registering is free.")}
          </p>
          <ul className="phone-notes small">
            <li>{t("It needs a Business Profile in Twilio's Trust Hub, with your EIN or DUNS number.")}</li>
            <li>{t("Twilio checks the request first. Once approved, the name can take 2 to 3 days to reach phone companies.")}</li>
            <li>
              {t("It shows on US landlines. On mobiles it shows only if the phone company offers it and the person has turned it on.")}
            </li>
          </ul>
          <NameChecker />
          <ol className="phone-steps small">
            <li>{t("In Twilio, open Trust Hub > Registrations > CNAM > Create registration, and enter the name.")}</li>
            <li>{t("Assign this number to the registration, and wait for Twilio's approval.")}</li>
            <li>
              {t(
                "Then open Phone numbers, choose the number, and under Voice and emergency calling set Caller Name Lookup to Enabled. Twilio charges for name lookups, so check its prices.",
              )}
            </li>
          </ol>
          <div className="phone-row">
            <TwilioLink page="twilio-cnam">{t("Open caller name registration in Twilio")}</TwilioLink>
            <TwilioLink page="twilio-cnam-guide">{t("Twilio's guide to caller names")}</TwilioLink>
          </div>
        </div>
      );
    case "toll_free":
      return (
        <div className="phone-route measure">
          <h4>{t("A toll-free number bought from Twilio")}</h4>
          <p className="small">
            {t(
              "Twilio's caller name registration doesn't take toll-free numbers, so clients see the number. Twilio Support can say whether a name is possible.",
            )}
          </p>
          <div className="phone-row">
            <TwilioLink page="twilio-cnam-guide">{t("Twilio's guide to caller names")}</TwilioLink>
          </div>
        </div>
      );
    case "ca":
      return (
        <div className="phone-route measure">
          <h4>{t("A Canadian number bought from Twilio")}</h4>
          <p className="small">
            {t("Twilio can't register a caller name for Canadian numbers, so clients see the number.")}
          </p>
          <p className="small">
            {t(
              "What Twilio offers instead is Branded Calling, a public beta in Canada: a name of up to 32 letters and numbers. It needs a letter of authorization that your clinic signs.",
            )}
          </p>
          <div className="phone-row">
            <TwilioLink page="twilio-branded">{t("Open Branded Calling in Twilio")}</TwilioLink>
            <TwilioLink page="twilio-branded-guide">{t("Twilio's guide to Branded Calling")}</TwilioLink>
          </div>
        </div>
      );
    case "other":
      return (
        <div className="phone-route measure">
          <h4>{t("A number from another country, bought from Twilio")}</h4>
          <p className="small">
            {t(
              "Twilio's caller name registration takes US numbers only, so clients see the number. Twilio's Branded Calling covers a few other countries.",
            )}
          </p>
          <div className="phone-row">
            <TwilioLink page="twilio-branded-guide">{t("Twilio's guide to Branded Calling")}</TwilioLink>
          </div>
        </div>
      );
    case "own":
      return (
        <div className="phone-route measure">
          <h4>{t("Your clinic's own number")}</h4>
          <p className="small">
            {t(
              "Any name comes from the phone company that gives you this number, not from Twilio. Ask them what caller name they have for it.",
            )}
          </p>
          <p className="small muted">
            {t("It isn't confirmed whether that name shows on calls made through Twilio. Call your own mobile to see.")}
          </p>
        </div>
      );
  }
}

/** Tries a name against Twilio's rules, on this computer only. */
function NameChecker() {
  const app = useApp();
  const t = useT();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const c = checkCallerName(typed);

  async function copy() {
    setError(null);
    try {
      await navigator.clipboard.writeText(c.name);
      app.toast(t("Name copied"));
    } catch {
      setError(t("The clipboard isn't available here. Select the text and copy it instead."));
    }
  }

  return (
    <div className="phone-checker">
      <label className="ob-field">
        <span className="label">{t("Check a name")}</span>
        <input
          className="ob-input"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          aria-describedby="phone-checker-help phone-checker-result"
        />
      </label>
      <p id="phone-checker-help" className="small muted">
        {t("This only checks the format, on this computer. The name isn't saved or sent anywhere.")}
      </p>
      <div id="phone-checker-result" className="small" role="status">
        <p className="mono">{t("{n} of {max} characters", { n: c.length, max: MAX_CALLER_NAME })}</p>
        {c.problems.includes("too_long") && <p>{t("Too long. Use 15 characters or fewer.")}</p>}
        {c.problems.includes("start") && <p>{t("Start with a letter.")}</p>}
        {c.problems.includes("characters") && <p>{t("Use only letters, numbers, periods, commas and spaces.")}</p>}
        {c.fits && (
          <p>
            {t(
              "The format fits. Twilio also refuses a name that doesn't match your registered business, or a general one such as a city.",
            )}
          </p>
        )}
      </div>
      {error && (
        <p className="small" role="alert">
          {error}
        </p>
      )}
      <div className="phone-row">
        <Button size="compact" onClick={() => void copy()} disabled={!c.fits}>
          <Copy size={16} aria-hidden />
          {t("Copy the name")}
        </Button>
      </div>
    </div>
  );
}
