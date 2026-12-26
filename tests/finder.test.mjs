// Run with node --experimental-strip-types --test tests/finder.test.mjs on Node 22.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarEvent, findSessions, formatTime, midlandsClock, scheduleGroups, weeklySessions } from '../src/lib/finder.ts';

const session = (day, startTime, fields = {}) =>
  ({ day, startTime, type: 'Bootcamp', location: 'Main lot', address: '1 Main St, Columbia, SC', ...fields });
const group = (schedule, name = 'Example', region = 'Columbia') =>
  weeklySessions({ name, region, schedule }, name.toLowerCase());
const saturday = midlandsClock(new Date('2026-12-26T12:15Z'));

test('uses Eastern time and keeps later sessions today, including two on one day', () => {
  assert.equal(saturday.weekday, 6);
  assert.equal(formatTime(saturday.minute), '7:15 AM');
  const results = findSessions(group([
    session('Saturday', '06:30'), session('Saturday', '08:30'), session('Sunday', '05:30'),
  ]), saturday);
  assert.deepEqual(results.map(row => row.label), ['Today', 'Tomorrow', 'Next Sat']);
  assert.equal(results[0].dateText, 'Saturday, Dec 26');
  assert.equal(formatTime(results[0].start - 10), '8:20 AM');
  assert.equal(results[2].dateText, 'Saturday, Jan 2');
});

test('search and directions use the correct session, including a mixed-type workout', () => {
  const weekly = [
    ...group([session('Sunday', '05:00', {type: 'Run', location: 'Market'}),
      session('Tuesday', '05:15', {type: 'Bootcamp / Ruck', location: 'Rocky Creek', zip: '29072',
        city: 'Lexington', latitude: 33.9, longitude: -81.2})], 'Surge', 'Lexington - SC'),
    ...group([session('Monday', '05:30')], 'G.O.A.T.'),
  ];
  assert.equal(findSessions(weekly, saturday).length, 3);
  const [tue] = findSessions(weekly, saturday, {query: '29072 surge', kind: 'Ruck', day: 'Tuesday'});
  assert.equal(tue.location, 'Rocky Creek');
  assert.equal(new URL(tue.mapUrl).searchParams.get('destination'), '33.9,-81.2');
  assert.equal(findSessions(weekly, saturday, {query: 'running', day: 'Tuesday'}).length, 0);
  assert.equal(findSessions(weekly, saturday, {query: 'running'}).length, 1);
  assert.equal(findSessions(weekly, saturday, {query: 'goat Columbia'}).length, 1);
  assert.equal(findSessions(weekly, saturday, {query: 'market'}).length, 1);
});

test('missing fields use address for ZIP and map and never appear falsely nearby', () => {
  const weekly = group([
    session('Saturday', '08:00', {address: '10901 Wilson Blvd, Blythewood SC 29016'}),
    session('Monday', '05:00', {latitude: 34.03, longitude: -81.03}),
    session('Tuesday', '05:00', {latitude: 34, longitude: -81}),
  ]);
  const [first] = findSessions(weekly, saturday, {query:'29016'});
  assert.equal(first.city, 'Blythewood');
  assert.equal(first.miles, null);
  assert.equal(new URL(first.mapUrl).searchParams.get('destination'), first.address);
  const nearby = findSessions(weekly, saturday, {origin: {latitude: 34, longitude: -81}});
  assert.equal(nearby[0].day, 'Tuesday');
  assert.equal(nearby[0].miles, 0);
  assert.equal(nearby[2].miles, null);
});

test('respects future start and inclusive end dates for recurring workouts', () => {
  const weekly = group([
    session('Saturday', '08:00', {endDate: '2026-12-25'}),
    session('Saturday', '08:30', {endDate: '2026-12-26'}),
    session('Saturday', '09:00', {startDate: '2027-01-03T00:00:00Z'}),
    session('Friday', '06:30', {endDate: '2026-12-28'}),
  ]);
  assert.deepEqual(findSessions(weekly, saturday).map(r => r.dateText), ['Saturday, Dec 26', 'Saturday, Jan 9']);
});

test('printed schedules merge matching days, preserving different pins, times, and types', () => {
  const weekly = group([
    session('Sunday', '05:00', {type: 'Run', location: 'Market'}),
    session('Tuesday', '05:15', {startDate: '2026-01-01'}),
    session('Thursday', '05:15', {startDate: '2026-01-03'}),
    session('Friday', '05:15', {latitude: 34, longitude: -81}),
    session('Friday', '05:15', {latitude: 34, longitude: -81.1}),
    session('Saturday', '05:15', {type: 'Run'}),
    session('Saturday', '06:30'),
  ]);
  const groups = scheduleGroups(weekly, saturday.date);
  assert.equal(groups.length, 6);
  assert.deepEqual(groups[1].days, ['Tuesday', 'Thursday']);
  assert.notEqual(groups[2].meeting.mapUrl, groups[3].meeting.mapUrl);
});

test('calendar event uses Eastern offsets on the event day across both DST changes', () => {
  const weekly = group([session('Sunday', '05:00', {endTime: '06:15'})], 'A, B; C');
  for (const [now, start, end] of [
    ['2026-03-07T12:00Z', '20260308T090000Z', '20260308T101500Z'],
    ['2026-10-31T12:00Z', '20261101T100000Z', '20261101T111500Z'],
  ]) {
    const [next] = findSessions(weekly, midlandsClock(new Date(now)));
    const ics = calendarEvent(next, 'https://f3midlands.com/');
    assert.ok(ics.includes('DTSTART:' + start));
    assert.ok(ics.includes('DTEND:' + end));
    assert.ok(ics.includes('SUMMARY:F3 A\\, B\\; C'));
    assert.ok(ics.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  }
});
