# JobPilot 0.10.1 – Implementation and Verification Notes

## Changes included in this build

- Preserved the existing JobPilot project structure and Workday-related code.
- Added a persistent `country` field to candidate profiles, including a safe SQLite migration for existing databases.
- Added country to candidate creation and profile editing in the dashboard.
- Added a direct job URL endpoint for Hirist and Insight Global. It validates the portal host, creates/reuses a job record, and places it directly into the selected candidate's `prepared` application queue.
- Added a dashboard section for direct Hirist / Insight Global job links and optional title, company, and location metadata.
- Included candidate country in extension queue/next-job profile payloads.
- Added Hirist recruiter-question answer-bank matching for Current CTC, Expected CTC, and Notice Period. Answers must already exist in the candidate-approved answer bank; the automation does not invent salary or notice-period information.
- Added recognition for the Insight Global success message pattern.
- Changed user Skip/Next handling to record `skipped` rather than mislabeling the job as a generic review item. If Submit had already been clicked and the result is uncertain, the status remains `submission_unknown`.

## Verification performed

- Python syntax compilation: passed.
- JavaScript syntax checks for frontend, background service worker, and content script: passed.
- Existing automated test suite: 9 passed.
- Local API smoke test: candidate country persisted; a Hirist direct URL was inserted into the candidate's application queue with status `prepared`.

## Important limitations – not represented as completed

- Live end-to-end application submission was NOT tested against authenticated Hirist or Insight Global accounts. A successful local API test is not proof that a live employer portal can be automated reliably.
- The current project contains a generic browser form automation engine primarily developed around Workday. This build adds portal-specific recognition and question mappings, but does not claim that every Hirist / Insight Global modal, resume upload, privacy acknowledgement, recruiter questionnaire, and submission transition has been validated on live pages.
- The direct-link feature validates the URL host and queues the link. It does not guarantee complete job metadata extraction. Optional title/company/location fields can be supplied by the user and job details should be reviewed before applying.
- Privacy acknowledgements, legal declarations, CAPTCHA, OTP, MFA, and other applicant-only actions must remain under explicit user control.

## First run

1. Extract the ZIP to a NEW folder.
2. Run `start-windows.bat` or follow the README setup instructions.
3. Open the dashboard and sign in/register locally.
4. Open Candidates and set the candidate's country and verified profile details.
5. Open Job discovery and use "Add a job by direct link" for a Hirist or Insight Global URL. Review the queue item before starting the extension.
6. Load the `extension` folder unpacked in Chrome/Edge and grant site access when asked.

Do not upload the local `data/` folder, resumes, candidate personal data, `.env`, API keys, or passwords to a public GitHub repository.


## 0.10.2 hotfix – queue advancement and false-positive submission detection

- Fixed the tracked-tab confirmation path so a verified active queue item advances the
  batch index, releases the active item, and schedules the next job.
- Cleared the completed `currentApplicationId` before opening the next queue item, so
  the queue ownership guard does not reject the next item.
- Prevented the confirmation observer from racing the sequential worker and incrementing
  the queue twice for the same application.
- Replaced broad generic confirmation phrases and URL-only success detection with
  portal-specific checks: Hirist requires the visible success-banner wording shown in
  the supplied screenshot; Insight Global requires its “Application Submitted!”
  heading plus supporting “successfully submitted” text; Workday requires an explicit
  submitted/already-applied confirmation element or heading.
- Generic “thanks”, “congratulations”, “application received” and confirmation-looking
  URL paths no longer mark an application as submitted.

### 0.10.2 verification
- `node --check` passed for extension `background.js`, `content.js`, and `popup.js`.
- `python -m compileall -q backend` passed.
- `PYTHONPATH=. pytest -q`: 9 passed.
- No authenticated live Hirist or Insight Global end-to-end submission was performed;
  portal-level reliability remains unverified and must not be described as complete.
