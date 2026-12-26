import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const list = name => readdir(new URL('../dist/' + name, import.meta.url));
const sync = JSON.parse(await read('src/data/sync-info.json'));
const aos = JSON.parse(await read('src/data/aos.json'));
const ids = new Set(aos.map(ao => String(ao.apiAoId)));
const home = await read('dist/index.html');
const workouts = await list('workouts');
const regions = await list('regions');
const sitemap = await read('dist/sitemap.xml');
assert.ok(sync.lastSync && Number.isFinite(Date.parse(sync.lastSync)), 'Missing sync time');
assert.ok(home.includes(new Date(sync.lastSync).toISOString()) && home.includes('id="find"'), 'Missing updated finder');
assert.equal(workouts.length, sync.aoCount);
assert.equal(ids.size, sync.aoCount);
assert.equal(regions.length, new Set(aos.map(ao => ao.region)).size);
const data = home.match(/<script[^>]*id="wf-data"[^>]*>([\s\S]*?)<\/script>/);
assert.ok(data, 'Missing finder data');
const sessions = JSON.parse(data[1]);
assert.equal(sessions.length, aos.reduce((n,ao) => n + ao.schedule.length, 0));
assert.equal(new Set(sessions.map(s => s.slug)).size, workouts.length);
for (const slug of workouts) {
  const html = await read('dist/workouts/' + slug + '/index.html');
  const id = slug.split('-').at(-1);
  assert.ok(ids.delete(id) && sitemap.includes('/workouts/' + slug + '/</loc>'), slug);
  assert.ok(html.includes('id="media-form"') && html.includes('[AO ' + id + ']') &&
    html.includes('f3lexington@gmail.com') && !html.includes('type="file"'), slug + ' media');
  assert.ok(html.includes('id="group-data"') && html.includes('id="next-map"'), slug + ' directions');
}
assert.equal(ids.size, 0);
console.log('Verified ' + workouts.length + ' AO pages with email drafts, ' + sessions.length +
  ' weekly sessions and ' + regions.length + ' regional directories.');
