/**
 * What Help covers: the walkthroughs, in the order Help lists them, with the
 * same steps written out. Each has a recording of the real app in both themes
 * (public/help/<id>.webm and <id>-dark.webm, made by e2e/help-videos.mjs) and
 * an entry in videos.json with its length. A topic without that entry isn't
 * shown anywhere, so its words can land before its recording does.
 */
import videos from "./videos.json";

/** Steps that name the device, as the iPhone profile says them (ADR-0027). */
const IPHONE_STEP: Record<string, string> = {
  "If the models aren't on this computer yet, Set up OpenBark opens after the consent notice. It checks this computer, recommends the note model that suits it and downloads the models once; after that OpenBark works offline. Run setup again from Settings, Models or Help.":
    "If the models aren't on this iPhone yet, choose Download everything on the Record screen. It's a one-time download; after that OpenBark works offline.",
  "Recordings, transcripts and notes are encrypted on this computer. Show the recovery key once and keep it somewhere safe.":
    "Recordings, transcripts and notes are encrypted on this iPhone. Show the recovery key once and keep it somewhere safe.",
  "The hospital's templates are for everyone who uses OpenBark on this computer. Encrypted sync doesn't carry templates to other computers.":
    "The hospital's templates are for everyone who uses OpenBark on this iPhone. Encrypted sync doesn't carry templates to other devices.",
};

export interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  /** Said above the video, before anything else. */
  notice?: string;
  steps: readonly string[];
  /** The topic people usually want next. */
  next?: string;
}

// Titles, notices, summaries and steps are rendered through t():
// scripts/i18n-keys.py reads them from here.
export const HELP_TOPICS = [
  {
    id: "getting-started",
    title: "Getting started",
    summary: "The one-time consent notice, the models, and where everything is.",
    steps: [
      "Read the consent notice and accept it. You're responsible for getting each client's consent before recording.",
      "If the models aren't on this computer yet, Set up OpenBark opens after the consent notice. It checks this computer, recommends the note model that suits it and downloads the models once; after that OpenBark works offline. Run setup again from Settings, Models or Help.",
      "Use the side menu: Record, Visits, Patients and Templates, then Models, Settings and Help. On a phone the tabs are Record, Visits, Patients and Settings, and Templates, Models and Help are in Settings.",
      "In Settings, add your name for signing, and choose the app language and the language notes are written in.",
      "In Settings, Privacy and storage, choose where visits and models are kept, such as another drive.",
    ],
  },
  {
    id: "patients",
    title: "Patients and visits",
    summary: "Find an animal, see every visit, and start a new one from its page.",
    steps: [
      "Patients lists every animal, most recently seen first. Type a name to find one.",
      "Open a patient to see every visit, newest first, with its type and whether it's signed.",
      "New visit on a patient's page opens Record with the patient filled in.",
      "Visits lists every recording: what still needs you first, then what is signed.",
      "Edit details corrects the name or species. Past visits keep what was entered at the time.",
    ],
  },
  {
    id: "record",
    title: "Recording a consult",
    summary: "Enter the patient, press Record, and watch the transcript appear.",
    steps: [
      "On Record, choose Find a patient to pick an animal you've seen before, or enter a new patient's name, the client's last name and the reason for the visit. They're optional and can be added later.",
      "Choose the template, then press Record or Space to start.",
      "Not sure the microphone is working? Choose Change under the Record button, press Test microphone and speak: the bar should move. If the microphone is unplugged while you record, recording moves to another one or pauses until one is back, and the screen says so.",
      "Each sentence appears in the live transcript once it's finished. The audio is saved, encrypted, as you go.",
      "Press the button again to stop. A progress bar shows the transcript being finished, then the note is drafted and opens in Review.",
      "Client on a phone on speaker? Tick Phone on speaker before you start, and put the phone between you and the computer with the volume up. Calling through OpenBark's own phone records the client more clearly still.",
      "You can also import a recording made elsewhere, such as a phone's call recording. A progress bar shows how far it has got and the time left.",
    ],
  },
  {
    id: "review",
    title: "Reviewing and signing",
    summary: "Check the draft against the recording, ask for changes, edit, and sign.",
    steps: [
      "Rest the pointer on any line of the note to light up the transcript lines it came from. Click it to hear that part of the recording.",
      "A red callout means a number isn't in the transcript: check the recording and correct it before signing. Amber underlines need a second look.",
      "Ask on a heading redrafts just that heading from the recording, following your request. Tick Save as a standard to make it the rule for that heading.",
      "Edit on a heading lets you type your own version. Changed lines are marked as yours.",
      "Sign note locks the note. After signing, add an addendum for anything that comes later.",
    ],
  },
  {
    id: "make-template",
    title: "Make your own template",
    summary: "Start from blank headings: name it, choose what goes under each one, add normal findings, and save.",
    next: "templates",
    steps: [
      "Open Templates and choose New template. To start from something, choose Start from SOAP, or From an example note to paste a note your clinic already writes.",
      "Give it a name, and say who uses it and when.",
      "Choose Add heading for each heading you need. Move a heading with the arrows beside it, or remove it.",
      "Choose what goes under each heading: bullet points, a text box, measurements, medications, a tooth chart or subheadings.",
      "Write an instruction in plain words where it helps, or choose one of the Examples under the heading.",
      "Under a heading of bullet points, add Normal findings, one system per line, such as Eyes: Normal, no discharge. They're never sent to the model. A system that wasn't discussed gets its line after drafting, and a veterinarian confirms or removes it before signing.",
      "If a filled-in exam is pasted into an instruction, OpenBark warns you. Choose Move these lines into Normal findings to put it where it belongs.",
      "Check the Note preview and What the model is told, then choose Save.",
      "Once it's saved, use Try on a visit to draft a saved consult with it.",
    ],
  },
  {
    id: "templates",
    title: "Change and share templates",
    summary: "Change a built-in template, compare it with the original, go back, and share it with your team.",
    next: "make-template",
    steps: [
      "Open Templates and choose any template, including the ones that come with OpenBark. It opens ready to change.",
      "Make your change and choose Save my version. With a team, only your drafts follow your version, and everyone else keeps the original. The list marks it Your version.",
      "Compare with original shows what you changed, heading by heading.",
      "Reset to original goes back to the original. Undo in the message brings your version back.",
      "Share with the hospital makes your version the hospital's, or adds it as a new template. An admin approves with their PIN. People with their own version keep it.",
      "The hospital's templates are for everyone who uses OpenBark on this computer. Encrypted sync doesn't carry templates to other computers.",
      "An admin can take the hospital's version back to the built-in template with Reset the hospital's version.",
    ],
  },
  {
    id: "documents",
    title: "Client documents, PDF and copying",
    summary: "Discharge instructions and summaries for the owner, PDFs and pasting into your PIMS.",
    steps: [
      "Under the note, choose Discharge instructions or Client summary. They're written in plain language and follow your corrected note.",
      "Read the document through, then Copy it or Save PDF.",
      "Copy note pastes the note into your PIMS. In Settings, choose plain text, formatted text or Markdown.",
      "Save PDF uses your clinic's letterhead from Settings.",
    ],
  },
  {
    id: "team",
    title: "Team and security",
    summary: "Who's using OpenBark, roles, and keeping recordings safe.",
    steps: [
      "In Settings, add your team: the first member is a veterinarian. Each person gets a PIN.",
      "Each person picks their name and enters their PIN. Veterinarians sign; technicians draft and edit; reception records.",
      "Every revision records who recorded, edited and signed it.",
      "Recordings, transcripts and notes are encrypted on this computer. Show the recovery key once and keep it somewhere safe.",
    ],
  },
  {
    id: "hub",
    title: "Host at your clinic: set up the clinic hub",
    summary: "Make one clinic computer the hub that your other computers and iPhones share visits through.",
    notice: "Preview: use test data only until the independent security review is finished.",
    next: "sync",
    steps: [
      "Choose a staff-only computer with full-disk encryption, and leave it on. Devices share visits only while it's on and they're on the clinic network.",
      "On that computer, open Settings, Clinic hub, and turn on Make this computer the clinic hub. Nothing listens on the network until you do. With a team set up, a veterinarian who manages it does this.",
      "To share the hub computer's own visits too, choose Sync this computer through its hub on the same screen, then Continue setting up sync.",
      "OpenBark shows your Recovery Kit: 24 words. Print it or keep it in your clinic's password manager, then type the two words it asks for. Syncing starts.",
      "Choose New join code for each device that joins. The hub shows the code, its address and a certificate check. A code works once, for 30 minutes.",
      "Sync is per person: it connects one person's own devices. A colleague joins with their own join code and chooses This is my first device.",
      "Transcripts, notes and patient details travel encrypted. Recordings never leave the device that made them.",
      "Every computer needs OpenBark installed. OpenBark in a web browser opens only on the computer it runs on, never from another one.",
    ],
  },
  {
    id: "sync",
    title: "Share visits between computers",
    summary: "Join a second computer or an iPhone to your clinic's hub, so your transcripts and notes are on both.",
    notice: "Preview: use test data only until the independent security review is finished.",
    next: "hub",
    steps: [
      "You need a clinic hub, and one device that already syncs, such as the hub computer. The second computer needs OpenBark installed.",
      "On the hub, open Settings, Clinic hub, and choose New join code. It shows the code, its address and a certificate check.",
      "On the iPhone or another computer, on the same clinic network, open Settings, Encrypted sync, and choose Join your clinic hub.",
      "Type the join code. Type the hub's address, or choose Find on this network and pick it, then type the certificate check.",
      "Choose I already use OpenBark on another device, give this one a name and choose Join the hub. It shows 6 words, which work for 10 minutes.",
      "On the device that already syncs, open Settings, Encrypted sync, Add a device. Type the 6 words, check the name and choose Add device. It shows a code.",
      "Type that code on the new device and choose Confirm and start syncing.",
      "Your transcripts, notes and patient details appear on both. Recordings never leave the device that made them: the visit says which device has the audio.",
      "For your first device, choose This is my first device, give it a name and choose Join the hub. Keep the Recovery Kit it shows somewhere safe.",
      "Devices sync every 30 seconds while OpenBark is open and they're on the clinic network. Remove a device from Settings, Encrypted sync, Devices.",
    ],
  },
  {
    id: "phone",
    title: "Phone calls",
    summary: "Connect your clinic's own Twilio account, choose the number clients see, and turn a call into a visit.",
    notice: "Calling is still in testing. Try it on your own phones before you call clients.",
    steps: [
      "You need your clinic's own Twilio account, upgraded, and about 15 minutes. A trial account can't connect calls. Your clinic pays Twilio directly.",
      "In Settings, Phone calls, choose Connect Twilio. In Twilio's console, make a Standard API key for this computer, then paste the Account SID, the API key SID and its secret into OpenBark.",
      "Choose Find my numbers and pick the number clients see. Or choose Use my clinic's own number: Twilio calls it, and you type the code OpenBark shows on that phone.",
      "In Twilio's console, make a TwiML Bin named OpenBark outgoing, paste in the text OpenBark shows and save it. Copy the Bin's URL into Outgoing Bin URL, then choose Connect.",
      "Turn on the phone on this computer, and call your own mobile to try it.",
      "To call a client, choose Call on their pet's page, or Call a number on Patients. The phone opens in its own window.",
      "When the client answers, read the announcement aloud and choose I've read it, then say whether they agreed. If they decline, the recording so far is deleted and the call goes on.",
      "Hang up, and a recorded call becomes a visit. It's transcribed on this computer, with a Phone call note to check and sign.",
      "OpenBark makes calls but doesn't take them yet, and only on a computer, not on an iPhone.",
    ],
  },
] as const satisfies readonly HelpTopic[];

export type HelpTopicId = (typeof HELP_TOPICS)[number]["id"];

/** A recording's length and size, as e2e/help-encode.mjs measured them. */
export interface HelpVideoInfo {
  /** Length in seconds, of the light recording. */
  seconds: number;
  /** Bytes, light and dark. */
  light: number;
  dark: number;
}

const VIDEOS = videos as Record<string, HelpVideoInfo | undefined>;

/** The topics with a recording: the ones Help shows. */
export const shownTopics: readonly HelpTopic[] = HELP_TOPICS.filter((x) => VIDEOS[x.id]);

/** A topic by its id, or undefined while its recording isn't in this version. */
export function helpTopic(id: string): HelpTopic | undefined {
  return shownTopics.find((x) => x.id === id);
}

export function videoInfo(id: string): HelpVideoInfo | undefined {
  return VIDEOS[id];
}

/** A step as this device says it. */
export function stepText(step: string, ios: boolean): string {
  return (ios && IPHONE_STEP[step]) || step;
}

/** 1:24 */
export function clock(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
