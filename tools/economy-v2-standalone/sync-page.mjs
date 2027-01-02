import {readFileSync, writeFileSync} from 'node:fs';

const file = name => new URL(name, import.meta.url);
const read = name => readFileSync(file(name), 'utf8');
const manifest = read('manifest.json');
const {candidate} = JSON.parse(manifest);
const config = 'globalThis.ECOV2_CONFIG_JSON = ' + JSON.stringify(manifest) + ';\n';
const page = read('index.html');
const start = page.indexOf('<script>');
const end = page.indexOf('const state=ECOV2.readiness();', start);
if (start < 0 || end < 0) throw Error('Standalone page markers missing');
const head = page.slice(0, start)
 .replace(/<title>[^<]*<\/title>/, '<title>' + candidate + ' — HOLD</title>')
 .replace(/<h1>ECONOMY V2 — [^<]*<\/h1>/, '<h1>ECONOMY V2 — ' + candidate + '</h1>')
 .replace('<h2>Configurazione congelata</h2>', '<h2>Configurazione approvata</h2>');
const sources = ['core.js', 'domain.js', 'lifecycle.js', 'player-price.js', 'player-price-ui.js'];
const generated = head + '<script>\n' + [config, ...sources.map(read)].join('\n') + '\n' + page.slice(end);

if (process.argv.includes('--check')) {
 if (read('config.js') !== config || page !== generated) throw Error('Standalone config/page must be regenerated');
} else {
 writeFileSync(file('config.js'), config);
 writeFileSync(file('index.html'), generated);
}
