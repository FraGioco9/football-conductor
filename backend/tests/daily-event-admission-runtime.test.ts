import {test} from 'vitest';
import {runDailyAdmissionScenario} from './fixtures/daily-admission-scenario.ts';

test('Destination-day admission, durable freeze and isolated atomic processing (legacy fixture)',async()=>runDailyAdmissionScenario(false));
