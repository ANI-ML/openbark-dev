# Changelog

All notable changes to OpenBark, newest first. Generated from `website/content/history.json` by `scripts/website-build.py`; edit that file, not this one. The same history is on the website's Version history page.

## 0.2.8 (beta)

### Beta: Ready for clinics to try

#### 2026-12-24: Phone calls are easier to set up, and new walkthrough videos

Set up calls is on Patients and each patient's page, you choose the number clients see, and Watch how opens a short video beside templates, the clinic hub, encrypted sync and phone calls.

- Set up calls, on Patients and on each patient's page, opens the Twilio setup on a computer: what you get, what it needs and the steps. A setting hides it. Calling is still in testing.
- Choose the number clients see from the numbers in your clinic's Twilio account, or use your clinic's own number: Twilio calls it, and you type the code OpenBark shows.
- After you change the number, OpenBark says calls still show the old one until you've updated the text in Twilio. Before, it showed the new number straight away.
- A guide to the name clients see when you call, for your type of number, with links to the right Twilio pages.
- Watch how, on Templates, Clinic hub, Encrypted sync and Phone calls, opens the right video and its written steps over the screen you're on.
- New videos: make your own template, host at your clinic with the clinic hub, share visits between computers, and phone calls. Changing and sharing templates is recorded again.
- The Help videos take about 30 MB in the app instead of 126 MB.

#### 2026-12-14: Faster iPhone start-up, and the speaker model downloads again

The iPhone app opens straight away on newer iPhones, the speaker-voice model downloads again on new installs, and the iPhone's Settings explains that calls are made from a computer.

- iPhone: the app no longer prepares the note-writing engine's graphics before the first screen, which could take long enough on newer iPhones for iOS to close the app. It's prepared the first time a note is drafted.
- The speaker-voice model downloads again on new installs: its original download link changed, so OpenBark now fetches the same file from a link that can't change.
- iPhone: Settings, Phone calls explains that calls are made from OpenBark on a computer, through your clinic's own Twilio account.
- The iPhone app is now iPhone-only; iPads run it in iPhone mode.

#### 2026-11-01: Set up OpenBark: models chosen for your computer, and why

A guided first run that looks at your computer, recommends a note model and explains the reason, with an optional speed check that measures how long a note will take. Plus an optional check for new versions that stays off until you say yes.

- Set up OpenBark (desktop): shows your computer's memory, processor, graphics and free space, recommends a note model with the reason, and explains each speech model and its size. You can choose the other model.
- An optional speed check: a short timed draft from an invented visit, then "On this computer, a note for a long visit will take about N minutes". If that's over 5 minutes with the larger model, it suggests the smaller one.
- Downloads show each model's time, speed, time left and expected finish. Spoken language and recording tips are part of setup.
- Existing installs get a one-time "Check my setup" card. It only suggests; it never switches a model for you. Setup can be run again from Models, Help or Settings, About.
- On iPhone, setup says whether this iPhone writes notes itself or records while a computer writes the note, and why.
- Check for new versions (desktop): asked once, off until you say yes. Once a day it reads the version number from openbark.io and sends nothing about you, your clinic or your patients. It never downloads or installs anything. Settings, About has Check for updates and an on/off switch.
- Links to model pages and licences now open in your browser from the desktop app.

#### 2026-11-01: Normal-exam defaults you confirm, a Spoken language setting, and long visits that finish

After feedback from a French-speaking clinic: templates can hold normal findings that are used only for systems not discussed, and only once you confirm them. A Spoken language setting, a fix for new custom templates, and drafting that no longer runs out of room on long visits.

- Normal findings on a template heading (off unless you add them). A finding is used only for a system that wasn't discussed, is marked "Template default, not from the recording", and must be confirmed before the note can be signed. The model never sees the default text.
- A plain warning when a heading's instruction looks like a pasted exam, in any language, with a button that moves those lines into Normal findings.
- "null" no longer appears in notes, copies, PDFs or client documents; blank findings are left out.
- Settings, Recording, Spoken language (desktop): Auto, English, Français, Español, Deutsch or Português. A set language is passed to the second listen. Auto behaves exactly as before.
- Better drug-name cues in French ("comprimé", "gouttes", "matin et soir", "pendant 5 jours" and others). Suggestions only; the transcript is never changed.
- A new custom template can be typed into, and headings added, moved and removed, before it has a name.
- The length limit for a note grows with the length of the visit, so long visits no longer fail with "ran past its length limit".
- French tests on synthetic consults in standard French. Not yet tested on Quebec French or real clinic recordings. (being tested)
- Security: an updated zip library, for a published advisory.

#### 2026-10-29: Drug names heard in context, your clinic's own words, and Speakers in the room

After a clinic heard "Apoquel" written as "apple": drug names are suggested when a drug is being discussed, from a much larger list, and you can add your own. The transcript itself is never changed.

- Drug names suggested from context: when a dose, a unit or another drug is nearby, a known mishearing like "apple" is offered as Apoquel for you to confirm. "She ate an apple" gets no suggestion.
- About 3,200 brand names from government drug registers (US FDA, UK VMD, Health Canada, Australia's APVMA and the EU's EMA), credited in Settings, About.
- Settings, Words and drug names: add your clinic's own drug and product names, and the words they tend to be heard as. In a team, an admin approves with their PIN.
- Fewer wrong suggestions: everyday words like "certainly" or "rabbits" are no longer flagged as drug names.
- The second listen follows the app's language, and re-hears any part of the visit where a drug is being discussed.
- Speakers in the room (Auto, 2, 3 or 4) on the Record screen. Choosing 2 for a vet and a client gave the clearest labels in our tests. Speaker labels are labelled again from every voice when recording stops. (being tested)

#### 2026-10-29: Drafting that finishes on slower computers, with a Stop button

After a clinic's report of a note stuck at 87% on a laptop: drafting now shows what it is doing, can be stopped, and picks a note model that fits the computer.

- New installs pick the note model by the computer's memory: the smaller Gemma 4 E2B when the larger one won't fit. If you already have a model, OpenBark suggests the smaller one instead of switching for you.
- A Stop button while a note is drafting. A stopped draft saves nothing and says so.
- Drafting shows each step: reading the transcript with time left, then writing with its speed, and a notice if it seems stuck.
- Notes and client documents have a sensible length limit, and a draft that starts repeating itself stops with a plain message instead of running on.
- Computers with only built-in graphics draft on the processor, which is steadier, and drafting uses the processor's real core count.
- A log file with no patient names, transcript words or note text, and Settings, About, Copy diagnostics to send us when something goes wrong.

#### 2026-10-26: Sync between your iPhone and computers, through your clinic hub

Turn one clinic computer into the hub and join your iPhone and other computers to it. A preview for testing with test data, off until you turn it on.

- Encrypted sync and the clinic hub in the desktop installers, as a preview: off until you turn it on, and for test data only until the independent security review is finished. Recordings never sync. (being tested)
- Help shows how to set up sync, step by step, with a short video. The iPhone walkthrough ends with how to join your clinic hub.
- The iPhone app asks for the microphone the first time you record, and says where to turn it back on if it was refused. (being tested)
- The iPhone app fits the screen: clear of the clock, the Dynamic Island and the home bar, and typing in a field no longer zooms the page. (being tested)
- Settings, Encrypted sync says why sync isn't available instead of showing an empty page.

#### 2026-10-26: OpenBark for iPhone, and a clinic hub for sync

The iPhone app records and transcribes in the exam room, with speech built in, and can write notes on iPhones with 8 GB or more. Sync is moving to your clinic's own computer, with nothing sent to us.

- OpenBark for iPhone: record and transcribe in the exam room, offline, with the speech models built in. A short walkthrough the first time you open it. In testing with TestFlight before the App Store. (being tested)
- Notes written on iPhones with 8 GB of memory or more, if you turn it on, with the note model that did best in our testing (Qwen3 4B). Smaller iPhones record and transcribe, and your computer writes the note. (being tested)
- A clinic hub: one computer in your clinic syncs encrypted transcripts and notes with your phones and other computers over your own network. No accounts, no servers of ours. Recordings never sync. A preview, not yet turned on in the installers. (being tested)
- The record of deleted visits stays exact when the hourly clean-up runs during a delete or restore.
- The privacy page now says there are no OpenBark accounts and no servers of ours for sync.

#### 2026-10-25: A new design: Record first, visits in one place

Record is one tap on a calmer screen, visits have their own place grouped by what needs you, notes are easier to check, and Settings is organised into sections.

- The Record screen puts the Record button first. The patient is one optional row, and the template is one choice instead of tiles plus a list.
- Visits have their own place, grouped into Needs you and Done, with times as people say them and one clear status for each visit.
- Reviewing a note: a slimmer header with Copy and Sign, the transcript beside the note, and deleting moved into the More menu.
- Settings is organised into sections, so every setting is one click away.
- Groundwork for the iPhone app: screens laid out for a phone, and models sized for a phone's memory. (being tested)
- A privacy page on the website that lists exactly what OpenBark sends, and when.

#### 2026-10-20: Phone calls, a fuller dental chart, better microphones

Call clients from OpenBark and get the call drafted as a visit, hear a client on a speakerphone, chart more of each dental, and a smoother app and website.

- Phone calls through your clinic's own Twilio account: call out from OpenBark, record after an announcement the client can decline, and get the call drafted as a visit. (being tested)
- The dental chart captures more of what's said, and Species is filled in from the breed.
- A "Phone on speaker" option for recording a client on a speakerphone: OpenBark now hears the far side of the call and labels who said what.
- Microphone checks and recovery: pick and test your microphone, clear messages when it's blocked or busy, and recording carries on if you switch microphones.
- Recording in a browser works again.
- A calmer, more responsive design across the app and the website.
- OpenBark no longer reports a crash when you quit it on a Mac after drafting a note.
- Recordings play again in the desktop app, and long ones start and seek without loading the whole file.

#### 2026-10-19: Your own templates, MLX on Mac, a dental chart

Make templates your own, choose the model that writes your notes, and chart teeth during a dental.

- Change any template, built-ins included, as your own version; a hospital-wide templates setting; admins approve hospital changes with their PIN.
- MLX models on Macs with Apple silicon (macOS 14 or later), as an optional download. (being tested)
- Choose any model from Hugging Face, including split and gated ones, add one from your computer, and remove models to free space.
- A dental chart for dogs and cats, drafted from the conversation, linked to the transcript and included in the note and PDF. You confirm every tooth before signing.
- Help videos re-recorded, in light and dark.
- Installers now name ANI.ML Health Inc. as the publisher.

#### 2026-10-18: Installers, patients and a new look

Everything a clinic needs to install OpenBark and use it day to day.

- Point-and-click installers and uninstallers for Windows, macOS and Linux. Uninstalling keeps your visits unless you choose otherwise. (being tested)
- Patients, with each animal's visits in one place.
- Much faster on NVIDIA graphics cards: transcription and drafting both run on the card, with an optional speed pack for transcription.
- Clear progress for transcription and drafting, and Reprocess to redraft a visit with a different template.
- The new OpenBark brand across the app and the website, with downloads, this version history and a way to contact the team.

### Milestone 2: Specialties and help

#### 2026-10-18: Templates for every kind of visit

Specialty templates, multi-pet visits and built-in help.

- Fourteen specialty templates, including dental, surgery, emergency and equine, plus templates built from your own example note.
- Multi-pet visits, with a separate note for each animal.
- A check that flags statements in the draft that weren't said in the room.
- A user guide and in-app Help with walkthrough videos.
- Import almost any recording, including phone voice notes and video files.

### Milestone 1: Safe to use alongside your records

#### 2026-10-17: Recording, signing and security

The features that make a draft safe to review, sign and keep.

- Live recording, with the transcript and speaker labels appearing as you talk.
- Edit a draft, sign the note, and add signed addenda later.
- A consent step before recording.
- Every visit encrypted on disk, with a recovery key the clinic keeps.
- Team members with roles and PINs, and a record of who changed what.
- PDF export, copy formats, client handouts, and the app in five languages.

### Milestone 0: The first working pipeline

#### 2026-10-17: From recording to a draft note

The core of OpenBark, running entirely on the clinic's own computer.

- Records or imports a consult and transcribes it on the clinic's computer.
- Drafts a SOAP note with Gemma, an open model, where every line links back to what was said.
- Checks every number in the draft against the transcript, and marks anything not discussed as "Not discussed".
- Works offline after a one-time model download.

## Coming next

Planned or being tested, not finished. No dates are promised.

- OpenBark for iPhone on the App Store, after testing on real phones in clinics.
- Encrypted sync through your clinic hub, turned on for everyone after an independent security review.
- A clinic dashboard on your clinic hub: invite your team and see how OpenBark is used, with counts only and never patient data.
- PIMS integration.
- Signed installers, so Windows and macOS don't warn on first install.
