import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const fixture = async (name) => JSON.parse(await readFile(new URL('./fixtures/source-of-truth/' + name + '.json', import.meta.url)));
const { orgs: regions } = await fixture('regions');
const { orgs: areas } = await fixture('areas');
const { orgs: aos } = await fixture('aos');
const { events } = await fixture('events');
const markers = await fixture('markers');
for (const event of events.slice(1)) {
  const pin = markers.find(([id]) => id === event.locationId);
  pin[6].push([event.id, event.name, event.dayOfWeek, event.startTime, [], null, null, '2023-01-01', null]);
}

// Put both target regions beyond the first page. Keep the area between Lexington and Serpent.
const parents = [
  ...Array.from({ length: 100 }, (_, i) => ({ id: 4000 + i, orgType: 'region', name: 'Other ' + i })),
  ...regions, ...areas,
];
const children = [
  ...Array.from({ length: 100 }, (_, i) => ({ id: 5000 + i, orgType: 'ao', name: 'No events ' + i, parentId: 100 })),
  ...aos,
];
const sessions = [
  ...Array.from({ length: 100 }, (_, i) => ({ ...events[0], id: 6000 + i, isPrivate: true })),
  { ...events[0], id: 7001, endDate: '2020-01-01' },
  { ...events[0], id: 7002, eventTypes: [{ eventCategory: 'second_f' }] },
  { ...events[0], id: 7003 },
  { ...events[0], startDate: '2023-09-01T00:00:00Z', endDate: '2099-12-31' },
  ...events.slice(1),
];

async function simulate(t, change = () => {}, extra = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'f3-sync-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'src', 'data');
  await mkdir(data, { recursive: true });
  await mkdir(path.join(root, 'scripts'));
  const script = path.join(root, 'scripts', 'sync-f3-aos.mjs');
  await copyFile(new URL('../scripts/sync-f3-aos.mjs', import.meta.url), script);
  const directory = path.join(data, 'aos.json');
  const info = path.join(data, 'sync-info.json');
  for (const file of [directory, info]) await writeFile(file, '"last-good"');

  const requests = [];
  const server = createServer((req, res) => {
    const { pathname, searchParams: params } = new URL(req.url, 'http://localhost');
    requests.push({ pathname, params, headers: req.headers });
    const index = Number(params.get('pageIndex'));
    const page = (rows) => rows.slice(index * 100, index * 100 + 100);
    let body;
    if (pathname === '/org') {
      const rows = params.has('parentOrgIds') ? children : parents;
      body = { orgs: page(rows), total: rows.length };
    } else if (pathname === '/event') {
      body = { events: page(sessions), totalCount: sessions.length };
    } else if (pathname === '/event/id/7003') {
      body = { event: { id: 7003, endDate: '2020-07-31' } };
    } else if (pathname === '/map/location/events-and-locations') {
      body = markers;
    } else {
      res.writeHead(404).end();
      return;
    }
    change(body, index, params);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const env = {
    F3_API_BASE_URL: 'http://127.0.0.1:' + server.address().port,
    F3_TARGET_ORG_IDS: '100,200',
    F3_MIN_AO_COUNT: '3',
    F3_MIN_EVENT_COUNT: '4',
    ...extra,
  };
  const result = await exec(process.execPath, [script], { cwd: root, env }).catch((error) => error);
  return {
    requests, stdout: result.stdout, stderr: result.stderr, code: result.code ?? 0,
    listings: JSON.parse(await readFile(directory)), info: JSON.parse(await readFile(info)),
  };
}

test('requests all pages of matching organizations and public workouts, then records freshness', async (t) => {
  const result = await simulate(t);
  assert.equal(result.code, 0, result.stderr);
  for (const {headers} of result.requests) {
    assert.equal(headers.client, 'f3-midlands-site');
    assert.equal(headers.authorization, undefined);
  }
  const paginated = result.requests.filter(({ pathname }) => ['/org', '/event'].includes(pathname));
  assert.deepEqual(result.requests.filter(({ pathname }) => pathname.startsWith('/event/id/')).map(r => r.pathname), ['/event/id/7003']);
  assert.match(result.stdout, /Skipping expired event 7003/);
  assert.deepEqual(paginated.map(({ params }) => params.get('pageIndex')), ['0', '1', '0', '1', '0', '1']);
  for (const { params } of paginated) assert.equal(params.get('pageSize'), '100');
  assert.deepEqual(paginated[2].params.getAll('parentOrgIds'), ['100', '200', '110']);
  assert.deepEqual(paginated[4].params.getAll('regionIds'), ['100', '200']);
  assert.equal(paginated[4].params.get('eventCategories'), 'first_f');
  assert.deepEqual(result.listings.map((ao) => ao.apiAoId), [1001, 1002, 2001]);
  assert.deepEqual(result.listings[0].apiEventIds, [9001, 9002]);
  assert.equal(result.listings[0].schedule[0].startDate, '2023-09-01');
  assert.equal(result.listings[0].schedule[0].endDate, '2099-12-31');
  assert.equal(result.listings[0].lastSyncedAt, result.info.lastSync);
  assert.ok(Number.isFinite(Date.parse(result.info.lastSync)));
  assert.equal(result.info.aoCount, 3);
  assert.equal(result.info.eventCount, 4);
});

for (const [label, change, expected, options] of [
  ['unconfirmed end date', (body) => { if (body.event) delete body.event.endDate; }, /Unable to confirm end date/],
  ['missing organization total', (body) => { delete body.total; }, /missing valid total/],
  ['repeated event ID', (body, index) => { if (body.events && index === 1) body.events[0] = sessions[0]; }, /duplicate or invalid/],
  ['short first event page', (body, index) => { if (body.events && !index) body.events.pop(); }, /incomplete or oversized/],
  ['event count drift', (body, index) => { if (body.events && index) body.totalCount++; }, /total changed/],
  ['missing regional coverage', undefined, /No listings for F3 Camden/, { F3_TARGET_ORG_IDS: '100,200,400' }],
  ['event threshold', undefined, /expected at least 5/, { F3_MIN_EVENT_COUNT: '5' }],
  ['AO threshold', undefined, /expected at least 4/, { F3_MIN_AO_COUNT: '4' }],
  ['unknown region', undefined, /not found or inactive/, { F3_TARGET_ORG_IDS: '999' }],
]) {
  test(label + ' blocks publication and preserves both existing files', async (t) => {
    const result = await simulate(t, change, options);
    assert.equal(result.code, 1, result.stdout);
    assert.match(result.stderr, expected);
    assert.equal(result.listings, 'last-good');
    assert.equal(result.info, 'last-good');
  });
}

test('dry run validates without writing', async (t) => {
  const result = await simulate(t, undefined, { F3_SYNC_DRY_RUN: 'true' });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /Dry run complete/);
  assert.equal(result.listings, 'last-good');
  assert.equal(result.info, 'last-good');
});
