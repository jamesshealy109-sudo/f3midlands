# F3 Midlands Website — F3 Nation Source of Truth

This repository builds the F3 Midlands website from the official F3 Nation API.

## What is authoritative

The local repository does not maintain a second AO directory. During every GitHub Pages build, the sync script retrieves official F3 Nation organization, AO, event, and map-location data and generates `src/data/aos.json`.

The following values come from F3 Nation:

- Active AO membership and AO count
- Official organization/region assignment
- AO name and description
- AO website, email, phone, logo, and social links
- AO imagery with official location and parent-organization logo fallbacks
- Active/public 1st F events
- Workout type, day, start time, end time, and event description
- Location ID, name, full address, latitude, and longitude
- Google directions links generated from F3 Nation coordinates
- Official F3 map links generated from the same coordinates

There is no merge with the old hand-maintained AO JSON and no city/name heuristic used to create AO records.

## Public API

The refresh uses the [F3 Nation public API](https://api.f3nation.com/docs) with a client identifier. No API key is needed. The sync checks event end dates against map data and individual event details before publishing the schedule.

## Site scope

The production workflow selects Lexington, Columbia, Lake Murray, Camden and Saluda using their official region IDs.

```text
F3_TARGET_ORG_IDS=25207,25156,25198,25138,42760
```

The sync collects paginated results and checks that every region has public workouts. See the [sync and validation guide](docs/sync.md) for release checks. The template displays a warning when the schedule is over a day old.

## Media and first visits

The [private review guide](docs/media-review.md) explains the Gmail rule. Each workout page prepares a message in the contributor's mail app. No public upload endpoint is provided. Selecting a group on the first-visit form does not send files to the media inbox.

The homepage gallery uses selected 2025 and 2026 F3 Olympics photos. The featured group rotates weekly among all listed AOs. The interactive map loads on demand. The default map uses OpenStreetMap tiles and attribution. The optional location action sorts on the visitor's device.

## Deployment behavior

The build runs every six hours, on pushes to `main`, and on manual workflow runs. If the F3 API sync fails, the new deployment is stopped. GitHub Pages keeps serving the last successful deployment rather than publishing stale or partially generated AO data.

## Local validation

```bash
npm ci
npm test
npm run sync:aos:test
npm run check
npm run build:static
```

The fixture test is a dry run. A clean checkout ships an empty directory until a sync runs. For a fresh local build, copy `.env.example` to `.env`, select the region IDs above, and run:

```bash
npm run build
```
