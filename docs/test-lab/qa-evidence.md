# Documenting a QA-internal test in Evidence

Every QA-internal test on Dev ends with one Evidence run. The run shows who tested, which synthetic test accounts were used (display name and role), which tickets were covered (up to 10), the environment, the commit and the time. The time is filled in automatically, in Berlin time.

## One command

Run it from the checkout of the product repository you tested, at the commit Dev serves:

```bash
dreambau-evidence qa shots/*.png \
  --title "Live-Chat & Anklopfen" \
  --result FAIL \
  --tested-by "[Arbeit] QA Dev: Live-Chat & Anklopfen" \
  --ticket FE#2883 --ticket US#1903 \
  --account "marge.simpson-trail.ist=Beratende" \
  --account "robbe_aven_9676=Ratsuchende"
```

The command fills in the rest:

- **Title:** `QA Dev 10 Dec 2026: Live-Chat & Anklopfen`. The date is today's date in Berlin, so nobody types it.
- **Project and environment:** ORISO on Dev, unless you pass `--project` or `--environment`. "Local" only appears if you pass `--environment local`.
- **Ticket per screenshot:** a file whose name carries one of the run's tickets is filed under it: `01-fe2883-call-start.png` goes under FE#2883. The run page and the PR comment group the screenshots by ticket; untagged files appear under "Other evidence".
- **Caption:** each screenshot gets its file name as the caption (`01-fe2883-call-start.png` → "01 fe2883 call start"). Name the files so they explain themselves, or pass `--caption`.
- **Visibility:** without a pull request the run stays private, and the team sees it in Testmails → Test runs & Evidence. Add `--pr <number> --publish` to also post it on a pull request.

The command refuses to upload when it does not know who tested (`--tested-by` or `EVIDENCE_TESTED_BY`), which accounts were used (`--account`) or which tickets were covered (`--ticket`).

## Rules

- **Accounts:** give the display name and the role only, never an e-mail address, a password, an OTP or a cookie. Values with `@` or `:` are refused.
- **Tickets:** at most 10 per run. A QA session that covered more tickets uploads two runs.
- **Screenshots:** no credentials, OTPs or browser storage may appear in a screenshot. The gateway scans uploads and quarantines files that look like secrets.
