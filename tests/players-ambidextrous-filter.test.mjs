import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePublicPlayerQuery} from '../backend/src/public-players-filters.mjs';

test('preferred foot accepts all three canonical values and rejects invalid values',()=>{
 for(const foot of ['left','right','both'])assert.equal(parsePublicPlayerQuery('?foot='+foot).filters.foot,foot);
 for(const query of ['?foot=ambidextrous','?foot=Both','?foot=left,right','?foot=both&foot=left'])assert.throws(()=>parsePublicPlayerQuery(query),TypeError);
 assert.equal(parsePublicPlayerQuery('').filters.foot,undefined);
});

test('generated player filter and browser URL parser include both',()=>{
 const html=readFileSync(new URL('../players/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../assets/players-directory.js',import.meta.url),'utf8');
 assert.match(html,/<option value="both">Ambidextrous<\/option>/);
 assert.match(html,/data-players-filter-option="both"/);
 assert.ok(html.includes("['left','right','both'].includes(params.get('foot'))"));
 assert.ok(js.includes("['left','right','both'].includes(p.get('foot'))"));
 assert.ok(js.includes('field.options[3].textContent=main.both'));
});
