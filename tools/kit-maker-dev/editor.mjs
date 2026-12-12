import {kitAllowedColors,renderKitSvg,KIT_SHIRT_PATTERNS,KIT_SHORTS_PATTERNS,KIT_SOCKS_PATTERNS,KIT_COLLARS,KIT_FONTS} from '../../assets/kit-renderer.mjs';
import {createEditorState,previewWarnings} from './state.mjs';
import {languages,translate} from './labels.mjs';
const $=id=>document.getElementById(id);
let lang='en',state,club,crestCatalog,openSection='shirt';
const t=k=>translate(lang,k);
const element=(tag,attrs={},text='')=>{const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);el.textContent=text;return el;};

// Same trigger, menu, option and chevron classes as the site combobox.
// One open list at a time; no native select popup or global listeners per field.
let opened=null;
function closeDropdown(restore=false){if(opened)opened.close(restore);}
document.addEventListener('pointerdown',event=>{if(opened&&!opened.root.contains(event.target))closeDropdown();});
document.addEventListener('focusin',event=>{if(opened&&!opened.root.contains(event.target))closeDropdown();});
document.addEventListener('toggle',event=>{if(opened&&event.target.matches?.('details:not([open])')&&event.target.contains(opened.root))closeDropdown();},true);
function dropdown(id,labelId,values,selected,display,onChange){
 const root=element('div',{class:'language-control kit-dropdown'});
 const trigger=element('button',{id,type:'button',class:'language-trigger',role:'combobox','aria-haspopup':'listbox','aria-expanded':'false','aria-controls':id+'-menu','aria-labelledby':labelId+' '+id+'-value'});
 const text=element('span',{id:id+'-value',class:'kit-dropdown-value'},display(selected));
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({class:'language-chevron',width:'16',height:'16',viewBox:'0 0 16 16','aria-hidden':'true',fill:'none'}))svg.setAttribute(k,v);
 const path=document.createElementNS(svg.namespaceURI,'path');for(const [k,v] of Object.entries({d:'M4 6l4 4 4-4',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round'}))path.setAttribute(k,v);svg.append(path);trigger.append(text,svg);
 const menu=element('div',{id:id+'-menu',class:'language-menu',role:'listbox','aria-labelledby':labelId});menu.hidden=true;
 let index=values.indexOf(selected),active=index;
 const options=values.map((v,i)=>{const node=element('div',{id:id+'-option-'+i,class:'language-option',role:'option','aria-selected':String(i===index)},display(v));node.addEventListener('pointerdown',e=>e.preventDefault());node.addEventListener('click',()=>choose(i));menu.append(node);return node;});
 const api={root,close};root.append(trigger,menu);
 function highlight(i){active=i;options.forEach((node,j)=>node.toggleAttribute('data-active',j===i));options[i].setAttribute('data-active','true');trigger.setAttribute('aria-activedescendant',options[i].id);options[i].scrollIntoView({block:'nearest'});}
 function close(restore=false){menu.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');if(opened===api)opened=null;if(restore&&trigger.isConnected)trigger.focus({preventScroll:true});}
 function open(i=index){closeDropdown();opened=api;menu.hidden=false;trigger.setAttribute('aria-expanded','true');const bounds=trigger.getBoundingClientRect(),below=window.innerHeight-bounds.bottom,above=bounds.top;const up=below<Math.min(menu.scrollHeight+12,280)&&above>below;root.classList.toggle('opens-up',up);menu.style.maxHeight=Math.max(56,Math.min(280,(up?above:below)-12))+'px';highlight(i);}
 function choose(i){const changed=index!==i;index=i;text.textContent=display(values[i]);options.forEach((node,j)=>node.setAttribute('aria-selected',String(j===i)));close(true);if(changed)onChange(values[i]);}
 trigger.addEventListener('click',()=>menu.hidden?open():close(true));
 trigger.addEventListener('keydown',e=>{
  const key=e.key;
  if(key==='Tab'){close();return;}
  if(key==='Escape'&&!menu.hidden){e.preventDefault();e.stopPropagation();close(true);return;}
  if(['ArrowDown','ArrowUp','Home','End'].includes(key)){
   e.preventDefault();const next=key==='Home'?0:key==='End'?values.length-1:(active+(key==='ArrowDown'?1:-1)+values.length)%values.length;
   if(menu.hidden)open(key==='Home'?0:key==='End'?values.length-1:index);else highlight(next);return;
  }
  if(key==='Enter'||key===' '){e.preventDefault();if(menu.hidden)open();else choose(active);return;}
  if(key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   const start=menu.hidden?index:active,needle=key.toLocaleLowerCase();for(let j=1;j<=values.length;j++){const i=(start+j)%values.length;if(display(values[i]).toLocaleLowerCase().startsWith(needle)){e.preventDefault();if(menu.hidden)open(i);else highlight(i);break;}}
  }
 });
 return root;
}
const neutralKeys={'#FFFFFF':'white','#C0C0C0':'silver','#808080':'grey','#333333':'charcoal','#000000':'black'};
function colorLabel(value){
 const roles=[];if(value===club.primaryColor.toUpperCase())roles.push(t('clubPrimary'));if(value===club.secondaryColor.toUpperCase())roles.push(t('clubSecondary'));if(neutralKeys[value])roles.push(t(neutralKeys[value]));return roles.join(' / ')+' — '+value;
}
function paletteControl(id,labelId,values,value,change){
 const root=element('div',{id,class:'kit-palette',role:'group','aria-labelledby':labelId});
 const buttons=values.map(v=>{
  const btn=element('button',{type:'button',class:'kit-color-choice','aria-label':colorLabel(v),title:colorLabel(v),'aria-pressed':String(v===value)});
  const sample=element('span',{class:'kit-color-sample','aria-hidden':'true'});sample.style.backgroundColor=v;
  const tick=element('span',{class:'kit-color-tick','aria-hidden':'true'},'✓');btn.append(sample,tick);
  btn.addEventListener('click',()=>{buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(values[i]===v)));change(v);});return btn;
 });root.append(...buttons);return root;
}
const languageNames={en:'English',it:'Italiano',de:'Deutsch',fr:'Français',es:'Español'};
function buildLanguage(){const host=$('language-host');host.replaceChildren(dropdown('language','language-label',languages,lang,v=>languageNames[v],v=>{lang=v;translatePage();buildFields();refresh();}));}

function translatePage(){
 document.documentElement.lang=lang;document.querySelector('h1').textContent=t('title');
 for(const [id,key] of Object.entries({'notice':'notice','language-label':'language','theme':'theme','front-label':'front','back-label':'back','create-third':'create','remove-third':'remove','reset':'reset','discard':'discard','save':'save','empty':'absent'}))$(id).textContent=t(key);
 $('slots').setAttribute('aria-label',t('kits'));document.querySelector('.preview').setAttribute('aria-label',t('preview'));document.querySelector('.controls').setAttribute('aria-label',t('controls'));
 for(const b of $('slots').querySelectorAll('button'))b.textContent=t(b.dataset.slot);
}
function refresh(){
 const k=state.current(),slot=state.selected();
 for(const b of $('slots').querySelectorAll('button')){const active=b.dataset.slot===slot;b.setAttribute('aria-pressed',String(active));b.classList.toggle('is-active',active);}
 $('third-tools').hidden=slot!=='third';$('create-third').hidden=!!k;$('remove-third').hidden=!k;$('empty').hidden=!!k;
 for(const view of ['front','back'])$(view).innerHTML=k?renderKitSvg(k,{club,crestCatalog,view,instanceId:'editor',label:t(slot)+' — '+t(view),name:'PLAYER',number:10}):'';
 $('warnings').textContent=previewWarnings(state.snapshot(),slot).map(t).join(' ');
 $('actions').hidden=!state.dirty();$('status').textContent=t(state.dirty()?'dirty':'clean');
}
function buildFields(){
 closeDropdown();const root=$('sections');root.replaceChildren();const kit=state.current();if(!kit)return;const palette=kitAllowedColors(club);
 const add=(parent,section,key,type,values)=>{
  const id='field-'+section+'-'+key,value=kit[section][key],row=element('div',{class:'field'}),labelId=id+'-label';
  const label=element(type==='color'||type==='select'?'span':'label',type==='color'||type==='select'?{id:labelId}:{id:labelId,for:id},t(key));row.append(label);
  const change=v=>{state.change(section,key,v);refresh();if(['pattern','hem','outline'].includes(key)){openSection=section;buildFields();$(id)?.focus();}};
  if(type==='select'){row.append(dropdown(id,labelId,values,value,t,change));parent.append(row);return;}
  if(type==='color'){row.classList.add('palette-field');row.append(paletteControl(id,labelId,values,value,change));parent.append(row);return;}
  let input,output;
  if(type==='boolean'){input=element('input',{id,type:'checkbox'});input.checked=value;row.append(input);}
  else{input=element('input',{id,type:'range',min:values[0],max:values[1],step:values[2],value});output=element('output',{for:id},String(value));const wrap=element('div',{class:'range-row'});wrap.append(input,output);row.append(wrap);}
  input.addEventListener(type==='range'?'input':'change',()=>{
   const v=type==='boolean'?input.checked:Number(input.value);if(output)output.textContent=String(v);change(v);
  });parent.append(row);
 };
 for(const section of ['shirt','shorts','socks','details']){
  const details=element('details');details.open=section===openSection;details.append(element('summary',{},t(section)));
  const fields=element('div',{class:'fields'});details.append(fields);
  details.addEventListener('toggle',()=>{if(!details.isConnected)return;if(details.open){openSection=section;for(const other of root.querySelectorAll('details'))if(other!==details)other.open=false;}else if(openSection===section)openSection='';});
  const select=(key,values)=>add(fields,section,key,'select',values),color=key=>add(fields,section,key,'color',palette),bool=key=>add(fields,section,key,'boolean'),range=(key,values=[15,85,5])=>add(fields,section,key,'range',values);
  if(section==='shirt'){select('pattern',KIT_SHIRT_PATTERNS);color('primary');if(kit.shirt.pattern!=='solid')color('secondary');if(['vertical','horizontal'].includes(kit.shirt.pattern))range('stripes',[3,11,2]);if(!['solid','halves','quarters'].includes(kit.shirt.pattern))range('width');color('sleeves');color('cuffs');select('collar',KIT_COLLARS);color('collarColor');bool('hem');if(kit.shirt.hem)color('hemColor');select('back',['solid','same']);}
  else if(section==='shorts'||section==='socks'){select('pattern',section==='shorts'?KIT_SHORTS_PATTERNS:KIT_SOCKS_PATTERNS);color('primary');if(kit[section].pattern!=='solid'){color('secondary');range('width');}if(section==='shorts'){bool('crest');bool('number');}}
  else{select('font',KIT_FONTS);color('color');bool('outline');if(kit.details.outline)color('outlineColor');}root.append(details);
 }
}
async function start(){
 const response=await fetch('/context.json',{cache:'no-store'});if(!response.ok)throw Error('Context unavailable');({club,crestCatalog}=await response.json());state=createEditorState(club);$('club').textContent=club.primaryName;
 buildLanguage();
 $('theme').addEventListener('click',()=>{const light=document.documentElement.dataset.theme!=='light';document.documentElement.dataset.theme=light?'light':'dark';$('theme').setAttribute('aria-pressed',String(light));});
 for(const b of $('slots').querySelectorAll('button')){b.disabled=false;b.addEventListener('click',()=>{state.select(b.dataset.slot);buildFields();refresh();});}
 for(const [id,method] of [['create-third','createThird'],['remove-third','removeThird'],['reset','reset'],['discard','discard']])$(id).addEventListener('click',()=>{state[method]();buildFields();refresh();});
 $('save').addEventListener('click',()=>{state.saveSession();refresh();$('status').textContent=t('saved');});
 window.addEventListener('beforeunload',event=>{if(state.dirty()){event.preventDefault();event.returnValue='';}});
 translatePage();buildFields();refresh();
}
start().catch(()=>{$('status').textContent=t('error');for(const b of $('slots').querySelectorAll('button'))b.disabled=true;});
