# Thavanai (தவணை)

[![tests](https://github.com/shyamvasansathiskumar-ux/thavanai/actions/workflows/tests.yml/badge.svg)](https://github.com/shyamvasansathiskumar-ux/thavanai/actions/workflows/tests.yml)

**A personal data retention register for college clubs.**
Record what you collect. Delete it on time. Keep the proof.

*Thavanai* means "due date" in Tamil.

This repository is the project website and the **live demo**: the Thavanai desktop app (Java 17, Swing, JDBC, MySQL 8)
rebuilt to run entirely in the browser, so it can be tried without installing anything.

- `index.html`: the project site (problem, law, design, database, OOP, security, tests, team)
- `app.html`: the live demo. Every screen: splash, first-run setup, login with lockout, home, clubs/events/coordinators,
  add/update/view collections, mark as deleted, deletion proof, overdue report, change password, and an admin database console
- `tests.html`: runs the 92 loophole checks live: the 61 from `SelfTest.java`, 15 for withdrawals and copies, and 16 for lost or leaked data

## Lost or leaked data

**Collections → Lost or leaked** records a personal data breach: what happened (a lost phone, a link open to anyone, a sheet sent to the wrong group, a broken-into account, lost paper forms), how many people were affected (never who), and when the club became aware. From that moment the register follows the DPDP Rules 2025, Rule 7:

| Step | What the register asks for | Rule |
| --- | --- | --- |
| Contain it | When, and how (no names or numbers) | (good practice) |
| Tell each affected person | All five things: what happened, what it may mean for them, what the club is doing, what they can do, who to ask | Rule 7(1)(a)–(e) |
| Tell the Data Protection Board | Without delay: what, how much, when, where, likely impact | Rule 7(2)(a) |
| Detailed report to the Board | Within 72 hours of becoming aware (or the longer time the Board allows in writing): all six things in 7(2)(b)(i)–(vi) | Rule 7(2)(b) |
| Close | Only when the steps above are done | |

Rule 7 applies from 13 May 2027 (18 months after the Rules were published on 13 November 2025). For a breach the club became aware of before then, the register still requires containment and telling the people, and marks the Board steps "recommended"; from 13 May 2027 it won't close a breach without both Board intimations. The home screen lists open breaches and any past the Board's 72 hours. Every step is recorded once, at a time between awareness and now, and the database refuses the rest even from the console: a breach born with its steps done, a deadline other than awareness + 72 hours, an incomplete checklist, a detailed report before the first intimation, an extension that isn't later than the deadline, any change to a recorded step, any change at all once closed, deleting a breach, or removing a collection that has one. This is a record-keeping aid, not legal advice.

## How the demo works
- **Database:** the same 7 tables, 5 CHECK constraints, foreign keys and 4 triggers as `sql/schema.sql`. They run on SQLite
  (sql.js), inside the page. The database is kept only in your browser (IndexedDB). "Reset the demo" wipes it.
- **Passwords:** PBKDF2-HMAC-SHA256 with 600,000 iterations and a 16-byte salt (Web Crypto), and a constant-time compare.
  Wrong usernames take as long as wrong passwords. After 5 wrong attempts, login locks for 30 seconds, in every tab and across browser restarts.
- **Queries:** every query is a prepared statement with bound values.
- **Roles:** coordinators see and change only their own club. This is checked in the data layer on every read and write.
- **Admin console:** runs one statement at a time as `thavanai_app` (SELECT, INSERT, UPDATE, DELETE only). Password hashes and salts are hidden, accounts cannot be changed in SQL, and recursive, multi-statement or oversized queries are refused.
- **No personal data:** text that looks like a phone number, email, register number or ID number is refused.
- **Plain text only:** every free-text field refuses HTML or script tags, `javascript:` links, event handlers and encoded markup, and drops invisible characters that can disguise text. Nothing is stripped silently; the user is told what was refused. SQL needs no stripping because every query binds its values.
- **Page security:**
  - A strict Content Security Policy: no inline or third-party scripts, and no network calls.
  - Subresource Integrity on every script and stylesheet.
  - The database engine's WebAssembly is hash-checked before it loads.
  - Frame protection, and `no-referrer`.

Demo logins (demo data only, published with the project): `admin / Admin@2026`, `coding_lead / Coding@2026`,
`robotics_lead / Robot@2026`, `arts_lead / Arts@2026`, `nss_lead / NssUnit@2026`.

## Every copy, and consent withdrawals
Deleting the main copy isn't deleting the data. **Mark as deleted** now asks, for the kind of source, where else a copy
usually is: for a Google Form, the responses, the linked Sheet, downloaded CSVs, Drive's trash (it keeps files 30 days)
and everyone it was forwarded to. Every place must be ticked done or not applicable, and the data itself can't be "not
applicable". The answers are saved with the proof of deletion, and the database refuses a deletion record without them,
even from the console.

When someone withdraws consent, the DPDP Act says the club must "within a reasonable time, cease and cause its Data
Processors to cease processing" (s.6(6)) and erase the data (s.8(7)). **Collections → Withdrawal** records how many
people withdrew and when (never who), and gives a date to act by. The Act doesn't define "reasonable time", so the
7 days are the register's own target, and the screen says so. A withdrawal is closed by the same copies checklist, or
by deleting the whole collection, which closes every open withdrawal in the same step. The home screen lists open
withdrawals and the ones past their date. Withdrawals can't be edited or removed, and the database refuses to mark a
collection deleted while one is open, unless the same step closes it.

## Import from a sheet
Most clubs already keep a spreadsheet of the forms they ran. **Collections → Import from a sheet (CSV)** brings it in under
the same rules as the Add form, and all or nothing: if any line is wrong, nothing is saved and every problem is listed with
its line number. It also refuses what a sheet could sneak in: columns the register doesn't keep (a "phone" or "email" column
means the sheet is a list of people, not a register), cells that start like a spreadsheet formula (`=`, `+`, `-`, `@`),
lines already in the register (the same file imported twice), and files over 500 lines or 200 KB. The file is read in the
browser and never uploaded. A template with the right columns can be downloaded from the same window.

## Tests
```sh
node tools/run-checks.mjs      # the 92 loophole checks, on the same engine and database the demo uses
node tools/csv-checks.mjs      # 19 checks for the CSV import
python3 tools/sri.py --check   # every script and stylesheet still matches its integrity hash
```
GitHub runs all three on every push. After editing a script or stylesheet, `python3 tools/sri.py` re-pins it.

## The law, as of December 2026
The DPDP Rules were notified on 13 November 2025. Rule 4 (Consent Managers) started on 13 November 2026. Most duties,
including erasure, start on 13 May 2027. MeitY proposed in January 2026 to bring them forward to 13 November 2026;
no amendment was notified, so 13 May 2027 stands.

## Run locally
Any static server works, for example `python3 -m http.server` in this folder, then open http://localhost:8000.
Opening the files directly (`file://`) will not work, because the browser blocks loading the database engine that way.

## Build
`assets/js/scene3d.js` (the 3D objects) is built from `src/scene3d.js` with `tools/build-scene.sh` (three.js 0.187 and esbuild). Everything else is plain files.

## Team
Shyam Sathiskumar · Krithika Sree V R · Skandesh Saran S G
Computer Science and Engineering, Rajalakshmi Engineering College. OOP (Java) + DBMS integrated project, November 2026.

Third-party licences are in [`licenses/`](licenses/). Thavanai is a record-keeping aid and does not certify legal compliance.
