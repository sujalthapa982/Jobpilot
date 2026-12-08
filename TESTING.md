# JobPilot test checklist

Use a disposable test candidate and the included `sample_jobs.csv` first.

## 1. Local app and database
- [ ] Start the server with `start-windows.bat` (Windows) or the README command.
- [ ] Confirm the Overview loads and the API indicator is connected.
- [ ] Confirm `data/jobpilot.db` is created locally.

## 2. Bulk dataset import
- [ ] Import `sample_jobs.csv` from the Datasets page.
- [ ] Confirm three rows import.
- [ ] Import the same file again and confirm duplicate job URLs are reported rather than duplicated.
- [ ] Test an XLSX file.
- [ ] Test headers `Company`, `Position / Job Title`, `Career Page / Link`.
- [ ] Test rows with missing titles or URLs and inspect the skipped count.

## 3. Candidate profiles and resume parsing
- [ ] Create two candidate profiles.
- [ ] Upload a PDF, DOCX or TXT resume to each.
- [ ] Confirm extracted email, phone, location, skills, education, experience, projects, certifications and links.
- [ ] Confirm original resume files and extracted raw text are stored locally.
- [ ] Edit one candidate and confirm the other candidate remains unchanged.
- [ ] Delete a test candidate and confirm their application records are removed.

## 4. Matching and bulk preparation
- [ ] Select a candidate and run matching.
- [ ] Inspect score breakdown and matched/missing skills.
- [ ] Change the threshold and confirm eligible checkboxes update.
- [ ] Select a subset of jobs and prepare only that subset.
- [ ] Prepare all eligible jobs with no manual selection.
- [ ] Confirm repeated preparation does not create duplicate candidate/job applications.

## 5. Extension
- [ ] Load the unpacked `extension` folder in Chrome or Edge.
- [ ] Open a test application form you control.
- [ ] Select the candidate and click **Fill this application**.
- [ ] Grant optional host access when prompted for a bulk run.
- [ ] Confirm common fields are filled and resume attachment is attempted.
- [ ] On a test form you control, confirm a clear submit control is clicked automatically after validation.
- [ ] Confirm CAPTCHA, OTP, required legal attestations and unfilled required fields pause the run.
- [ ] Confirm a success message/confirmation page marks the application `submitted`.
- [ ] Confirm attempt count, timestamp, confirmation text and event history are saved.
- [ ] Confirm a submit click without a detectable success page becomes `submission_unknown` and pauses the batch.
- [ ] Confirm **Continue batch** skips a paused/unknown application rather than resubmitting it.
- [ ] Confirm failed submissions are recorded and visible in the tracker.

## 6. ATS regression tests before real use
- [ ] Greenhouse: test text inputs, selects, resume upload and multi-step forms.
- [ ] Lever: test text inputs, selects, resume upload and custom fields.
- [ ] Workday: test dynamic controls, dropdowns, multi-step forms and upload widgets.
- [ ] Record unsupported fields and add dedicated selectors/adapters only after validating them against current pages.

Do not use real candidate data or submit real applications until the relevant site's rules and the generated form values have been reviewed.


## 7. Local automated-submit fixture
- [ ] Import `sample_test_application.csv`.
- [ ] Prepare the test job for a disposable candidate.
- [ ] Start bulk apply from the extension.
- [ ] Confirm the local fixture is autofilled and the submit button is clicked.
- [ ] Confirm the page displays “Thank you for applying!”.
- [ ] Confirm tracker status is `submitted`, attempt count is 1, and the event history contains submit-click and confirmation events.


## 8. Workday sequential-loading regression
- [ ] Use a controlled Workday test tenant/application.
- [ ] Confirm JobPilot waits for the dynamic form spinner to disappear and the page signature to stabilize before filling.
- [ ] Confirm delayed Workday page transitions are waited on before the next step is evaluated.
- [ ] Confirm the next queued job does not open until the current job has a positive submission confirmation.
- [ ] Force a validation error or unknown submission result and confirm the batch pauses on that same job for review.
- [ ] Use **Continue batch** only after reviewing the paused item; confirm it then advances exactly one queue item.
