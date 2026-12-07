import {defineConfig} from 'vitest/config';
import {cloudflareTest} from '@cloudflare/vitest-plugin';

export default defineConfig({
 plugins:[cloudflareTest(async()=>({
  wrangler:{configPath:'./tests/g08-a4/wrangler.toml'},
 }))],
 test:{include:['tests/g08-a4/*.test.ts'],testTimeout:15000,hookTimeout:15000}
});
