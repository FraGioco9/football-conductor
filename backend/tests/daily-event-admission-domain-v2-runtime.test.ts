import {test} from 'vitest';
import {runDailyAdmissionScenario} from './fixtures/daily-admission-scenario.ts';

test('LEG-02 V2: destination admission, durable freeze, atomic processing and replay',async()=>runDailyAdmissionScenario(false,2));
