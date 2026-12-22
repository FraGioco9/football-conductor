import {test} from 'vitest';
import {runDailyAdmissionScenario} from './fixtures/daily-admission-scenario.ts';

// Separate file: the native D1 fixture uses fixed player IDs and must run in a fresh isolate.
// One end-to-end scenario: the default 5 s limit is too tight on a loaded runner.
test('Destination-day admission, durable freeze and isolated atomic processing (calibrated rules)',async()=>runDailyAdmissionScenario(true),30000);
