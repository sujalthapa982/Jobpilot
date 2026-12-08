# JobPilot — local bulk-automation prototype 0.5.0

A local-first job matching and application-preparation workspace with a Chrome/Edge Manifest V3 extension.

## Included
- Free local owner-account authentication: first launch sign-up, email/password login, persistent 30-day session cookie, logout, and password hashing with PBKDF2-SHA256.
- Single-owner local installation: registration closes after the first account is created. This is not cloud authentication, multi-user hosting, email verification, or cross-device sync.
- Local API routes require an authenticated browser session; the locally installed extension endpoints remain available to the extension on the same computer.
- FastAPI + SQLite backend (binds to `127.0.0.1` only)
- Multi-candidate profiles with isolated resume files and parsed profile data
- PDF, DOCX and TXT resume parsing (DOCX uses Python standard-library ZIP/XML; no lxml build required)
- CSV/XLSX bulk job import with normalized headers, preview counts, validation and duplicate detection
- Explainable 75% default match threshold, matched/missing skills and title relevance
- Bulk application preparation queue and application tracker
- MV3 extension with a user-started sequential bulk run, automatic queue preparation when needed, remembered candidate selection, current-tab fill-only autofill, best-effort resume attachment, permitted form submission, confirmation detection, and automatic result reporting
- Automatic application status reporting, application event history, attempt counts, submission timestamps, confirmation text, and unknown/needs-review outcomes
- Premium responsive local web UI; no pricing, payment, or subscription features

## First launch authentication
1. Start JobPilot using the Windows launcher below.
2. Open `http://127.0.0.1:8000`.
3. Create the one local owner account using an email address and a password of at least 10 characters.
4. Future launches show the login screen. Use **Log out** in the sidebar to end the session.
5. The session lasts up to 30 days unless you log out. Passwords are stored as salted PBKDF2-SHA256 hashes, not plaintext.

This no-cost local authentication is intended for a single trusted computer. There is no password-reset email, email verification, cloud sync, or separate user database per account. Keep the Windows account and the JobPilot `data` folder private. Do not expose the local server to the internet. If you forget the password, contact the project maintainer before deleting or modifying the local database, because it also contains workspace data.

## Run (Windows)
1. Install Python 3.14.x (64-bit) and enable the Python Launcher (`py`).
2. Open a terminal in this folder.
3. Run `start-windows.bat`.
4. Open http://127.0.0.1:8000

## Run (macOS/Linux)
```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

## Load the extension
1. Open `chrome://extensions` or `edge://extensions`.
2. Enable Developer mode.
3. Choose **Load unpacked** and select the `extension` folder.
4. Select a candidate once. JobPilot remembers the selected profile. Click **Start bulk apply**. If no prepared applications exist, JobPilot now prepares eligible jobs from the imported dataset automatically at the 75% default threshold. Grant site access when Chrome/Edge asks; this is required for navigation across multiple employer domains.
5. For a single page, click **Autofill current page** to fill the active tab without submitting. For bulk mode, the extension opens prepared job pages sequentially, fills recognized fields, attaches the stored resume where the site allows it, validates required fields, and clicks an unambiguous submit control on supported forms.
6. JobPilot advances only after it detects a positive submission confirmation. CAPTCHA, OTP, required legal attestations, unknown fields, ambiguous submit controls, or unverified outcomes pause the batch and are recorded for review.

## Dataset format
CSV/XLSX headers are normalized. Recommended columns:
- `company` (or `employer`)
- `job_title` (or `title`, `position`)
- `job_url` (or `url`, `application_url`, `career_page_link`)
Optional: `location`, `description`, `skills`, `employment_type`, `source`.

## Important testing boundaries
- The matching engine is a transparent heuristic, not a validated hiring prediction model. Inspect the match breakdown before applying.
- The extension includes initial submit-control selectors for Greenhouse, Lever and Workday-style pages plus a generic explicit-submit fallback. ATS markup changes frequently; each platform adapter needs real-world regression tests. This is an experimental automation engine, not a guarantee that every employer form will work.
- Resume attachment is best-effort. Some sites block programmatic file assignment or use custom upload widgets; those require manual selection.
- Custom application questions are never answered or submitted automatically. Review them yourself.
- CAPTCHA, OTP, consent, equal-opportunity and legal attestations are never bypassed or auto-confirmed.
- Bulk mode is explicitly started by the user and then submits eligible, validated forms automatically where permitted by the employer platform's rules. It processes one tab at a time and records every attempt.
- JobPilot never solves or bypasses CAPTCHA/anti-bot challenges, OTP, access controls, or required legal/consent attestations. Those applications pause for human action.
- A submission is marked `submitted` only when a success message or confirmation page is detected. If the submit click occurs but confirmation cannot be verified, the status is `submission_unknown` and the batch pauses to prevent accidental duplicate applications.
- `needs_review`, `failed`, and `submission_unknown` items remain visible in the tracker. **Continue batch** skips the paused item rather than retrying a potentially successful application.
- This build is local-only and has no cloud sync, billing or multi-user hosting. It includes a single local owner account. Do not expose the local API to the internet.

## Data location
SQLite database: `data/jobpilot.db`
Candidate resumes: `data/resumes/`
Dataset import originals: `data/uploads/`

Back up the `data` folder to preserve local test data. To reset, stop the server and remove `data/jobpilot.db` and its contents.

## Included sample
`sample_jobs.csv` is a small dummy dataset for testing the import flow. Its URLs are placeholders and are not real vacancies.

## Current implementation status
The local web application, SQLite persistence, CSV/XLSX import, candidate CRUD, PDF/DOCX/TXT text extraction, raw resume text storage, heuristic matching, bulk preparation queue, application tracker, and MV3 extension scaffold are implemented. Version 0.3.0 adds automatic queue preparation on bulk-run start, remembered candidate selection, and a current-tab autofill-only action. The tracker displays statuses reported by the extension instead of requiring routine manual status selection. The extension's generic field mapper, resume attachment and ATS submit selectors are best-effort initial adapters. Automated submission and result reporting are implemented as an experimental flow, but Greenhouse/Lever/Workday end-to-end regression tests remain mandatory before real-world reliance; they are not represented as production-complete.


## Safe end-to-end automation test
1. Start JobPilot and open `http://127.0.0.1:8000/test-application.html` once to confirm the local test fixture loads.
2. Import `sample_test_application.csv`.
3. Create a disposable candidate profile with Python and SQL skills, then upload a test resume.
4. Run matching and prepare the test application.
5. Load/reload the unpacked extension, select the test candidate, and click **Start bulk apply**.
6. JobPilot should autofill the local form, attach the resume where supported, click **Submit application**, detect the local fixture's confirmation message, and record `submitted` with one attempt and an event history.
7. This fixture is entirely local and does not contact an employer. Use it before testing any live ATS.


## Automation boundaries
- Current-page autofill fills recognized fields only. It does not submit the application. Bulk mode remains the separate user-started submission workflow.


## Version 0.4.0: US job discovery + JobPilot AI

### US job search
- Configure Adzuna credentials in Settings to search Adzuna's US job index.
- Optionally configure USAJOBS credentials to search US federal public vacancies.
- Optional Greenhouse, Lever and Ashby employer-board slugs can be configured as comma-separated environment variables in `.env` (see `.env.example`).
- Search results are normalized, deduplicated by URL, saved to the existing jobs database and scored against the selected candidate.
- Indeed, LinkedIn, ZipRecruiter, Glassdoor, Dice, Monster, Built In and Google Jobs are provided as direct search links. This build does not scrape logged-in pages or claim direct partner API access. Indeed API access is partner-provisioned; LinkedIn job APIs are restricted.

### JobPilot AI (local Ollama by default)
- Install Ollama for Windows from https://ollama.com/download/windows.
- In Command Prompt run `ollama run qwen3.5:4b` and wait for the model download.
- Keep Ollama running. Its default local API is `http://127.0.0.1:11434`.
- In JobPilot Settings, use Ollama address `http://127.0.0.1:11434` and model `qwen3.5:4b`. Save connections.
- JobPilot AI uses Ollama locally when no OpenAI API key is configured. If an OpenAI key is configured, OpenAI takes precedence. The optional OpenAI key is stored locally in `data/integrations.json` and is never sent to the browser extension.
- Select a candidate in JobPilot AI and ask questions about their resume, target roles, skills or application answers.
- AI uses candidate profile context and must not invent missing personal facts. Review generated answers before use.

### First-time setup
1. Back up your existing `data` folder before replacing application files.
2. Extract this build over your existing JobPilot folder. Keep your existing `data` folder.
3. Run `start-windows.bat`.
4. Install Ollama and download `qwen3.5:4b`; open Settings and configure the Ollama address/model. Add Adzuna App ID/App Key if using Adzuna. USAJOBS is optional and requires an approved API key.
5. Open Candidates, select a profile, then Job discovery and search.
6. Open JobPilot AI and select the same candidate to chat.

OpenAI API usage is billed separately from ChatGPT subscription usage; check API billing before adding a payment method or enabling usage. See https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform.

The application is still local-first. Search-provider access, rate limits, data terms and coverage are controlled by each provider. A search result is not a guarantee that a role is still open; always verify the employer's application page.


## Workday demonstration (0.4.6)

For today's presentation, start JobPilot and open `http://127.0.0.1:8000/workday-demo.html`. This is a local, simulated Workday-style three-step application fixture. Load/reload the unpacked `extension` directory in Chrome, open the demo page, then use the JobPilot extension's current-page autofill workflow with a prepared candidate profile. The demo deliberately leaves work-authorisation and sponsorship declarations for the candidate to answer. The final action displays a local demo confirmation only; it does not submit to an employer or transmit candidate data.

The extension's Workday adapter now searches the document-level Workday navigation controls as well as Workday automation-id selectors. This is a demonstration baseline, not a claim of compatibility with every employer's Workday tenant. Real tenant workflows must be validated individually, and ambiguous legal declarations, CAPTCHA, and OTP remain user-controlled.


## Python 3.14 compatibility (0.4.8)
- Windows launcher explicitly selects Python 3.14 and recreates `.venv` only when its Python minor version is not 3.14.
- `python-docx` was removed because the backend only used it to extract text. DOCX extraction now reads WordprocessingML from the DOCX ZIP container with `zipfile` and `xml.etree.ElementTree`, avoiding the native `lxml` build step.
- The launcher leaves `data/` untouched. Existing SQLite data and resume files are preserved.
- The dependency set still needs to be installed on the target Windows machine and exercised there. This package was statically checked in the build environment; a native Python 3.14.10 Windows run is not claimed here.


## Version 0.4.8: Sterling Path-inspired UI and autofill improvements
- Updated the web workspace and browser extension to a navy, gold and white palette inspired by the supplied Sterling Path logo. JobPilot branding remains unchanged.
- Improved field identification using additional accessibility labels, described-by text, test IDs, field containers and common ATS metadata.
- Added safer select-option matching and degree/qualification mapping.
- Autofill now reports filled fields, matched fields needing review, unrecognized fields and resume-attachment status.
- Check every populated field before submission. Work authorization, sponsorship, demographic, legal and consent questions remain intentionally user-controlled.
- These are broader heuristics, not a guarantee of compatibility with every ATS or custom form widget.


## Version 0.4.9: Sterling Path midnight edition
- Replaced the light/white surfaces with a consistent dark-first midnight navy interface.
- Added restrained navy/steel-blue ambient gradients and champagne-gold action gradients; no white cards or bright page backgrounds.
- Restyled the browser extension popup and both local automation demo fixtures to match the main application.
- Kept JobPilot's candidate, dataset, matching, discovery, local AI, tracker, authentication and extension workflows from the previous build.
- Kept autofill conservative: recognized fields are populated, ambiguous fields are reported for review, and work authorization, sponsorship, legal declarations, consent, CAPTCHA and OTP remain user-controlled.
- This release is a visual and compatibility consolidation, not a claim that every live ATS tenant is fully supported. Test the local fixtures first and validate each real ATS workflow separately.


## Version 0.5.0 — bulk-automation prototype foundation

This update advances the company demonstration workflow:
- Select a candidate, import a CSV/XLSX job dataset or search jobs, prepare a candidate-specific queue, and launch one bulk run.
- The extension now checks a job page for a clear Apply action before form automation. It can click a clearly labelled Apply action, wait for a resulting application form (including supported same-page/dynamic forms), then continue with form filling. Ambiguous or unsupported actions pause.
- The queue remains sequential and candidate-specific. A batch is limited to 100 prepared applications per launch in the extension UI.
- The extension can request a local Ollama-generated draft for situational/technical free-text application questions. It only fills answers returned with high confidence and no review requirement. Behavioral/personal examples and legal or eligibility questions are not invented; uncertain answers pause for review.
- Resume attachment is still best-effort and is now reported as attached only when the browser confirms a file is present in the detected upload input.
- Job discovery now has a country selector for United States and India. Adzuna search uses the selected country code (`us` or `in`); actual availability depends on the provider account and its regional coverage. India search shortcuts include Naukri, Foundit, Indeed India, LinkedIn and Google Jobs. These shortcuts open platform search pages; they are not direct API integrations.
- USAJOBS search is disabled in the main search flow by default, but its connector code and credentials remain in the project for optional reactivation.
- Dataset imports can optionally include `application_type` (`quick_apply`, `short`, `long`) or a `one_click_apply` true/false column. JobPilot shows separate application-effort filters and sorting. Jobs without explicit source data remain `Unknown / unverified`; JobPilot does not guess that an Adzuna listing is one-click.
- LinkedIn, Indeed, ZipRecruiter and Dice remain modular future integrations. Direct search links are not equivalent to authorized listing feeds or APIs.

### Prototype limits and honest demo claims
- This is a prototype foundation, not production-grade universal ATS automation. Apply buttons, dynamic pages and ATS markup vary by employer and must be regression-tested on permitted applications.
- The Apply-button detector only clicks clear, visible, unambiguous application actions. It does not bypass sign-in, CAPTCHA, OTP, anti-bot controls or platform restrictions.
- Custom question drafts are generated locally through Ollama. High-confidence hypothetical answers may be filled; answers requiring personal experience, legal declarations, work authorization, sponsorship or other missing facts pause for candidate review.
- The existing ATS form mapper remains heuristic. Some custom dropdowns, React widgets, file-upload components and Workday tenant variations will require dedicated adapters and manual review.
- A successful submission is recorded only after confirmation detection. An unknown result is not treated as submitted and must not be blindly retried.
- The India market selector does not guarantee every source has Indian listings or that every source's API permits access. Provider credentials, coverage and terms still apply.
- Before a funding presentation, test the end-to-end workflow on the included local test fixture and on employer test environments or applications where automation is expressly permitted. Do not present local fixture confirmations as real employer submissions.

### Company prototype demonstration path
1. Start JobPilot and sign in.
2. Create/select a disposable candidate and upload a test resume.
3. Import `sample_test_application.csv` (or use an approved test job URL dataset).
4. Prepare the queue and load the unpacked Chrome/Edge extension.
5. Select the same candidate in the extension and launch **Start bulk apply** once.
6. Observe Apply detection, form completion, resume attachment, local confirmation, automatic next-item processing and tracker updates.
7. Use a local/authorized fixture for the demonstration. Live employer submissions require explicit permission and candidate review of sensitive answers.


## Version 0.9.7 — Workday sequential automation hardening

- Added a persistent queue-opening lock and removed competing timer/alarm advancement paths.
- Navigation failures and unsupported URLs now pause the current item for review instead of silently advancing.
- The next job opens only after the current item reaches a verified submission state or the user explicitly skips it.
- Workday's initial resume choice now prioritizes **Autofill with Resume** over **Apply Manually**.
- Added profile-location-based phone dialing-code selection for common countries when the profile provides a recognizable country.
- Added second-option selection for the Workday "How Did You Hear About Us?" custom dropdown when no explicit candidate answer exists.
- Removed automatic acceptance of terms/consent checkboxes during account creation. Candidate consent and security challenges remain user-controlled.
- Removed the hardcoded default Workday password. The extension uses the password explicitly stored in its settings; otherwise it pauses for review.
- This is a targeted compatibility update. Real Workday tenants vary, so nested dropdown behavior, account creation, resume upload, and final submission still require controlled tenant regression tests.
