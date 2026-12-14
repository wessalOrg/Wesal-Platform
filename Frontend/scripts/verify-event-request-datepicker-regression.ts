/**
 * INT-07: ConsultDateField minDate isolation for Event Request vs other consumers.
 * Run: npx tsx scripts/verify-event-request-datepicker-regression.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("src");
const consult = fs.readFileSync(
  path.join(root, "components/home/ConsultDateField.tsx"),
  "utf8",
);
const form = fs.readFileSync(
  path.join(root, "components/home/event-request/EventRequestForm.tsx"),
  "utf8",
);

assert.match(consult, /minDate\?:/);
assert.match(consult, /Inclusive local ISO date/);
assert.match(
  form,
  /minDate=\{todayIso\}/,
  "Event Request must pass today as minDate",
);

// Other consumers must not be forced to Event Request min-date by default.
const consultUsages = [
  "components/home/ConsultSection.tsx",
  "components/home/ConsultDateField.tsx",
].filter((rel) => fs.existsSync(path.join(root, rel)));

for (const rel of consultUsages) {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  if (rel.includes("ConsultSection")) {
    assert.doesNotMatch(
      src,
      /todayLocalIsoDate|event-request-validation/,
      "Consult section must not import Event Request date policy",
    );
  }
}

// Formatting helpers remain date-only (no UTC Date parsing of YYYY-MM-DD).
assert.match(consult, /function parseIso/);
assert.match(consult, /new Date\(year, month - 1, day\)/);
assert.doesNotMatch(consult, /Date\.parse\(value\)/);

console.log("verify-event-request-datepicker-regression: ok");
console.log(
  JSON.stringify({
    optionalMinDate: true,
    eventRequestPassesTodayMin: true,
    localCalendarParsing: true,
  }),
);
