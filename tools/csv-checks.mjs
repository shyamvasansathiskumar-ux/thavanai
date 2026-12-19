// Checks for the CSV import (assets/js/engine.js, CsvImporter), run in Node:  node tools/csv-checks.mjs
import { T, SQL } from "./load.mjs";

let passed = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("  PASS  " + name); }
  catch (e) { failed++; console.log("  FAIL  " + name + "\n        " + (e && e.message || e)); }
}
const truth = (b, msg) => { if (!b) throw new Error(msg || "condition was false"); };
async function refused(fn, pattern) {
  try { await fn(); } catch (e) {
    if (!(e instanceof T.ValidationError)) throw e;
    if (pattern && !pattern.test(e.message)) throw new Error("refused, but with: " + e.message);
    return e.message;
  }
  throw new Error("accepted, but should have been refused");
}

const db = new T.Database(SQL);
T.loadDemoData(db);
const today = T.Dates.today();
const users = new T.UserDao(db);
const admin = await users.authenticate("admin", "Admin@2026");
const coding = await users.authenticate("coding_lead", "Coding@2026");
const robo = await users.authenticate("robotics_lead", "Robot@2026");
const codingEvents = new T.EventDao(db, coding, today).findAll();
const ev = codingEvents.find((e) => e.date <= today) || codingEvents[0];
const roboEv = new T.EventDao(db, robo, today).findAll()[0];
const imp = new T.CsvImporter(db, coding, today);
const count = (u) => new T.CollectionDao(db, u, today).findAll().length;
const D = (iso) => T.Dates.format(iso);
const HEAD = "event,purpose,source,people,stored_at,collected_on,kinds,policy,days";
const line = (o = {}) => [o.event ?? ev.name, o.purpose ?? "Registrations for the event", o.source ?? "Google Form", o.people ?? "40",
  o.stored ?? "Club Drive, sheet 2", o.on ?? D(ev.date), o.kinds ?? "Name; Phone number", o.policy ?? "Number of days after the event", o.days ?? "30"]
  .map((c) => (/[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(",");

console.log("\nReading the file");
await check("quotes, doubled quotes, commas and line breaks inside cells are read as RFC 4180 says", () => {
  const r = T.parseCsv('a,b,c\r\n"x, y","say ""hi""","two\nlines"\n');
  truth(r.length === 2 && r[1].cells[0] === "x, y" && r[1].cells[1] === 'say "hi"' && r[1].cells[2] === "two\nlines", JSON.stringify(r));
});
await check("a quote left open is refused with its line", () => refused(() => T.parseCsv('a,b\n"open,x\n'), /never closed/));
await check("a byte-order mark and blank lines are ignored", () => truth(T.parseCsv("\uFEFFa,b\n\n1,2\n\n").length === 2));
await check("the template has the right header and checks clean", () => {
  const r = imp.check(imp.template());
  truth(r.errors.length === 0 && r.collections.length === 1, JSON.stringify(r.errors));
});

console.log("\nThe same rules as the Add form");
await check("a good file imports every line, with the delete-by date worked out by the policy", () => {
  const before = count(coding);
  const ids = imp.import([HEAD, line(), line({ purpose: "Feedback after the event", source: "paper", kinds: "Name", policy: "fixed", days: "60" })].join("\n"));
  truth(ids.length === 2 && count(coding) === before + 2, "count");
  const d = new T.CollectionDao(db, coding, today).findById(ids[0]);
  truth(d.deleteBy === T.Dates.plusDays(ev.date, 30), d.deleteBy);
});
await check("one bad line: nothing is saved, and every problem is listed with its line number", async () => {
  const before = count(coding);
  const text = [HEAD, line({ purpose: "Good line one" }), line({ purpose: "Bad", people: "0" }), line({ purpose: "Line with a phone 9876543210" })].join("\n");
  const r = imp.check(text);
  truth(r.errors.length === 2 && r.errors[0].line === 3 && r.errors[1].line === 4, JSON.stringify(r.errors));
  await refused(() => imp.import(text), /Nothing was imported/);
  truth(count(coding) === before, "something was saved");
});
await check("personal data in a cell is refused (the same guard as the form)", () => {
  const r = imp.check([HEAD, line({ stored: "ask priya@example.com" })].join("\n"));
  truth(r.errors.length === 1, JSON.stringify(r.errors));
});
await check("markup in a cell is refused", () => truth(imp.check([HEAD, line({ purpose: "<img src=x onerror=alert(1)>" })].join("\n")).errors.length === 1));
await check("a future collection date, a bad date and unknown kinds are refused", () => {
  const r = imp.check([HEAD, line({ on: "01-01-2099" }), line({ purpose: "Second", on: "31-02-2026" }), line({ purpose: "Third", kinds: "Blood group" })].join("\n"));
  truth(r.errors.length === 3, JSON.stringify(r.errors));
});
await check("a policy that needs days, without days, is refused", () => truth(imp.check([HEAD, line({ days: "" })].join("\n")).errors.length === 1));

console.log("\nWhat a sheet could sneak in");
await check("a column the register doesn't keep (phone, email, ...) refuses the whole file", () =>
  refused(() => imp.check(HEAD + ",phone\n" + line() + ",9876543210"), /unknown column "phone"/));
await check("a missing column is named", () => refused(() => imp.check("event,purpose\nx,y"), /missing columns/));
await check("cells that start like a spreadsheet formula are refused", () => {
  const r = imp.check([HEAD, line({ purpose: '=HYPERLINK("http://x","y")' }), line({ purpose: "Two", stored: "@SUM(1)" }), line({ purpose: "Three", people: "-1" })].join("\n"));
  truth(r.errors.length === 3 && r.errors.every((e) => /formula/.test(e.message)), JSON.stringify(r.errors));
});
await check("a coordinator can't import into another club's event", () => {
  const r = imp.check([HEAD, line({ event: roboEv.name, on: D(roboEv.date) })].join("\n"));
  truth(r.errors.length === 1 && /no event called/.test(r.errors[0].message), JSON.stringify(r.errors));
});
await check("two identical lines are refused", () => truth(imp.check([HEAD, line({ purpose: "Fresh" }), line({ purpose: "Fresh" })].join("\n")).errors.length === 1));
await check("importing the same file twice is refused: the lines are already in the register", () => {
  const r = imp.check([HEAD, line()].join("\n"));
  truth(r.errors.length === 1 && /already in the register/.test(r.errors[0].message), JSON.stringify(r.errors));
});
await check("more than 500 lines, or more than 200 KB, is refused", async () => {
  await refused(() => imp.check([HEAD].concat(Array.from({ length: 501 }, (_, k) => line({ purpose: "Line " + k }))).join("\n")), /at most 500/);
  await refused(() => T.parseCsv("a\n" + "x".repeat(200001)), /200 KB/);
});
await check("a line with the wrong number of cells is refused", () => truth(imp.check(HEAD + "\nonly,three,cells").errors.length === 1));
await check("an admin's import of an event name two clubs share asks for the club", async () => {
  const other = new T.ClubDao(db, admin).findAll().find((c) => c.id !== ev.clubId);
  new T.EventDao(db, admin, today).add({ clubId: other.id, name: ev.name, date: ev.date });
  const a = new T.CsvImporter(db, admin, today);
  const r = a.check([HEAD, line()].join("\n"));
  truth(r.errors.length === 1 && /matches 2 events/.test(r.errors[0].message), JSON.stringify(r.errors));
  const r2 = a.check([HEAD + ",club", line({ purpose: "Sign-ups at the desk" }) + "," + ev.clubName].join("\n"));
  truth(r2.errors.length === 0, JSON.stringify(r2.errors));
});

db.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
