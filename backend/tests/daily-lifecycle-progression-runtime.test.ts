import {test} from 'vitest';
import {runDailyLifecycleScenario} from './fixtures/daily-lifecycle-scenario.ts';

test('Day 56 Natural, completed population and season lifecycle preserve progression and history (legacy fixture)',async()=>runDailyLifecycleScenario(false));
