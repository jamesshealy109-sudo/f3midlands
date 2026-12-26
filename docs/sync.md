# F3 Midlands schedule refresh

The [October 8 deployment](https://github.com/jamesshealy109-sudo/f3midlands/actions/runs/37785478489) published 78 workout groups and 155 events. The [October 30 failure](https://github.com/jamesshealy109-sudo/f3midlands/actions/runs/41137912347) reported a missing Lexington organization. The old query returned only the first 10 of 583 active regions when checked against the public API. Lexington was absent from that page.

## How the refresh works

The [F3 Nation changelog](https://map.f3nation.com/changelog) describes the v7.6 pagination change. The [current API specification](https://api.f3nation.com/docs/openapi.json) defines zero-based page indexes and a maximum of 100 rows. The sync reads every page of active parent organizations, selects the five regions and their descendants, and requests their AOs and workouts. It checks the `total` on organization pages and `totalCount` on event pages. Map pins come from the unpaginated location endpoint.

| Region | F3 Nation ID |
| --- | ---: |
| Lexington, SC | 25207 |
| Columbia | 25156 |
| Lake Murray | 25198 |
| Camden | 25138 |
| Saluda | 42760 |

These IDs select the region records. F3 Nation still supplies the names, workout groups and schedules. An active organization may have no qualifying public workout, so organization counts may exceed listing counts.

The production workflow requires a listing from every selected region, at least 60 AOs and 120 events. These floors allow changes from the October baseline while catching a large drop. Investigate coverage before revising them. A missing total, duplicate ID, incomplete page, count change during pagination, unparseable schedule, or empty location feed also stops publication. Failures leave the existing GitHub Pages deployment in place.

## Validation and recovery

Run `node --test tests/sync-f3-aos.test.mjs` on Node 22 or later. The tests use a loopback server and temporary copies. They require no credentials and leave the checkout's generated data unchanged.

The public `/event` listing uses the client identifier and requires no API key. The listing can omit end dates, so the sync fills them from public map event tuples. It looks up individual events missing from those tuples at `/event/id/{id}`. If more than ten lookups would be needed or a date cannot be confirmed, the refresh stops. A series ends after its last day in Eastern time.

For a local check, set the same region IDs and count thresholds as the workflow and run `npm run sync:aos` with `F3_SYNC_DRY_RUN=true`. The dry run validates the public feeds and skips all writes.

1. Check the [workflow status](https://github.com/jamesshealy109-sudo/f3midlands/actions/workflows/deploy.yml). If GitHub shows inactivity, a repository maintainer must enable it before scheduled refreshes resume.
2. Run the workflow manually on the review branch to validate the public feeds. Only the main branch can upload the Pages artifact or deploy. Review the sync logs for all five regional counts and the summary for the UTC refresh time before merging.
3. Verify the deploy step and compare the public refresh date and several different workouts against F3 Nation. Check a weekday and Saturday at the same AO, and one listing in each smaller region.
4. Confirm the next scheduled run arrives. The configured interval is six hours. Monitor the published timestamp independently so a disabled schedule can be detected even when no workflow runs.

Successful API generation writes `src/data/aos.json` and `src/data/sync-info.json` with `lastSync`, `aoCount` and `eventCount`. Only a successful real API refresh sets the date. Building an existing snapshot preserves its date. Fixtures leave it null.
