# JobPilot 0.9.9 — Workday targeted repair (live verification pending)

Baseline: original 0.9.7 ZIP, not 0.9.8. The original data schema and frontend are unchanged. The backend resume endpoint now reports the file's MIME type. The browser extension has targeted password and resume changes plus independent test buttons. The original database and personal files are NOT packaged.

## Upgrade without losing data
1. Stop the running JobPilot server and any running batch. Back up your current JobPilot folder, especially `data/` and `.env` if present.
2. Extract this ZIP to a separate folder. Copy your backed-up `data/` and `.env` into the new folder if you want to preserve candidate profiles, resumes and settings. Never overwrite your only backup. Do not run both servers at once.
3. Start `start-windows.bat`, log into the local app. In Chrome's `chrome://extensions` (Edge: `edge://extensions`), disable the old extension, enable developer mode and Load unpacked using the new `extension` folder. Do not use both extensions at once. Reload the employer tab to remove any prior content scripts.
4. Open one authorized Workday application, select the correct candidate in the extension. Enter that candidate's authorized Workday password and click Save for session. Passwords are candidate-specific, kept in extension session storage, and cleared on browser restart/extension reload. They are not saved in SQLite or batch state. Use a unique password for each employer account where possible; a single password per candidate is a limitation of this version.

## Live acceptance checklist (not executed here)
- Open the actual Create Account page and click Fill password only. Confirm email, password and confirmation match. The button must not create an account or click privacy consent. On a non-standard domain it will refuse to fill credentials.
- Review and supply accurate referral, prior employment and country answers, and handle the privacy agreement yourself. The batch handler attempts to use the candidate's saved answer bank; unsupported nested dropdown variants may still need manual selection. Finish account creation/login and any email verification manually if needed.
- Open the actual resume page. Click Attach resume only. Confirm the candidate's filename appears and the employer page reports a successful upload. The button does not submit the application. A missing file or unconfirmed upload pauses with a specific message.
- Only after both checks pass, try one queued job with Auto-submit disabled, then check every step and manually review the application. Do not start a bulk run until this passes. If a check fails, send the precise extension message, page URL (without personal tokens), and screenshot with personal data/passwords hidden.

## Verification performed
- Node syntax validation for all extension JS: passed.
- Python unittest: 9/9 passed (8 original tests and one new resume bytes/MIME/missing-file test).
- Local Chromium fixture: 7 scenarios passed: password/confirmation input and events; auth flow and manual privacy pause; untrusted origin refusal; hidden file input/PDF MIME/filename confirmation after input reset/no duplicate upload/next-step validation; missing resume; hidden other-step field ignored; upload rejection.
- Fixture tests invoke the actual content-script message handlers with a mocked Chrome runtime. A test-only copy overrides the trusted origin check for the positive fixture; the negative fixture uses unmodified production source. They do NOT test the extension popup/service worker in a real Chrome extension, or real Workday server acceptance.
- Live CIBC Workday URL: DNS resolution failed in this environment. Browser navigation to an external fixture hostname was also blocked by administrator policy. Live portal, real account creation, real resume upload and full installed extension integration are NOT verified.

## Developer tests
`python -m unittest discover -s tests -v`
`python -m pip install playwright` then `python tests/workday_repair_browser.py` with Chromium available (set `CHROMIUM_PATH` to your browser executable if needed).

No actual employer account was created, no candidate resume sent externally, and no real application submitted during these tests.
