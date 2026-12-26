process.env.F3_API_FIXTURE_DIR = 'tests/fixtures/source-of-truth';
process.env.F3_MIN_AO_COUNT = '3';
process.env.F3_MIN_EVENT_COUNT = '1';
process.env.F3_TARGET_ORG_IDS = '100,200,300,400,500';
process.env.F3_SYNC_DRY_RUN = 'true';
await import('./sync-f3-aos.mjs');
