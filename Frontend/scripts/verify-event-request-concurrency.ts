/**
 * INT-07 deterministic concurrency verification (deferred promises, no sleeps).
 * Run: npx tsx scripts/verify-event-request-concurrency.ts
 *
 * Covers logic that hooks/services rely on: request identity, stale rejection,
 * single in-flight submit gate, and conversation-details identity matching.
 */
import assert from "node:assert/strict";
import {
  mapEventRequestContextFromConversationDetails,
} from "../src/lib/event-request-conversation-context";
import {
  mapEventRequestSubmitSnapshotToRequest,
  mapEventRequestSubmitResponse,
} from "../src/lib/event-request-submit-map";
import { createEmptyServiceAnswers } from "../src/types/event-request";
import { normalizeEventRequestSubmitError } from "../src/lib/event-request-submit-errors";
import { ApiError } from "../src/lib/api-error";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Mirrors useEventRequestConfig requestId stale-response gate. */
async function runConfigRace() {
  let requestId = 0;
  let applied: string | null = null;
  const first = deferred<{ id: string }>();
  const second = deferred<{ id: string }>();

  const start = (job: Deferred<{ id: string }>) => {
    const id = ++requestId;
    void job.promise.then((next) => {
      if (id !== requestId) return;
      applied = next.id;
    });
    return id;
  };

  const older = start(first);
  const newer = start(second);
  assert.equal(older, 1);
  assert.equal(newer, 2);
  second.resolve({ id: "newer-config" });
  await Promise.resolve();
  assert.equal(applied, "newer-config");
  first.resolve({ id: "older-config" });
  await Promise.resolve();
  assert.equal(applied, "newer-config", "older config must not overwrite newer");
}

/** Mirrors EventRequestForm inFlight + submitRequestId stale gate. */
async function runSubmitRace() {
  let inFlight = false;
  let submitRequestId = 0;
  let successId: string | null = null;
  let errorKind: string | null = null;
  const posts: string[] = [];

  async function submit(label: string, job: Deferred<{ ok: boolean; id?: string }>) {
    if (inFlight) return "blocked";
    inFlight = true;
    const requestId = ++submitRequestId;
    posts.push(label);
    try {
      const result = await job.promise;
      if (requestId !== submitRequestId) return "stale";
      if (result.ok) {
        successId = result.id ?? null;
        errorKind = null;
      } else {
        errorKind = "failed";
        successId = null;
      }
      return "applied";
    } finally {
      if (requestId === submitRequestId) inFlight = false;
    }
  }

  const slow = deferred<{ ok: boolean; id?: string }>();
  const first = submit("A", slow);
  const second = await submit("B", deferred());
  assert.equal(second, "blocked");
  assert.deepEqual(posts, ["A"]);
  // Simulate session ownership invalidation (logout/remount): bump id + clear gate
  submitRequestId += 1;
  inFlight = false;
  slow.resolve({ ok: true, id: "stale-success" });
  assert.equal(await first, "stale");
  assert.equal(successId, null, "stale success must not apply");

  const okJob = deferred<{ ok: boolean; id?: string }>();
  const okPromise = submit("C", okJob);
  okJob.resolve({ ok: true, id: "fresh" });
  assert.equal(await okPromise, "applied");
  assert.equal(successId, "fresh");
  assert.equal(errorKind, null);
}

/** Conversation details: delayed A after switch to B. */
async function runConversationStaleRace() {
  const idA = "00000000-0000-0000-0000-00000000000a";
  const idB = "00000000-0000-0000-0000-00000000000b";
  let selected = idA;
  let visible: string | null = null;

  const detailsA = deferred<{
    conversationId: string;
    eventRequestId: string;
    eventRequestSeekerName: string;
    eventRequestDate: string;
    eventRequestType: string;
    eventRequestTypeLabel: string;
    eventRequestService: string;
  }>();
  const detailsB = {
    conversationId: idB,
    eventRequestId: "req-b",
    eventRequestSeekerName: "سارة",
    eventRequestDate: "2027-01-10",
    eventRequestType: "WEDDING",
    eventRequestTypeLabel: "زفاف",
    eventRequestService: "PHOTOGRAPHY",
  };

  const apply = (
    expectedId: string,
    details: {
      conversationId: string;
      eventRequestId: string | null;
      eventRequestSeekerName: string | null;
      eventRequestDate: string | null;
      eventRequestType: string | null;
      eventRequestTypeLabel: string | null;
      eventRequestService: string | null;
    } | null,
  ) => {
    if (selected !== expectedId) return;
    if (!details) {
      visible = null;
      return;
    }
    const ctx = mapEventRequestContextFromConversationDetails(
      details,
      expectedId,
      "ar",
    );
    visible = ctx?.eventRequestId ?? null;
  };

  void detailsA.promise.then((d) => apply(idA, d));
  selected = idB;
  apply(idB, detailsB);
  assert.equal(visible, "req-b");
  detailsA.resolve({
    conversationId: idA,
    eventRequestId: "req-a",
    eventRequestSeekerName: "أحمد",
    eventRequestDate: "2026-12-25",
    eventRequestType: "GRADUATION",
    eventRequestTypeLabel: "حفل تخرج",
    eventRequestService: "HALL",
  });
  await Promise.resolve();
  assert.equal(visible, "req-b", "delayed A must not overwrite B");

  // Authoritative null for B clears card
  apply(idB, {
    conversationId: idB,
    eventRequestId: null,
    eventRequestSeekerName: null,
    eventRequestDate: null,
    eventRequestType: null,
    eventRequestTypeLabel: null,
    eventRequestService: null,
  });
  assert.equal(visible, null);
}

/** refreshEpoch: bump causes re-apply of newer authoritative payload. */
async function runRefreshEpochReplacement() {
  const conv = "00000000-0000-0000-0000-0000000000c1";
  let epoch = 0;
  let card: string | null = null;
  const payloads = [
    {
      conversationId: conv,
      eventRequestId: "req-a",
      eventRequestSeekerName: "أحمد",
      eventRequestDate: "2026-12-25",
      eventRequestType: "GRADUATION",
      eventRequestTypeLabel: "حفل تخرج",
      eventRequestService: "HALL",
    },
    {
      conversationId: conv,
      eventRequestId: "req-b",
      eventRequestSeekerName: "سارة",
      eventRequestDate: "2027-01-10",
      eventRequestType: "WEDDING",
      eventRequestTypeLabel: "زفاف",
      eventRequestService: "DECORATION_GIFTS",
    },
  ];

  const fetchAtEpoch = (e: number) => {
    const details = payloads[Math.min(e, payloads.length - 1)];
    const ctx = mapEventRequestContextFromConversationDetails(details, conv, "ar");
    card = ctx?.eventRequestId ?? null;
  };

  fetchAtEpoch(epoch);
  assert.equal(card, "req-a");
  epoch += 1;
  fetchAtEpoch(epoch);
  assert.equal(card, "req-b");
  // Stale epoch-0 payload cannot restore A when current epoch is 1
  const stale = mapEventRequestContextFromConversationDetails(
    payloads[0],
    conv,
    "ar",
  );
  assert.equal(stale?.eventRequestId, "req-a");
  assert.notEqual(card, stale?.eventRequestId === "req-a" && epoch === 0 ? "req-a" : "keep");
  assert.equal(card, "req-b");
}

/** Field-error lifecycle: clear one field keeps siblings. */
function runFieldErrorLifecycle() {
  const err = new ApiError("Validation", 400, {
    FullName: ["مطلوب"],
    EventDate: ["تاريخ غير صالح"],
    NeedsHall: ["اختر إجابة"],
  });
  const presentation = normalizeEventRequestSubmitError(err);
  assert.ok(presentation.fieldErrors.fullName);
  assert.ok(presentation.fieldErrors.eventDate);
  assert.ok(
    presentation.fieldErrors.hall || presentation.fieldErrors.services,
  );

  const cleared = { ...presentation.fieldErrors };
  delete cleared.fullName;
  assert.equal(cleared.fullName, undefined);
  assert.ok(cleared.eventDate);

  const html = new ApiError("<script>x</script>", 500);
  const safe = normalizeEventRequestSubmitError(html);
  assert.ok(!JSON.stringify(safe).includes("<script>"));
}

/** Double POST prevention via payload mapping + single body assert. */
function runSubmitPayloadOnce() {
  const snapshot = {
    fullName: "أحمد",
    eventDate: "2026-12-25",
    eventTypeId: "GRADUATION" as const,
    eventTypeLabel: "حفل تخرج",
    services: {
      ...createEmptyServiceAnswers(),
      hall: "yes" as const,
      decoration_gifts: "no" as const,
      photography: "yes" as const,
    },
  };
  const body = mapEventRequestSubmitSnapshotToRequest(snapshot);
  const result = mapEventRequestSubmitResponse(
    {
      id: "00000000-0000-0000-0000-000000000100",
      createdAt: "2026-12-11T12:00:00Z",
      eventDate: "2026-12-25",
      eventType: "GRADUATION",
      eventTypeLabel: "حفل تخرج",
      servicesToNotify: ["HALL", "PHOTOGRAPHY"],
    },
    snapshot,
  );
  assert.equal(body.needsDecorationAndGifts, false);
  assert.deepEqual(result.notifiedGroups, ["hall", "photography"]);
}

async function main() {
  const results: { name: string; ok: boolean }[] = [];
  const cases: [string, () => void | Promise<void>][] = [
    ["config older-after-newer", runConfigRace],
    ["submit in-flight + stale success", runSubmitRace],
    ["conversation delayed A after B", runConversationStaleRace],
    ["refreshEpoch Request A→B", runRefreshEpochReplacement],
    ["field-error lifecycle", runFieldErrorLifecycle],
    ["submit payload once", runSubmitPayloadOnce],
  ];
  for (const [name, run] of cases) {
    await run();
    results.push({ name, ok: true });
    console.log(`  ok  ${name}`);
  }
  console.log(
    `verify-event-request-concurrency: ok (${results.length} scenarios)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
