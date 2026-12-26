import { calendarEvent, DAYS, findSessions, formatTime, midlandsClock, type Result, type Session } from './finder';

const pageSize = 6;

export async function shareGroup(name: string, url: string, feedback: HTMLElement) {
  try {
    if (navigator.share) {
      await navigator.share({title: 'F3 Midlands · ' + name, url});
      return;
    }
    await navigator.clipboard.writeText(url);
    feedback.textContent = 'Group link copied.';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    feedback.textContent = 'Copy this link to share the group — ' + url;
  }
}

function createRow(template: HTMLTemplateElement, session: Result, site: string) {
  const row = template.content.firstElementChild!.cloneNode(true) as HTMLDetailsElement;
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => row.querySelector<T>(selector)!;
  const groupPath = '/workouts/' + session.slug + '/';
  const url = new URL(groupPath, site).href;
  const distance = session.miles == null ? '' : session.miles.toFixed(1) + ' mi';
  const location = session.location || session.address;
  get('.wf-at small').textContent = session.label;
  get('.wf-at b').textContent = formatTime(session.start);
  get('.wf-spot b').textContent = [session.name, session.city].filter(Boolean).join(' · ');
  const workout = [session.type, location].filter(Boolean).join(' at ');
  get('.wf-spot small').textContent = [distance, workout].filter(Boolean).join(' · ');
  get('.wf-address').textContent = session.address;
  const end = session.end == null ? '' : ' Ends at ' + formatTime(session.end) + '.';
  get('.wf-visit').textContent = session.dateText + ' · Arrive by ' + formatTime(session.start - 10) +
    (session.start < 10 ? ' the night before' : '') + ' for your first visit.' + end;
  const directions = get<HTMLAnchorElement>('.wf-map');
  if (session.mapUrl) directions.href = session.mapUrl;
  else directions.hidden = true;
  get<HTMLAnchorElement>('.wf-detail').href = groupPath;
  const calendar = get<HTMLAnchorElement>('.wf-calendar');
  calendar.download = 'f3-' + session.slug + '.ics';
  // Defer producing calendar files until the visitor opens a result.
  row.addEventListener('toggle', () => {
    if (row.open && !calendar.hasAttribute('href')) {
      calendar.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendarEvent(session, url));
    }
  });
  get('.wf-share').addEventListener('click', () => shareGroup(session.name, url, get('.wf-feedback')));
  return row;
}

export function mountFinder(root: HTMLElement & { finderSessions?: Result[] }) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const weekly: Session[] = JSON.parse(get('wf-data').textContent!);
  const template = get<HTMLTemplateElement>('wf-item');
  const town = get<HTMLInputElement>('town');
  const weekday = get<HTMLSelectElement>('weekday');
  const type = get<HTMLSelectElement>('kind');
  const locate = get<HTMLButtonElement>('wf-locate');
  const reset = get<HTMLButtonElement>('wf-reset');
  const status = get('wf-status');
  const list = get('sessions');
  const more = get<HTMLButtonElement>('moreRows');
  const empty = get('wf-empty');
  let origin: Pick<GeolocationCoordinates, 'latitude' | 'longitude'> | undefined;
  let requestId = 0;
  let clock = midlandsClock();
  let results: Result[] = [];

  function updateFooter() {
    const shown = list.childElementCount;
    const expanded = shown === results.length;
    more.hidden = results.length <= pageSize;
    more.textContent = expanded ? 'Show fewer ↑' : 'More workouts ↓';
    get('wf-showing').textContent = more.hidden ? '' : 'Showing ' + shown + ' of ' + results.length;
  }

  function appendRows() {
    const from = list.childElementCount;
    for (const session of results.slice(from, from + pageSize)) {
      list.append(createRow(template, session, root.dataset.site!));
    }
    updateFooter();
  }

  function render() {
    results = findSessions(weekly, clock, {
      query: town.value, day: weekday.value, kind: type.value, origin,
    });
    reset.hidden = !(town.value || weekday.value || type.value || origin);
    const groups = new Set(results.map(session => session.slug)).size;
    const count = results.length;
    get('matches').textContent = count
      ? groups + (groups === 1 ? ' group' : ' groups') + ' · ' + count +
        (count === 1 ? ' weekly workout' : ' weekly workouts')
      : weekly.length ? 'No matching workouts' : 'Schedule unavailable';
    empty.hidden = count > 0;
    if (!weekly.length) empty.textContent = 'Please check back soon or talk to a local for workout times.';
    list.replaceChildren();
    appendRows();
    root.finderSessions = results;
    root.dispatchEvent(new CustomEvent('finder:results', {bubbles: true, detail: {sessions: results}}));
  }

  function setLocation(value?: GeolocationCoordinates) {
    requestId++;
    origin = value && {latitude: value.latitude, longitude: value.longitude};
    locate.disabled = false;
    locate.setAttribute('aria-pressed', String(!!origin));
    locate.querySelector('span')!.textContent = origin ? 'Stop using location' : 'Use my location';
    status.textContent = origin ? 'Nearest first · Straight-line distances' : '';
    render();
  }

  locate.addEventListener('click', () => {
    if (origin) return setLocation();
    const pending = ++requestId;
    const unavailable = () => {
      if (requestId !== pending) return;
      locate.disabled = false;
      status.textContent = 'Location unavailable. Search by town or ZIP instead.';
    };
    if (!navigator.geolocation) return unavailable();
    locate.disabled = true;
    status.textContent = 'Finding nearby workouts…';
    navigator.geolocation.getCurrentPosition(
      position => { if (pending === requestId) setLocation(position.coords); },
      unavailable, {timeout: 10000, maximumAge: 60000},
    );
  });
  town.addEventListener('input', render);
  weekday.addEventListener('change', render);
  type.addEventListener('change', render);
  reset.addEventListener('click', () => {
    town.value = weekday.value = type.value = '';
    setLocation();
    town.focus();
  });
  more.addEventListener('click', () => {
    const previous = list.childElementCount;
    if (previous === results.length) {
      while (list.childElementCount > pageSize) list.lastElementChild!.remove();
      updateFooter();
      town.focus();
    } else {
      appendRows();
      list.children[previous]?.querySelector('summary')?.focus({preventScroll: true});
    }
  });

  // Avoid closing a result on each clock tick. Refresh only when a session
  // has just passed or the local date has changed, even after a sleeping tab.
  function tick() {
    const prev = clock;
    clock = midlandsClock();
    get('wf-clock').textContent = DAYS[clock.weekday].slice(0, 3) + ' · ' + formatTime(clock.minute) + ' ET';
    if (prev.date !== clock.date || weekly.some(s =>
      s.day === DAYS[clock.weekday] && s.start >= prev.minute && s.start < clock.minute)) render();
  }
  get('wf-browser').hidden = false;
  tick();
  render();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  setInterval(tick, 15000);
}
