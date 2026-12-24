/**
 * The Twilio pages the phone setup points to, by name (ADR-0023). In web mode
 * they are ordinary links; on the desktop the window names the page and the
 * engine opens the same address from its own list (os_app::links
 * TWILIO_PAGES). twilioPages.test.ts checks that the two lists match.
 */
export const TWILIO_PAGES = {
  "twilio-api-keys": "https://www.twilio.com/console/project/api-keys",
  "twilio-bins": "https://www.twilio.com/console/runtime/twiml-bins",
  "twilio-numbers": "https://console.twilio.com/us1/develop/phone-numbers/manage/incoming",
  "twilio-verified": "https://www.twilio.com/console/phone-numbers/verified",
  "twilio-cnam": "https://console.twilio.com/us1/account/trust-hub/cnam",
  "twilio-branded": "https://console.twilio.com/us1/account/trust-hub/branded-calls",
  "twilio-cnam-guide": "https://www.twilio.com/docs/voice/brand-your-calls-using-cnam",
  "twilio-branded-guide": "https://www.twilio.com/docs/voice/branded-calling/non-us-basic",
  "twilio-pricing": "https://www.twilio.com/en-us/voice/pricing",
} as const;

export type TwilioPage = keyof typeof TWILIO_PAGES;
