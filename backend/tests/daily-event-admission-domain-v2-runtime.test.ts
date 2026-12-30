import {test} from 'vitest';
import {runDailyAdmissionScenario} from './fixtures/daily-admission-scenario.ts';

// One end-to-end scenario: the default 5 s limit is too tight on a loaded runner.
test('LEG-02 V2: destination admission, durable freeze, atomic processing and replay',async()=>runDailyAdmissionScenario(false,2),30000);
