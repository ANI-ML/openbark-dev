# Phone calls (and, later, email)

OpenBark can phone a client through **your clinic's own Twilio account**, record the call on this computer, and turn it into a visit with a **Phone call** note. You sign up with Twilio and pay Twilio directly. ANI.ML Health runs nothing for this, never sees your keys, your calls or your bills, and is paid nothing.

**Calling is still in testing.** Try it on your own phones before you call clients.

This release makes **outgoing calls**. Taking calls, and emailing documents through your own SendGrid account, come in later releases.

The design is in [ADR-0023](../adr/0023-bring-your-own-telephony.md); what goes over the network is in [docs/network.md](../network.md) (R9 and R10).

## Before you start

- **You pay Twilio directly.** Twilio bills you for your number (if you buy one) and for each minute of calling. Check Twilio's own price pages for your country: https://www.twilio.com/en-us/voice/pricing. OpenBark never shows a price as fact.
- **Check your local rules on recording calls.** OpenBark announces every recorded call and asks whether the client agrees, but your association or lawyer decides whether that is enough where your clients live. A client may be somewhere that needs everyone's agreement, so OpenBark announces every recorded call whatever your clinic's own rule is.
- **Twilio has no Canadian data centre.** Twilio keeps call logs (numbers, times, durations) in your account in the United States, and the call's audio passes through Twilio's servers while the call lasts, as with any phone company. The recording itself is made and kept on your computer: OpenBark never asks Twilio to record.
- **Call-quality figures.** During a call, Twilio's calling software sends call-quality figures (call state, round-trip time, jitter, packet loss; no audio) to your own Twilio account. Twilio's software has no public switch to turn this off.
- **Firewalls.** Your network must let this computer send UDP to Twilio (168.86.128.0/18, ports 10000 to 60000). Most clinic networks already do. If calls connect but nobody can hear anything, ask your IT provider.
- **Which computers.** Windows: the desktop app. Mac: the desktop app should work but hasn't been tested on a real Mac yet; if it doesn't, use web mode. Linux: the desktop app can't make calls (its web engine has no WebRTC); run `openbark serve` and use OpenBark in Chrome or Firefox.

## Part 1: in your Twilio console (about 15 minutes)

1. **Create a Twilio account and upgrade it** (add a payment method and a starting balance). A trial account can't connect calls through OpenBark: Twilio strips the call instruction OpenBark uses from trial accounts.
2. **Decide which number clients will see:**
   - a number you buy from Twilio (Phone Numbers > Buy a number); or
   - your clinic's existing number. OpenBark can have Twilio verify it for you (Part 2, step 4), or you can do it here, under Phone Numbers > Verified Caller IDs. Clients who call back reach your usual phones.

   Whether a name shows beside the number depends on this choice: see [The name clients see](#the-name-clients-see).
3. **Limit where calls can go:** Voice > Settings > Geo permissions. Turn on only the countries you call, normally Canada and the United States. This limits the damage if a key ever leaks.
4. **Set a usage alert:** Billing > Usage triggers. For example, an email when you pass 50 in a month.
5. **Make an API key for this computer:** Account > API keys & tokens > Create API key.
   - Region: **United States (US1)**.
   - Type: **Standard**. A Restricted key can't be used for calls.
   - Name it after the computer, for example "OpenBark front desk". One key per computer, so you can revoke one without touching the others.
   - Copy the **SID** (it starts with SK) and the **secret** now: Twilio shows the secret only once.
6. **Make a TwiML Bin named "OpenBark outgoing":** TwiML Bins > Create. In OpenBark, open the Connect Twilio sheet (Part 2) and choose your number: the text shows under **The text Twilio follows**. Copy that text into the Bin, save it, and copy the Bin's URL (it starts with `https://handler.twilio.com/twiml/`). Twilio has no way for OpenBark to make the Bin for you. The text asks Twilio to dial the client from your caller ID and to record nothing:

   ```xml
   <Response>
     <Dial callerId="+15555550100" answerOnBridge="true" timeLimit="3600">
       <Number>{{#e164}}{{To}}{{/e164}}</Number>
     </Dial>
   </Response>
   ```

## Part 2: in OpenBark

Only a veterinarian can connect or disconnect Twilio, or change the phone settings. Anyone on the team can make calls.

1. **Settings > Phone calls > Connect Twilio.** The **Set up calls** button on **Patients** and on a patient's page goes there too. If you don't want calls, tick **Don't show Set up calls** in those settings.
2. Paste your **Account SID** (on your Twilio console's home page, it starts with AC), the **API key SID** and the **API key secret**.
3. Give **this computer's name**: a place, not a person, such as `front-desk`.
4. Choose **the number clients see**:
   - **Find my numbers** lists the numbers in your Twilio account. Each says **Twilio number** or **Your verified number**.
   - **Use my clinic's own number**: type the number, and an extension if your phone system needs one, and choose **Have Twilio call this number**. Twilio calls it, in English. Whoever answers types the 6-digit code OpenBark shows. OpenBark moves on by itself once Twilio has the number.
   - **Type a number instead**, if you know it's in your account.

   Then make the Bin with the text shown (Part 1, step 6) and paste the **Outgoing Bin URL**.
5. Choose **Connect**. OpenBark checks the key with Twilio, checks that the caller ID belongs to your account, and makes a TwiML App called "OpenBark" that uses your Bin. Only then does it save anything: the secret in this computer's keychain (or, without a keychain, in a file sealed with OpenBark's encryption key), and the rest in OpenBark's settings. After saving, the secret is shown only as its last four characters.
6. Turn on **Turn on the phone on this computer**.
7. Check **Record calls** and the **Announcement**. The default is: "This call is recorded for your pet's medical record. The recording stays at the clinic. Is that all right with you?" Recorded calls always start with it.
8. Choose **Check setup**. Each line says what is right, or what is wrong and where to fix it in your Twilio console. It always reminds you that real calls need an upgraded account, because OpenBark's key can't read whether your account is a trial.

To change the key or the Bin later, choose **Change key or Bin**. You don't need to paste the secret again for the same key.

### Changing the number

The number is written in the text of your TwiML Bin, and OpenBark can't read or change a Bin. So changing it takes two steps:

1. In **Settings > Phone calls**, choose **Change number**, pick the new one and choose **Use this number**. You don't need the key.
2. Copy the new text OpenBark shows, replace the text in your **OpenBark outgoing** Bin with it, and save it in Twilio. Then choose **I've updated the Bin in Twilio**.

Until you do the second step, **calls still show the old number**, and OpenBark says so. You can close the window and finish later. If you change your mind before changing the Bin, choose **Keep** and the old number.

Computers that share the Bin all show the number in it. Change the number in OpenBark on each of them too.

## The name clients see

Clients see your number. A name beside it is decided by phone companies, not by OpenBark, and it may not show on every phone. Settings > Phone calls shows the part of this that fits your number.

- **A US number bought from Twilio.** You can register a caller name (CNAM) with Twilio. Registering is free.
  - It needs a Business Profile in Twilio's Trust Hub, with your EIN or DUNS number.
  - The name has at most 15 characters, starts with a letter, and uses only letters, numbers, periods, commas and spaces. It can't be a general name such as a city, and it has to match your registered business. OpenBark has a small checker for the format; the name you type there isn't sent anywhere.
  - In Twilio: Trust Hub > Registrations > CNAM > Create registration, then assign the number to it. After Twilio approves it: Phone numbers > the number > Voice and emergency calling > Caller Name Lookup > Enabled. Twilio charges for name lookups, so check its prices.
  - Once approved, it can take 2 to 3 days to reach phone companies. It shows on US landlines, and on mobiles only if the phone company offers it and the person has turned it on.
  - Toll-free numbers aren't covered. Ask Twilio Support.
- **A Canadian number bought from Twilio.** Twilio can't register a caller name for it, so clients see the number. What Twilio offers instead is Branded Calling, a public beta in Canada: a name of up to 32 letters and numbers, with a letter of authorization your clinic signs.
- **Your clinic's own number.** Any name comes from the phone company that gives you the number. Ask them what caller name they have for it. It isn't confirmed whether that name shows on calls made through Twilio.

Twilio's "friendly name" is only a label in your console. Clients never see it.

What helps most is simple: **ask clients to save your clinic's number in their phone.** Then it shows the name they saved.

Sources: [Twilio, CNAM registration](https://www.twilio.com/docs/trust-hub/registrations/cnam), [Twilio, brand your calls using CNAM](https://www.twilio.com/docs/voice/brand-your-calls-using-cnam), [Twilio, Branded Calling outside the US](https://www.twilio.com/docs/voice/branded-calling/non-us-basic) (read 2026-12-24).

## Making a call

1. Open a patient and choose **Call**, or choose **Call** in a visit (in Review's **More** menu). **Patients > Call a number** opens the dial pad. To call a client from their patient, add the **Owner's phone** on the patient (**Edit details**).
2. The phone window opens. It says **This call will be recorded and announced.** Tick **Don't record this call** to make this one call without recording.
3. Choose **Call**. You hear ringing until the client answers.
4. When the client answers, recording starts and the window shows the announcement: **Read this to the client now:**. Read it, then choose **I've read it**. **The recording is kept only once you choose I've read it.** If the call ends before that (you hang up, the client hangs up, or the phone window closes), what was recorded is deleted, and the visit says the announcement wasn't confirmed.
5. OpenBark asks **Did the client agree?**
   - **Yes, keep recording**: the recording goes on; the visit says the client agreed.
   - **No, stop recording**: what was recorded is deleted, and the call goes on unrecorded. The visit says the client declined, and when.
   - If you don't answer, the recording goes on, and the visit says the client stayed on the line after the announcement.
6. During the call: **Mute**, **Hold** (neither of you hears the other, and the recording keeps only silence until you resume), **Keypad** (for phone menus), and **Stop and delete the recording** at any time.
7. **Hang up.** A recorded call is saved as a visit, opened in the main window with the **Phone call** template chosen, and drafted if **Draft the note when I stop recording** is on.

A call you don't record saves nothing.

If OpenBark takes a while to get ready when the client answers (it loads its speech recognition first), the phone window keeps the call's audio meanwhile, so the announcement is still the first thing in the recording.

## The recording and the visit

- Both sides are recorded on this computer, each on its own channel, encrypted as they are written, like any visit.
- The transcript labels the speakers by channel, so they are exact: **Vet** or **Tech** (the role of the team member who called) or **Clinic** without a team, and **Client**. OpenBark computes no voice prints on calls.
- Review shows **Phone call: Outgoing · 4:12 · +1 555 555 0142**, and the consent line, for example **Announcement read by Dr Lee at 0:00. Client agreed.**
- The visit keeps Twilio's call SID, so you can match it with your Twilio call logs.
- Drafting, review, signing, PDFs and copying work as for any visit.

## If something goes wrong

| Message | What it means | What to do |
|---|---|---|
| Twilio didn't accept this key. | The key SID or secret is wrong, or the key was deleted | Check both, or make a new Standard key (Part 1, step 5) and connect again |
| … isn't one of this Twilio account's numbers or verified caller IDs. | The caller ID isn't yours in Twilio | Buy it or verify it (Part 1, step 2), or choose another |
| Twilio didn't let this API key start the verification call. | Twilio refused OpenBark's request to call your number. Twilio's documentation doesn't say whether a Standard key may ask | Verify the number in Twilio (Phone Numbers > Verified Caller IDs), then **Find my numbers** |
| … isn't verified yet. | Nobody answered, or the code wasn't typed, within 3 minutes | **Try again**, with someone at that phone. Check the extension |
| Calls still show … | You changed the number, and the Bin in Twilio still has the old one | Replace the Bin's text, then choose **I've updated the Bin in Twilio** |
| The … Bin URL should be the Bin's own URL … | A console page's address was pasted | Copy the URL shown on the Bin's own page |
| Twilio didn't allow this call. | Twilio refused the call's authorisation | Settings > Phone calls > **Check setup** says what's wrong |
| Twilio couldn't find OpenBark's TwiML App. | The "OpenBark" TwiML App was deleted in the console | Settings > Phone calls > **Change key or Bin**, then **Connect** |
| The phone's sign-in with Twilio ran out. | The phone window's one-hour token expired | Close the phone window and call again |
| Twilio refused the call: your account needs attention. | Suspended, closed, or out of funds | Check billing in your Twilio console |
| The line is busy. / The call was declined. / No answer. | What happened on the client's side | Try again later |
| That number couldn't be reached. | The number is wrong or not in service | Check the number |
| A call ends at once with no clear message | Often a trial account, or Geo permissions excluding that country | Upgrade the account; check Voice > Settings > Geo permissions |
| Couldn't delete the recording. | OpenBark couldn't delete what was recorded after a "no" | Delete the visit's recording in Review (**Delete recording**) |
| The call connected but no sound is getting through. | The network blocks Twilio's call audio (UDP) | Ask your IT provider to allow UDP to 168.86.128.0/18, ports 10000 to 60000 |
| Can't reach Twilio. | No internet, or a firewall blocks Twilio | Check this computer's connection |
| OpenBark can't use the microphone. | The microphone permission was refused | Allow it in the computer's privacy settings, or in the browser's address bar in web mode |
| Allow pop-ups for this page to make calls. | Web mode: the browser blocked the phone window | Allow pop-ups for OpenBark's page |
| Calls work in web mode on Linux. | The Linux desktop app can't make calls | Run `openbark serve` and use Chrome or Firefox |
| The call dropped. What was recorded is saved. | The connection was lost | Call again; the visit keeps what was recorded |
| The announcement wasn't confirmed as read, so the recording was deleted. | The call ended before **I've read it** | Nothing to fix: no recording was kept |

## Turning it off

**Settings > Phone calls > Disconnect** removes the key from this computer and turns the phone off. Then delete the key in your Twilio console as well (Account > API keys & tokens), so it can't be used anywhere else. Your announcement wording is kept.

## Web mode

In web mode (`openbark serve`, then a browser on this computer), the phone window is a pop-up page of OpenBark's own local server. It has its own security policy: it is the only OpenBark page that may reach Twilio, and the main page can reach nothing but this computer. Both pages come from the same local server, so the phone page could in principle use the same local interface the main page uses; nothing on it does, and nothing but OpenBark's own scripts can run on it. Allow pop-ups for OpenBark's page.

## Other computers

Make one Standard key per computer (Part 1, step 5) and connect each computer with its own key and name. They can share the same Bin, and then they all show the number in it: on each computer, choose the number that is already in the Bin, because OpenBark can't read it to check.

## Email (later)

Emailing discharge instructions and summaries through your clinic's own SendGrid account is planned for a later release ([ADR-0023](../adr/0023-bring-your-own-telephony.md), section 9).
