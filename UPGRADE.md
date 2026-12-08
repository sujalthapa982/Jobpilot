# JobPilot 0.6.0 — controlled bulk automation upgrade

This is an incremental upgrade of the supplied 0.5.0 project, not a production-ready universal auto-apply tool. Existing resume parsing, search, dataset import, candidate management and tracker are retained. Automatic submission is enabled only for the included local fixtures. External job URLs are recorded as needs_review; no external automatic submissions are enabled. Manual autofill remains available where permitted. No paid dependency added.

## Windows setup
1. Extract into a new folder. Run start-windows.bat. Open http://127.0.0.1:8000.
2. In chrome://extensions enable Developer mode and Load unpacked, selecting this project's extension folder. Disable older JobPilot copies.
3. Create a dummy candidate with first/last name, email, Python and SQL skills and a dummy PDF resume. Import sample_bulk_test.csv. Prepare all three matches in the dashboard, then select the candidate in the extension and click Start Bulk Apply.
4. Expected (not browser verified): two local submissions, one needs review due to missing required answer, batch continues automatically. No real employer receives anything.

## Changes
Alarm-scheduled queue continuation; non-success results advance rather than pause; external URLs flagged for review; overlapping active batch blocked; stricter form detection; URL-only confirmation removed; submission attempt must be recorded before clicking; automatic AI screening answers disabled; popup progress refresh. New tab per job avoids reuse of stale pages. Browser restart pauses for review rather than blindly resubmitting.

## Remaining work
Live Chrome end-to-end testing, durable backend queue/recovery, candidate-approved screening answer bank, job-specific verified confirmation, authorized employer/portal integrations and scale testing. Existing discovery sources may require credentials. No promise of 100 applications/day. Do not use real candidate data in the fixture test. Original code's manual workflows and security model have not been comprehensively audited.
