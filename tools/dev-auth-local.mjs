// Retired local-DB launcher wrapper. Ordinary development uses `node tools/dev.mjs` (Cloudflare D1 Preview).
process.stderr.write('Isolated local DEV launcher is retired. Run `node tools/dev.mjs` to start DEV with Cloudflare D1 Preview.\n');
process.exitCode=1;
