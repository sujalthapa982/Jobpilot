# JobPilot v0.10.0 — Workday registration automation

This is a targeted upgrade from v0.9.9. The backend and resume-upload implementation are retained. This is a locally tested release candidate, not a live-certified build.

## Upgrade
1. Stop the running server and batch. Back up `data/` and `.env` in your old JobPilot directory. Extract the new ZIP into a new directory and copy the backup data into it. Do not overwrite your only backup.
2. Start `start-windows.bat`. In `chrome://extensions` or `edge://extensions`, disable the old JobPilot extension, enable developer mode, and load the new `extension` folder. Refresh both the local JobPilot dashboard and the Workday tab. Never run two versions concurrently.
3. Open the local dashboard at `http://127.0.0.1:8000/` (or `http://localhost:8000/`). Go to Candidates, choose the correct candidate, and scroll to **Workday details**. Enter the authorized Workday password, confirmed prior employment and country. Choose the referral rule (default: First available). Click **Save Workday details** and confirm the status says the password is saved.
4. The password is saved in extension session storage, separate for each candidate. It is not persisted to SQLite, the app's API, or the batch state. The local dashboard displays only whether a password is present. The extension popup uses the same storage. Reloading the extension or restarting the browser clears passwords; re-enter them when needed. A single password per candidate across employer tenants is a limitation; use unique passwords per account and change the saved value when necessary. Only authorized candidates' credentials should be entered.
5. Open one authorized HTTPS Workday Create Account page. Select the same candidate in the extension, then click **Create / sign in account**. It uses the same authentication handler as the batch. It fills email/password/confirmation, prior employment, country, and the first enabled referral option (including the first selectable nested leaf). Placeholder, blank, and disabled referral options are skipped. A previously selected custom referral is preserved on retry; choose Saved answer mode when the first option would be inaccurate. Prior employment is employer-specific; confirm the stored answer is correct for the employer before use.
6. Review and check the privacy agreement yourself if required. Click **Create / sign in account** again or **Continue job** when a batch is paused. CAPTCHA and email verification require manual completion. The handler only reports account creation when it detects a transition to the application flow.
7. On a resume step, click **Attach resume only** to verify the existing resume handler separately. Check that Workday shows a successful upload with the correct filename.
8. Run one job with auto-submit disabled and review the entire application. Only then try a batch.

## Verification in the development environment
- 9 Python backend tests passed (including resume API transfer/MIME).
- 7 previous Chromium fixture scenarios passed (password input, consent pause, origin guard, resume confirmation after file input resets, duplicate prevention, missing/hidden files, upload rejection).
- 5 new Chromium fixture scenarios passed (first enabled nested option, alternate wording/prior employment/country/password, retry after privacy consent, native referral selection, saved-answer mode, missing answer stop; several assertions share a scenario).
- 3 Node mock-API test groups passed (candidate-isolated session credentials and security, stale/blank popup behavior, local app-to-worker bridge). No raw password is returned from the bridge or persisted in local storage.
- JavaScript syntax checks passed.

These browser fixtures exercise actual content handlers with a mocked Chrome runtime and a test-only trusted-origin override. The service worker and local dashboard bridge test uses mocked Chrome APIs. Installed-extension integration was blocked by browser administrator policy; the worker did not load in the Chromium test environment. Live Workday portal access remains unverified. No real account was created, resume sent, or job application submitted. Report any live failure with the extension message and a screenshot with all personal information and passwords removed.

## Developer test commands
```
python -m unittest discover -s tests -v
node tests/workday_settings_bridge.cjs
python -m pip install playwright
python tests/workday_registration_browser.py
python tests/workday_repair_browser.py
```
Set `CHROMIUM_PATH` to your installed Chromium executable if it differs from `/usr/bin/chromium`.
