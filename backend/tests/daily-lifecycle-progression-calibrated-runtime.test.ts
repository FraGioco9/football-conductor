import {test} from 'vitest';
import {runDailyLifecycleScenario} from './fixtures/daily-lifecycle-scenario.ts';

// Separate file: the native D1 fixture uses fixed player IDs and must run in a fresh isolate.
test('Day 56 Natural, completed population and season lifecycle preserve progression and history (calibrated rules)',async()=>runDailyLifecycleScenario(true));
