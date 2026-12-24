import { Button } from "@openbark/ui";
import { Phone } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../context";
import * as engine from "../engine";
import { useT } from "../i18n";
import { isIos } from "../visits";

/**
 * Whether calls can be placed here, and if not, why:
 * - `not_connected`: no Twilio account on this computer;
 * - `unfinished`: connected and on, but its setup in Twilio isn't complete;
 * - `off`: connected, with the phone turned off;
 * - `linux`: the Linux desktop app, which can't make calls (web mode can).
 */
export type PhoneState = "not_connected" | "unfinished" | "off" | "ready" | "linux";

export function phoneState(p: engine.PhoneView): PhoneState {
  if (engine.isDesktop && p.linux) return "linux";
  if (!p.connected) return "not_connected";
  if (p.ready) return "ready";
  return p.prefs.enabled ? "unfinished" : "off";
}

/** The phone settings as the Call buttons need them; null while loading or when they can't be read. */
function usePhone(): engine.PhoneView | null {
  const [view, setView] = useState<engine.PhoneView | null>(null);
  useEffect(() => {
    let live = true;
    engine.phone().then(
      (p) => live && setView(p),
      () => live && setView(null),
    );
    return () => {
      live = false;
    };
  }, []);
  return view;
}

/** How long a "who sets this up" message stays: longer than a confirmation, to be read. */
const MESSAGE_MS = 10_000;

/**
 * **Call** (ADR-0023 section 5): opens the phone window for this patient's
 * owner, or with the dial pad. Anyone can call once a veterinarian has
 * connected the clinic's Twilio account and turned the phone on.
 *
 * Until then it's nothing, unless `offerSetup` (Patients and a patient's
 * page): there a quiet **Set up calls** says calling exists. A veterinarian
 * goes to Settings > Phone calls; anyone else is told who can. "Don't show
 * Set up calls" in those settings hides it. Never on the iPhone, which makes
 * no calls (ADR-0023, 2026-12-06).
 */
export function CallButton({
  patientId,
  label,
  variant = "default",
  offerSetup = false,
}: {
  patientId?: string | null;
  label?: string;
  variant?: "default" | "ghost" | "primary";
  offerSetup?: boolean;
}) {
  const app = useApp();
  const t = useT();
  const view = usePhone();
  const [busy, setBusy] = useState(false);
  if (!view) return null;
  const state = phoneState(view);

  if (state !== "ready") {
    const computer = app.status !== null && !isIos(app.status) && !engine.isMobilePlatform(app.status.platform);
    if (!offerSetup || !computer || app.settings.hideCallSetup) return null;
    const explain = () => {
      if (state === "linux") {
        app.toast(
          t("Calls work in web mode on Linux. Run `openbark serve`, then open OpenBark in Chrome or Firefox."),
          undefined,
          { ms: MESSAGE_MS },
        );
      } else if (app.can.team) {
        app.navigate({ screen: "settings", section: "phone" });
      } else if (state === "off") {
        app.toast(t("The phone is off on this computer. A veterinarian can turn it on in Settings, Phone calls."), undefined, {
          ms: MESSAGE_MS,
        });
      } else {
        app.toast(t("A veterinarian sets up calls, in Settings, Phone calls."), undefined, { ms: MESSAGE_MS });
      }
    };
    return (
      <Button variant="ghost" onClick={explain}>
        <Phone size={18} aria-hidden />
        {state === "off" ? t("Turn on calls") : state === "linux" && view.ready ? t("Calls in web mode") : t("Set up calls")}
      </Button>
    );
  }

  async function call() {
    setBusy(true);
    try {
      const opened = await engine.openPhone({ patient_id: patientId ?? null });
      if (!opened) app.toast(t("Allow pop-ups for this page to make calls."));
    } catch (e) {
      app.toast(t(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant={variant} onClick={() => void call()} disabled={busy}>
      <Phone size={18} aria-hidden />
      {label ?? t("Call")}
    </Button>
  );
}
