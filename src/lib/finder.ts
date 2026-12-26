import type { AoListing } from './seo';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MINUTE = 60_000;
const DAY = MINUTE * 1440;
const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});
const dateLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric',
});
const shortDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

// Store local calendar dates as UTC midnights for arithmetic. Adding a day then
// means moving one square on the calendar, including on 23- and 25-hour days.
export function midlandsClock(now = new Date()) {
  const parts = Object.fromEntries(eastern.formatToParts(now).map(part => [part.type, +part.value]));
  const date = Date.UTC(parts.year, parts.month - 1, parts.day);
  return { date, weekday: new Date(date).getUTCDay(), minute: parts.hour * 60 + parts.minute };
}

function minutes(value?: string) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(value || '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function formatTime(minute: number) {
  const m = (minute + 1440) % 1440;
  return (Math.floor(m / 60) % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (m >= 720 ? ' PM' : ' AM');
}

export function workoutTypes(kind: string) {
  return kind.split('/').map(type => type.trim()).filter(Boolean);
}

function calendarDate(value?: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const date = Date.parse(value.slice(0, 10));
  return Number.isFinite(date) ? date : null;
}

// Only serialize fields needed on the homepage. Location, type and directions
// belong to this particular session, never to the first event at the AO.
export function weeklySessions(ao: AoListing, slug: string) {
  return (ao.schedule || []).flatMap(slot => {
    const start = minutes(slot.startTime);
    if (start === null || !slot.day || !DAYS.includes(slot.day)) return [];
    const address = slot.address || slot.streetAddress || '';
    const city = slot.city || address.match(/,\s*([^,]+?),?\s+SC(?:\s+\d{5})?$/i)?.[1] || '';
    const latitude = slot.latitude ?? null;
    const longitude = slot.longitude ?? null;
    const destination = latitude != null && longitude != null ? latitude + ',' + longitude : address;
    const mapUrl = slot.mapUrl?.startsWith('https://www.google.com/maps/')
      ? slot.mapUrl
      : destination ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination) : '';
    return [{
      name: ao.name, slug, region: ao.region, city, zip: slot.zip || '', address,
      location: slot.location || '', latitude, longitude, mapUrl,
      day: slot.day, type: slot.type || ao.type, startTime: slot.startTime, endTime: slot.endTime,
      firstDate: calendarDate(slot.startDate), lastDate: calendarDate(slot.endDate),
      start, end: minutes(slot.endTime),
    }];
  });
}

export type Session = ReturnType<typeof weeklySessions>[number];
type Point = {latitude: number; longitude: number};

/** Group identical meetings on an AO's printed weekly schedule only. */
export function scheduleGroups(weekly: Session[], today = midlandsClock().date) {
  const groups = new Map<string, {meeting: Session; days: string[]}>();
  for (const meeting of weekly) {
    const {slug, start, end, type, location, address, city, zip, latitude, longitude, mapUrl, firstDate, lastDate} = meeting;
    if (lastDate !== null && lastDate < today) continue;
    const key = JSON.stringify([slug, start, end, type, location, address, city, zip, latitude, longitude, mapUrl,
      firstDate !== null && firstDate > today ? firstDate : null, lastDate]);
    const group = groups.get(key) || {meeting, days: [] as string[]};
    if (!group.days.includes(meeting.day)) group.days.push(meeting.day);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function distance(origin: Point, session: Session) {
  if (session.latitude == null || session.longitude == null) return null;
  const rad = Math.PI / 180;
  const a = Math.sin((session.latitude - origin.latitude) * rad / 2) ** 2 +
    Math.cos(origin.latitude * rad) * Math.cos(session.latitude * rad) *
    Math.sin((session.longitude - origin.longitude) * rad / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function normalize(text: string) {
  return text.toLowerCase().replace(/[.’']/g, '').replace(/\b(ruck|run)n?ing\b/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export function findSessions(
  weekly: Session[], clock: ReturnType<typeof midlandsClock>,
  { query = '', day = '', kind = '', origin }: { query?: string; day?: string; kind?: string; origin?: Point } = {},
) {
  const words = normalize(query).split(/\s+/);
  return weekly.filter(session => {
    if (day && day !== session.day) return false;
    if (kind && !workoutTypes(session.type).includes(kind)) return false;
    const text = normalize([session.name, session.day, session.region, session.city, session.zip,
      session.address, session.location, session.type].join(' '));
    return words.every(word => text.includes(word));
  }).flatMap(session => {
    let offset = (DAYS.indexOf(session.day) - clock.weekday + 7) % 7;
    if (offset === 0 && session.start < clock.minute) offset = 7;
    if (session.firstDate != null && clock.date + offset * DAY < session.firstDate) {
      offset += 7 * Math.ceil(((session.firstDate - clock.date) / DAY - offset) / 7);
    }
    const date = clock.date + offset * DAY;
    if (session.lastDate != null && date > session.lastDate) return [];
    const label = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' :
      offset > 7 ? shortDate.format(date) : offset === 7 ? 'Next ' + session.day.slice(0, 3) : session.day;
    return [{
      ...session, date, label, dateText: dateLabel.format(date),
      miles: origin ? distance(origin, session) : null,
    }];
  }).sort((a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity) ||
    a.date - b.date || a.start - b.start || a.name.localeCompare(b.name));
}

export type Result = ReturnType<typeof findSessions>[number];

// Convert the event's Eastern wall time to UTC with the offset on that date.
// A second pass handles the transition day if the first guess used the other offset.
function toUTC(date: number, minute: number) {
  const target = date + minute * MINUTE;
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const local = midlandsClock(new Date(guess));
    guess += target - (local.date + local.minute * MINUTE);
  }
  return new Date(guess);
}

function stamp(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function escapeText(text: string) {
  return text.replace(/[\\,;]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');
}

// Fold the calendar's content lines at 75 UTF-8 octets (RFC 5545).
function fold(line: string) {
  const encoder = new TextEncoder();
  let result = '', size = 0;
  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (size + bytes > 75) {
      result += '\r\n ';
      size = 1;
    }
    result += character;
    size += bytes;
  }
  return result;
}

export function calendarEvent(session: Result, url: string) {
  const start = stamp(toUTC(session.date, session.start));
  const end = session.end == null ? null : session.end + (session.end < session.start ? 1440 : 0);
  const place = [session.location, session.address].filter(Boolean).join(', ');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//F3 Midlands//Workouts//EN', 'BEGIN:VEVENT',
    'UID:' + session.slug + '-' + start + '@f3midlands.com', 'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + start, ...(end !== null ? ['DTEND:' + stamp(toUTC(session.date, end))] : []),
    'SUMMARY:' + escapeText('F3 ' + session.name + ' · ' + session.type),
    'LOCATION:' + escapeText(place), 'URL:' + url,
    'DESCRIPTION:' + escapeText('First time? Arrive 10 minutes early.\n' + session.mapUrl + '\n' + url),
    'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
}
