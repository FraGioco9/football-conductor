import {test} from 'vitest';
import {runDailyAdmissionScenario} from './fixtures/daily-admission-scenario.ts';

// Separate file: the native D1 fixture uses fixed player IDs and must run in a fresh isolate.
test('Destination-day admission, durable freeze and isolated atomic processing (calibrated rules)',async()=>runDailyAdmissionScenario(true));
