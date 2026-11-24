import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarSlotStarts} from './calendarSlots';
import type {CalendarEvent} from './providers';
const event=(duration:number):CalendarEvent=>({id:'slot',summary:'Niva availability · Session',transparency:'transparent',start:{dateTime:'2026-12-01T12:00:00+05:30'},end:{dateTime:duration===75?'2026-12-01T13:15:00+05:30':'2026-12-01T12:50:00+05:30'}});
test('session slots fit individual or couple durations without offering consultations',()=>{
 assert.deepEqual(calendarSlotStarts([event(50)],'2026-12-01',50,false),['12:00']);
 assert.deepEqual(calendarSlotStarts([event(50)],'2026-12-01',75,false),[]);
 assert.deepEqual(calendarSlotStarts([event(75)],'2026-12-01',75,false),['12:00']);
 assert.deepEqual(calendarSlotStarts([event(75)],'2026-12-01',20,true),[]);
 assert.deepEqual(calendarSlotStarts([{...event(75),status:'cancelled'}],'2026-12-01',50,false),[]);
 assert.deepEqual(calendarSlotStarts([{...event(75),transparency:'opaque'}],'2026-12-01',50,false),[]);
 assert.deepEqual(calendarSlotStarts([{...event(75),summary:'Private event'}],'2026-12-01',50,false),[]);
});
