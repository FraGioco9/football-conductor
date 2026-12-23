/**
 * Generic two-step handoff. Step 1 exports image-only descriptions.
 * No repository/QA/connector/image-target instructions enter the first message.
 * V4.2 is the only supported active portrait export; legacy versions are archival.
 * Image generation still occurs only through a user-operated ChatGPT chat.
 */
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildFamilyV42PortraitSnapshotForPlayer,renderFamilyV42PortraitPromptFromSnapshot}
 from '../backend/src/player-portrait-family-v42.mjs';
import {PORTRAIT_IMAGE_SIZE_TEXT,PORTRAIT_FRAME_VISUAL_GUIDANCE} from '../backend/src/player-portrait-image-size.mjs';
import {resolveCatalogueNameOrigins}
 from '../backend/src/player-portrait-name-origins.mjs';

export const IMAGE_ONLY_PROMPT_EXPORT_VERSION='image-only-chat-v4';

function verify(row){
 if(!row||typeof row!=='object'||Array.isArray(row)||
    !Number.isSafeInteger(row.id)||row.id<1||
    typeof row.name!=='string'||!row.name.trim()||row.name.length>200||
    /[\r\n<>]/.test(row.name)||row.initial_verified!==true)
   throw new TypeError('invalid_or_unverified_initial_player');
 return row;
}
function filename(row){
 const part=row.name.normalize('NFC').replace(/[^A-Za-z0-9 -]/g,'').trim().replace(/\s+/g,'-')||'player';
 return row.id+'-'+part+'.md';
}
function extractGenerationContent(canonical){
 const required=[
  /IMMUTABLE CANONICAL FACIAL DESCRIPTION:[\s\S]*?(?=\n\nPHYSIQUE:)/,
  /PHYSIQUE:[\s\S]*?(?=\n\nLook like an ordinary real adult male)/,
  /Look like an ordinary real adult male[\s\S]*?(?=\n\nExactly one subject)/,
  /Exactly one subject[\s\S]*?(?=\n\nPlain PURE WHITE)/,
  /Plain PURE WHITE[\s\S]*?(?=\n\nSource image)/,
  /Source image vertical 3:4[\s\S]*?(?=\n\nFinal downstream)/
 ];
 const parts=required.map(pattern=>canonical.match(pattern)?.[0]);
 if(parts.some(x=>!x))throw new Error('unexpected_v41_canonical_structure');
 // The immutable V4.2 source keeps the family-context face exactly as frozen.
 // Presentation-only age cue is independently versioned by image-only-chat-v4;
 // never infer an age from gameplay attributes or re-seed facial descriptors.
 const youngAppearance=parts[2].replace(
  'Look like an ordinary real adult male,',
  'Look like an ordinary real young male, approximately 21–25 years old,');
 if(youngAppearance===parts[2])throw new Error('unexpected_v41_age_wording');
 return [
  'Create exactly one NEW original ultra-photorealistic studio media-day portrait of a fictional young male footballer, approximately 21–25 years old. This is a new image generated solely from the following written visual description.',
  parts[0],parts[1],youngAppearance,...parts.slice(3),
  PORTRAIT_FRAME_VISUAL_GUIDANCE,
  'Maintain the described facial details precisely. One person only. Photographic realism, natural soft lighting, direct camera gaze, full hair and head through hip level. No typography, graphics or collage.'
 ].join('\n\n')+'\n';
}
/**
 * Text of first image-only message; excludes player ID, name, metadata, QA
 * steps, connectors, legacy portraits and any edit/target-image instructions.
 */
export async function createImageOnlyPortraitPrompt(row,version='v4.2'){
 const player=verify(row);
 if(version!=='v4.2')throw new TypeError('unsupported_portrait_export_version');
 const snapshot=await buildFamilyV42PortraitSnapshotForPlayer({...player,
  name_origins:resolveCatalogueNameOrigins(player)});
 const canonical=await renderFamilyV42PortraitPromptFromSnapshot(snapshot);
 const content=extractGenerationContent(canonical);
 if(!content.includes('young male')||!content.includes('21–25 years old')||content.includes('adult male'))
   throw new Error('wrong_image_only_age_cue');
 if(!content.includes('exactly '+PORTRAIT_IMAGE_SIZE_TEXT+' pixels'))throw new Error('missing_native_portrait_resolution');
 if(!content.includes(PORTRAIT_FRAME_VISUAL_GUIDANCE))throw new Error('missing_portrait_framing_guidance');
 if(/GitHub|Cloudflare|QA|WebP|existing image|reference image|ImageGen|GENERATION_UNAVAILABLE|input_image|Canva/i.test(content))
   throw new Error('nonvisual_instruction_in_image_only_prompt');
 return Object.freeze({
  id:player.id,name:player.name.trim(),bodyProfile:snapshot.body_profile,
  fingerprint:snapshot.appearance_fingerprint,fileName:filename(player),content
 });
}
/** Export one clean first-message file per verified player, no overwrite. */
export async function exportImageOnlyPortraitPrompts(rows,outputDirectory,version='v4.2'){
 if(!Array.isArray(rows)||rows.length===0||!outputDirectory)
   throw new TypeError('invalid_player_export_input');
 const ids=new Set(),out=[];
 for(const row of rows){
  verify(row);
  if(ids.has(row.id))throw new TypeError('duplicate_player_export_id');
  ids.add(row.id);
  out.push(await createImageOnlyPortraitPrompt(row,version));
 }
 const dir=resolve(outputDirectory);
 await mkdir(dir,{recursive:true});
 for(const x of out)
  await writeFile(join(dir,x.fileName),x.content,{encoding:'utf8',flag:'wx'});
 return out.map(({id,name,bodyProfile,fingerprint,fileName})=>({id,name,bodyProfile,fingerprint,fileName}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),i=args.indexOf('--input'),o=args.indexOf('--out'),v=args.indexOf('--version');
 if((args.length!==4&&args.length!==6)||i<0||o<0||!args[i+1]||!args[o+1]||
    (args.length===6&&(v<0||args[v+1]!=='v4.2'))){
  console.error('Usage: node tools/export-player-image-prompts.mjs --input verified-initial-players.json --out image-only-prompts [--version v4.2]');
  process.exitCode=2;
 }else try{
  const rows=JSON.parse(await readFile(args[i+1],'utf8'));
  console.log(JSON.stringify(await exportImageOnlyPortraitPrompts(rows,args[o+1],v<0?'v4.2':args[v+1]),null,2));
 }catch(error){
  console.error(JSON.stringify({status:'FAIL',error:error.message}));
  process.exitCode=1;
 }
}
