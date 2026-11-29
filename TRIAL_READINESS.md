# Nestling — clinical-trial readiness

_Review date: 29 November 2026. Covers the code in this folder on that date._

## Where things stand

The app is much safer and more secure than at the start of this review, and every
screen, check and server route has now been tested. **It is not yet ready for a
clinical trial.** What's missing is mostly outside the code: clinical sign-off, ethics
and regulatory approval, data-protection paperwork, and validation studies for the
camera checks. A **supervised usability pilot** (health workers present, no medical
decisions based on the app) is a reasonable next step once items 1–3 below are done.

## What was tested

| Area | How | Result |
|---|---|---|
| Server security & accounts | 45 automated tests (`tests/server.test.mjs`) | 45/45 pass |
| Vercel functions | 14 automated tests (`tests/vercel.test.mjs`) | 14/14 pass |
| Every screen (35 routes) | Browser walk-through, checking for errors, missing text, "undefined" | No errors |
| Danger signs, breathing count, age limits | Driven in the browser | Correct WHO behaviour |
| Jaundice photo analysis | Synthetic eye images | Mild yellow now flagged; no-eye photos ask for a retake |
| Shared-phone privacy | Two accounts on one phone, sign-out, delete | One mother's records never reach another's account |
| Mama's Help (Claude) | Live replies in English and Pidgin, and danger-sign questions | Gives "go now" for danger signs |
| Voice (Spitch) | Yoruba and Hausa speech, Hausa recognition | Working |
| Translations | All five languages for the safety checks | Every key present; **not yet reviewed by native speakers** |

Three independent reviews were run: security, clinical content (against WHO IMCI,
NPHCDA, CDC 2022 and WHO ANC 2016), and the camera algorithms.

## Fixed in this pass

**Patient safety**
- Urgent results now say **"Go to the nearest clinic or hospital now"** and show **Call 112**.
  They used to point to a placeholder WhatsApp number and promise an ambulance that didn't exist.
- Heavy bleeding after birth is now *urgent* (it was "watch").
- Green vomit, a hard swollen tummy, and diarrhoea warning signs now say "go now".
- Added urgent entries for late pre-eclampsia after birth and for postpartum psychosis.
- Any fever in pregnancy → same-day malaria test.
- Jaundice tips now come at the right ages: days 2–5 for early jaundice, and yellow after 2 weeks treated as not normal.
- Overheating with floppiness, sleepiness or fast breathing → go now.
- Vaccine schedule corrected to NPHCDA: Measles 2 at 15 months, Rota 3, IPV 1 and 2, Vitamin A.
- Milestones corrected to CDC 2022.
- Feeding insight now expects 8+ feeds a day under 3 months. No weight gain is flagged.
- Mama's Help instructions: pregnancy and postpartum danger signs, 112, no agbo / glucose water / water under 6 months, no promise of an ambulance.

**Camera checks**
- **Baby's age now moves forward.** It was frozen at whatever was entered, so older babies got the newborn breathing limit.
- **Breathing:** a full 60-second count is required (no guessing from a partial count). Unknown age uses the strictest limit.
- **Camera breathing count: paused.** Its smoothing filter removed exactly the fast rates that matter (50–60+/min).
- **Jaundice:**
  - It never says "ok" any more; it says a photo can't rule jaundice out.
  - Yellow in the first day of life → urgent.
  - It stopped using the eye itself as the white reference, which was hiding yellow.
  - It needs a real eye-sized area before giving any result.
- **Anaemia check: paused.** It had no evidence-based cut-off, warm lamp light read as healthy, and it wasn't clear whether it was for the mother or the baby.

**Security & privacy**
- Fixed script injection through chat replies, map data, names and file names.
- Signing out can remove the records from the phone. Records belonging to one account can never be uploaded into another.
- **Delete my account and backup** (Nigeria Data Protection Act right to erasure).
- Rate limits:
  - Mama's Help, voice, sign-in and sign-up, with a daily ceiling on the Claude bill.
  - Password lockout counts per email *and* phone, so a stranger can't lock a mother out.
- Security headers (CSP and others), a host check against DNS rebinding, and a refusal of cross-site calls.
- Only the app's own files are served (`server.js`, `.env.local` and the database are blocked).
- Exact GPS is no longer saved or backed up. Weather is never served stale from the cache.
- Passwords: 8+ characters, hashed with scrypt without blocking the server. Sign-in replies don't reveal which emails have accounts.
- Records are validated on the server. Oversized requests get a clear error.

## Blocking — must be done before a trial

1. **Clinical sign-off.**
   - A Nigerian paediatrician and midwife should review every health statement: `js/data.js`, `js/i18n-checks.js`, the health text in `js/i18n.js`, and the Mama's Help prompt in `server.js`.
   - Native-speaking health workers should review the Pidgin, Hausa, Yoruba and Igbo translations.
2. **Ethics approval.**
   - Submit a protocol to the National Health Research Ethics Committee (NHREC) or the host institution's committee.
   - Include informed consent in all five languages, and a way to record consent in the app or on paper.
3. **Regulator view.** An app that screens for illness may count as software as a medical device. Ask NAFDAC how investigational use should be handled.
4. **Data protection (NDPA 2023).** Health data is sensitive data. You need:
   - a data protection impact assessment;
   - a privacy notice and consent;
   - registration with the NDPC if required;
   - data processing agreements for **cross-border transfers**: Mama's Help sends chat text to Anthropic, and voice goes to Spitch.

   Decide whether trial participants' chats may leave Nigeria, or whether chat should be off in the trial.
5. **Validation studies for any camera check used.** Each must be measured against the reference test:

   | Check | Reference test | Rough size |
   |---|---|---|
   | Jaundice | Serum bilirubin within an hour | ~400–600 babies |
   | Anaemia | Venous haemoglobin | ~300–500 |
   | Breathing | Trained 60-second count | ~200–300 |

   Report results by skin tone, phone model and lighting. Count "retake" results as failures, not exclusions.
6. **A real escalation path.**
   - Either a staffed nurse line (set `WA_NUMBER` in `js/app.js`), or keep 112 plus "go to a clinic" only.
   - The consult booking screens also use `WA_NUMBER`, so they don't work yet.
7. **Version control and a change log.**
   - The project is not in git. A trial needs to know exactly which version each participant used.
   - Run `git init`, tag each release, and rerun `node --test tests/server.test.mjs` before every release.
8. **Hosting.**
   - The VPS needs HTTPS, `TRUST_PROXY=1`, `PUBLIC_HOST=<your domain>` and daily encrypted backups of `.data/nestling.db`.
   - Add uptime monitoring and an access log for investigator access.
9. **If you deploy to Vercel** (fine for demos):
   - **What's protected:** `api/chat.js`, `api/tts.js` and `api/stt.js` now have origin checks, size caps and rate limits (`api/_guard.js`), and `vercel.json` sends the same security headers. Backup switches itself off there.
   - **The limitation:** Vercel's rate limits live in memory per instance, so they slow abuse down but are not a hard cap.
   - **Set a monthly spend limit** on the Claude key in the Claude Console, and a Firewall rate-limit rule on `/api/*` if your Vercel plan has it.
   - **For real participants,** use the VPS (`server.js`).
10. **Study data.**
    - The app has no participant ID, consent record, adverse-event report or investigator export of check results.
    - These are needed to analyse a trial.

## Should do

- **Mood check:** replace the 1–5 mood scale with the EPDS, which is validated in Nigeria and includes self-harm escalation.
- **Translations:** the jaundice and anaemia screens, the "Find care" screens and the consult screens are still English only.
- **Accounts:** add password change and reset, and "sign out on all devices".
- **Membership:** "Join — $1/year" grants membership with no payment. Family-circle roles are enforced only on the phone. Neither is a security boundary.
- **Shared quota:** the daily chat cap is shared by everyone. Consider per-account quotas so one abuser can't switch Mama's Help off for all.
- **Language parity:** Mama's Help answers are not yet checked for language parity. A Hausa danger-sign question should get the same urgency as an English one. Build a small test set; AfriMed-QA is a good source.

## How to rerun the tests

```bash
node --test tests/server.test.mjs tests/vercel.test.mjs
```

59 tests. The server suite starts its own server on a spare port with a throwaway database, no real
keys and a fake Claude, so it costs nothing and touches no real records.
