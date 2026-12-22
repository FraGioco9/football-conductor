import {test} from 'vitest';
import {runDailyAdmissionScenario} from './fixtures/daily-admission-scenario.ts';

// One end-to-end scenario: the default 5 s limit is too tight on a loaded runner.
test('Destination-day admission, durable freeze and isolated atomic processing (legacy fixture)',async()=>runDailyAdmissionScenario(false),30000);
