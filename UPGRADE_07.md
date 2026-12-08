# JobPilot 0.7.0 — candidate answer bank and resume handling

This is a controlled local automation development build, not a universal live portal bot. External destinations remain review-only for unattended batches. Existing manual autofill is retained for permitted use. No live employer applications were tested.

## Install
Stop the old backend. Extract separately. Back up your old data directory before copying it to the new jobpilot directory (never copy while the backend runs). Run start-windows.bat. Reload the unpacked extension from the new extension folder and disable the old one. Database migration adds an answer_bank column without deleting existing records.

## Candidate answers
In Candidates, select the candidate, upload and review their resume and profile. Enter exact questions and verified answers in the new answer bank, one per line, using `question = answer`. Save verified answers. Example for a fictional test candidate:

How many years of Python experience do you have? = 4

The matching is normalized exact matching, not AI inference. Unknown mandatory fields remain for review. Radio buttons, custom widgets and live portal-specific workflows remain unsupported.

## Resume handling
The extension fetches the selected candidate's stored resume and attaches it to a recognized resume file input. It retains the original filename and checks the local attachment. This does not prove a remote server accepted a file. Missing or ambiguous uploads require review. Existing external portal resume selectors are not automatically controlled.

## Test
Use a fresh dummy candidate with a dummy PDF resume, Python and SQL skills, and the answer above. Import sample_bulk_test.csv, prepare the four local jobs and start a bulk run. Expected: three local simulated submissions and one review item, without stopping at the review item. These are expected outcomes, not observed browser results. Local simulated submissions are stored in the local tracker; use a separate test database to avoid mixing them with real reports.

Validation performed: Python compilation and JavaScript syntax checks. No Chrome end-to-end test performed. No paid dependency added. Existing external automation restrictions are unchanged.
