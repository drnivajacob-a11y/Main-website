import test from 'node:test';
import assert from 'node:assert/strict';
import {Store,type Booking} from './store';
import {archiveTestBooking,archiveTestRegistration} from './archiveTestBooking';
import {createProviders,AppError} from './providers';
const config={production:false,appUrl:'http://localhost:3000',adminPassword:'test-password-long',databasePath:':memory:'};
const sample=(id:string)=>({id,referenceNo:'APT-'+id,patientName:'Test',patientEmail:'test@example.com',accessHash:id,startMs:100,endMs:200,calendarStatus:'synced',calendarEventId:'b'+id,status:'confirmed'} as Booking);
test('test cleanup preserves encrypted recovery, revokes access and removes only selected booking deliveries',async()=>{
 const store=new Store(':memory:');await store.ready;
 try {
  const booking=sample('A123');await store.put(booking);await store.put(sample('B456'));
  await store.job('confirmation_email',booking.id,{});await store.job('confirmation_email','B456',{});
  await store.db.prepare('INSERT INTO access_grants VALUES(?,?,?)').run('grant',booking.id,Date.now()+60000);
  await store.db.prepare('INSERT INTO lookup_codes VALUES(?,?,?,?,?,?)').run('lookup','',store.encode('hash'),Date.now()+60000,0,store.encode([booking.id]));
  await store.db.prepare('INSERT INTO idempotency VALUES(?,?,?)').run('request','hash',store.encode({appointment:{id:booking.id},accessToken:'private'}));
  const hours=await store.setting('hours');let deleted=0;
  const providers={...createProviders(config),archiveBookingEvent:async(b:Booking)=>{assert.equal(b.id,booking.id);deleted++;}};
  await archiveTestBooking(store,providers,booking.id,booking.referenceNo);
  assert.equal(await store.get(booking.id),undefined);assert.equal((await store.list()).length,1);
  const archived=await store.db.prepare('SELECT data FROM archived_test_records WHERE id=?').get(booking.id);
  assert.ok(archived!.data.startsWith('enc:'));assert.deepEqual(store.decode<any>(archived!.data).booking,booking);
  for(const table of ['access_grants','lookup_codes','idempotency'])assert.equal((await store.db.prepare('SELECT * FROM '+table).all()).length,0);
  assert.deepEqual((await store.db.prepare('SELECT booking_id FROM jobs').all()).map(r=>r.booking_id),['B456']);
  assert.deepEqual(await store.setting('hours'),hours);
  await archiveTestBooking(store,providers,booking.id,booking.referenceNo);assert.equal(deleted,1);
 } finally {await store.close();}
});
test('test cleanup fails closed on reference mismatch, active delivery or Google failure',async()=>{
 const store=new Store(':memory:');await store.ready;
 try {
  const b=sample('A123');await store.put(b);let calls=0;
  const providers={...createProviders(config),archiveBookingEvent:async()=>{calls++;throw new AppError(502,'Provider unavailable.');}};
  await assert.rejects(archiveTestBooking(store,providers,b.id,'APT-WRONG'),/reference/);assert.equal(calls,0);
  await store.job('confirmation_email',b.id,{});await store.claimJob();
  await assert.rejects(archiveTestBooking(store,providers,b.id,b.referenceNo),/running/);assert.equal(calls,0);
  await store.db.prepare("UPDATE jobs SET status='done'").run();
  await assert.rejects(archiveTestBooking(store,providers,b.id,b.referenceNo),/Provider/);
  assert.ok(await store.get(b.id));assert.equal((await store.db.prepare('SELECT * FROM archived_test_records').all()).length,0);
 } finally {await store.close();}
});

test('event test-registration cleanup removes only the selected registration and preserves recovery',async()=>{
 const store=new Store(':memory:');await store.ready;
 try {
  for(const id of ['test-event','keep-event'])await store.db.prepare('INSERT INTO event_registrations VALUES(?,?)').run(id,store.encode({id,name:'Test',accessHash:'private'}));
  await archiveTestRegistration(store,'test-event');await archiveTestRegistration(store,'test-event');
  assert.deepEqual((await store.db.prepare('SELECT id FROM event_registrations').all()).map(r=>r.id),['keep-event']);
  const row=await store.db.prepare('SELECT data FROM archived_test_records WHERE id=?').get('event:test-event');
  assert.ok(row!.data.startsWith('enc:'));assert.equal(store.decode<any>(row!.data).registration.id,'test-event');
 } finally {await store.close();}
});
