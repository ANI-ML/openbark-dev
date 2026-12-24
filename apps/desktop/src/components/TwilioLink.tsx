import { ExternalLink as ExternalIcon } from "lucide-react";
import type { ReactNode } from "react";
import { TWILIO_PAGES, type TwilioPage } from "../phone/twilioPages";
import { ExternalLink } from "./ExternalLink";

/** A link to one of the fixed Twilio pages, opened in the default browser. */
export function TwilioLink({ page, children }: { page: TwilioPage; children: ReactNode }) {
  return (
    <ExternalLink className="phone-link small" href={TWILIO_PAGES[page]} page={{ page }}>
      {children}
      <ExternalIcon size={16} aria-hidden />
    </ExternalLink>
  );
}
