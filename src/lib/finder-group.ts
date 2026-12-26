import { calendarEvent, findSessions, formatTime, midlandsClock, type Session } from './finder';
import { shareGroup } from './finder-client';

const storageKey = 'midlands-saved';
function savedGroups(): string[] {
  const values = JSON.parse(localStorage.getItem(storageKey) || '[]');
  return Array.isArray(values) ? values.filter(value => typeof value === 'string') : [];
}

export function mountGroup() {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const sessions: Session[] = JSON.parse(get('group-data').textContent!);
  const tools = document.querySelector<HTMLElement>('.group-tools')!.dataset;
  const slug = tools.group!;
  const url = tools.url!;
  const logo = get<HTMLImageElement>('group-logo');
  if (logo) {
    logo.addEventListener('load', () => { logo.hidden = false; });
    logo.addEventListener('error', () => { logo.hidden = true; });
    logo.hidden = !(logo.complete && logo.naturalWidth);
  }

  let lastMeeting = '';
  function showNext() {
    const [next] = findSessions(sessions, midlandsClock());
    get('group-next').hidden = !next;
    if (!next) return;
    const key = next.date + '-' + next.start + '-' + next.mapUrl;
    if (key === lastMeeting) return;
    lastMeeting = key;
    get('next-time').textContent = next.dateText + ' · ' + formatTime(next.start) + ' ET';
    get('next-spot').textContent = [next.type, next.location].filter(Boolean).join(' at ');
    get('next-address').textContent = next.address;
    get('next-arrive').textContent = 'Arrive by ' + formatTime(next.start - 10) + ' for your first visit.' +
      (next.end != null ? ' Ends at ' + formatTime(next.end) + '.' : '');
    const map = get<HTMLAnchorElement>('next-map');
    map.hidden = !next.mapUrl;
    if (next.mapUrl) map.href = next.mapUrl;
    const calendar = get<HTMLAnchorElement>('next-calendar');
    calendar.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendarEvent(next, url));
    calendar.download = 'f3-' + slug + '.ics';
  }
  showNext();
  setInterval(showNext, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) showNext(); });

  const save = get<HTMLButtonElement>('group-save');
  const share = get<HTMLButtonElement>('group-share');
  const feedback = get('group-feedback');
  share.hidden = false;
  share.addEventListener('click', () => shareGroup(tools.name!, url, feedback));
  function refreshSaved() {
    try {
      const active = savedGroups().includes(slug);
      save.setAttribute('aria-pressed', String(active));
      save.querySelector('span')!.textContent = active ? 'Saved' : 'Save group';
      save.hidden = false;
    } catch {
      save.hidden = true;
    }
  }
  refreshSaved();
  window.addEventListener('pageshow', refreshSaved);
  window.addEventListener('storage', refreshSaved);
  save.addEventListener('click', () => {
    try {
      const groups = new Set(savedGroups());
      const wasSaved = groups.delete(slug);
      if (!wasSaved) groups.add(slug);
      localStorage.setItem(storageKey, JSON.stringify([...groups]));
      feedback.textContent = wasSaved ? 'Removed from your saved groups.' : 'Saved on this device. Find it on the home page.';
      refreshSaved();
    } catch {
      feedback.textContent = 'Saving is unavailable in this browser. Bookmark this page to keep it handy.';
    }
  });
}
