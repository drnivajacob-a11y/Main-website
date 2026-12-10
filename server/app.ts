import {paymentRegisterRecord, type PaymentRegisterRecord} from './paymentRegister';
import { archiveTestBooking, archiveTestRegistration } from './archiveTestBooking';
import { PRACTICE_EMAIL, paymentApprovalEmail, paymentApprovalEmailHtml, practiceUpdate, appointmentConfirmationEmail, appointmentConfirmationEmailHtml, consultationReviewEmail, consultationReviewEmailHtml } from './appointmentEmails';
import { calendarSlotStarts, calendarSlotMatches, isCalendarAvailability } from './calendarSlots';
import { apiFirewall } from "./firewall";
import {
  eventRegistrationRoutes,
  completeEventPayment,
  listRegistrations,
  getRegistration,
} from "./eventRegistrations";
import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import { randomUUID, randomInt, timingSafeEqual } from "node:crypto";
import { BOOKING_LANGUAGES, CONSULTATION_CONCERNS, PATIENT_GENDERS, WEEKDAYS } from '../src/data/bookingOptions';
import { SERVICES } from "../src/data/initialData";
import { BOOKING_POLICY_VERSION } from "../src/utils/bookingPolicies";
import type { DayAvailability, PracticeEvent, CalendarPreviewEvent } from "../src/types";
import type { PatientReview } from './reviewRegister';
import { parsePhoneNumberFromString } from "libphonenumber-js";
import {
  Store,
  hash,
  secret,
  publicBooking,
  type Booking,
  type Job,
} from "./store";
import {
  AppError,
  requireValue,
  validHmac,
  createProviders,
  type Config,
  type Providers,
} from "./providers";
type Block = {
  id: string;
  start: string;
  end: string;
  googleEventId?: string;
  reason?: string;
  syncStatus: string;
};
const asyncRoute =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
const dateKey = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ms);
const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const asDate = (date: string, time: string) =>
  new Date(`${date}T${time}:00+05:30`).getTime();
const safeId = (value: unknown) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
const validDate = (date: unknown): date is string =>
  typeof date === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(asDate(date, "12:00")) &&
  dateKey(asDate(date, "12:00")) === date;
const bearer = (req: Request) =>
  req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : "";
export async function createApp(
  config: Config,
  store = new Store(config.databasePath, config.encryptionKey),
  providers: Providers = createProviders(config),
) {
  requireValue(
    config.adminPassword &&
      (!config.production || config.adminPassword.length >= 10),
    500,
    "Set ADMIN_PASSWORD to at least 10 characters in production.",
  );
  await store.ready;
  const app = express();
  app.use(apiFirewall(config.gatewaySecret, config.production));
  app.disable("x-powered-by");
  app.set("trust proxy", false);
  const origin = new URL(config.appUrl).origin;
  async function rate(req: Request, bucket: string, limit = 30) {
    const key = hash(
      `${bucket}:${config.gatewaySecret || ""}:${config.gatewaySecret ? req.get("x-niva-client-ip") : req.socket.remoteAddress}`,
    );
    const now = Date.now();
    await store.transaction(async () => {
      await store.db
        .prepare("DELETE FROM rate_limits WHERE reset_at < ?")
        .run(now);
      const row = await store.db
        .prepare("SELECT count FROM rate_limits WHERE key=?")
        .get(key);
      requireValue(
        !row || Number(row.count) < limit,
        429,
        "Too many attempts. Please try again later.",
      );
      await store.db
        .prepare(
          "INSERT INTO rate_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=rate_limits.count+1",
        )
        .run(key, now + 15 * 60000);
    });
  }
  const admin = asyncRoute(
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const cookie =
          req.headers.cookie
            ?.split(";")
            .map((s) => s.trim())
            .find((s) => s.startsWith("niva_session="))
            ?.slice(13) || "";
        requireValue(
          cookie &&
            (await store.db
              .prepare(
                "SELECT token_hash FROM sessions WHERE token_hash=? AND expires>?",
              )
              .get(hash(cookie), Date.now())),
          401,
          "Please sign in to the admin dashboard.",
        );
        next();
      } catch (error) {
        next(error);
      }
    },
  );
  async function patient(req: Request): Promise<Booking> {
    const id = String(req.params.id);
    const booking = await store.get(id);
    const token = bearer(req);
    const granted =
      token &&
      (await store.db
        .prepare(
          "SELECT booking_id FROM access_grants WHERE token_hash=? AND booking_id=? AND expires>?",
        )
        .get(hash(token), id, Date.now()));
    requireValue(
      booking && token && (hash(token) === booking.accessHash || granted),
      404,
      "Appointment not found or access link is invalid.",
    );
    return booking!;
  }
  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  // Validate signatures against the exact bytes, before JSON parsing or CSRF checks.
  app.post(
    "/api/webhooks/razorpay",
    express.raw({ type: "application/json", limit: "128kb", inflate: false }),
    asyncRoute(async (req, res) => {
      requireValue(
        config.webhookSecret,
        503,
        "Payment webhooks are not configured.",
      );
      requireValue(
        Buffer.isBuffer(req.body) &&
          validHmac(
            req.body,
            req.get("x-razorpay-signature"),
            config.webhookSecret!,
          ),
        401,
        "Invalid webhook signature.",
      );
      let event: any;
      try {
        event = JSON.parse(req.body.toString());
      } catch {
        throw new AppError(400, "Invalid webhook JSON.");
      }
      if (event.event === "payment.captured") {
        const payment = event.payload?.payment?.entity;
        requireValue(
          safeId(payment?.order_id) && safeId(payment?.id),
          400,
          "Invalid payment event.",
        );
        const booking = (await store.list()).find(
          (b) => b.orderId === payment.order_id,
        );
        const registration = booking
          ? undefined
          : (await listRegistrations(store)).find(
              (r) => r.orderId === payment.order_id,
            );
        requireValue(booking || registration, 404, "Unknown order.");
        if (booking) throw new AppError(410, "Appointment payments must be verified by the practice dashboard.");
        const verified = await providers.getPayment(payment.id);
        await completeEventPayment(store, registration!.id, verified);
      }
      res.json({ received: true });
    }),
  );
  app.use(express.json({ limit: "32kb", inflate: false }));
  app.use((req, res, next) => {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin !== origin
    )
      return res.status(403).json({ error: "Request origin is not allowed." });
    next();
  });
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/config", (_req, res) =>
    res.json({
      calendarConnected: providers.calendarConfigured,
      paymentsConnected: providers.paymentConfigured,
      emailConnected: providers.mailConfigured,
      sheetsConnected: providers.sheetsConfigured,
      reviewRegisterConnected: providers.reviewSheetsConfigured,
    }),
  );
  app.post(
    "/api/admin/login",
    asyncRoute(async (req, res, next) => {
      try {
        await rate(req, "login", 10);
        requireValue(
          typeof req.body.password === "string" &&
            req.body.password.length <= 256,
          400,
          "Enter your admin password.",
        );
        const supplied = Buffer.from(hash(req.body.password), "hex");
        requireValue(
          timingSafeEqual(
            supplied,
            Buffer.from(hash(config.adminPassword), "hex"),
          ),
          401,
          "Incorrect admin password.",
        );
        const token = secret();
        await store.db
          .prepare("DELETE FROM sessions WHERE expires<?")
          .run(Date.now());
        await store.db
          .prepare("INSERT INTO sessions VALUES(?,?)")
          .run(hash(token), Date.now() + 8 * 3600000);
        res.cookie("niva_session", token, {
          httpOnly: true,
          secure: config.production,
          sameSite: "strict",
          maxAge: 8 * 3600000,
          path: "/api",
        });
        res.json({ authenticated: true });
      } catch (error) {
        next(error);
      }
    }),
  );
  app.get("/api/admin/session", admin, (_req, res) =>
    res.json({ authenticated: true }),
  );
  app.post(
    "/api/admin/logout",
    asyncRoute(async (req, res) => {
      const token =
        req.headers.cookie
          ?.split(";")
          .map((s) => s.trim())
          .find((s) => s.startsWith("niva_session="))
          ?.slice(13) || "";
      await store.db
        .prepare("DELETE FROM sessions WHERE token_hash=?")
        .run(hash(token));
      res.clearCookie("niva_session", { path: "/api" });
      res.json({ ok: true });
    }),
  );
  type AvailabilitySnapshot = {
    hours: DayAvailability[];
    blocks: Block[];
    bookings: Booking[];
    closedWeekdays: string[];
  };
  async function availabilitySnapshot(): Promise<AvailabilitySnapshot> {
    const [hours, blocks, bookings, closedWeekdays] = await Promise.all([
      store.setting<DayAvailability[]>("hours"),
      store.setting<Block[]>("blocks"),
      store.list(),
      store.setting<string[]>("closedWeekdays"),
    ]);
    return { hours, blocks, bookings, closedWeekdays };
  }
  function availableIn(
    snapshot: AvailabilitySnapshot,
    date: string,
    time: string,
    duration: number,
    excludeId?: string,
  ) {
    const start = asDate(date, time),
      end = start + duration * 60000;
    const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
      weekday: "long",
      timeZone: "UTC",
    });
    const hours = snapshot.hours.find((h) => h.day === day);
    if (snapshot.closedWeekdays.includes(day)) return false;
    if (
      (!(config.calendarSlots && providers.calendarConfigured) && (!hours?.enabled || minutes(time) < minutes(hours.startTime) || minutes(time) + duration > minutes(hours.endTime))) ||
      start < Date.now() + 15 * 60000 ||
      start > Date.now() + 180 * 86400000
    )
      return false;
    if (
      snapshot.blocks.some(
        (b) => Date.parse(b.start) < end && Date.parse(b.end) > start,
      )
    )
      return false;
    return !snapshot.bookings.some(
      (b) =>
        b.id !== excludeId &&
        !["rejected", "cancelled"].includes(b.status) &&
        !(providers.calendarConfigured && b.calendarStatus === "synced") &&
        b.startMs < end &&
        b.endMs > start,
    );
  }
  async function localAvailable(
    date: string,
    time: string,
    duration: number,
    excludeId?: string,
  ) {
    return availableIn(
      await availabilitySnapshot(),
      date,
      time,
      duration,
      excludeId,
    );
  }
  async function externalAvailable(start: number, end: number, serviceId?: string) {
    requireValue(!config.calendarSlots || providers.calendarConfigured,503,"Google Calendar must be connected before calendar-managed slots can be booked.");
    if (!providers.calendarConfigured) return true;
    if (config.calendarSlots) {
      const events = await providers.listEvents(new Date(start).toISOString(),new Date(end).toISOString());
      if (!events.some(event=>calendarSlotMatches(event,start,end,serviceId === "consultation"))) return false;
    }
    return !(await providers.busy(start,end)).length;
  }
  app.get(
    "/api/availability",
    asyncRoute(async (req, res) => {
      await rate(req, "availability", 120);
      requireValue(!config.calendarSlots || providers.calendarConfigured,503,"Google Calendar availability is not connected yet.");
      const month = String(req.query.month || ""),
        service = SERVICES.find((s) => s.id === req.query.serviceId);
      requireValue(
        /^\d{4}-\d{2}$/.test(month) && validDate(month + "-01") && service,
        400,
        "Choose a valid month and service.",
      );
      const start = asDate(month + "-01", "00:00");
      requireValue(
        start > Date.now() - 32 * 86400000 &&
          start < Date.now() + 181 * 86400000,
        400,
        "Month is outside the booking window.",
      );
      const endDate = new Date(month + "-01T12:00:00Z");
      endDate.setUTCMonth(endDate.getUTCMonth() + 1);
      const end = asDate(endDate.toISOString().slice(0, 10), "00:00");
      const busy = providers.calendarConfigured
        ? await providers.busy(start, end)
        : [];
      const events = config.calendarSlots && providers.calendarConfigured
        ? await providers.listEvents(new Date(start).toISOString(),new Date(end).toISOString()) : null;
      const snapshot = await availabilitySnapshot();
      const byDate: Record<string, string[]> = {};
      for (let day = 1; day <= 31; day++) {
        const date = month + "-" + String(day).padStart(2, "0");
        if (!validDate(date)) break;
        byDate[date] = [];
        const times = events ? calendarSlotStarts(events,date,service!.durationMin,service!.id === "consultation")
          : Array.from({length:48},(_,i)=>`${String(Math.floor(i/2)).padStart(2,"0")}:${i%2?"30":"00"}`);
        for (const time of times) {
          const ms = asDate(date,time);
          if (
            availableIn(snapshot, date, time, service!.durationMin) &&
            !busy.some(
              (b) =>
                Date.parse(b.start) < ms + service!.durationMin * 60000 &&
                Date.parse(b.end) > ms,
            )
          )
            byDate[date].push(time);
        }
      }
      res.json({
        byDate,
        source: providers.calendarConfigured
          ? "google-calendar"
          : "application-hours",
        timeZone: "Asia/Kolkata",
      });
    }),
  );
  app.post(
    "/api/appointments",
    asyncRoute(async (req, res) => {
      await rate(req, "bookings", 20);
      requireValue(
        req.body.bookingPolicyVersion === BOOKING_POLICY_VERSION,
        400,
        "Please review the latest booking information and policies before requesting an appointment.",
      );
      const {
        patientName,
        patientEmail,
        patientPhone,
        dateOfBirth,
        preferredLanguage,
        date,
        time,
        serviceId,
        reason = "",
      } = req.body;
      requireValue(
        typeof patientName === "string" &&
          patientName.trim().length > 0 &&
          patientName.length <= 100 &&
          typeof patientEmail === "string" &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patientEmail) &&
          patientEmail.length <= 254,
        400,
        "Enter a valid name and email.",
      );
      requireValue(validDate(dateOfBirth) && dateOfBirth >= "1900-01-01" && dateOfBirth <= dateKey(Date.now()), 400, "Enter a valid date of birth that is not in the future.");
      requireValue(BOOKING_LANGUAGES.includes(preferredLanguage), 400, "Choose your preferred language.");
      const phone =
        typeof patientPhone === "string"
          ? parsePhoneNumberFromString(patientPhone)
          : undefined;
      requireValue(
        phone?.isPossible(),
        400,
        "Enter a valid international phone number.",
      );
      const service = SERVICES.find((s) => s.id === serviceId);
      const rawGender = req.body.patientGender;
      const rawConcerns = req.body.consultationConcerns ?? [];
      requireValue(
        (rawGender === undefined || rawGender === '' || PATIENT_GENDERS.includes(rawGender)) &&
          Array.isArray(rawConcerns) &&
          rawConcerns.length <= CONSULTATION_CONCERNS.length &&
          rawConcerns.every((value: unknown) => CONSULTATION_CONCERNS.some((concern) => concern.value === value)) &&
          new Set(rawConcerns).size === rawConcerns.length,
        400,
        'Choose a valid gender and consultation focus.',
      );
      const patientGender = service?.id === 'consultation' ? (rawGender || undefined) : undefined;
      const consultationConcerns = service?.id === 'consultation' ? rawConcerns as string[] : [];
      requireValue(
        service &&
          validDate(date) &&
          typeof time === "string" &&
          /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) &&
          (config.calendarSlots && providers.calendarConfigured || minutes(time) % 30 === 0) &&
          typeof reason === "string" &&
          reason.length <= 1000,
        400,
        "Choose a valid service, date and time.",
      );
      const key = req.get("Idempotency-Key");
      requireValue(
        key && /^[a-zA-Z0-9_-]{16,100}$/.test(key),
        400,
        "A booking request key is required.",
      );
      const inputHash = hash(
        JSON.stringify([
          patientName,
          patientEmail,
          phone!.number,
          dateOfBirth,
          preferredLanguage,
          patientGender,
          consultationConcerns,
          date,
          time,
          serviceId,
          reason,
          BOOKING_POLICY_VERSION,
        ]),
      );
      const previous = await store.db
        .prepare("SELECT payload_hash,response FROM idempotency WHERE key=?")
        .get(key!);
      if (previous) {
        requireValue(
          previous.payload_hash === inputHash,
          409,
          "This request key has already been used.",
        );
        return res.status(201).json(store.decode(previous.response as string));
      }
      requireValue(
        await externalAvailable(
          asDate(date, time),
          asDate(date, time) + service!.durationMin * 60000,
          service!.id,
        ),
        409,
        "This time is no longer available. Choose another slot.",
      );
      const accessToken = secret();
      const booking: Booking = {
        id: randomUUID(),
        referenceNo: "APT-" + randomUUID().slice(0, 8).toUpperCase(),
        patientName: patientName.trim(),
        patientEmail: patientEmail.trim().toLowerCase(),
        patientPhone: phone!.number,
        dateOfBirth,
        preferredLanguage,
        ...(service!.id === 'consultation' ? {patientGender, consultationConcerns} : {}),
        date,
        time,
        serviceId: service!.id,
        consultingFor: service!.name,
        durationMin: service!.durationMin,
        fee: service!.fee,
        reason,
        bookingPolicyVersion: BOOKING_POLICY_VERSION,
        bookingPolicyAcceptedAt: new Date().toISOString(),
        status: "pending",
        paymentStatus: "pending",
        manualPaymentRequired: true,
        clinicId: "online",
        patientType: "new-patient",
        createdAt: new Date().toISOString(),
        accessHash: hash(accessToken),
        startMs: asDate(date, time),
        endMs: asDate(date, time) + service!.durationMin * 60000,
        calendarStatus: "waiting_approval",
      };
      const response = await store.transaction(async () => {
        const previous = await store.db
          .prepare("SELECT payload_hash,response FROM idempotency WHERE key=?")
          .get(key!);
        if (previous) {
          requireValue(
            previous.payload_hash === inputHash,
            409,
            "This request key has already been used.",
          );
          return store.decode<{
            appointment: ReturnType<typeof publicBooking>;
            accessToken: string;
          }>(previous.response);
        }
        requireValue(
          await localAvailable(date, time, service!.durationMin),
          409,
          "This time is no longer available.",
        );
        const response = { appointment: publicBooking(booking), accessToken };
        await store.put(booking);
        await store.db
          .prepare("INSERT INTO idempotency VALUES(?,?,?)")
          .run(key!, inputHash, store.encode(response));
        await store.audit(booking.id, "request_created");
        await store.job("practice_email", booking.id, { update: "New appointment request awaiting review." }, `practice_requested:${booking.id}`);
        return response;
      });
      res.status(201).json(response);
    }),
  );
  app.get(
    "/api/appointments/:id",
    asyncRoute(async (req, res, next) => {
      try {
        let booking=await patient(req);
        if(providers.calendarConfigured && booking.status === "confirmed" && booking.calendarStatus === "synced") {
          const event=await providers.getBookingEvent(booking);
          await store.transaction(async()=>{
            const current=(await store.get(booking.id))!;
            if(current.status!=="confirmed" || current.calendarStatus!=="synced" || current.calendarEventId!==booking.calendarEventId){booking=current;return;}
            if(!event || event.status==="cancelled"){
              current.status="cancelled";delete current.meetingUrl;
            }else{
              const start=Date.parse(event.start.dateTime||""),end=Date.parse(event.end.dateTime||"");
              if(Number.isFinite(start)&&Number.isFinite(end)&&end>start){
                current.startMs=start;current.endMs=end;current.date=dateKey(start);
                current.time=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(start);
                current.durationMin=Math.round((end-start)/60000);
                if(event.hangoutLink && /^https:\/\/meet\.google\.com\//.test(event.hangoutLink))current.meetingUrl=event.hangoutLink;
                else delete current.meetingUrl;
              }else{
                current.calendarStatus="conflict";delete current.meetingUrl;
              }
            }
            if(JSON.stringify(current)!==JSON.stringify(booking)) {
              await store.put(current);
              await store.job("practice_email", current.id, { update: current.status === "cancelled" ? "Google Calendar appointment cancelled." : "Google Calendar appointment details changed." }, `practice_calendar_changed:${current.id}:${hash(JSON.stringify([current.date,current.time,current.durationMin,current.meetingUrl,current.status])).slice(0,24)}`);
            }
            booking=current;
          });
        }
        res.json({ appointment: publicBooking(booking) });
      } catch (error) {
        next(error);
      }
    }),
  );
  app.post('/api/reviews',asyncRoute(async(req,res)=>{
    await rate(req,'reviews',8);
    requireValue(providers.reviewSheetsConfigured,503,'Private feedback is temporarily unavailable. Please try again later.');
    const token=bearer(req);
    requireValue(/^[A-Za-z0-9_-]{40,80}$/.test(token),401,'This private review link is invalid or expired.');
    const invite=await store.reviewInviteByHash(hash(token));
    requireValue(invite&&invite.expires>Date.now(),401,'This private review link has expired.');
    const booking=await store.get(invite!.bookingId);
    requireValue(booking&&booking.status==='confirmed'&&booking.calendarStatus==='synced'&&booking.serviceId==='consultation'&&booking.endMs<=Date.now(),409,'This review invitation is no longer available.');
    requireValue(!booking!.manualPaymentRequired||(booking!.paymentStatus==='paid'&&!!booking!.paymentVerifiedAt),409,'This appointment is not eligible for a review invitation.');
    const rating=Number(req.body.rating),reviewText=typeof req.body.review==='string'?req.body.review.trim():'';
    requireValue(Number.isInteger(rating)&&rating>=1&&rating<=5,400,'Choose a rating from 1 to 5.');
    requireValue(reviewText.length>=10&&reviewText.length<=2500,400,'Please write between 10 and 2,500 characters.');
    const review:PatientReview={id:randomUUID(),bookingId:booking!.id,referenceNo:booking!.referenceNo,patientName:booking!.patientName,patientEmail:booking!.patientEmail,service:booking!.consultingFor||'Consultation',appointmentStartMs:booking!.startMs,rating,review:reviewText,status:'pending',submittedAt:new Date().toISOString()};
    const saved=await store.transaction(async()=>{
      const existing=await store.getReviewForBooking(booking!.id);
      if(existing)return false;
      const redeemed=await store.deleteReviewInvite(booking!.id,invite!.tokenHash);
      requireValue(redeemed.changes===1,409,'This review invitation has already been used.');
      await store.putReview(review);
      await store.audit(booking!.id,'consultation_review_submitted');
      await store.job('sheets_review',booking!.id,{review},`sheets_review:${review.id}`);
      await store.job('practice_email',booking!.id,{update:'A client has shared private feedback. Review it in the private Google feedback sheet.'},`practice_review:${review.id}`);
      return true;
    });
    res.status(saved?201:200).json({received:true,alreadyReceived:!saved});
  }));
  app.post(
    "/api/lookup/start",
    asyncRoute(async (req, res) => {
      await rate(req, "lookup", 10);
      requireValue(
        providers.mailConfigured,
        503,
        "Email verification is temporarily unavailable. Open your private booking link or contact the practice for help.",
      );
      const { name, email, phone } = req.body;
      requireValue(
        typeof name === "string" &&
          typeof email === "string" &&
          typeof phone === "string" &&
          name.length <= 100 &&
          email.length <= 254 &&
          phone.length <= 30,
        400,
        "Enter your booking details.",
      );
      const normalized = parsePhoneNumberFromString(phone)?.number;
      const ids = (await store.list())
        .filter(
          (b) =>
            b.patientName.toLowerCase() === name.trim().toLowerCase() &&
            b.patientEmail === email.trim().toLowerCase() &&
            b.patientPhone === normalized,
        )
        .map((b) => b.id);
      const id = randomUUID(),
        code = String(randomInt(100000, 1000000));
      await store.db
        .prepare("DELETE FROM lookup_codes WHERE expires<?")
        .run(Date.now());
      await store.db
        .prepare("INSERT INTO lookup_codes VALUES(?,?,?,?,0,?)")
        .run(
          id,
          "",
          store.encode(hash(id + code)),
          Date.now() + 10 * 60000,
          store.encode(ids),
        );
      if (ids.length)
        await store.job(
          "lookup_email",
          "",
          { to: email.trim().toLowerCase(), code, challengeId: id },
          "lookup:" + id,
        );
      res
        .status(202)
        .json({
          challengeId: id,
          message:
            "If the details match a booking, a verification code will be emailed.",
        });
    }),
  );
  app.post(
    "/api/lookup/verify",
    asyncRoute(async (req, res, next) => {
      try {
        await rate(req, "lookup_verify", 20);
        const { challengeId, code } = req.body;
        requireValue(
          typeof challengeId === "string" &&
            typeof code === "string" &&
            /^\d{6}$/.test(code),
          400,
          "Enter the six-digit verification code.",
        );
        const results = await store.transaction(async () => {
          const row = await store.db
            .prepare("SELECT * FROM lookup_codes WHERE id=?")
            .get(challengeId);
          if (
            !row ||
            Number(row.expires) <= Date.now() ||
            Number(row.attempts) >= 5
          )
            return null;
          await store.db
            .prepare("UPDATE lookup_codes SET attempts=attempts+1 WHERE id=?")
            .run(challengeId);
          if (store.decode<string>(row.code_hash) !== hash(challengeId + code))
            return null;
          const results = [];
          for (const id of store.decode<string[]>(row.booking_ids)) {
            const booking = await store.get(id);
            if (!booking) continue;
            const token = secret();
            await store.db
              .prepare("INSERT INTO access_grants VALUES(?,?,?)")
              .run(hash(token), id, Date.now() + 30 * 86400000);
            results.push({
              appointment: publicBooking(booking),
              accessToken: token,
            });
          }
          await store.db
            .prepare("DELETE FROM lookup_codes WHERE id=?")
            .run(challengeId);
          return results;
        });
        requireValue(results, 400, "Verification code is invalid or expired.");
        res.json({ results });
      } catch (error) {
        next(error);
      }
    }),
  );
  app.get(
    "/api/admin/appointments",
    admin,
    asyncRoute(async (_req, res) =>
      res.json({ appointments: (await store.list()).map(publicBooking) }),
    ),
  );
  app.post(
    "/api/admin/test-event-registrations/:id/archive",
    admin,
    asyncRoute(async (req,res)=>{
      const id=String(req.params.id);
      requireValue(safeId(id)&&req.body.confirmation===`ARCHIVE TEST ${id}`,400,'Explicit test-registration confirmation is required.');
      res.json(await archiveTestRegistration(store,id));
    }),
  );
  app.post(
    "/api/admin/test-bookings/:id/archive",
    admin,
    asyncRoute(async (req,res)=>{
      const id=String(req.params.id),reference=req.body.referenceNo;
      requireValue(safeId(id)&&typeof reference==='string'&&/^APT-[A-Z0-9]+$/.test(reference),400,'Enter a valid booking reference.');
      requireValue(req.body.confirmation===`ARCHIVE TEST ${reference}`,400,'Explicit test-booking confirmation is required.');
      res.json(await archiveTestBooking(store,providers,id,reference));
    }),
  );
  app.post(
    "/api/admin/appointments/:id/decision",
    admin,
    asyncRoute(async (req, res) => {
      const { decision } = req.body;
      requireValue(
        ["approve", "decline"].includes(decision),
        400,
        "Choose approve or decline.",
      );
      const id = String(req.params.id);
      await store.transaction(async () => {
        const b = await store.get(id);
        requireValue(b, 404, "Request not found.");
        const status = decision === "approve" ? "approved" : "rejected";
        if (b!.status === status) return;
        requireValue(
          b!.status === "pending",
          409,
          "This request has already been reviewed.",
        );
        requireValue(
          decision !== "approve" || b!.startMs > Date.now(),
          409,
          "The appointment time has passed.",
        );
        b!.status = status;
        if (decision === "approve") {
          b!.manualPaymentRequired = true;
          b!.paymentStatus = "pending";
          b!.calendarStatus = "waiting_payment";
          delete b!.meetingUrl;
        }
        await store.put(b!);
        await store.audit(id, decision);
        if (decision === "approve") {
          await store.job("approval_email", id, {});
          await store.job("practice_email", id, { update: "Request approved. Payment details are queued for the client. Verify the received payment in the dashboard before confirming the appointment." }, `practice_approved:${id}`);
        } else {
          await store.job("decline_email", id, {});
          await store.job("practice_email", id, { update: "Appointment request declined." }, `practice_declined:${id}`);
        }
      });
      res.json({ appointment: publicBooking((await store.get(id))!) });
    }),
  );
  app.post(
    "/api/admin/appointments/:id/confirm-payment",
    admin,
    asyncRoute(async (req, res) => {
      requireValue(req.body.paymentVerified === true, 400, "Verify receipt of the full payment before confirming.");
      const id = String(req.params.id);
      await store.transaction(async () => {
        const booking = await store.get(id);
        requireValue(booking, 404, "Request not found.");
        if (booking!.status === "confirmed" && booking!.paymentStatus === "paid" && booking!.paymentVerifiedAt) return;
        requireValue(booking!.status === "approved" && booking!.calendarStatus === "waiting_payment", 409, "Approve the request before verifying payment.");
        requireValue(booking!.startMs > Date.now(), 409, "The appointment time has passed. Arrange another time before confirming payment.");
        booking!.status = "confirmed";
        booking!.paymentStatus = "paid";
        booking!.manualPaymentRequired = true;
        booking!.paymentVerifiedAt = new Date().toISOString();
        booking!.calendarStatus = "queued";
        await store.put(booking!);
        await store.audit(id, "manual_payment_verified");
        await store.job("sheets_payment", id, {booking:paymentRegisterRecord(booking!)});
        await store.job("calendar_booking", id, {});
        await store.db.prepare("UPDATE jobs SET status='pending',next_run=0,last_error=NULL WHERE kind='calendar_booking' AND booking_id=? AND status IN ('blocked','failed')").run(id);
        await store.job("practice_email", id, { update: "Payment verified by the admin. Calendar confirmation and the Google Meet link are being prepared." }, `practice_payment_verified:${id}`);
      });
      res.json({ appointment: publicBooking((await store.get(id))!) });
    }),
  );
  app.post('/api/admin/appointments/:id/calendar-title',admin,asyncRoute(async(req,res)=>{
    const id=String(req.params.id);
    requireValue(safeId(id),400,'Choose a valid appointment.');
    const event=await store.transaction(async()=>{
      const booking=await store.get(id);
      requireValue(booking,404,'Appointment not found.');
      requireValue(booking!.status==='confirmed'&&booking!.calendarStatus==='synced',409,'Only a confirmed Calendar appointment can be updated.');
      requireValue(!booking!.manualPaymentRequired||(booking!.paymentStatus==='paid'&&!!booking!.paymentVerifiedAt),409,'Verify payment before Calendar confirmation.');
      const event=await providers.syncBookingTitle(booking!);
      await store.audit(id,'calendar_title_updated');
      return event;
    });
    res.json({updated:true,summary:event.summary});
  }));
  app.get("/api/admin/payment-register",admin,asyncRoute(async(_req,res)=>res.json({configured:providers.sheetsConfigured,...(providers.sheetsConfigured?{url:`https://docs.google.com/spreadsheets/d/${config.paymentSpreadsheetId}/edit#gid=${config.paymentSheetId}`}:{})})));
  app.get("/api/admin/review-register",admin,asyncRoute(async(_req,res)=>res.json({configured:providers.reviewSheetsConfigured,...(providers.reviewSheetsConfigured?{url:`https://docs.google.com/spreadsheets/d/${config.reviewSpreadsheetId}/edit#gid=${config.reviewSheetId}`}:{})})));
  app.get(
    "/api/admin/jobs",
    admin,
    asyncRoute(async (_req, res) =>
      res.json({
        jobs: await store.db
          .prepare(
            "SELECT id,kind,booking_id,status,attempts,last_error FROM jobs ORDER BY id DESC LIMIT 100",
          )
          .all(),
      }),
    ),
  );
  app.post(
    "/api/admin/jobs/retry",
    admin,
    asyncRoute(async (_req, res) => {
      await store.db
        .prepare(
          "UPDATE jobs SET status='pending',next_run=0 WHERE status IN ('blocked','failed')",
        )
        .run();
      res.json({ ok: true });
    }),
  );
  app.get(
    "/api/admin/calendar",
    admin,
    asyncRoute(async (req, res) => {
      const start = String(req.query.start || "");
      requireValue(validDate(start), 400, "Choose a valid week start.");
      if (!providers.calendarConfigured)
        return res.json({ connected: false, events: [] });
      const end = asDate(start, "00:00") + 7 * 86400000;
      const events = await providers.listEvents(
        new Date(asDate(start, "00:00")).toISOString(),
        new Date(end).toISOString(),
      );
      const bookingsByEvent = new Map<string, Booking>();
      for (const booking of await store.list()) {
        if (booking.calendarEventId) bookingsByEvent.set(booking.calendarEventId, booking);
        bookingsByEvent.set('b'+booking.id.replaceAll('-',''), booking);
      }
      const preview: CalendarPreviewEvent[] = events.filter(event=>!isCalendarAvailability(event)).map(event=>{
        // Match explicit event identities, never a patient's email or a coincident time.
        const booking=bookingsByEvent.get(event.id);
        return {
          id:event.id,summary:event.summary,start:event.start,end:event.end,htmlLink:event.htmlLink,hangoutLink:event.hangoutLink,
          isBlocked:!!(event.extendedProperties?.private?.nivaBlockId || event.extendedProperties?.private?.nivaClosedWeekday),
          ...(booking?{booking:{referenceNo:booking.referenceNo,patientName:booking.patientName,patientEmail:booking.patientEmail,patientPhone:booking.patientPhone,dateOfBirth:booking.dateOfBirth,preferredLanguage:booking.preferredLanguage,patientGender:booking.patientGender,consultationConcerns:booking.consultationConcerns,consultingFor:booking.consultingFor,durationMin:booking.durationMin,fee:booking.fee,status:booking.status,calendarStatus:booking.calendarStatus}}:{}),
        };
      });
      res.json({
        connected: true,
        events: preview,
        closedWeekdays: await store.setting("closedWeekdays"),
        blocks: (await store.setting<Block[]>("blocks")).map(block=>({start:block.start,end:block.end})),
        updatedAt: new Date().toISOString(),
      });
    }),
  );
  // A single optional event/community feature. Drafts never reach the public endpoint.
  const eventReady = (event: PracticeEvent) =>
    !!(
      event.heading.trim() &&
      event.description.trim() &&
      event.details.trim()
    );
  app.get(
    "/api/events",
    asyncRoute(async (_req, res) => {
      const event = await store.setting<PracticeEvent>("event");
      res.json({ event: event.enabled ? event : null });
    }),
  );
  app.get(
    "/api/admin/event",
    admin,
    asyncRoute(async (_req, res) =>
      res.json({ event: await store.setting("event") }),
    ),
  );
  app.put(
    "/api/admin/event",
    admin,
    asyncRoute(async (req, res, next) => {
      try {
        const { heading, description, details, price, kind } = req.body;
        requireValue(
          typeof heading === "string" &&
            heading.length <= 120 &&
            typeof description === "string" &&
            description.length <= 3000 &&
            typeof details === "string" &&
            details.length <= 3000 &&
            typeof price === "number" &&
            Number.isFinite(price) &&
            price >= 0 &&
            price <= 1000000 &&
            Math.abs(price * 100 - Math.round(price * 100)) < 0.000001 &&
            ["event", "community"].includes(kind),
          400,
          "Enter valid event fields and a price with up to two decimal places.",
        );
        const event = await store.transaction(async () => {
          const event: PracticeEvent = {
            heading: heading.trim(),
            description: description.trim(),
            details: details.trim(),
            price,
            kind,
            enabled: (await store.setting<PracticeEvent>("event")).enabled,
            updatedAt: new Date().toISOString(),
          };
          requireValue(
            !event.enabled || eventReady(event),
            400,
            "Published events need a heading, description and details.",
          );
          await store.setSetting("event", event);
          await store.audit("event-settings", "event_updated");
          return event;
        });
        res.json({ event });
      } catch (error) {
        next(error);
      }
    }),
  );
  app.patch(
    "/api/admin/event/visibility",
    admin,
    asyncRoute(async (req, res, next) => {
      try {
        requireValue(
          typeof req.body.enabled === "boolean",
          400,
          "Choose whether the event should be visible.",
        );
        const event = await store.transaction(async () => {
          const event = await store.setting<PracticeEvent>("event");
          requireValue(
            !req.body.enabled || eventReady(event),
            400,
            "Save a heading, description and details before turning this on.",
          );
          event.enabled = req.body.enabled;
          event.updatedAt = new Date().toISOString();
          await store.setSetting("event", event);
          await store.audit(
            "event-settings",
            event.enabled ? "event_published" : "event_hidden",
          );
          return event;
        });
        res.json({ event });
      } catch (error) {
        next(error);
      }
    }),
  );
  app.get(
    "/api/admin/availability",
    admin,
    asyncRoute(async (_req, res) =>
      res.json({
        hours: await store.setting("hours"),
        blocks: await store.setting("blocks"),
        closedWeekdays: await store.setting("closedWeekdays"),
      }),
    ),
  );
  app.put(
    "/api/admin/availability/weekdays",
    admin,
    asyncRoute(async (req, res) => {
      const days = req.body.closedWeekdays;
      requireValue(Array.isArray(days) && days.length <= 7 && new Set(days).size === days.length && days.every(day=>WEEKDAYS.includes(day)),400,"Choose valid weekdays to block.");
      const closedWeekdays=WEEKDAYS.filter(day=>days.includes(day));
      await store.transaction(async()=>{
        const previous=await store.setting<string[]>("closedWeekdays");
        await store.setSetting("closedWeekdays",closedWeekdays);
        for(const day of WEEKDAYS) if(previous.includes(day)!==closedWeekdays.includes(day)) {
          await store.job("weekday_sync",day,{},`weekday_sync:${day}:${randomUUID()}`);
        }
        await store.audit("availability","closed_weekdays_updated");
      });
      res.json({closedWeekdays,calendarSync:"queued"});
    }),
  );
  app.put(
    "/api/admin/availability",
    admin,
    asyncRoute(async (req, res, next) => {
      try {
        const hours = req.body.hours;
        const validTime = (value: unknown) =>
          typeof value === "string" &&
          /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
        const names = [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
          "Sunday",
        ];
        requireValue(
          Array.isArray(hours) &&
            hours.length === 7 &&
            new Set(hours.map((h) => h.day)).size === 7 &&
            hours.every(
              (h) =>
                names.includes(h.day) &&
                typeof h.enabled === "boolean" &&
                validTime(h.startTime) &&
                validTime(h.endTime) &&
                h.startTime < h.endTime,
            ),
          400,
          "Supply seven valid day schedules.",
        );
        await store.setSetting(
          "hours",
          hours.map((h: DayAvailability) => ({
            day: h.day,
            enabled: h.enabled,
            startTime: h.startTime,
            endTime: h.endTime,
            clinicId: "online",
            slotDurationMin: 30,
          })),
        );
        res.json({
          ok: true,
          syncMode: "application-hours",
          message:
            "Custom booking hours updated. Google Appointment Schedule hours must be edited in Google.",
        });
      } catch (error) {
        next(error);
      }
    }),
  );
  app.post(
    "/api/admin/blocks",
    admin,
    asyncRoute(async (req, res, next) => {
      try {
        const start = Date.parse(req.body.start),
          end = Date.parse(req.body.end);
        requireValue(
          Number.isFinite(start) &&
            Number.isFinite(end) &&
            end > start &&
            start >= asDate(dateKey(Date.now()), "00:00") && end > Date.now() &&
            end - start <= 366 * 86400000,
          400,
          "Choose a valid interval starting today or later.",
        );
        requireValue(req.body.reason === undefined || (typeof req.body.reason === "string" && req.body.reason.length <= 120),400,"Keep the block label under 120 characters.");
        const block: Block = {
          id: randomUUID(),
          start: new Date(start).toISOString(),
          end: new Date(end).toISOString(),
          syncStatus: "queued",
          reason: req.body.reason?.trim() || "Time off",
        };
        await store.transaction(async () => {
          requireValue(
            req.body.keepExistingAppointments === true || !(await store.list()).some(
              (b) =>
                !["rejected", "cancelled"].includes(b.status) &&
                b.startMs < end &&
                b.endMs > start,
            ),
            409,
            "This block overlaps an appointment request.",
          );
          await store.setSetting("blocks", [
            ...(await store.setting<Block[]>("blocks")),
            block,
          ]);
          await store.job("block_sync", block.id, { block });
        });
        res.status(201).json({ block });
      } catch (error) {
        next(error);
      }
    }),
  );
  app.delete(
    "/api/admin/blocks/:id",
    admin,
    asyncRoute(async (req, res, next) => {
      try {
        await store.transaction(async () => {
          const blocks = await store.setting<Block[]>("blocks"),
            block = blocks.find((b) => b.id === req.params.id);
          requireValue(block, 404, "Block not found.");
          await store.setSetting(
            "blocks",
            blocks.filter((b) => b.id !== block!.id),
          );
          await store.job("block_delete", block!.id, { block });
        });
        res.json({ ok: true });
      } catch (error) {
        next(error);
      }
    }),
  );
  app.post(
    "/api/appointments/:id/payment/order",
    asyncRoute(async (req, res) => {
      await patient(req);
      throw new AppError(410, "Pay using the bank or UPI details in your approval email. The practice verifies payment manually.");
    }),
  );
  app.post(
    "/api/appointments/:id/payment/verify",
    asyncRoute(async (req) => {
      await patient(req);
      throw new AppError(410, "Payment receipt must be verified by the practice dashboard.");
    }),
  );
  app.use(
    "/api",
    eventRegistrationRoutes({ store, providers, config, admin, rate }),
  );
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Endpoint not found." }),
  );
  app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
    res
      .status(
        error instanceof AppError
          ? error.status
          : [400, 413, 415].includes(error.status)
            ? error.status
            : 500,
      )
      .json({
        error:
          error instanceof AppError
            ? error.message
            : error.status === 400
              ? "Invalid request body."
              : error.status === 413
                ? "Request body is too large."
                : error.status === 415
                  ? "Unsupported request encoding."
                  : "The request could not be completed. Please try again.",
      });
  });
  async function runJobs() {
    const deadline = Date.now() + 35_000;
    for (let count = 0; count < 20 && Date.now() < deadline; count++) {
      const job = await store.claimJob();
      if (!job) break;
      try {
      let payload = store.decode<any>(job.payload);
      let b = await store.get(job.bookingId);
        if (job.kind === "calendar_booking") {
          requireValue(
            b?.status === "confirmed",
            409,
            "Admin approval is required before calendar confirmation.",
          );
          requireValue(!b!.manualPaymentRequired || (b!.paymentStatus === "paid" && !!b!.paymentVerifiedAt), 409, "Admin payment verification is required before calendar confirmation.");
          requireValue(b!.startMs > Date.now(), 409, "The appointment time has passed. Staff review is required before calendar confirmation.");
          const event = await providers.syncBooking(b!);
          requireValue(event.hangoutLink && /^https:\/\/meet\.google\.com\//.test(event.hangoutLink), 502, "Google Meet link is still being generated. Calendar synchronization will retry.");
          await store.transaction(async () => {
            const fresh = (await store.get(job.bookingId))!;
            requireValue(fresh.status === "confirmed" && (!fresh.manualPaymentRequired || (fresh.paymentStatus === "paid" && !!fresh.paymentVerifiedAt)), 409, "Appointment is no longer eligible for confirmation.");
            fresh.calendarEventId = event.id;
            fresh.calendarStatus = "synced";
            fresh.meetingUrl = event.hangoutLink;
            await store.put(fresh);
            await store.job("confirmation_email", fresh.id, {});
            if(fresh.serviceId==='consultation'){
              const reviewReminderAt=fresh.endMs+24*60*60*1000;
              await store.job('review_request_email',fresh.id,{},`review_request:${fresh.id}`,reviewReminderAt);
            }
            await store.job("practice_email", fresh.id, { update: "Appointment confirmed in Google Calendar. The Google Meet link is ready and the client confirmation email is queued." }, `practice_confirmed:${fresh.id}`);
          });
        } else if (job.kind === 'review_request_email') {
          if(!b||b.status!=='confirmed'||b.calendarStatus!=='synced'||b.serviceId!=='consultation'||(b.manualPaymentRequired&&(b.paymentStatus!=='paid'||!b.paymentVerifiedAt))){await store.finishJob(job,'done');continue;}
          if(!providers.reviewSheetsConfigured||!providers.mailConfigured){await store.finishJob(job,'pending',Date.now()+6*60*60*1000,'Review email or private review register is not configured.');continue;}
          const event=await providers.getBookingEvent(b);
          if(!event||event.status==='cancelled'){
            await store.transaction(async()=>{const current=await store.get(job.bookingId);if(current?.status==='confirmed'){current.status='cancelled';delete current.meetingUrl;await store.put(current);await store.audit(current.id,'calendar_cancelled_before_review');}});
            await store.finishJob(job,'done');continue;
          }
          const actualStart=Date.parse(event.start.dateTime||''),actualEnd=Date.parse(event.end.dateTime||'');
          requireValue(Number.isFinite(actualStart)&&Number.isFinite(actualEnd)&&actualEnd>actualStart,409,'The confirmed Calendar appointment needs review before its feedback reminder can be sent.');
          if(actualStart!==b.startMs||actualEnd!==b.endMs){
            b.startMs=actualStart;b.endMs=actualEnd;b.date=dateKey(actualStart);
            b.time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(actualStart);
            b.durationMin=Math.round((actualEnd-actualStart)/60000);
            await store.put(b);
          }
          const dueAt=b.endMs+24*60*60*1000;
          if(Date.now()<dueAt){await store.deferJob(job,dueAt);continue;}
          if(await store.getReviewForBooking(b.id)){await store.finishJob(job,'done');continue;}
          if(typeof payload.reviewToken!=='string'){
            payload={...payload,reviewToken:secret()};
            await store.transaction(async()=>{
              await store.createReviewInvite({bookingId:b!.id,tokenHash:hash(payload.reviewToken),expires:Date.now()+90*24*60*60*1000,createdAt:new Date().toISOString()});
              await store.updateJobPayload(job,payload);
            });
          }
          const reviewUrl=`${config.appUrl.replace(/\/$/,'')}/review#token=${payload.reviewToken}`;
          await providers.sendMail(b.patientEmail,'A gentle invitation to share feedback',consultationReviewEmail(b,reviewUrl),`niva-review-${job.id}`,consultationReviewEmailHtml(b,reviewUrl));
          await store.finishJob(job,'done');
          continue;
        } else if (job.kind === "sheets_payment") {
          const record=payload.booking as PaymentRegisterRecord;
          requireValue(record?.id===job.bookingId && record.paymentStatus==='paid' && !!record.paymentVerifiedAt,409,'The payment register record needs staff review.');
          // Serialize across Vercel instances; provider retry tags prevent duplicate
          // rows if Google committed before a timeout or a worker restarted.
          await store.transaction(async()=>{await providers.syncPaymentRegister(record);await store.finishJob(job,"done");});
          continue;
        } else if (job.kind === 'sheets_review') {
          const review=payload.review as PatientReview;
          requireValue(review?.id&&review.bookingId===job.bookingId&&review.status==='pending',409,'The review register record needs staff review.');
          await store.transaction(async()=>{await providers.syncPatientReview(review);await store.finishJob(job,'done');});
          continue;
        } else if (job.kind === "weekday_sync") {
          await store.transaction(async()=>{
            const closed=await store.setting<string[]>("closedWeekdays");
            await providers.syncClosedWeekday(job.bookingId,closed.includes(job.bookingId),dateKey(Date.now()));
          });
        } else if (job.kind === "block_sync" || job.kind === "block_delete") {
          await store.transaction(async () => {
            const blocks = await store.setting<Block[]>("blocks");
            if (
              job.kind === "block_delete" ||
              blocks.some((block) => block.id === job.bookingId)
            )
              await providers.syncBlock(
                payload.block,
                job.kind === "block_delete",
              );
            await store.setSetting(
              "blocks",
              blocks.map((block) =>
                block.id === job.bookingId
                  ? { ...block, syncStatus: "synced" }
                  : block,
              ),
            );
          });
        } else if (job.kind === "event_registration_email") {
          const r = await getRegistration(store, job.bookingId);
          requireValue(
            r?.status === "registered",
            409,
            "Event registration is not confirmed.",
          );
          await providers.sendMail(
            r!.email,
            "Your event registration is confirmed",
            `You are registered for ${r!.event.heading}.\n\n${r!.event.details}\n\nReference: ${r!.referenceNo}`,
            "niva-event-" + job.id,
          );
        } else {
          let to = b?.patientEmail || payload.to,
            subject = "",
            text = "",
            html: string | undefined;
          if (job.kind === "lookup_email") {
            const challenge = payload.challengeId ? await store.db.prepare("SELECT expires FROM lookup_codes WHERE id=?").get(payload.challengeId) : null;
            // Do not deliver old verification codes after setup/retry or redemption.
            if (!challenge || Number(challenge.expires) <= Date.now()) {
              await store.finishJob(job, "done");
              continue;
            }
            subject = "Your appointment verification code";
            text = `Your code is ${payload.code}. It expires in 10 minutes. If you did not request it, ignore this email.`;
          } else if (job.kind === "practice_client_email_copy") {
            requireValue(b && typeof payload.subject === "string" && typeof payload.text === "string", 400, "Invalid email copy.");
            to = PRACTICE_EMAIL;
            subject = `Copy · ${b!.referenceNo} · ${payload.subject}`;
            text = payload.text;
            html = payload.html;
          } else if (job.kind === "practice_email") {
            requireValue(b, 404, "Appointment not found.");
            to = PRACTICE_EMAIL;
            subject = `Appointment update · ${b!.referenceNo}`;
            text = practiceUpdate(b!, payload.update, config.appUrl);
          } else if (job.kind === "approval_email") {
            if (!b || b.status !== "approved" || b.paymentStatus !== "pending") { await store.finishJob(job, "done"); continue; }
            requireValue(b.startMs > Date.now(), 409, "The approved appointment time has passed. Review before requesting payment.");
            subject = "Your appointment request is approved — payment details";
            text = paymentApprovalEmail(b);
            html = paymentApprovalEmailHtml(b, config.appUrl);
          } else if (job.kind === "decline_email") {
            subject = "Update on your appointment request";
            text =
              "Your requested appointment time was not approved. Please contact the practice or request another time.";
          } else if (job.kind === "confirmation_email") {
            requireValue(b?.status === "confirmed" && b.calendarStatus === "synced" && b.meetingUrl?.startsWith("https://meet.google.com/"), 409, "Calendar confirmation and a Google Meet link are required before sending confirmation.");
            requireValue(!b!.manualPaymentRequired || (b!.paymentStatus === "paid" && !!b!.paymentVerifiedAt), 409, "Payment verification is required before sending confirmation.");
            subject = "Your appointment is confirmed";
            text = appointmentConfirmationEmail(b!);
            html = appointmentConfirmationEmailHtml(b!);
          } else throw new AppError(400, "Unknown job.");
          await providers.sendMail(to, subject, text, "niva-job-" + job.id, html);
          // Separate, encrypted copy jobs retry without re-sending the client's mail.
          // Never copy verification codes, private status-access credentials or unrelated notifications.
          if (["approval_email", "confirmation_email"].includes(job.kind) && to.toLowerCase() !== PRACTICE_EMAIL) {
            await store.transaction(async () => {
              await store.job("practice_client_email_copy", job.bookingId, { subject, text, html }, `practice_copy:${job.kind}:${job.bookingId}`);
              await store.finishJob(job, "done");
            });
            continue;
          }
        }
        await store.finishJob(job, "done");
      } catch (error) {
        const e = error as AppError;
        const blocked = e.status === 503 || e.status === 409;
        await store.finishJob(
          job,
          blocked ? "blocked" : job.attempts >= 7 ? "failed" : "pending",
          Date.now() + Math.min(3600000, 30000 * 2 ** job.attempts),
          e instanceof AppError
            ? e.message
            : "Provider temporarily unavailable.",
        );
        if (job.kind !== "practice_email" && job.kind !== "lookup_email" && (blocked || job.attempts >= 7)) {
          const booking = await store.get(job.bookingId);
          if (booking) await store.job("practice_email", booking.id, { update: `Delivery needs attention: ${job.kind.replaceAll("_", " ")}. Check Connected services and pending jobs in the dashboard.` }, `practice_delivery_issue:${job.id}`);
        }
        if (e.status === 409 && job.kind === "calendar_booking") {
          await store.transaction(async () => {
            const b = (await store.get(job.bookingId))!;
            if (!b || b.status !== "confirmed" || (b.manualPaymentRequired && (b.paymentStatus !== "paid" || !b.paymentVerifiedAt))) return;
            b.calendarStatus = "conflict";
            delete b.meetingUrl;
            await store.put(b);
            await store.job("practice_email", b.id, { update: "Calendar confirmation needs attention. The requested time conflicts with Google Calendar or is no longer eligible. No appointment confirmation or Meet link has been sent." }, `practice_calendar_conflict:${b.id}`);
          });
        }
      }
    }
  }
  return { app, store, runJobs };
}
