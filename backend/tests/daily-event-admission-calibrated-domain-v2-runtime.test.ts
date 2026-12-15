import {test} from 'vitest';
import {runDailyAdmissionScenario} from './fixtures/daily-admission-scenario.ts';

test('LEG-02 V2: calibrated destination progression with immutable receipts and replay',async()=>runDailyAdmissionScenario(true,2));
