import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdir,open,unlink} from 'node:fs/promises';
import {dirname,extname,isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const workspace=fileURLToPath(new URL('../../',import.meta.url));
const standalone='tools/economy-v2-standalone/';
const relativePosix=path=>relative(workspace,path).split(sep).join('/');
const need=(valid,message)=>{if(!valid)throw Error(message);};
const hash=(bytes,encoding='hex')=>createHash('sha256').update(bytes).digest(encoding);
const git=args=>execFileSync('git',args,{cwd:workspace,maxBuffer:40*1024*1024});
const sha=value=>/^[a-f0-9]{40}$/.test(value);
const [expected,outputArgument,...extra]=process.argv.slice(2);
need(sha(expected??'')&&outputArgument&&extra.length===0,'Usage: node build-offline.mjs <full-commit-sha> <output.html>');
const revision=git(['rev-parse','HEAD']).toString().trim();
need(revision===expected,'Checkout does not match the requested commit');
const tree=git(['rev-parse','HEAD^{tree}']).toString().trim();
const committed=path=>git(['show',revision+':'+path]);
const manifestBytes=committed(standalone+'manifest.json'),manifest=JSON.parse(manifestBytes);
need(manifest.scope==='synthetic-CC-only','Unsupported offline manifest');
const pins=new Map(manifest.pins.filter(row=>row.type==='blob').map(row=>[row.path,row.gitObject]));
const lock=JSON.parse(committed('backend/package-lock.json'));
const require=createRequire(new URL('../../backend/package.json',import.meta.url));
const esbuild=require('esbuild');
need(esbuild.version===lock.packages?.['node_modules/esbuild']?.version,'Install the locked backend bundler before building');

const sources=new Map();
const loader=new Map([['.js','js'],['.mjs','js'],['.ts','ts'],['.json','json']]);
const result=await esbuild.build({
 absWorkingDir:workspace,entryPoints:[standalone+'offline-entry.mjs'],bundle:true,
 platform:'browser',format:'iife',target:'es2022',write:false,metafile:true,
 legalComments:'inline',charset:'utf8',outfile:'offline.bundle.js',
 supported:{'import-attributes':false,'inline-script':false},
 define:{ECOV2_BUILD_REVISION:JSON.stringify(revision)},
 plugins:[{name:'committed-source-pins',setup(plugin){
  plugin.onLoad({filter:/.*/,namespace:'file'},({path})=>{
   const name=relativePosix(path);
   need(name&&!isAbsolute(name)&&!name.startsWith('../'),'Bundle source escaped the repository');
   const type=loader.get(extname(name));
   need(type,'Unsupported offline source '+name);
   const object=git(['rev-parse',revision+':'+name]).toString().trim();
   need(sha(object)&&(name.startsWith(standalone)||pins.get(name)===object),'Unpinned offline source '+name);
   const bytes=committed(name);
   sources.set(name,{path:name,gitObject:object,sha256:hash(bytes)});
   return {contents:bytes,loader:type,resolveDir:dirname(path)};
  });
 }}],
});
need(result.outputFiles.length===1&&Object.values(result.metafile.outputs).every(o=>o.imports.length===0),
 'Offline output must be a single self-contained script');
const script=result.outputFiles[0].text;
need(!/<\/script/i.test(script),'Unsafe inline script terminator');
const templateBytes=committed(standalone+'index.html'),template=templateBytes.toString('utf8');
const start=template.indexOf('<script>');
need(start>=0&&template.trimEnd().endsWith('</script></html>'),'Offline template markers changed');
let shell=template.slice(0,start);
const control='<label>Importa report sintetico JSON (sola lettura, nessuna certificazione)<input id="report" type="file" accept=".json,application/json"></label>';
need(shell.includes(control),'Offline replay form marker missing');
shell=shell.replace(control,`<label>Carica manifest e comandi di replay <input id="report" type="file" accept=".json,application/json"></label>
<button id="replay" disabled>Verifica replay</button><button id="saveReplay" disabled>Esporta evidenza JSON</button>`);
shell=shell.replace('DRAFT / HOLD — nessuna esecuzione o campagna autorizzata.',
 'DRAFT / HOLD — replay locale di prove sintetiche');
const csp=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash(script,'base64')}'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">`;
shell=shell.replace('<meta charset="utf-8">','<meta charset="utf-8">'+csp);
const html=shell+'<script>'+script+'</script></html>\n';
const evidence={schema:'ecov2-offline-build-v1',scope:manifest.scope,revision,tree,bundler:esbuild.version,
 manifestSha256:hash(manifestBytes),templateSha256:hash(templateBytes),
 scriptSha256:hash(script),htmlSha256:hash(html),
 sources:[...sources.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)};
const output=resolve(outputArgument);
need(extname(output)==='.html','Offline output must end in .html');
const checkedIn=relativePosix(output);
need(checkedIn.startsWith('../')||!checkedIn.startsWith(standalone),'Use a destination outside the standalone source directory');
await mkdir(dirname(output),{recursive:true});
const entries=[[output,html],[output+'.manifest.json',JSON.stringify(evidence,null,2)+'\n']];
const created=[];
try{
 for(const [path,data] of entries){
  const handle=await open(path,'wx');
  created.push(path);
  try{await handle.writeFile(data);}finally{await handle.close();}
 }
}catch(error){
 await Promise.allSettled(created.map(path=>unlink(path)));
 throw error;
}
