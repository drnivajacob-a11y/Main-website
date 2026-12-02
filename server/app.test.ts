import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { BOOKING_POLICY_VERSION } from "../src/utils/bookingPolicies";
import { Store } from "./store";
import { AppError, createProviders, type Config, type Providers } from "./providers";
const config: Config = {
  appUrl: "http://localhost:3000",
  production: false,
  adminPassword: "test-password-long",
  databasePath: ":memory:",
  razorpayKey: "test-key",
  razorpaySecret: "test-secret",
  webhookSecret: "webhook-secret",
};
const futureMonday = () => {
  const d = new Date(Date.now() + 7 * 86400000);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const payload = () => ({
  patientName: "Sample Patient",
  patientEmail: "sample@example.com",
  patientPhone: "+919876543210",
  dateOfBirth: "1994-05-17",
  preferredLanguage: "English",
  serviceId: "consultation",
  date: futureMonday(),
  time: "09:00",
  fee: 1,
  durationMin: 1,
  bookingPolicyVersion: BOOKING_POLICY_VERSION,
  status: "confirmed",
  paymentStatus: "paid",
});
async function fixture(
  options: {
    calendar?: boolean;
    calendarSlots?: boolean;
    payments?: boolean;
    database?: string;
  } = {},
) {
  const store = new Store(options.database || ":memory:");
  const sent: any[] = [];
  let syncs = 0;
  let payment: any;
  const providers: Providers = {
    ...createProviders(config),
    calendarConfigured: options.calendar ?? false,
    paymentConfigured: options.payments ?? true,
    mailConfigured: true,
    sheetsConfigured: true,
    syncPaymentRegister: async () => {},
    busy: async () => [],
    listEvents: async () => [],
    getBookingEvent: async (b:any)=>({id:b.calendarEventId,start:{dateTime:new Date(b.startMs).toISOString()},end:{dateTime:new Date(b.endMs).toISOString()},hangoutLink:b.meetingUrl}),
    createOrder: async () => ({ id: "order_123" }),
    getPayment: async () => payment,
    sendMail: async (...args: any[]) => {
      sent.push(args);
    },
    syncBooking: async (b: any) => {
      if (!options.calendar)
        throw new AppError(503, "Google Calendar is not connected yet.");
      syncs++;
      return {
        id: "event_" + b.id,
        start: {},
        end: {},
        hangoutLink: "https://meet.google.com/test",
      };
    },
  };
  if (options.payments === false)
    providers.createOrder = async () => {
      throw new AppError(503, "Live payments are not configured yet.");
    };
  const system = await createApp({...config,calendarSlots:options.calendarSlots}, store, providers);
  const server = system.app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  let cookie = "";
  const request = async (
    path: string,
    method = "GET",
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const response = await fetch(base + "/api" + path, {
      method,
      headers: {
        Origin: config.appUrl,
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json();
    return { status: response.status, value, response };
  };
  const login = async () => {
    const result = await request("/admin/login", "POST", {
      password: config.adminPassword,
    });
    assert.equal(result.status, 200);
    cookie = result.response.headers.get("set-cookie")!.split(";")[0];
  };
  const book = () =>
    request("/appointments", "POST", payload(), {
      "Idempotency-Key": randomUUID(),
    });
  const auth = (result: any) => ({
    Authorization: "Bearer " + result.value.accessToken,
  });
  return {
    ...system,
    providers,
    request,
    login,
    book,
    auth,
    sent,
    setPayment: (value: any) => {
      payment = value;
    },
    syncCount: () => syncs,
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await store.close();
    },
  };
}
test("admin endpoints require a server session and reject foreign-origin writes", async () => {
  const f = await fixture();
  try {
    assert.equal((await f.request("/admin/appointments")).status, 401);
    assert.equal(
      (
        await f.request(
          "/admin/login",
          "POST",
          { password: config.adminPassword },
          { Origin: "https://untrusted.example" },
        )
      ).status,
      403,
    );
    assert.equal(
      (await f.request("/admin/login", "POST", { password: "wrong" })).status,
      401,
    );
    await f.login();
    assert.equal((await f.request("/admin/appointments")).status, 200);
    await f.request("/admin/logout", "POST", {});
    assert.equal((await f.request("/admin/appointments")).status, 401);
  } finally {
    await f.close();
  }
});
test("server prices bookings, prevents overlap and requires a private patient credential", async () => {
  const f = await fixture();
  try {
    const first = await f.book();
    assert.equal(first.status, 201);
    assert.equal(first.value.appointment.fee, 1500);
    assert.equal(first.value.appointment.durationMin, 20);
    assert.equal(first.value.appointment.status, "pending");
    assert.equal(first.value.appointment.paymentStatus, "pending");
    assert.equal(first.value.appointment.accessHash, undefined);
    assert.equal((await f.book()).status, 409);
    assert.equal(
      (await f.request("/appointments/" + first.value.appointment.id)).status,
      404,
    );
    assert.equal(
      (
        await f.request(
          "/appointments/" + first.value.appointment.id,
          "GET",
          undefined,
          f.auth(first),
        )
      ).status,
      200,
    );
    const slots = await f.request(
      `/availability?month=${futureMonday().slice(0, 7)}&serviceId=consultation`,
    );
    assert.equal(slots.status, 200);
    assert.ok(!slots.value.byDate[futureMonday()].includes("09:00"));
    const invalid = await f.request(
      "/appointments",
      "POST",
      { ...payload(), date: "2026-02-31" },
      { "Idempotency-Key": randomUUID() },
    );
    assert.equal(invalid.status, 400);
  } finally {
    await f.close();
  }
});
test("booking requires the current acknowledgement and stores a server-generated acceptance timestamp", async () => {
  const f = await fixture();
  try {
    for (const bookingPolicyVersion of [undefined, false, "old-policy"]) {
      const rejected = await f.request("/appointments", "POST", {...payload(), bookingPolicyVersion}, {
        "Idempotency-Key": randomUUID(),
      });
      assert.equal(rejected.status, 400);
    }
    assert.equal((await f.store.list()).length, 0);
    const before = Date.now();
    const created = await f.request("/appointments", "POST", {...payload(), bookingPolicyAcceptedAt: "1900-01-01T00:00:00.000Z"}, {
      "Idempotency-Key": randomUUID(),
    });
    assert.equal(created.status, 201);
    const stored = await f.store.get(created.value.appointment.id);
    assert.equal(stored!.bookingPolicyVersion, BOOKING_POLICY_VERSION);
    assert.ok(Date.parse(stored!.bookingPolicyAcceptedAt!) >= before);
    assert.ok(Date.parse(stored!.bookingPolicyAcceptedAt!) <= Date.now());
  } finally {
    await f.close();
  }
});
test("booking retries are idempotent and concurrent requests cannot share a slot", async () => {
  const f = await fixture();
  try {
    const key = randomUUID();
    const first = await f.request("/appointments", "POST", payload(), {
      "Idempotency-Key": key,
    });
    const retry = await f.request("/appointments", "POST", payload(), {
      "Idempotency-Key": key,
    });
    assert.equal(retry.value.appointment.id, first.value.appointment.id);
    assert.equal((await f.store.list()).length, 1);
    assert.equal(
      (
        await f.request(
          "/appointments",
          "POST",
          { ...payload(), time: "10:00" },
          { "Idempotency-Key": key },
        )
      ).status,
      409,
    );
    const outcomes = await Promise.all([
      f.request(
        "/appointments",
        "POST",
        { ...payload(), time: "11:00" },
        { "Idempotency-Key": randomUUID() },
      ),
      f.request(
        "/appointments",
        "POST",
        { ...payload(), time: "11:00" },
        { "Idempotency-Key": randomUUID() },
      ),
    ]);
    assert.deepEqual(outcomes.map((r) => r.status).sort(), [201, 409]);
  } finally {
    await f.close();
  }
});
test("approval sends payment details; only admin-verified payment creates Meet and confirms", async () => {
  const f = await fixture({ calendar: true, payments: false });
  try {
    const b = await f.book(), id = b.value.appointment.id;
    assert.equal(b.value.appointment.paymentStatus, "pending");
    await f.runJobs();
    assert.equal(f.syncCount(), 0);
    assert.equal(f.sent.length,1);
    assert.equal(f.sent[0][0],"drnivajacob@gmail.com");
    assert.match(f.sent[0][2],/New appointment request awaiting review/);
    await f.login();
    for (let i=0;i<2;i++) assert.equal((await f.request(`/admin/appointments/${id}/decision`, "POST", {decision:"approve"})).status,200);
    await f.runJobs(); await f.runJobs();
    let booking = (await f.store.get(id))!;
    assert.equal(booking.status,"approved");
    assert.equal(booking.calendarStatus,"waiting_payment");
    assert.equal(booking.meetingUrl,undefined);
    assert.equal(f.syncCount(),0);
    const paymentEmails=f.sent.filter(m=>m[0]===payload().patientEmail && m[1].includes("payment details"));
    assert.equal(paymentEmails.length,1);
    assert.match(paymentEmails[0][4], /<h2[^>]*>Payment Details<\/h2>/);
    assert.match(paymentEmails[0][4], /padding:0 0 20px/);
    assert.match(paymentEmails[0][2],/₹1,500 for a 20-minute consultation/);
    assert.match(paymentEmails[0][2],/Account Number: 20176888381/);
    assert.match(paymentEmails[0][2],/UPI ID: notestoself2020forinsta@oksbi/);
    assert.match(paymentEmails[0][2],/\+91 77365 08553/);
    assert.equal(f.sent.filter(m=>m[1]==="Your appointment is confirmed").length,0);
    assert.equal((await f.book()).status,409);
    assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,"POST",{})).status,400);
    const confirmed=await Promise.all([1,2].map(()=>f.request(`/admin/appointments/${id}/confirm-payment`,"POST",{paymentVerified:true,fee:1})));
    assert.deepEqual(confirmed.map(result=>result.status),[200,200]);
    await f.runJobs();await f.runJobs();
    booking=(await f.store.get(id))!;
    assert.equal(booking.calendarStatus,"synced");
    assert.equal(booking.paymentStatus,"paid");
    assert.equal(booking.fee,1500);
    assert.ok(booking.paymentVerifiedAt);
    assert.equal(booking.meetingUrl,"https://meet.google.com/test");
    assert.equal(f.syncCount(),1);
    assert.equal(f.sent.filter(m=>m[1]==="Your appointment is confirmed").length,1);
    assert.match(f.sent.find(m=>m[1]==="Your appointment is confirmed")[2],/https:\/\/meet.google.com\/test/);
    const adminUpdates=f.sent.filter(m=>m[0]==="drnivajacob@gmail.com");
    assert.equal(adminUpdates.length,6);
    for(const subject of ['Your appointment request is approved — payment details','Your appointment is confirmed']) {
      const client=f.sent.find(message=>message[0]===payload().patientEmail && message[1]===subject)!;
      const copy=adminUpdates.find(message=>message[1]===`Copy · ${booking.referenceNo} · ${subject}`)!;
      assert.ok(copy);assert.equal(copy[2],client[2]);assert.equal(copy[4],client[4]);
    }
    assert.match(f.sent.find(message=>message[1]==='Your appointment is confirmed')[4], /padding:0 0 20px/);
    assert.ok(adminUpdates.some(m=>m[2].includes("Request approved")));
    assert.ok(adminUpdates.some(m=>m[2].includes("Payment verified by the admin")));
    assert.ok(adminUpdates.some(m=>m[2].includes("Appointment confirmed in Google Calendar")));
    assert.equal((await f.store.db.prepare("SELECT COUNT(*) AS count FROM audit WHERE action='manual_payment_verified'").get())!.count,1);
    assert.equal((await f.request(`/appointments/${id}/payment/order`,"POST",{},f.auth(b))).status,410);
    assert.equal((await f.request(`/appointments/${id}/payment/verify`,"POST",{},f.auth(b))).status,410);
    assert.equal((await f.request(`/admin/appointments/${id}/decision`,"POST",{decision:"decline"})).status,409);
  } finally { await f.close(); }
});
test("missing calendar credentials keep approved sync jobs blocked and retryable", async () => {
  const f = await fixture();
  try {
    const b=await f.book(), id=b.value.appointment.id;
    await f.login();
    await f.request(`/admin/appointments/${id}/decision`,"POST",{decision:"approve"});
    assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,"POST",{paymentVerified:true})).status,200);
    await f.runJobs();
    assert.equal((await f.store.get(id))!.calendarStatus,"queued");
    assert.equal((await f.store.db.prepare("SELECT status FROM jobs WHERE kind='calendar_booking'").get())!.status,"blocked");
    assert.equal(f.sent.filter(m=>m[1]==="Your appointment is confirmed").length,0);
    assert.equal((await f.request("/admin/calendar?start="+futureMonday())).value.connected,false);
  } finally { await f.close(); }
});
test("weekly appointment view excludes recurring availability templates", async () => {
  const f=await fixture({calendar:true});
  try {
    await f.login();
    const start={dateTime:`${futureMonday()}T12:00:00+05:30`};
    const end={dateTime:`${futureMonday()}T13:15:00+05:30`};
    f.providers.listEvents=async()=>[
      {id:"window",summary:"Niva availability · Session",start,end,transparency:"transparent"},
      {id:"renamed-window",summary:"Updated window",start,end,extendedProperties:{private:{nivaAvailability:"consultation"}}},
      {id:"appointment",summary:"Online consultation",start,end},
    ];
    const result=await f.request("/admin/calendar?start="+futureMonday());
    assert.equal(result.status,200);
    assert.deepEqual(result.value.events.map((event:any)=>event.id),["appointment"]);
  } finally {await f.close();}
});
test("calendar confirmation waits for an asynchronously generated Meet link", async () => {
  const f=await fixture({calendar:true});
  try {
    let ready=false;
    f.providers.syncBooking=async()=>({id:"event",start:{},end:{},...(ready?{hangoutLink:"https://meet.google.com/test"}:{})});
    const b=await f.book(),id=b.value.appointment.id;
    await f.login();
    await f.request(`/admin/appointments/${id}/decision`,"POST",{decision:"approve"});
    assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,"POST",{paymentVerified:true})).status,200);
    await f.runJobs();
    assert.equal((await f.store.get(id))!.calendarStatus,"queued");
    assert.equal(f.sent.filter(m=>m[1]==="Your appointment is confirmed").length,0);
    ready=true;
    await f.store.db.prepare("UPDATE jobs SET next_run=0 WHERE kind='calendar_booking'").run();
    await f.runJobs();
    assert.equal((await f.store.get(id))!.calendarStatus,"synced");
    assert.equal(f.sent.filter(m=>m[1]==="Your appointment is confirmed").length,1);
  } finally { await f.close(); }
});
test("calendar conflicts never send a confirmation or expose a Meet link", async () => {
  const f=await fixture({calendar:true});
  try {
    f.providers.syncBooking=async()=>{throw new AppError(409,"Calendar conflict. Staff review is required.");};
    const b=await f.book(),id=b.value.appointment.id;
    await f.login();
    await f.request(`/admin/appointments/${id}/decision`,"POST",{decision:"approve"});
    assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,"POST",{paymentVerified:true})).status,200);
    await f.runJobs();
    const booking=(await f.store.get(id))!;
    assert.equal(booking.calendarStatus,"conflict");
    assert.equal(booking.meetingUrl,undefined);
    assert.equal(f.sent.filter(m=>m[1]==="Your appointment is confirmed").length,0);
  } finally { await f.close(); }
});
test("startup never upgrades an unpaid legacy approval to automatic Meet confirmation", async () => {
  const f=await fixture({calendar:true});
  try {
    const b=await f.book(),id=b.value.appointment.id;
    const booking=(await f.store.get(id))!;
    booking.status="approved";booking.paymentStatus="pending";booking.calendarStatus="waiting_payment";
    await f.store.put(booking);
    await createApp(config,f.store,f.providers);await createApp(config,f.store,f.providers);
    assert.equal((await f.store.get(id))!.calendarStatus,"waiting_payment");
    assert.equal((await f.store.get(id))!.paymentStatus,"pending");
    await f.runJobs();assert.equal(f.syncCount(),0);
  } finally {await f.close();}
});
test("email verification is required to recover a booking on another device", async () => {
  const f = await fixture();
  try {
    await f.book();
    const challenge = await f.request("/lookup/start", "POST", {
      name: payload().patientName,
      email: payload().patientEmail,
      phone: payload().patientPhone,
    });
    assert.equal(challenge.status, 202);
    assert.equal(challenge.value.results, undefined);
    const job = (await f.store.db
      .prepare("SELECT payload FROM jobs WHERE kind='lookup_email'")
      .get())!;
    const code = f.store.decode<any>(job.payload as string).code;
    assert.equal(
      (
        await f.request("/lookup/verify", "POST", {
          challengeId: challenge.value.challengeId,
          code: "000000",
        })
      ).status,
      400,
    );
    const verified = await f.request("/lookup/verify", "POST", {
      challengeId: challenge.value.challengeId,
      code,
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.value.results.length, 1);
    assert.equal(
      (
        await f.request("/lookup/verify", "POST", {
          challengeId: challenge.value.challengeId,
          code,
        })
      ).status,
      400,
    );
  } finally {
    await f.close();
  }
});
test("bookings survive a database restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "niva-api-"));
  const path = join(dir, "test.sqlite");
  let f = await fixture({ database: path });
  try {
    const b = await f.book();
    const id = b.value.appointment.id;
    await f.close();
    f = await fixture({ database: path });
    assert.equal(
      (await f.request("/appointments/" + id, "GET", undefined, f.auth(b)))
        .status,
      200,
    );
    assert.equal((await f.store.list()).length, 1);
  } finally {
    await f.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("availability blocks preserve appointment requests and sync jobs are retryable", async () => {
  const f = await fixture();
  try {
    const b = await f.book();
    await f.login();
    const start = new Date(`${futureMonday()}T09:00:00+05:30`).toISOString();
    const end = new Date(`${futureMonday()}T10:00:00+05:30`).toISOString();
    assert.equal(
      (await f.request("/admin/blocks", "POST", { start, end })).status,
      409,
    );
    const laterStart = new Date(
        `${futureMonday()}T12:00:00+05:30`,
      ).toISOString(),
      laterEnd = new Date(`${futureMonday()}T13:00:00+05:30`).toISOString();
    const block = await f.request("/admin/blocks", "POST", {
      start: laterStart,
      end: laterEnd,
    });
    assert.equal(block.status, 201);
    assert.equal(
      (await f.store.get(b.value.appointment.id))!.status,
      "pending",
    );
    const slots = await f.request(
      `/availability?month=${futureMonday().slice(0, 7)}&serviceId=consultation`,
    );
    assert.ok(!slots.value.byDate[futureMonday()].includes("12:00"));
    assert.equal(
      (await f.request("/admin/blocks/" + block.value.block.id, "DELETE"))
        .status,
      200,
    );
    assert.equal((await f.store.setting<any[]>("blocks")).length, 0);
  } finally {
    await f.close();
  }
});
test("appointment checkout is disabled and disconnected calendar is explicit", async () => {
  const f = await fixture({ payments: false });
  try {
    const b = await f.book();
    await f.login();
    await f.request(
      `/admin/appointments/${b.value.appointment.id}/decision`,
      "POST",
      { decision: "approve" },
    );
    assert.equal(
      (
        await f.request(
          `/appointments/${b.value.appointment.id}/payment/order`,
          "POST",
          {},
          f.auth(b),
        )
      ).status,
      410,
    );
    assert.deepEqual(
      (await f.request("/admin/calendar?start=" + futureMonday())).value,
      { connected: false, events: [] },
    );
  } finally {
    await f.close();
  }
});
test("event drafts stay private and only the authenticated admin can publish or hide them", async () => {
  const f = await fixture();
  try {
    const content = {
      heading: "A community conversation",
      description: "A space to connect.",
      details: "Saturday · 4 pm IST\nOnline",
      price: 499.5,
      kind: "community",
    };
    assert.equal((await f.request("/admin/event", "PUT", content)).status, 401);
    assert.equal(
      (await f.request("/admin/event/visibility", "PATCH", { enabled: true }))
        .status,
      401,
    );
    assert.equal((await f.request("/events")).value.event, null);
    await f.login();
    assert.equal(
      (await f.request("/admin/event/visibility", "PATCH", { enabled: true }))
        .status,
      400,
    );
    assert.equal(
      (await f.request("/admin/event", "PUT", { ...content, price: -1 }))
        .status,
      400,
    );
    assert.equal(
      (await f.request("/admin/event", "PUT", { ...content, price: 1.001 }))
        .status,
      400,
    );
    assert.equal((await f.request("/admin/event", "PUT", content)).status, 200);
    assert.equal((await f.request("/events")).value.event, null);
    assert.equal(
      (await f.request("/admin/event/visibility", "PATCH", { enabled: true }))
        .status,
      200,
    );
    assert.equal((await f.request("/events")).value.event.price, 499.5);
    assert.equal(
      (await f.request("/admin/event", "PUT", { ...content, heading: "" }))
        .status,
      400,
    );
    assert.equal(
      (await f.request("/admin/event/visibility", "PATCH", { enabled: false }))
        .status,
      200,
    );
    assert.equal((await f.request("/events")).value.event, null);
    assert.equal(
      (await f.request("/admin/event")).value.event.heading,
      content.heading,
    );
  } finally {
    await f.close();
  }
});
test("event content and visibility survive a database restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "niva-event-"));
  const path = join(dir, "test.sqlite");
  let f = await fixture({ database: path });
  try {
    await f.login();
    await f.request("/admin/event", "PUT", {
      heading: "A free gathering",
      description: "Description",
      details: "Details",
      price: 0,
      kind: "event",
    });
    await f.request("/admin/event/visibility", "PATCH", { enabled: true });
    await f.close();
    f = await fixture({ database: path });
    const event = (await f.request("/events")).value.event;
    assert.equal(event.heading, "A free gathering");
    assert.equal(event.price, 0);
    assert.equal(event.enabled, true);
  } finally {
    await f.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("free event registrations persist and paid registrations require a verified capture", async () => {
  const f = await fixture();
  try {
    const details = {
      heading: "Sample event",
      description: "Description",
      details: "Online · 4 pm IST",
      price: 0,
      kind: "event",
    };
    await f.login();
    await f.request("/admin/event", "PUT", details);
    const published = await f.request("/admin/event/visibility", "PATCH", {
      enabled: true,
    });
    const attendee = {
      name: "Event Preview",
      email: "event@example.com",
      phone: "+919876543210",
      eventVersion: published.value.event.updatedAt,
      price: 1,
      status: "registered",
    };
    const key = randomUUID();
    const free = await f.request("/events/register", "POST", attendee, {
      "Idempotency-Key": key,
    });
    assert.equal(free.status, 201);
    assert.equal(free.value.registration.status, "registered");
    assert.equal(free.value.registration.price, 0);
    assert.equal(free.value.registration.paymentStatus, "not_required");
    assert.equal(free.value.registration.accessHash, undefined);
    const repeated = await f.request("/events/register", "POST", attendee, {
      "Idempotency-Key": key,
    });
    assert.equal(repeated.value.registration.id, free.value.registration.id);
    assert.equal(
      (await f.request("/events/registrations/" + free.value.registration.id))
        .status,
      404,
    );
    assert.equal(
      (
        await f.request(
          "/events/registrations/" + free.value.registration.id,
          "GET",
          undefined,
          { Authorization: "Bearer " + free.value.accessToken },
        )
      ).status,
      200,
    );
    await f.request("/admin/event", "PUT", { ...details, price: 800 });
    const version = (await f.request("/admin/event")).value.event.updatedAt;
    const stale = await f.request(
      "/events/register",
      "POST",
      { ...attendee, eventVersion: "old-version" },
      { "Idempotency-Key": randomUUID() },
    );
    assert.equal(stale.status, 409);
    const paid = await f.request(
      "/events/register",
      "POST",
      { ...attendee, eventVersion: version },
      { "Idempotency-Key": randomUUID() },
    );
    assert.equal(paid.value.registration.price, 800);
    assert.equal(paid.value.registration.status, "awaiting_payment");
    const id = paid.value.registration.id,
      auth = { Authorization: "Bearer " + paid.value.accessToken };
    assert.equal(
      (
        await f.request(
          `/events/registrations/${id}/payment/order`,
          "POST",
          {},
          auth,
        )
      ).status,
      200,
    );
    const signature = createHmac("sha256", config.razorpaySecret!)
      .update("order_123|pay_event")
      .digest("hex");
    f.setPayment({
      id: "pay_event",
      order_id: "order_123",
      status: "captured",
      amount: 1,
      currency: "INR",
    });
    assert.equal(
      (
        await f.request(
          `/events/registrations/${id}/payment/verify`,
          "POST",
          { paymentId: "pay_event", signature },
          auth,
        )
      ).status,
      400,
    );
    f.setPayment({
      id: "pay_event",
      order_id: "order_123",
      status: "captured",
      amount: 80000,
      currency: "INR",
    });
    assert.equal(
      (
        await f.request(
          `/events/registrations/${id}/payment/verify`,
          "POST",
          { paymentId: "pay_event", signature: "bad" },
          auth,
        )
      ).status,
      400,
    );
    const verified = await f.request(
      `/events/registrations/${id}/payment/verify`,
      "POST",
      { paymentId: "pay_event", signature },
      auth,
    );
    assert.equal(verified.status, 200);
    assert.equal(verified.value.registration.status, "registered");
    const webhook = {
      event: "payment.captured",
      payload: {
        payment: { entity: { id: "pay_event", order_id: "order_123" } },
      },
    };
    const signed = createHmac("sha256", config.webhookSecret!)
      .update(JSON.stringify(webhook))
      .digest("hex");
    assert.equal(
      (
        await f.request("/webhooks/razorpay", "POST", webhook, {
          "x-razorpay-signature": signed,
        })
      ).status,
      200,
    );
    assert.equal(
      (await f.store.db
        .prepare(
          "SELECT COUNT(*) AS count FROM jobs WHERE kind='event_registration_email' AND booking_id=?",
        )
        .get(id))!.count,
      1,
    );
    await f.runJobs();
    assert.equal(f.syncCount(), 0);
    assert.equal(
      (await f.request("/admin/event/registrations")).value.registrations
        .length,
      2,
    );
  } finally {
    await f.close();
  }
});
test("hidden events reject registration and payment setup fails explicitly without credentials", async () => {
  const f = await fixture({ payments: false });
  try {
    const attendee = {
      name: "Event Preview",
      email: "event@example.com",
      phone: "+919876543210",
      eventVersion: "x",
    };
    assert.equal(
      (
        await f.request("/events/register", "POST", attendee, {
          "Idempotency-Key": randomUUID(),
        })
      ).status,
      409,
    );
    await f.login();
    await f.request("/admin/event", "PUT", {
      heading: "Event",
      description: "Description",
      details: "Details",
      price: 500,
      kind: "event",
    });
    const event = (
      await f.request("/admin/event/visibility", "PATCH", { enabled: true })
    ).value.event;
    const saved = await f.request(
      "/events/register",
      "POST",
      { ...attendee, eventVersion: event.updatedAt },
      { "Idempotency-Key": randomUUID() },
    );
    assert.equal(saved.status, 201);
    assert.equal(
      (
        await f.request(
          `/events/registrations/${saved.value.registration.id}/payment/order`,
          "POST",
          {},
          { Authorization: "Bearer " + saved.value.accessToken },
        )
      ).status,
      503,
    );
    await f.request("/admin/event/visibility", "PATCH", { enabled: false });
    assert.equal(
      (
        await f.request(
          `/events/registrations/${saved.value.registration.id}/payment/order`,
          "POST",
          {},
          { Authorization: "Bearer " + saved.value.accessToken },
        )
      ).status,
      409,
    );
  } finally {
    await f.close();
  }
});

test("simultaneous booking retries return one durable request and its same access credential", async () => {
  const f = await fixture();
  try {
    const key = randomUUID();
    const attempts = await Promise.all(
      Array.from({ length: 3 }, () =>
        f.request("/appointments", "POST", payload(), {
          "Idempotency-Key": key,
        }),
      ),
    );
    assert.deepEqual(
      attempts.map((result) => result.status),
      [201, 201, 201],
    );
    assert.equal(
      new Set(attempts.map((result) => result.value.appointment.id)).size,
      1,
    );
    assert.equal(
      new Set(attempts.map((result) => result.value.accessToken)).size,
      1,
    );
    assert.equal((await f.store.list()).length, 1);
  } finally {
    await f.close();
  }
});

test("a verification challenge cannot issue multiple access grants during simultaneous redemption", async () => {
  const f = await fixture();
  try {
    await f.book();
    const challenge = await f.request("/lookup/start", "POST", {
      name: payload().patientName,
      email: payload().patientEmail,
      phone: payload().patientPhone,
    });
    const job = (await f.store.db
      .prepare("SELECT payload FROM jobs WHERE kind='lookup_email'")
      .get())!;
    const code = f.store.decode<any>(job.payload).code;
    const results = await Promise.all(
      Array.from({ length: 2 }, () =>
        f.request("/lookup/verify", "POST", {
          challengeId: challenge.value.challengeId,
          code,
        }),
      ),
    );
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
    const success = results.find((result) => result.status === 200)!;
    assert.equal(success.value.results.length, 1);
    assert.equal(typeof success.value.results[0].accessToken, "string");
    assert.equal(
      (await f.store.db
        .prepare("SELECT COUNT(*) AS count FROM access_grants")
        .get())!.count,
      1,
    );
  } finally {
    await f.close();
  }
});

test("simultaneous event registration retries preserve one registration and its access credential", async () => {
  const f = await fixture();
  try {
    await f.login();
    await f.request("/admin/event", "PUT", {
      heading: "A gathering",
      description: "Description",
      details: "Online",
      price: 0,
      kind: "event",
    });
    const event = (
      await f.request("/admin/event/visibility", "PATCH", { enabled: true })
    ).value.event;
    const attendee = {
      name: "Sample Attendee",
      email: "attendee@example.com",
      phone: "+919876543210",
      eventVersion: event.updatedAt,
    };
    const key = randomUUID();
    const attempts = await Promise.all(
      Array.from({ length: 3 }, () =>
        f.request("/events/register", "POST", attendee, {
          "Idempotency-Key": key,
        }),
      ),
    );
    assert.deepEqual(
      attempts.map((result) => result.status),
      [201, 201, 201],
    );
    assert.equal(
      new Set(attempts.map((result) => result.value.registration.id)).size,
      1,
    );
    assert.equal(
      new Set(attempts.map((result) => result.value.accessToken)).size,
      1,
    );
    assert.equal(
      (await f.request("/admin/event/registrations")).value.registrations
        .length,
      1,
    );
  } finally {
    await f.close();
  }
});


test('empty JSON logout requests revoke sessions and repeated logout clears expired cookies',async()=>{
  const f=await fixture();try{
    await f.login();
    const result=await f.request('/admin/logout','POST');
    assert.equal(result.status,200);
    assert.match(result.response.headers.get('set-cookie')||'',/niva_session=;/);
    assert.equal((await f.request('/admin/session')).status,401);
    assert.equal((await f.request('/admin/logout','POST')).status,200);
    assert.equal((await f.request('/admin/logout','POST',undefined,{Origin:'https://untrusted.example'})).status,403);
  }finally{await f.close();}
});

test("Google availability slots move live, hold during review and reopen on decline", async()=>{
  const f=await fixture({calendar:true,calendarSlots:true});
  try {
    const date=futureMonday();
    let time="11:30";
    f.providers.listEvents=async()=>[{id:"available",summary:"Niva availability · Consultation",transparency:"transparent",start:{dateTime:`${date}T${time}:00+05:30`},end:{dateTime:`${date}T12:00:00+05:30`}}];
    const available=()=>f.request(`/availability?month=${date.slice(0,7)}&serviceId=consultation`);
    assert.deepEqual((await available()).value.byDate[date],["11:30"]);
    // Editing the availability event in Google changes the offered start.
    time="11:40";
    assert.deepEqual((await available()).value.byDate[date],["11:40"]);
    const stale=await f.request("/appointments","POST",{...payload(),time:"11:30"},{"Idempotency-Key":randomUUID()});
    assert.equal(stale.status,409);
    const results=await Promise.all([1,2].map(()=>f.request("/appointments","POST",{...payload(),time:"11:40"},{"Idempotency-Key":randomUUID()})));
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    assert.deepEqual((await available()).value.byDate[date],[]);
    await f.login();
    const id=results.find(r=>r.status===201)!.value.appointment.id;
    await f.request(`/admin/appointments/${id}/decision`,"POST",{decision:"decline"});
    assert.deepEqual((await available()).value.byDate[date],["11:40"]);
    f.providers.busy=async()=>[{start:`${date}T11:40:00+05:30`,end:`${date}T12:00:00+05:30`}];
    assert.deepEqual((await available()).value.byDate[date],[]);
    f.providers.busy=async()=>[];
    f.providers.listEvents=async()=>[];
    assert.deepEqual((await available()).value.byDate[date],[]);
  } finally {await f.close();}
});

test("calendar-managed availability fails closed before the account is connected",async()=>{
 const f=await fixture({calendarSlots:true});
 try {
  assert.equal((await f.request(`/availability?month=${futureMonday().slice(0,7)}&serviceId=consultation`)).status,503);
  assert.equal((await f.book()).status,503);
  assert.equal((await f.store.list()).length,0);
 }finally{await f.close();}
});

test("patient status reflects Google reschedules, meeting-link changes and cancellation",async()=>{
 const f=await fixture({calendar:true});
 try{
  const b=await f.book(),id=b.value.appointment.id;
  await f.login();await f.request(`/admin/appointments/${id}/decision`,"POST",{decision:"approve"});
    assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,"POST",{paymentVerified:true})).status,200);await f.runJobs();
  const date=futureMonday();
  f.providers.getBookingEvent=async()=>({id:"event",start:{dateTime:`${date}T14:15:00+05:30`},end:{dateTime:`${date}T15:05:00+05:30`},hangoutLink:"https://meet.google.com/changed"});
  const moved=await f.request(`/appointments/${id}`,"GET",undefined,f.auth(b));
  assert.equal(moved.status,200);assert.equal(moved.value.appointment.time,"14:15");assert.equal(moved.value.appointment.durationMin,50);assert.equal(moved.value.appointment.meetingUrl,"https://meet.google.com/changed");
  f.providers.getBookingEvent=async()=>null;
  const cancelled=await f.request(`/appointments/${id}`,"GET",undefined,f.auth(b));
  assert.equal(cancelled.value.appointment.status,"cancelled");assert.equal(cancelled.value.appointment.meetingUrl,undefined);
 }finally{await f.close();}
});

test('expired lookup codes are not emailed by delayed jobs',async()=>{
 const f=await fixture();
 try{
  await f.book();
  const challenge=await f.request('/lookup/start','POST',{name:payload().patientName,email:payload().patientEmail,phone:payload().patientPhone});
  assert.equal(challenge.status,202);
  await f.store.db.prepare('UPDATE lookup_codes SET expires=0 WHERE id=?').run(challenge.value.challengeId);
  await f.runJobs();
  assert.equal(f.sent.filter(message=>message[1]==='Your appointment verification code').length,0);
  const job=await f.store.db.prepare("SELECT status FROM jobs WHERE kind='lookup_email'").get();
  assert.equal(job!.status,'done');
 }finally{await f.close();}
});

test('weekly calendar enriches explicit booking events only for authenticated admins',async()=>{
 const f=await fixture({calendar:true});
 try{
  const date=futureMonday();
  assert.equal((await f.request('/admin/calendar?start='+date)).status,401);
  const created=await f.book(),booking=(await f.store.get(created.value.appointment.id))!;
  booking.calendarEventId='owned-event';booking.calendarStatus='synced';booking.status='confirmed';booking.reason='private clinical reason';
  await f.store.put(booking);
  const start={dateTime:`${date}T14:15:00+05:30`},end={dateTime:`${date}T14:35:00+05:30`};
  f.providers.listEvents=async()=>[
   {id:'owned-event',summary:'Online consultation',start,end,hangoutLink:'https://meet.google.com/example'},
   {id:'unrelated-event',summary:'Online consultation',start,end,attendees:[{email:booking.patientEmail}],extendedProperties:{private:{nivaBookingId:booking.id}}},
  ];
  await f.login();
  const result=await f.request('/admin/calendar?start='+date);
  assert.equal(result.status,200);
  const [owned,unrelated]=result.value.events;
  assert.equal(owned.booking.patientName,booking.patientName);
  assert.equal(owned.booking.patientEmail,booking.patientEmail);
  assert.equal(owned.booking.patientPhone,booking.patientPhone);
  assert.equal(owned.booking.referenceNo,booking.referenceNo);
  assert.equal(owned.booking.consultingFor,booking.consultingFor);
  assert.equal(owned.start.dateTime,start.dateTime);
  assert.equal(owned.hangoutLink,'https://meet.google.com/example');
  assert.equal(unrelated.booking,undefined);
  const serialized=JSON.stringify(result.value);
  assert.ok(!serialized.includes(booking.accessHash));
  assert.ok(!serialized.includes('private clinical reason'));
  assert.equal(owned.booking.accessHash,undefined);
  assert.equal(unrelated.attendees,undefined);
 }finally{await f.close();}
});

test('manual payment confirmation is admin-only, requires approval and rejects expired slots',async()=>{
 const f=await fixture({calendar:true});
 try{
  const booking=await f.book(),id=booking.value.appointment.id;
  assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,'POST',{paymentVerified:true},f.auth(booking))).status,401);
  await f.login();
  assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,'POST',{paymentVerified:true})).status,409);
  await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});
  for(const paymentVerified of [false,'true',1,null])assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,'POST',{paymentVerified})).status,400);
  const stored=(await f.store.get(id))!;stored.startMs=Date.now()-60000;await f.store.put(stored);
  assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,'POST',{paymentVerified:true})).status,409);
  assert.equal((await f.store.get(id))!.paymentStatus,'pending');
  assert.equal(f.syncCount(),0);
 }finally{await f.close();}
});

test('stale calendar jobs cannot bypass manual payment verification and can resume after verification',async()=>{
 const f=await fixture({calendar:true});
 try{
  const booking=await f.book(),id=booking.value.appointment.id;
  await f.login();await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});
  await f.store.job('calendar_booking',id,{});
  await f.runJobs();
  assert.equal(f.syncCount(),0);
  assert.equal((await f.store.get(id))!.calendarStatus,'waiting_payment');
  assert.equal((await f.store.get(id))!.meetingUrl,undefined);
  assert.equal((await f.request(`/admin/appointments/${id}/confirm-payment`,'POST',{paymentVerified:true})).status,200);
  await f.runJobs();
  assert.equal(f.syncCount(),1);
  assert.equal((await f.store.get(id))!.calendarStatus,'synced');
 }finally{await f.close();}
});

test('payment emails use therapy pricing and delivery retries do not confirm the appointment',async()=>{
 const f=await fixture({calendar:true});
 try{
  const booking=await f.request('/appointments','POST',{...payload(),serviceId:'couple-therapy',reason:'PRIVATE INTAKE NOTE'},{'Idempotency-Key':randomUUID()});
  const id=booking.value.appointment.id;
  await f.login();await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});
  const deliver=f.providers.sendMail;
  f.providers.sendMail=async()=>{throw new AppError(503,'Email delivery is not configured yet.');};
  await f.runJobs();
  assert.equal(f.syncCount(),0);assert.equal((await f.store.get(id))!.paymentStatus,'pending');
  assert.equal((await f.store.db.prepare("SELECT status FROM jobs WHERE kind='approval_email'").get())!.status,'blocked');
  f.providers.sendMail=deliver;
  await f.request('/admin/jobs/retry','POST',{});await f.runJobs();
  const email=f.sent.find(message=>message[0]===payload().patientEmail && message[1].includes('payment details'));
  assert.match(email[2],/₹4,000 for a 75-minute session/);
  assert.ok(f.sent.every(message=>!message[2].includes('PRIVATE INTAKE NOTE')));
  assert.equal(f.syncCount(),0);
 }finally{await f.close();}
});

test('a delayed approval email never requests payment after admin verification',async()=>{
 const f=await fixture({calendar:true});
 try{
  const booking=await f.book(),id=booking.value.appointment.id;
  await f.login();await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});
  await f.request(`/admin/appointments/${id}/confirm-payment`,'POST',{paymentVerified:true});
  await f.runJobs();
  assert.equal(f.sent.filter(message=>message[1].includes('payment details')).length,0);
  assert.equal(f.sent.filter(message=>message[1]==='Your appointment is confirmed').length,1);
 }finally{await f.close();}
});

test('Razorpay appointment callbacks cannot replace admin payment verification',async()=>{
 const f=await fixture({calendar:true});
 try{
  const booking=await f.book(),id=booking.value.appointment.id;
  await f.login();await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});
  const stored=(await f.store.get(id))!;stored.orderId='order_legacy';await f.store.put(stored);
  const payment={order_id:'order_legacy',id:'pay_legacy',status:'captured',amount:150000,currency:'INR'};
  f.setPayment(payment);
  const event={event:'payment.captured',payload:{payment:{entity:payment}}};
  const signature=createHmac('sha256',config.webhookSecret!).update(JSON.stringify(event)).digest('hex');
  assert.equal((await f.request('/webhooks/razorpay','POST',event,{'x-razorpay-signature':signature})).status,410);
  assert.equal((await f.store.get(id))!.status,'approved');
  assert.equal((await f.store.get(id))!.paymentStatus,'pending');
  assert.equal(f.syncCount(),0);
 }finally{await f.close();}
});

test('a failed doctor copy retries independently without duplicating the client payment email',async()=>{
 const f=await fixture({calendar:true});
 try{
  const booking=await f.book(),id=booking.value.appointment.id;
  await f.login();await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});
  const send=f.providers.sendMail;
  f.providers.sendMail=async(...args)=>{if(args[0]==='drnivajacob@gmail.com' && args[1].startsWith('Copy ·'))throw new AppError(502,'Delivery temporarily unavailable.');await send(...args);};
  await f.runJobs();
  assert.equal(f.sent.filter(message=>message[0]===payload().patientEmail && message[1].includes('payment details')).length,1);
  const copy=await f.store.db.prepare("SELECT status FROM jobs WHERE kind='practice_client_email_copy'").get();assert.equal(copy!.status,'pending');
  f.providers.sendMail=send;await f.store.db.prepare("UPDATE jobs SET next_run=0 WHERE kind='practice_client_email_copy'").run();
  await f.runJobs();await f.runJobs();
  assert.equal(f.sent.filter(message=>message[0]===payload().patientEmail && message[1].includes('payment details')).length,1);
  assert.equal(f.sent.filter(message=>message[0]==='drnivajacob@gmail.com' && message[1].startsWith('Copy ·')).length,1);
  assert.equal(f.syncCount(),0);
 }finally{await f.close();}
});

test('booking validates DOB and language, stores them privately, and keeps DOB out of emails',async()=>{
 const f=await fixture();
 try{
  for(const fields of [{dateOfBirth:undefined},{dateOfBirth:'2026-02-31'},{dateOfBirth:'2999-01-01'},{preferredLanguage:undefined},{preferredLanguage:'invalid-language'}]){
   const result=await f.request('/appointments','POST',{...payload(),...fields},{'Idempotency-Key':randomUUID()});assert.equal(result.status,400);
  }
  const created=await f.book(),id=created.value.appointment.id;
  assert.equal(created.status,201);assert.equal(created.value.appointment.dateOfBirth,'1994-05-17');assert.equal(created.value.appointment.preferredLanguage,'English');
  const raw=await f.store.db.prepare('SELECT data FROM bookings WHERE id=?').get(id);assert.ok(!raw!.data.includes('1994-05-17'));
  assert.equal((await f.request('/admin/appointments')).status,401);await f.login();
  const data=await f.request('/admin/appointments');assert.equal(data.value.appointments[0].dateOfBirth,'1994-05-17');
  await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});await f.runJobs();
  assert.ok(f.sent.every(message=>!message[2].includes('1994-05-17')));
 }finally{await f.close();}
});

test('weekday closures override Google slot templates immediately and reopen without modifying bookings',async()=>{
 const f=await fixture({calendar:true,calendarSlots:true});
 try{
  const date=futureMonday();
  f.providers.listEvents=async()=>[{id:'template',summary:'Niva availability · Consultation',transparency:'transparent',start:{dateTime:`${date}T09:00:00+05:30`},end:{dateTime:`${date}T09:20:00+05:30`}}];
  const syncs:{day:string;closed:boolean}[]=[];f.providers.syncClosedWeekday=async(day,closed)=>{syncs.push({day,closed});};
  assert.equal((await f.request('/admin/availability/weekdays','PUT',{closedWeekdays:['Monday']})).status,401);
  const availability=()=>f.request(`/availability?month=${date.slice(0,7)}&serviceId=consultation`);
  assert.ok((await availability()).value.byDate[date].includes('09:00'));
  await f.login();
  for(const closedWeekdays of [['Bad day'],['Monday','Monday'],'Monday'])assert.equal((await f.request('/admin/availability/weekdays','PUT',{closedWeekdays})).status,400);
  assert.equal((await f.request('/admin/availability/weekdays','PUT',{closedWeekdays:['Monday']})).status,200);
  assert.ok(!(await availability()).value.byDate[date]?.includes('09:00'));
  assert.equal((await f.book()).status,409);
  await f.runJobs();assert.deepEqual(syncs,[{day:'Monday',closed:true}]);
  await f.request('/admin/availability/weekdays','PUT',{closedWeekdays:[]});await f.runJobs();
  assert.ok((await availability()).value.byDate[date].includes('09:00'));
  assert.deepEqual(syncs[1],{day:'Monday',closed:false});
  assert.equal((await f.store.list()).length,0);
 }finally{await f.close();}
});

test('date blocks preserve existing appointments with explicit acknowledgement and remain removable',async()=>{
 const f=await fixture();
 try{
  const created=await f.book(),id=created.value.appointment.id,date=futureMonday();
  await f.login();
  const next=new Date(date+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);
  const input={start:date+'T00:00:00+05:30',end:next.toISOString().slice(0,10)+'T00:00:00+05:30',reason:'Leave'};
  assert.equal((await f.request('/admin/blocks','POST',input)).status,409);
  const block=await f.request('/admin/blocks','POST',{...input,keepExistingAppointments:true});assert.equal(block.status,201);
  assert.equal((await f.store.get(id))!.status,'pending');assert.equal(block.value.block.reason,'Leave');
  const availability=()=>f.request(`/availability?month=${date.slice(0,7)}&serviceId=consultation`);
  assert.ok(!(await availability()).value.byDate[date]?.length);
  await f.request('/admin/blocks/'+block.value.block.id,'DELETE');
  assert.ok((await availability()).value.byDate[date].includes('12:00'));
  assert.equal((await f.store.get(id))!.status,'pending');
 }finally{await f.close();}
});

test('failed weekday Calendar sync keeps the website closed and retries using the latest saved rules',async()=>{
 const f=await fixture();
 try{
  await f.login();f.providers.syncClosedWeekday=async()=>{throw new AppError(503,'Google Calendar is not connected yet.');};
  await f.request('/admin/availability/weekdays','PUT',{closedWeekdays:['Monday']});await f.runJobs();
  assert.deepEqual(await f.store.setting('closedWeekdays'),['Monday']);
  assert.equal((await f.store.db.prepare("SELECT status FROM jobs WHERE kind='weekday_sync'").get())!.status,'blocked');
  await f.request('/admin/availability/weekdays','PUT',{closedWeekdays:[]});
  const applied:boolean[]=[];f.providers.syncClosedWeekday=async(_day,closed)=>{applied.push(closed);};
  await f.request('/admin/jobs/retry','POST',{});await f.runJobs();
  assert.ok(applied.length>=1&&applied.every(value=>value===false));
 }finally{await f.close();}
});

test('payment verification queues one encrypted Sheets snapshot with original IST-log source timestamp',async()=>{
 const f=await fixture({calendar:true});try{
  const entries:any[]=[];f.providers.syncPaymentRegister=async record=>{entries.push(record);};
  assert.equal((await f.request('/admin/payment-register')).status,401);
  const booked=await f.book(),id=booked.value.appointment.id;
  await f.login();await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});
  assert.equal((await f.store.db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE kind='sheets_payment'").get())!.n,0);
  const results=await Promise.all([1,2].map(()=>f.request(`/admin/appointments/${id}/confirm-payment`,'POST',{paymentVerified:true})));
  assert.ok(results.every(r=>r.status===200));
  const b=(await f.store.get(id))!;
  const jobs=await f.store.db.prepare("SELECT * FROM jobs WHERE kind='sheets_payment'").all();assert.equal(jobs.length,1);assert.ok(jobs[0].payload.startsWith('enc:'));
  const snapshot=f.store.decode<any>(jobs[0].payload).booking;
  assert.equal(snapshot.dateOfBirth,'1994-05-17');assert.equal(snapshot.preferredLanguage,'English');assert.equal(snapshot.paymentVerifiedAt,b.paymentVerifiedAt);
  assert.equal(snapshot.accessHash,undefined);assert.equal(snapshot.meetingUrl,undefined);
  await f.runJobs();await f.runJobs();assert.equal(entries.length,1);assert.equal(entries[0].paymentVerifiedAt,b.paymentVerifiedAt);
 }finally{await f.close();}
});

test('Sheets outage preserves verified payment, Calendar confirmation and retryable register snapshot',async()=>{
 const f=await fixture({calendar:true});try{
  f.providers.syncPaymentRegister=async()=>{throw new AppError(503,'The payment register is not connected to Google Sheets yet.');};
  const booked=await f.book(),id=booked.value.appointment.id;await f.login();
  await f.request(`/admin/appointments/${id}/decision`,'POST',{decision:'approve'});await f.request(`/admin/appointments/${id}/confirm-payment`,'POST',{paymentVerified:true});
  await f.runJobs();const b=(await f.store.get(id))!;assert.equal(b.paymentStatus,'paid');assert.equal(b.calendarStatus,'synced');assert.ok(b.meetingUrl);
  const job=(await f.store.db.prepare("SELECT * FROM jobs WHERE kind='sheets_payment'").get())!;assert.equal(job.status,'blocked');
  let logged=0;f.providers.syncPaymentRegister=async record=>{logged++;assert.equal(record.paymentVerifiedAt,b.paymentVerifiedAt);};
  await f.request('/admin/jobs/retry','POST',{});await f.runJobs();assert.equal(logged,1);
  assert.equal((await f.store.db.prepare("SELECT status FROM jobs WHERE kind='sheets_payment'").get())!.status,'done');
 }finally{await f.close();}
});

test('test-booking archive requires authenticated staff and an explicit matching confirmation',async()=>{
 const f=await fixture();
 try {
  const path='/admin/test-bookings/test-id/archive';
  assert.equal((await f.request(path,'POST',{referenceNo:'APT-TEST',confirmation:'ARCHIVE TEST APT-TEST'})).status,401);
  await f.login();
  assert.equal((await f.request(path,'POST',{referenceNo:'APT-TEST'})).status,400);
 } finally {await f.close();}
});


test('Calendar title refresh is staff-only and requires confirmed, payment-verified bookings without new deliveries',async()=>{
 const f=await fixture({calendar:true});
 try {
  const created=await f.book(),id=created.value.appointment.id;
  const path=`/admin/appointments/${id}/calendar-title`;
  assert.equal((await f.request(path,'POST',{})).status,401);
  await f.login();assert.equal((await f.request(path,'POST',{})).status,409);
  const booking=(await f.store.get(id))!;booking.status='confirmed';booking.calendarStatus='synced';booking.manualPaymentRequired=true;booking.calendarEventId='owned-event';booking.meetingUrl='https://meet.google.com/existing';
  await f.store.put(booking);assert.equal((await f.request(path,'POST',{})).status,409);
  booking.paymentStatus='paid';booking.paymentVerifiedAt=new Date().toISOString();await f.store.put(booking);
  let calls=0;f.providers.syncBookingTitle=async b=>{assert.equal(b.patientName,booking.patientName);calls++;return {id:'owned-event',summary:b.patientName+' · '+b.consultingFor,start:{},end:{}};};
  const jobsBefore=await f.store.db.prepare('SELECT * FROM jobs').all();
  const result=await f.request(path,'POST',{});assert.equal(result.status,200);assert.equal(calls,1);assert.equal(result.value.summary,booking.patientName+' · '+booking.consultingFor);
  assert.deepEqual(await f.store.get(id),booking);assert.deepEqual(await f.store.db.prepare('SELECT * FROM jobs').all(),jobsBefore);assert.equal(f.sent.length,0);
 } finally {await f.close();}
});
