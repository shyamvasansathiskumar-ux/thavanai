/*
 * The 61 loophole checks from test/thavanai/test/SelfTest.java, 15 added in December 2026 for consent
 * withdrawals and the copies checklist, and 16 for lost or leaked data (DPDP Rule 7), run against a fresh database
 * filled with the demo data. Each check either does something that must succeed,
 * or tries something that the application or the database must refuse.
 */
(function (T) {
  "use strict";
  T.runSelfTest = async function (SQL, out) {
    const db = new T.Database(SQL);
    T.loadDemoData(db);
    const today = T.Dates.today();
    const d = (s) => s;
    let passed = 0, failed = 0;
    const log = (type, text, extra) => out({ type, text, extra });

    const users = new T.UserDao(db);
    const admin = await users.authenticate("admin", "Admin@2026");
    const coding = await users.authenticate("coding_lead", "Coding@2026");
    const robotics = await users.authenticate("robotics_lead", "Robot@2026");
    const codingDao = new T.CollectionDao(db, coding, today);
    const adminDao = new T.CollectionDao(db, admin, today);
    const roboCollection = new T.CollectionDao(db, robotics, today).findAll()[0].id;
    const codingEvent = new T.EventDao(db, coding, today).findAll().find((e) => e.name === "Hack the Campus").id;

    const truth = (b) => { if (!b) throw new Error("condition was false"); };
    const equal = (a, b) => { if (a !== b) throw new Error("expected " + b + " but was " + a); };
    async function expectRule(fn) {
      try { await fn(); } catch (e) {
        if (e instanceof T.ValidationError) { log("note", "message: " + e.message); return; }
        throw e;
      }
      throw new Error("action was allowed but should have been refused");
    }
    function expectSqlBlock(sql) {
      try { db.db.run(sql); } catch (e) { log("note", "database said: " + String(e.message || e).replace(/\s+/g, " ")); return; }
      throw new Error("database accepted: " + sql);
    }
    async function check(name, fn) {
      try { await fn(); passed++; log("pass", name); }
      catch (e) { failed++; log("fail", name, String(e && e.message || e)); }
    }
    const section = (name) => log("section", name);
    const sample = (eventId, collected, type, days, cats) => new T.DataCollection({
      eventId, purpose: "Self test collection", source: "GOOGLE_FORM", recordCount: 10, storageLocation: "Test drive folder",
      collectedOn: collected, policy: T.RetentionPolicy.of(type, days), categoryIds: cats || [] });

    section("Login and passwords");
    await check("correct password logs in", async () => truth(!!(await users.authenticate("admin", "Admin@2026"))));
    await check("wrong password is refused", async () => truth(!(await users.authenticate("admin", "admin2026"))));
    await check("unknown username is refused", async () => truth(!(await users.authenticate("nobody", "Admin@2026"))));
    await check("SQL injection in username is refused", async () => truth(!(await users.authenticate("' OR '1'='1' -- ", "x"))));
    await check("SQL injection in password is refused", async () => truth(!(await users.authenticate("admin", "' OR '1'='1"))));
    await check("weak password is rejected", () => expectRule(() => users.createCoordinator(admin, "weak_user", "password", 1)));
    await check("duplicate username is rejected", () => expectRule(() => users.createCoordinator(admin, "coding_lead", "Another@2026", 1)));
    await check("coordinator cannot create accounts", () => expectRule(() => users.createCoordinator(coding, "sneaky", "Sneaky@2026", 1)));
    await check("second admin cannot be created through first-run", () => expectRule(() => users.createFirstAdmin("admin2", "Admin2@2026")));
    await check("passwords are not stored in plain text", () => truth(Number(db.get("SELECT COUNT(*) AS n FROM app_user WHERE password_hash LIKE '%Admin@2026%'").n) === 0));
    await check("password change needs the current password", () => expectRule(() => users.changeOwnPassword(coding, "wrong", "NewPass@2026")));
    await check("password change and reset work", async () => {
      await users.changeOwnPassword(robotics, "Robot@2026", "Robot@2027");
      truth(!!(await users.authenticate("robotics_lead", "Robot@2027")));
      await users.resetCoordinatorPassword(admin, robotics.id, "Robot@2026");
      truth(!!(await users.authenticate("robotics_lead", "Robot@2026")));
    });
    await check("coordinator cannot reset passwords", () => expectRule(() => users.resetCoordinatorPassword(coding, robotics.id, "Hacked@2026")));

    section("Club scoping");
    await check("coordinator sees only own club", () => truth(codingDao.findAll().every((x) => x.clubName === "Coding Club")));
    await check("coordinator cannot open another club's record", () => truth(codingDao.findById(roboCollection) === null));
    await check("coordinator cannot mark another club's record deleted", () => expectRule(() => codingDao.markDeleted({ collectionId: roboCollection, deletedOn: today, method: "FILE_DELETED", remarks: null })));
    await check("coordinator cannot add events for another club", () => expectRule(() => new T.EventDao(db, coding, today).add({ clubId: 2, name: "Fake event", date: today })));
    await check("coordinator cannot remove entries", () => expectRule(() => codingDao.delete(codingDao.findAll()[0].id)));

    section("Input rules");
    await check("future collection date is rejected", () => expectRule(() => codingDao.add(sample(codingEvent, T.Dates.plusDays(today, 1), "FIXED_DAYS", 30, [1]))));
    await check("no data categories is rejected", () => expectRule(() => codingDao.add(sample(codingEvent, d("2026-10-01"), "FIXED_DAYS", 30, []))));
    await check("more than 365 days retention is rejected", () => expectRule(() => codingDao.add(sample(codingEvent, d("2026-10-01"), "FIXED_DAYS", 400, [1]))));
    await check("after-event policy ending before collection is rejected", () => expectRule(() => codingDao.add(sample(codingEvent, d("2026-10-30"), "AFTER_EVENT", 5, [1]))));
    await check("collection far from its event is rejected", () => expectRule(() => codingDao.add(sample(codingEvent, d("2026-01-02"), "FIXED_DAYS", 30, [1]))));
    await check("zero people is rejected", () => expectRule(() => { const x = sample(codingEvent, d("2026-10-01"), "FIXED_DAYS", 30, [1]); x.recordCount = 0; return codingDao.add(x); }));
    await check("blank purpose is rejected", () => expectRule(() => { const x = sample(codingEvent, d("2026-10-01"), "FIXED_DAYS", 30, [1]); x.purpose = "   "; return codingDao.add(x); }));
    await check("phone number typed into purpose is rejected", () => expectRule(() => { const x = sample(codingEvent, d("2026-10-01"), "FIXED_DAYS", 30, [1]); x.purpose = "Call 98765 43210 for queries"; return codingDao.add(x); }));
    await check("email typed into storage location is rejected", () => expectRule(() => { const x = sample(codingEvent, d("2026-10-01"), "FIXED_DAYS", 30, [1]); x.storageLocation = "sent to priya.k@gmail.com"; return codingDao.add(x); }));
    await check("register number typed into purpose is rejected", () => expectRule(() => { const x = sample(codingEvent, d("2026-10-01"), "FIXED_DAYS", 30, [1]); x.purpose = "Winner list: 231001065 and others"; return codingDao.add(x); }));
    await check("normal text with a year is allowed", () => T.PersonalDataGuard.check("Purpose", "Registration for Hackathon 2026, 132 teams"));

    section("Retention policies");
    await check("fixed days: 1 Oct + 30 = 31 Oct", () => equal(T.RetentionPolicy.of("FIXED_DAYS", 30).deleteBy("2026-10-01", "2026-10-10"), "2026-10-31"));
    await check("after event: 10 Oct + 30 = 9 Nov", () => equal(T.RetentionPolicy.of("AFTER_EVENT", 30).deleteBy("2026-09-25", "2026-10-10"), "2026-11-09"));
    await check("end of semester: March -> 31 May", () => equal(T.RetentionPolicy.of("END_OF_SEMESTER", null).deleteBy("2026-03-10", "2026-03-10"), "2026-05-31"));
    await check("end of semester: July -> 30 Nov", () => equal(T.RetentionPolicy.of("END_OF_SEMESTER", null).deleteBy("2026-07-01", "2026-07-01"), "2026-11-30"));
    await check("end of semester: December -> next 31 May", () => equal(T.RetentionPolicy.of("END_OF_SEMESTER", null).deleteBy("2026-12-05", "2026-12-05"), "2027-05-31"));
    await check("leap year: 1 Feb 2028 + 30 = 2 Mar 2028", () => equal(T.RetentionPolicy.of("FIXED_DAYS", 30).deleteBy("2028-02-01", "2028-02-01"), "2028-03-02"));

    section("Create, update, delete");
    let newId = 0;
    await check("valid collection is saved with computed delete-by date", () => {
      newId = codingDao.add(sample(codingEvent, d("2026-10-01"), "FIXED_DAYS", 30, [1, 4]));
      equal(codingDao.findById(newId).deleteBy, "2026-10-31");
    });
    await check("update recalculates delete-by date", () => {
      const x = codingDao.findById(newId); x.policy = T.RetentionPolicy.of("FIXED_DAYS", 10); codingDao.update(x);
      equal(codingDao.findById(newId).deleteBy, "2026-10-11");
    });
    await check("update replaces categories", () => {
      const x = codingDao.findById(newId); x.categoryIds = [5]; codingDao.update(x);
      equal(codingDao.findById(newId).categoryNames, "Phone number");
    });
    await check("admin can remove a wrong ACTIVE entry, categories go with it", () => {
      adminDao.delete(newId);
      truth(adminDao.findById(newId) === null);
      truth(Number(db.get("SELECT COUNT(*) AS n FROM collection_category WHERE collection_id = ?", [newId]).n) === 0);
    });

    section("Proof of deletion");
    const target = codingDao.search(null, "OVERDUE", null)[0].id;
    const allDone = (id) => Object.fromEntries(T.COPIES[codingDao.findById(id).source].map(([k]) => [k, "done"]));
    await check("deletion date before collection is rejected", () => expectRule(() => codingDao.markDeleted({ collectionId: target, deletedOn: "2026-01-01", method: "FILE_DELETED", remarks: null })));
    await check("method Other without remarks is rejected", () => expectRule(() => codingDao.markDeleted({ collectionId: target, deletedOn: today, method: "OTHER", remarks: "" })));
    await check("mark as deleted works", () => {
      codingDao.markDeleted({ collectionId: target, deletedOn: today, method: "FORM_RESPONSES_DELETED", remarks: "test", copies: allDone(target) });
      truth(codingDao.findById(target).deleted);
      truth(!!codingDao.findDeletion(target));
    });
    await check("marking the same record twice is rejected", () => expectRule(() => codingDao.markDeleted({ collectionId: target, deletedOn: today, method: "FILE_DELETED", remarks: null })));
    await check("a deleted record cannot be updated in the app", () => expectRule(() => codingDao.update(codingDao.findById(target))));
    await check("a deleted record cannot be removed in the app", () => expectRule(() => adminDao.delete(target)));
    await check("trigger blocks direct SQL UPDATE of a deleted record", () => expectSqlBlock("UPDATE data_collection SET status = 'ACTIVE' WHERE collection_id = " + target));
    await check("trigger blocks direct SQL DELETE of a deleted record", () => expectSqlBlock("DELETE FROM data_collection WHERE collection_id = " + target));
    await check("trigger blocks editing the deletion log", () => expectSqlBlock("UPDATE deletion_log SET deleted_on = '2026-01-01' WHERE collection_id = " + target));
    await check("trigger blocks removing the deletion log", () => expectSqlBlock("DELETE FROM deletion_log WHERE collection_id = " + target));

    section("Every copy, and consent withdrawals (DPDP s.6(6), s.8(7))");
    const open1 = codingDao.search(null, "ACTIVE", null).concat(codingDao.search(null, "DUE_SOON", null), codingDao.search(null, "OVERDUE", null)).find((x) => !x.deleted);
    const first = T.COPIES[open1.source][0][0];
    await check("a deletion without the copies checklist is refused", () => expectRule(() => codingDao.markDeleted({ collectionId: open1.id, deletedOn: today, method: "FILE_DELETED", remarks: null })));
    await check("a checklist with a place left unanswered is refused", () => expectRule(() => {
      const c = allDone(open1.id); delete c[T.COPIES[open1.source][1][0]];
      codingDao.markDeleted({ collectionId: open1.id, deletedOn: today, method: "FILE_DELETED", remarks: null, copies: c });
    }));
    await check("the data itself can't be marked 'not applicable'", () => expectRule(() => {
      const c = allDone(open1.id); c[first] = "na";
      codingDao.markDeleted({ collectionId: open1.id, deletedOn: today, method: "FILE_DELETED", remarks: null, copies: c });
    }));
    await check("the database refuses a deletion log row without copies, even from SQL", () =>
      expectSqlBlock("INSERT INTO deletion_log (collection_id, deleted_by, deleted_on, method) VALUES (" + open1.id + ", 1, '" + today + "', 'FILE_DELETED')"));
    await check("the database refuses a checklist with a made-up answer or a missing place", () => {
      expectSqlBlock("INSERT INTO deletion_log (collection_id, deleted_by, deleted_on, method, copies) VALUES (" + open1.id + ", 1, '" + today + "', 'FILE_DELETED', '{\"" + first + "\":\"maybe\"}')");
      expectSqlBlock("INSERT INTO deletion_log (collection_id, deleted_by, deleted_on, method, copies) VALUES (" + open1.id + ", 1, '" + today + "', 'FILE_DELETED', '{\"" + first + "\":\"done\"}')");
    });
    let wid;
    await check("a withdrawal records how many, when, and a date to act by", () => {
      wid = codingDao.recordWithdrawal({ collectionId: open1.id, receivedOn: today, people: 1 });
      const w = codingDao.withdrawals(open1.id).find((x) => x.id === wid);
      equal(w.actBy, T.Dates.plusDays(today, T.WITHDRAWAL_DAYS)); truth(!w.doneOn && !w.late);
    });
    await check("more people than the collection holds can't withdraw", () => expectRule(() => codingDao.recordWithdrawal({ collectionId: open1.id, receivedOn: today, people: open1.recordCount + 1 })));
    await check("another club's coordinator can't record a withdrawal", () => expectRule(() => new T.CollectionDao(db, robotics, today).recordWithdrawal({ collectionId: open1.id, receivedOn: today, people: 1 })));
    await check("closing a withdrawal needs every copy answered", () => expectRule(() => codingDao.completeWithdrawal({ withdrawalId: wid, doneOn: today, copies: { [first]: "done" } })));
    await check("an open withdrawal can't be changed or removed in SQL", () => {
      expectSqlBlock("UPDATE withdrawal SET act_by = '2099-01-01' WHERE withdrawal_id = " + wid);
      expectSqlBlock("DELETE FROM withdrawal WHERE withdrawal_id = " + wid);
      expectSqlBlock("UPDATE withdrawal SET done_on = '" + today + "', done_how = 'REMOVED_FROM_EVERY_COPY', copies = '{}' WHERE withdrawal_id = " + wid);
    });
    await check("the collection can't be marked deleted in SQL while a withdrawal is open", () => expectSqlBlock("UPDATE data_collection SET status = 'DELETED' WHERE collection_id = " + open1.id));
    await check("closing it with every copy answered works, once", () => {
      codingDao.completeWithdrawal({ withdrawalId: wid, doneOn: today, copies: allDone(open1.id) });
      equal(codingDao.withdrawals(open1.id).find((x) => x.id === wid).doneHow, "REMOVED_FROM_EVERY_COPY");
      expectSqlBlock("UPDATE withdrawal SET done_on = NULL, done_how = NULL, copies = NULL WHERE withdrawal_id = " + wid);
    });
    await check("deleting the collection closes its open withdrawals in the same step", () => {
      const w2 = codingDao.recordWithdrawal({ collectionId: open1.id, receivedOn: today, people: 2 });
      codingDao.markDeleted({ collectionId: open1.id, deletedOn: today, method: "FILE_DELETED", remarks: null, copies: allDone(open1.id) });
      equal(codingDao.withdrawals(open1.id).find((x) => x.id === w2).doneHow, "COLLECTION_DELETED");
      expectRule(() => codingDao.recordWithdrawal({ collectionId: open1.id, receivedOn: today, people: 1 }));
    });
    await check("the open-withdrawals report shows the demo's late one, and only the coordinator's own club", () => {
      const all = new T.ReportDao(db, admin, today).openWithdrawals(), own = new T.ReportDao(db, robotics, today).openWithdrawals();
      truth(all.list.length >= 1 && all.late >= 1); truth(own.list.every((w) => w.clubName === "Robotics Club"));
    });
    await check("an older saved database gets the new rules on load", () => {
      const v1 = T.SCHEMA.replace(/,\s*copies\s+TEXT NULL[^\n]*\n\);/, "\n);");
      truth(v1 !== T.SCHEMA);
      const old = new SQL.Database(); old.exec(v1);
      truth(!(old.exec("PRAGMA table_info(deletion_log)")[0].values.map((r) => r[1])).includes("copies"));
      const up = new T.Database(SQL, old.export()); old.close();
      truth((up.db.exec("PRAGMA table_info(deletion_log)")[0].values.map((r) => r[1])).includes("copies"));
      truth(up.db.exec("SELECT name FROM sqlite_master WHERE name = 'trg_log_needs_copies'").length === 1);
      new T.Database(SQL, up.export()); up.close();
    });

    section("Lost or leaked data (DPDP Act s.8(6), Rules 2025 Rule 7)");
    // Two clocks: one breach noticed before Rule 7 applies (13 May 2027), one after, so both sets of rules are checked.
    const live = codingDao.findAll().find((x) => !x.deleted);
    const brNow = "2026-12-21 10:00", brDao = new T.BreachDao(db, coding, "2026-12-21", "2026-12-21 18:00");
    const aware = live.collectedOn > "2026-12-21" ? live.collectedOn + " 09:00" : "2026-12-21 09:00";
    const tell = Object.fromEntries(T.TELL_PEOPLE.map(([k]) => [k, "done"]));
    const report = Object.fromEntries(T.BOARD_REPORT.map(([k]) => [k, "done"]));
    let br = 0;
    await check("a breach records what happened, how many, when the club became aware, and a 72-hour Board deadline", () => {
      br = brDao.record({ collectionId: live.id, kind: "SENT_TO_WRONG_PEOPLE", what: "Registration sheet forwarded to a public class group", people: 1, awareAt: aware });
      const b = brDao.list(live.id).find((x) => x.id === br);
      equal(b.boardDue, T.Times.plusHours(aware, 72)); equal(b.next, "contain");
    });
    await check("a breach can't be noticed in the future, or before the data was collected", async () => {
      await expectRule(() => brDao.record({ collectionId: live.id, kind: "OTHER", what: "Something went wrong here", people: 1, awareAt: "2026-12-22 09:00" }));
      await expectRule(() => brDao.record({ collectionId: live.id, kind: "OTHER", what: "Something went wrong here", people: 1, awareAt: "2000-01-01 09:00" }));
    });
    await check("more people than the collection holds, or a phone number in the description, is refused", async () => {
      await expectRule(() => brDao.record({ collectionId: live.id, kind: "OTHER", what: "Sheet left open to anyone", people: live.recordCount + 1, awareAt: aware }));
      await expectRule(() => brDao.record({ collectionId: live.id, kind: "OTHER", what: "Sheet sent to 98765 43210 by mistake", people: 1, awareAt: aware }));
    });
    await check("another club's coordinator can't see or record a breach on this collection", async () => {
      const other = new T.BreachDao(db, robotics, "2026-12-21", "2026-12-21 18:00");
      await expectRule(() => other.list(live.id));
      await expectRule(() => other.record({ collectionId: live.id, kind: "OTHER", what: "Sheet left open to anyone", people: 1, awareAt: aware }));
    });
    await check("telling the affected people must cover all five things in Rule 7(1)", async () => {
      await expectRule(() => brDao.tellPeople({ breachId: br, at: "2026-12-21 11:00", items: { what: "done", contact: "done" } }));
      expectSqlBlock("UPDATE breach SET people_told_at = '2026-12-21 11:00', people_told = '{\"what\":\"done\"}' WHERE breach_id = " + br);
    });
    await check("a step can't be dated before the club became aware, or in the future", async () => {
      await expectRule(() => brDao.contain({ breachId: br, at: "2026-12-20 08:00", how: "Removed the sheet from the group" }));
      await expectRule(() => brDao.contain({ breachId: br, at: "2026-12-21 19:00", how: "Removed the sheet from the group" }));
      expectSqlBlock("UPDATE breach SET contained_at = '2026-12-20 08:00', contained_how = 'Removed the sheet from the group' WHERE breach_id = " + br);
    });
    await check("the detailed Board report can't come before the Board is told", async () => {
      await expectRule(() => brDao.boardReport({ breachId: br, at: "2026-12-21 12:00", items: report }));
      expectSqlBlock("UPDATE breach SET board_report_at = '2026-12-21 12:00', board_report = '" + JSON.stringify(report) + "' WHERE breach_id = " + br);
    });
    await check("before 13 May 2027, a breach closes once contained and the people are told (Board steps recommended)", async () => {
      await expectRule(() => brDao.close({ breachId: br, at: "2026-12-21 12:00" }));
      brDao.contain({ breachId: br, at: "2026-12-21 09:30", how: "Deleted the message for everyone and asked members to delete it" });
      brDao.tellPeople({ breachId: br, at: "2026-12-21 11:00", items: tell });
      const b = brDao.list(live.id).find((x) => x.id === br);
      truth(!b.rule7 && !b.reportLate && b.next === "board");
      brDao.close({ breachId: br, at: "2026-12-21 12:00" });
    });
    await check("a recorded step or a closed breach can't be changed or removed, even in SQL", () => {
      expectSqlBlock("UPDATE breach SET contained_at = '2026-12-21 09:10' WHERE breach_id = " + br);
      expectSqlBlock("UPDATE breach SET closed_at = NULL WHERE breach_id = " + br);
      expectSqlBlock("UPDATE breach SET people = 1, what = 'nothing happened at all' WHERE breach_id = " + br);
      expectSqlBlock("DELETE FROM breach WHERE breach_id = " + br);
    });
    await check("a breach can't be inserted with its steps already done, or with its own deadline", () => {
      expectSqlBlock("INSERT INTO breach (collection_id, kind, what, people, aware_at, board_due, recorded_by, closed_at) VALUES (" + live.id + ", 'OTHER', 'already sorted out', 1, '" + aware + "', '" + T.Times.plusHours(aware, 72) + "', " + coding.id + ", '" + aware + "')");
      expectSqlBlock("INSERT INTO breach (collection_id, kind, what, people, aware_at, board_due, recorded_by) VALUES (" + live.id + ", 'OTHER', 'a deadline of our choosing', 1, '" + aware + "', '2027-12-31 00:00', " + coding.id + ")");
    });
    // after Rule 7: a club that became aware on 1 June 2027
    const later = new T.BreachDao(db, coding, "2027-06-05", "2027-06-05 12:00");
    let b7 = 0;
    await check("from 13 May 2027 the Board steps are required: no close without both intimations", async () => {
      b7 = later.record({ collectionId: live.id, kind: "DEVICE_LOST", what: "Laptop with the event sheet stolen from the lab", people: 1, awareAt: "2027-06-01 10:00" });
      later.contain({ breachId: b7, at: "2027-06-01 11:00", how: "Signed the laptop out of the club account and changed the password" });
      later.tellPeople({ breachId: b7, at: "2027-06-01 15:00", items: tell });
      await expectRule(() => later.close({ breachId: b7, at: "2027-06-02 10:00" }));
      expectSqlBlock("UPDATE breach SET closed_at = '2027-06-02 10:00' WHERE breach_id = " + b7);
    });
    await check("past 72 hours with no detailed report, the breach shows as late", () => {
      const b = later.list(live.id).find((x) => x.id === b7);
      truth(b.rule7 && b.reportLate && b.next === "board");
      const home = later.open();
      truth(home.late >= 1 && home.list.some((x) => x.id === b7));
    });
    await check("a Board extension must be later than the 72 hours and is recorded once", async () => {
      await expectRule(() => later.extend({ breachId: b7, to: "2027-06-03 10:00", ref: "DPB/2027/118" }));
      later.extend({ breachId: b7, to: "2027-06-10 10:00", ref: "DPB/2027/118" });
      truth(!later.list(live.id).find((x) => x.id === b7).reportLate);
      expectSqlBlock("UPDATE breach SET extended_to = '2027-12-31 10:00' WHERE breach_id = " + b7);
    });
    await check("the detailed report must cover all six things in Rule 7(2)(b); then the breach closes", async () => {
      later.tellBoard({ breachId: b7, at: "2027-06-01 16:00" });
      const five = Object.assign({}, report); delete five.people;
      await expectRule(() => later.boardReport({ breachId: b7, at: "2027-06-04 10:00", items: five }));
      later.boardReport({ breachId: b7, at: "2027-06-04 10:00", items: report });
      later.close({ breachId: b7, at: "2027-06-04 12:00" });
      truth(later.list(live.id).find((x) => x.id === b7).closedAt === "2027-06-04 12:00");
    });
    await check("a collection with a breach on record can't be removed, even by the admin", async () => {
      await expectRule(() => new T.CollectionDao(db, admin, today).delete(live.id));
    });
    await check("a sent detailed report can't be erased in SQL", () => {
      expectSqlBlock("UPDATE breach SET board_report_at = NULL, board_report = NULL WHERE breach_id = " + b7);
    });

    section("Database constraints");
    await check("CHECK blocks zero people inserted directly", () => expectSqlBlock("INSERT INTO data_collection (event_id, purpose, source, record_count, storage_location, collected_on, policy_type, policy_days, delete_by, created_by) VALUES (" + codingEvent + ", 'x', 'OTHER', 0, 'x', '2026-10-01', 'FIXED_DAYS', 10, '2026-10-11', 1)"));
    await check("CHECK blocks retention over 365 days inserted directly", () => expectSqlBlock("INSERT INTO data_collection (event_id, purpose, source, record_count, storage_location, collected_on, policy_type, policy_days, delete_by, created_by) VALUES (" + codingEvent + ", 'x', 'OTHER', 5, 'x', '2026-10-01', 'FIXED_DAYS', 10, '2028-10-11', 1)"));
    await check("CHECK blocks a coordinator with no club", () => expectSqlBlock("INSERT INTO app_user (username, password_hash, salt, role, club_id) VALUES ('x1','h','s','COORDINATOR',NULL)"));
    await check("club with events cannot be removed", () => expectRule(() => new T.ClubDao(db, admin).delete(1)));
    await check("event with collections cannot be removed", () => expectRule(() => new T.EventDao(db, admin, today).delete(codingEvent)));
    await check("event date cannot change once collections exist", () => expectRule(() => {
      const ev = new T.EventDao(db, admin, today).findById(codingEvent); ev.date = T.Dates.plusDays(ev.date, 3); new T.EventDao(db, admin, today).update(ev);
    }));
    await check("coordinator who entered records cannot be removed", () => expectRule(() => users.removeCoordinator(admin, coding.id)));

    section("Reports and search");
    await check("dashboard counts add up to all records", () => {
      const c = new T.ReportDao(db, admin, today).dashboardCounts();
      truth(c.ACTIVE + c.DUE_SOON + c.OVERDUE + c.DELETED === adminDao.findAll().length);
    });
    await check("overdue list is all ACTIVE and past due", () => truth(adminDao.search(null, "OVERDUE", null).every((x) => !x.deleted && x.deleteBy < today)));
    await check("status filters split records without overlap", () => {
      let total = 0; ["ACTIVE", "DUE_SOON", "OVERDUE", "DELETED"].forEach((s) => { total += adminDao.search(null, s, null).length; });
      truth(total === adminDao.findAll().length);
    });
    await check("searching for % does not match everything", () => truth(adminDao.search(null, null, "%").length === 0));
    await check("text search finds by event name", () => truth(adminDao.search(null, null, "RoboRace").length > 0));

    db.close();
    log("result", "RESULT: " + passed + " passed, " + failed + " failed", { passed, failed });
    return { passed, failed };
  };
})(window.Thavanai);
