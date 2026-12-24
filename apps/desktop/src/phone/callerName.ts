// The rules for a caller name registered with Twilio (CNAM), checked on this
// computer only (ADR-0023, 2026-12-24). Nothing here is sent anywhere.
// Source: https://www.twilio.com/docs/voice/brand-your-calls-using-cnam

/** The longest name phone companies show. */
export const MAX_CALLER_NAME = 15;

export type NameProblem = "too_long" | "start" | "characters";

export interface NameCheck {
  /** The name without spaces around it: what Copy copies. */
  name: string;
  length: number;
  problems: NameProblem[];
  /** It fits the format. Twilio also refuses generic names and ones that don't match the business. */
  fits: boolean;
}

export function checkCallerName(typed: string): NameCheck {
  const name = typed.trim();
  const problems: NameProblem[] = [];
  if (name.length > MAX_CALLER_NAME) problems.push("too_long");
  if (name && !/^[A-Za-z]/.test(name)) problems.push("start");
  if (/[^A-Za-z0-9., ]/.test(name)) problems.push("characters");
  return { name, length: name.length, problems, fits: name.length > 0 && problems.length === 0 };
}
