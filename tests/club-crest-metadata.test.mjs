import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clubCrestAssets} from '../tools/club-crest-assets.mjs';
import {attr,paintColors,xmlEscape} from '../tools/club-crest-metadata.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('canonical club SVG metadata and palette contract',()=>{
 const clubs=new Map(JSON.parse(read('data/clubs.json')).map(c=>[c.countryId+'-'+c.clubId,c]));
 const exceptions=JSON.parse(read('tools/club-crest-paint-exceptions.json'));
 const catalog=clubCrestAssets().catalog;
 for(const [id,path] of Object.entries(catalog)){
  const c=clubs.get(id),s=read(path),root=s.match(/<svg\b[^>]*>/s)?.[0];
  assert.ok(c&&root,id);
  for(const [k,v] of Object.entries({version:'1.1',width:'1024',height:'1024',id:id.toLowerCase()+'-crest',role:'img','aria-labelledby':'crest-title crest-description'}))assert.equal(attr(root,k),v,id+' '+k);
  assert.ok(attr(root,'viewBox'),id+' viewBox');
  if(id.startsWith('BR-'))assert.equal(attr(root,'viewBox'),'0 0 1024 1024',id+' canonical Brazilian viewBox');
  assert.ok(s.includes('<title id="crest-title">'+xmlEscape(c.primaryName)+'</title>'),id+' title');
  const desc=s.match(/<desc id="crest-description">([\s\S]*?)<\/desc>/)?.[1]||'';
  for(const value of [id+' — ',xmlEscape(c.fullName),xmlEscape(c.city),'Football Conductor',c.primaryColor,c.secondaryColor])assert.ok(desc.includes(value),id+' description missing '+value);
  assert.doesNotMatch(s,/football[ _-]?architect/i,id+' legacy brand');
  assert.doesNotMatch(s,/<(?:script|image|foreignObject|text)\b/i,id+' passive vectors only');
  const ids=[...s.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size,id+' duplicate IDs');
  const layers=[...s.matchAll(/<g\b[^>]*>/g)].filter(m=>attr(m[0],'inkscape:groupmode')==='layer');
  assert.ok(layers.length,id+' missing layers');for(const [i,m] of layers.entries())assert.ok(attr(m[0],'inkscape:label')?.startsWith(String(i+1).padStart(2,'0')+' - '),id+' layer '+i);
  const expected=[...new Set([c.primaryColor,c.secondaryColor,...(exceptions[id]||[])])].sort();
  assert.deepEqual(paintColors(s),expected,id+' palette (new accents require explicit exception)');
  assert.doesNotMatch(s,/\b(?:fill|stroke)\s*(?:=\s*["']|:\s*)#[\da-f]{3}(?=[\s"';}])/i,id+' abbreviated HEX');
  for(const m of s.matchAll(/\b(?:fill|stroke)\s*(?:=\s*["']|:\s*)(#[\da-f]{6})(?=[\s"';}])/gi))assert.equal(m[1],m[1].toUpperCase(),id+' uppercase HEX');
  assert.doesNotMatch(s,/<metadata\b/,id+' redundant metadata');
 }
 for(const id of Object.keys(exceptions))assert.ok(catalog[id],id+' orphan paint exception');
});
