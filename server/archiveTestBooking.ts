import { requireValue, type Providers } from './providers';
import { Store } from './store';

// Deliberate staff maintenance, separate from patient cancellation. Keep an
// encrypted recovery record, revoke patient access and prevent queued deliveries.
export async function archiveTestBooking(store:Store,providers:Providers,id:string,reference:string) {
  return store.transaction(async()=>{
    const booking=await store.get(id);
    if(!booking) {
      const archived=await store.db.prepare('SELECT data FROM archived_test_records WHERE id=?').get(id);
      requireValue(archived&&store.decode<any>(archived.data).booking.referenceNo===reference,404,'Booking not found.');
      return {archived:true,referenceNo:reference};
    }
    requireValue(booking.referenceNo===reference,409,'Booking reference does not match.');
    const running=await store.db.prepare("SELECT id FROM jobs WHERE booking_id=? AND status='running' AND lease_until>?").get(id,Date.now());
    requireValue(!running,409,'A delivery is running for this booking. Wait before archiving.');
    // Delete only an app-owned appointment. Failure leaves the active record
    // untouched; a retry also handles a previous Google delete that timed out.
    if(booking.calendarEventId||booking.calendarStatus==='synced')await providers.archiveBookingEvent(booking);
    const archivedAt=new Date().toISOString();
    await store.db.prepare('INSERT INTO archived_test_records VALUES(?,?,?)').run(id,store.encode({booking,archivedAt,reason:'Staff-confirmed test booking'}),archivedAt);
    await store.db.prepare('DELETE FROM jobs WHERE booking_id=?').run(id);
    await store.db.prepare('DELETE FROM access_grants WHERE booking_id=?').run(id);
    for(const row of await store.db.prepare('SELECT id,booking_ids FROM lookup_codes').all()) {
      if(store.decode<string[]>(row.booking_ids).includes(id))await store.db.prepare('DELETE FROM lookup_codes WHERE id=?').run(row.id);
    }
    for(const row of await store.db.prepare('SELECT key,response FROM idempotency').all()) {
      if(store.decode<any>(row.response)?.appointment?.id===id)await store.db.prepare('DELETE FROM idempotency WHERE key=?').run(row.key);
    }
    await store.db.prepare('DELETE FROM bookings WHERE id=?').run(id);
    await store.audit(id,'test_booking_archived');
    return {archived:true,referenceNo:reference};
  });
}

export async function archiveTestRegistration(store:Store,id:string) {
  return store.transaction(async()=>{
    const key='event:'+id;
    const row=await store.db.prepare('SELECT data FROM event_registrations WHERE id=?').get(id);
    if(!row) {
      requireValue(await store.db.prepare('SELECT id FROM archived_test_records WHERE id=?').get(key),404,'Registration not found.');
      return {archived:true};
    }
    const running=await store.db.prepare("SELECT id FROM jobs WHERE booking_id=? AND status='running' AND lease_until>?").get(id,Date.now());
    requireValue(!running,409,'A delivery is running for this registration. Wait before archiving.');
    const archivedAt=new Date().toISOString();
    await store.db.prepare('INSERT INTO archived_test_records VALUES(?,?,?)').run(key,store.encode({registration:store.decode(row.data),archivedAt,reason:'Staff-confirmed test registration'}),archivedAt);
    await store.db.prepare('DELETE FROM jobs WHERE booking_id=?').run(id);
    await store.db.prepare('DELETE FROM event_registrations WHERE id=?').run(id);
    await store.audit(id,'test_registration_archived');
    return {archived:true};
  });
}
