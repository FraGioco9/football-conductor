// Reusable local-only Debug Settings. Loaded only by the loopback DEV server.
const POSITION_KEY = "football-conductor:dev-debug-widget-position";
const SECTIONS_KEY = "football-conductor:dev-debug-sections";
const validPosition = value => Number.isFinite(value?.x)&&Number.isFinite(value?.y);
const validSections = value => !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.entries(value).every(([key,v])=>!["__proto__","constructor","prototype"].includes(key)&&typeof v==="boolean");
export function readDebugWidgetState(storage,key,valid){
 const parse=name=>{try{const raw=storage.getItem(name);return raw===null?null:JSON.parse(raw)}catch{return null}};
 const current=parse(key);return valid(current)?current:null;
}
function writeDebugWidgetState(storage,key,value){
 try{storage.setItem(key,JSON.stringify(value));return true}catch{return false}
}
function clearDebugWidgetState(storage,key){
 try{storage.removeItem(key);return true}catch{return false}
}
const REGISTRY = new Map();
export function registerDebugControls(namespace, controls) {
 if(typeof namespace!=="string"||!namespace||!Array.isArray(controls))throw Error("Invalid DEV registry");
 if(controls.some(c=>!c?.id||!c?.type||typeof c.onChange!=="function"))throw Error("Invalid DEV controls");
 REGISTRY.set(namespace, controls);
 return () => REGISTRY.delete(namespace);
}
export function getDebugControls(namespace) { return [...(REGISTRY.get(namespace)||[])]; }
const EDGE = 8, SIZE = 48;
const clamp = (value,min,max) => Math.max(min,Math.min(value,max));
export function debugWidgetPosition(left,top,{width,height,offsetLeft=0,offsetTop=0}){
 const xMin=offsetLeft+EDGE,yMin=offsetTop+EDGE;
 return {x:clamp(left,xMin,Math.max(xMin,offsetLeft+width-SIZE-EDGE)),y:clamp(top,yMin,Math.max(yMin,offsetTop+height-SIZE-EDGE))};
}
function element(tag,className,text) {
 const node = document.createElement(tag);
 node.className = className;
 if(text)node.textContent = text;
 return node;
}
// Optional local-page obstacle: keep the draggable control reachable without
// intercepting a protected action. Coordinates are CSS viewport pixels.
export function resolveDebugWidgetPosition(left,top,width,height,obstacle=null){
 const maxX=Math.max(EDGE,width-SIZE-EDGE),maxY=Math.max(EDGE,height-SIZE-EDGE);
 const clampPoint=(x,y)=>({x:clamp(x,EDGE,maxX),y:clamp(y,EDGE,maxY)});
 const desired=clampPoint(left,top),gap=8;
 if(!obstacle||obstacle.width<=0||obstacle.height<=0)return desired;
 const intersects=({x,y})=>x<obstacle.right+gap&&x+SIZE>obstacle.left-gap&&y<obstacle.bottom+gap&&y+SIZE>obstacle.top-gap;
 if(!intersects(desired))return desired;
 const candidates=[
  clampPoint(desired.x,obstacle.top-SIZE-gap),clampPoint(desired.x,obstacle.bottom+gap),
  clampPoint(obstacle.left-SIZE-gap,desired.y),clampPoint(obstacle.right+gap,desired.y)
 ].filter(point=>!intersects(point));
 return candidates.sort((a,b)=>Math.hypot(a.x-desired.x,a.y-desired.y)-Math.hypot(b.x-desired.x,b.y-desired.y))[0]??desired;
}
export function createDebugWidget({controls=[],page="standings",avoidRect=null}={}) {
 controls=[...(window.fcNavigationPreview?.controls||[]),...getDebugControls("general"),...getDebugControls(page),...controls];
 if(!Array.isArray(controls)||!controls.length)return null;
 const style=element("style");
 style.textContent=`
.fc-dev-widget{position:fixed;width:48px;height:48px;z-index:2147482998}
.fc-dev-widget *,.fc-dev-widget-panel *{box-sizing:border-box}
.fc-dev-widget-button{display:grid;place-items:center;width:48px;height:48px;padding:0;border:1px solid var(--border);border-radius:var(--fc-radius-panel);background:var(--surface);color:var(--text);cursor:pointer;touch-action:none;user-select:none;box-shadow:var(--fc-dropdown-shadow);transition:var(--fc-field-transition)}
.fc-dev-widget-button:hover{background:var(--fc-field-hover-bg);border-color:var(--fc-field-hover-border)}
.fc-dev-widget-button:active{cursor:grabbing}
.fc-dev-widget-button.dismiss-focus:focus{outline:none}
.fc-dev-widget-panel{position:fixed;z-index:2147482998;box-sizing:border-box;width:min(320px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:calc(100dvh - 32px);padding:16px;border:1px solid var(--border);border-radius:var(--fc-radius-panel);background:var(--surface);color:var(--text);box-shadow:var(--fc-dropdown-shadow);font:inherit;font-size:var(--fc-text-control);line-height:1.45;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--scroll-thumb) transparent}
.fc-dev-widget-panel[hidden],.fc-dev-widget-option[hidden]{display:none!important}
.fc-dev-widget-panel:not([hidden]){animation:fc-dev-panel-in .18s ease both}
@keyframes fc-dev-panel-in{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes fc-dev-panel-out{from{opacity:1;transform:translateY(0) scale(1)}to{opacity:0;transform:translateY(6px) scale(.99)}}
.fc-dev-widget-panel.is-closing{animation:fc-dev-panel-out .14s ease both}
.fc-dev-widget-header{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px;margin-bottom:8px}
.fc-dev-widget-title{margin:0;font-size:var(--fc-text-panel-heading);font-weight:700;line-height:1.25}
.fc-dev-widget-section{border-top:1px solid var(--line);padding-top:8px}
.fc-dev-widget-section summary{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;font-size:var(--fc-text-control);font-weight:650;min-height:36px;list-style:none}
.fc-dev-widget-section summary::-webkit-details-marker{display:none}
.fc-dev-disclosure-chevron{order:1;flex:none;color:var(--muted);transition:transform 120ms ease}
.fc-dev-widget-section[open]>summary .fc-dev-disclosure-chevron{transform:rotate(180deg)}
.fc-dev-widget-option{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;min-height:44px;padding:8px 0;border-top:1px solid var(--line)}
.fc-dev-widget-option>span:first-child{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.fc-dev-widget-option[data-disabled=true]{opacity:.5}
.fc-dev-widget-option input{accent-color:var(--primary);cursor:pointer}
.fc-dev-widget-option input[type=checkbox]{appearance:none;-webkit-appearance:none;display:block;position:relative;flex:0 0 42px;width:42px;height:24px;margin:0;border:1px solid var(--border);border-radius:12px;background:var(--background);transition:var(--fc-field-transition)}
.fc-dev-widget-option input[type=checkbox]::before{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:var(--muted);transition:transform 160ms ease}
.fc-dev-widget-option input[type=checkbox]:checked{background:var(--primary);border-color:var(--primary)}
.fc-dev-widget-option input[type=checkbox]:checked::before{background:#fff;transform:translateX(18px)}
.fc-dev-widget-option input[type=range]{flex:1 1 72px;width:72px;min-width:48px;max-width:100%;height:28px;margin:0;background:transparent}
.fc-dev-widget-option:has(input[type=range])>span:first-child{flex:0 1 42%}
.fc-dev-widget-option input[type=number]{width:76px;min-width:0;height:var(--fc-control-height-regular);padding:8px;border:1px solid var(--border);border-radius:var(--fc-radius-control);background:var(--surface);color:var(--text);font:inherit;font-variant-numeric:tabular-nums;text-align:center;appearance:textfield;-moz-appearance:textfield}
.fc-dev-widget-option input[type=number]::-webkit-inner-spin-button,.fc-dev-widget-option input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;appearance:none;margin:0}
.fc-dev-widget-option:has(.fc-dev-select){display:grid;gap:6px;justify-content:stretch}
.fc-dev-widget-option:has(.fc-dev-select)>span:first-child{font-size:var(--fc-text-control)}
.fc-dev-select{position:relative;display:block;width:100%;min-width:0}
.fc-dev-select .language-trigger{width:100%;min-width:0;height:var(--fc-control-height-regular);font-size:var(--fc-text-control)}
.fc-dev-select .language-trigger>span{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-dev-dropdown-menu.language-menu{position:fixed;inset:auto;z-index:2147482999;min-width:0;overscroll-behavior:contain}
.fc-dev-dropdown-menu .language-option{overflow-wrap:anywhere;touch-action:manipulation}
.fc-dev-select .language-trigger{touch-action:manipulation}
.fc-dev-widget-reset{width:100%;min-height:var(--fc-control-height-regular);margin-top:12px;padding:9px 12px;border:1px solid var(--border);border-radius:var(--fc-radius-control);background:var(--surface);color:var(--text);font:inherit;font-weight:700;cursor:pointer;transition:var(--fc-field-transition)}
.fc-dev-widget-reset:hover:not(:disabled){background:var(--fc-field-hover-bg);border-color:var(--fc-field-hover-border)}
.fc-dev-widget-option :is(input,select):disabled,.fc-dev-widget-reset:disabled{opacity:.6;cursor:not-allowed}
.fc-dev-widget-panel :is(input,select,button,summary):focus-visible,.fc-dev-widget-button:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.fc-dev-number-wrap{position:relative;display:flex;flex:0 0 76px;width:76px;min-width:76px;height:var(--fc-control-height-regular);align-items:stretch;border:1px solid var(--border);border-radius:var(--fc-radius-control);background:var(--surface);overflow:hidden;transition:var(--fc-field-transition)}
.fc-dev-number-wrap:focus-within{border-color:var(--fc-field-focus-border)}
.fc-dev-number-wrap input[type=number]{flex:1 1 auto;width:0;min-width:0;max-width:none;height:100%;padding:4px 2px 4px 6px;border:0;border-radius:0;background:transparent;color:var(--text);font:inherit;font-weight:650;outline:none}
.fc-dev-number-wrap input[type=number]:focus{outline:none;box-shadow:none}
.fc-dev-number-spin{display:flex;flex:0 0 22px;min-width:22px;flex-direction:column;border-left:1px solid var(--line);padding:2px;gap:1px;background:var(--surface)}
.fc-dev-number-arrow{display:flex;align-items:center;justify-content:center;flex:1 1 50%;min-height:0;width:100%;padding:0;border:0;border-radius:4px;background:transparent;color:var(--muted);cursor:pointer;touch-action:manipulation}
.fc-dev-number-arrow svg{display:block;flex:none;width:12px;height:12px}
.fc-dev-number-arrow:hover{background:var(--fc-field-hover-bg);color:var(--text)}
.fc-dev-number-arrow:focus-visible{outline:1px solid var(--focus);outline-offset:-1px}
.fc-dev-widget-backdrop{display:none;position:fixed;inset:0;z-index:2147482997;background:#0007}
html[data-theme="light"] .fc-dev-widget-option input[type=number]{color-scheme:light}
@media(max-width:600px){.fc-dev-widget-panel{position:fixed!important;left:0!important;right:0!important;top:auto!important;bottom:0;width:100%;max-width:100%;max-height:85dvh!important;border-radius:var(--fc-radius-panel) var(--fc-radius-panel) 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom))}.fc-dev-widget-backdrop:not([hidden]){display:block}.fc-dev-number-wrap{flex-basis:72px;width:72px;min-width:72px}}
@media(prefers-reduced-motion:reduce){.fc-dev-widget-panel,.fc-dev-disclosure-chevron,.fc-dev-widget-option input{animation:none!important;transition:none!important}}
`;
 const root=element("div","fc-dev-widget");
 const button=element("button","fc-dev-widget-button");
 button.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 5h16M4 12h16M4 19h16"/><circle cx="8" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="16" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="10" cy="19" r="2" fill="currentColor" stroke="none"/></svg>';
 button.type="button";
 button.setAttribute("aria-label","Debug Settings");
 button.setAttribute("aria-expanded","false");
 const panel=element("section","fc-dev-widget-panel");
 panel.id="fc-dev-widget-panel";
 panel.setAttribute("aria-label","Debug Settings");
 panel.hidden=true;
 button.setAttribute("aria-controls",panel.id);
 const heading=element("div","fc-dev-widget-header");heading.append(element("h2","fc-dev-widget-title","Debug Settings"));panel.append(heading);
 const closeButton=element("button","fc-dev-widget-close app-search-close");closeButton.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';closeButton.type="button";closeButton.setAttribute("aria-label","Close Debug Settings");heading.append(closeButton);
 const sections=new Map();
 const dropdowns=new Map();let openDropdown=null;
 for(const [id,label] of [["general","All settings"]]){
  const details=element("details","fc-dev-widget-section");details.dataset.section=id;
  const summary=element("summary");summary.innerHTML='<svg class="fc-dev-disclosure-chevron" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';summary.append(document.createTextNode(label));details.append(summary);details.open=true;
  try{const saved=readDebugWidgetState(sessionStorage,SECTIONS_KEY,validSections)||{};if(typeof saved[id]==="boolean")details.open=saved[id]}catch{}
  details.addEventListener("toggle",()=>{try{const saved=readDebugWidgetState(sessionStorage,SECTIONS_KEY,validSections)||{};saved[id]=details.open;writeDebugWidgetState(sessionStorage,SECTIONS_KEY,saved)}catch{}});
  sections.set(id,details);
 }
 for(const control of controls){
  const target=sections.get("general");
  if(!["switch","select","range","number","button"].includes(control.type)||!control.id||!control.label||
     typeof control.onChange!=="function")throw Error("Invalid DEV control");
  if(control.type==="button"){
   const action=element("button","fc-dev-widget-reset",control.label);
   action.type="button";action.dataset.devControl=control.id;
   action.addEventListener("click",async()=>{
    action.disabled=true;
    try{await control.onChange();}catch(error){console.error("DEV Debug reset failed:",error)}
    finally{action.disabled=false}
   });
   target.append(action);continue;
  }
  if(control.type==="range"){
   const row=element("div","fc-dev-widget-option");
   row.dataset.devControlRow=control.id;
   row.hidden=typeof control.visible==="function"?!control.visible():control.visible===false;
   row.append(element("span","",control.label));
   const input=element("input");input.type="range";input.min=String(control.min??0);input.max=String(control.max??100);input.step=String(control.step??1);
   input.value=String(typeof control.value==="function"?control.value():control.value??input.min);input.dataset.devControl=control.id;input.dataset.previous=input.value;input.setAttribute("aria-label",control.label);
   const numberWrap=element("div","fc-dev-number-wrap");
   const number=element("input");number.type="number";number.min=input.min;number.max=input.max;number.step=input.step;
   number.inputMode="numeric";number.value=input.value;number.dataset.devControl=control.id+"-number";number.dataset.previous=number.value;
   number.id="fc-dev-"+control.id+"-number";number.setAttribute("aria-label",control.label+" value");
   numberWrap.append(number);
   const spin=element("span","fc-dev-number-spin");
   for(const [direction,label] of [[1,"Increase "+control.label.toLowerCase()],[-1,"Decrease "+control.label.toLowerCase()]]){
    const arrow=element("button","fc-dev-number-arrow");arrow.type="button";arrow.dataset.step=String(direction);arrow.setAttribute("aria-label",label);
    arrow.innerHTML='<svg class="site-chevron'+(direction===1?' site-chevron-up':'')+'" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    arrow.addEventListener("pointerdown",event=>{event.preventDefault();event.stopPropagation()});
    arrow.addEventListener("click",event=>{
     event.preventDefault();event.stopPropagation();
     const next=Math.max(Number(number.min),Math.min(Number(number.max),Number(number.value||0)+direction*Number(number.step||1)));
     number.value=String(next);number.dispatchEvent(new Event("change",{bubbles:true}));
    });
    spin.append(arrow);
   }
   numberWrap.append(spin);
   number.addEventListener("pointerdown",event=>event.stopPropagation());
   input.addEventListener("input",()=>{number.value=input.value});
   input.addEventListener("change",async()=>{
    const previous=input.dataset.previous;input.disabled=true;number.disabled=true;
    try{if(await control.onChange(Number(input.value))===false)input.value=previous;else input.dataset.previous=input.value}
    catch(error){input.value=previous;console.error("DEV Debug range change failed:",error)}
    finally{number.value=input.value;number.dataset.previous=input.value;number.disabled=false;input.disabled=false;syncVisibility()}
   });
   number.addEventListener("change",async()=>{
    const previous=number.dataset.previous,value=number.valueAsNumber;
    if(!Number.isInteger(value)||value<Number(number.min)||value>Number(number.max)){number.value=previous;return}
    input.disabled=true;number.disabled=true;
    try{if(await control.onChange(value)===false)number.value=previous;else number.dataset.previous=number.value}
    catch(error){number.value=previous;console.error("DEV Debug number change failed:",error)}
    finally{input.value=number.value;input.dataset.previous=number.value;number.disabled=false;input.disabled=false;syncVisibility()}
   });
   row.append(input,numberWrap);target.append(row);continue;
  }
  if(control.type==="number"){
   const row=element("label","fc-dev-widget-option");
   row.dataset.devControlRow=control.id;
   row.hidden=typeof control.visible==="function"?!control.visible():control.visible===false;
   row.append(element("span","",control.label));
   const input=element("input");input.type="number";input.min=String(control.min??0);input.max=String(control.max??100);input.step=String(control.step??1);
   input.inputMode="numeric";
   input.value=String(typeof control.value==="function"?control.value():control.value??input.min);
   input.dataset.devControl=control.id;input.dataset.previous=input.value;
   input.style.width="76px";input.style.maxWidth="40%";
   input.addEventListener("change",async()=>{
    const previous=input.dataset.previous;
    const value=input.valueAsNumber;
    if(!Number.isInteger(value)||value<Number(input.min)||value>Number(input.max)){
     input.value=previous;return;
    }
    input.disabled=true;
    try{
     if(await control.onChange(value)===false)input.value=previous;
     else input.dataset.previous=input.value;
    }catch(error){input.value=previous;console.error("DEV Debug number change failed:",error)}
    finally{input.disabled=false}
   });
   row.append(input);target.append(row);continue;
  }
  if(control.type==="select"){
   const row=element("div","fc-dev-widget-option");row.dataset.devControlRow=control.id;
   const label=element("span","",control.label);label.id="fc-dev-"+control.id+"-label";row.append(label);
   const select=element("select");select.hidden=true;select.tabIndex=-1;select.dataset.devControl=control.id;select.setAttribute("aria-hidden","true");
   const wrap=element("div","fc-dev-select language-control");
   const trigger=element("button","language-trigger");trigger.type="button";trigger.id="fc-dev-"+control.id+"-trigger";trigger.dataset.devDropdown=control.id;
   const value=element("span");value.id="fc-dev-"+control.id+"-value";
   trigger.append(value);trigger.insertAdjacentHTML("beforeend",'<svg class="language-chevron" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>');
   const menu=element("div","language-menu fc-dev-dropdown-menu");menu.id="fc-dev-"+control.id+"-options";menu.hidden=true;menu.setAttribute("role","listbox");menu.setAttribute("aria-labelledby",label.id);
   trigger.setAttribute("role","combobox");trigger.setAttribute("aria-haspopup","listbox");trigger.setAttribute("aria-expanded","false");trigger.setAttribute("aria-controls",menu.id);trigger.setAttribute("aria-labelledby",label.id+" "+value.id);
   const options=[];let signature="";
   function rebuild(){
    const values=typeof control.options==="function"?control.options():control.options||[];
    const next=JSON.stringify(values);if(next===signature)return;
    signature=next;options.length=0;select.replaceChildren();menu.replaceChildren();
    for(const option of values){
     const text=control.optionLabel?.(option)??String(option),item=element("option","",text);item.value=String(option);select.append(item);
     const choice=element("div","language-option",text);choice.id=menu.id+"-"+options.length;choice.dataset.value=item.value;choice.setAttribute("role","option");choice.setAttribute("aria-selected","false");menu.append(choice);
     const i=options.length;options.push(choice);
     choice.addEventListener("click",()=>choose(choice));
     choice.addEventListener("pointermove",()=>{if(!menu.hidden){active=i;updateActive()}});
    }
   }
   rebuild();
   select.value=String(typeof control.value==="function"?control.value():control.value);select.dataset.previous=select.value;
   let active=0;
   function paint(){
    value.textContent=select.selectedOptions[0]?.textContent||"";
    for(const choice of options)choice.setAttribute("aria-selected",String(choice.dataset.value===select.value));
   }
   function updateActive(){
    for(const [i,choice] of options.entries())choice.dataset.active=String(i===active);
    trigger.setAttribute("aria-activedescendant",options[active].id);
    const item=options[active],top=item.offsetTop,bottom=top+item.offsetHeight;
    if(top<menu.scrollTop)menu.scrollTop=top;else if(bottom>menu.scrollTop+menu.clientHeight)menu.scrollTop=bottom-menu.clientHeight;
   }
   function close(restore=false){
    menu.hidden=true;trigger.setAttribute("aria-expanded","false");trigger.removeAttribute("aria-activedescendant");
    for(const choice of options)delete choice.dataset.active;
    if(openDropdown===entry)openDropdown=null;if(restore)trigger.focus({preventScroll:true});
   }
   function open(){
    if(trigger.disabled||!options.length)return;
    openDropdown?.close();active=Math.max(0,options.findIndex(choice=>choice.dataset.value===select.value));
    const rect=trigger.getBoundingClientRect(),vv=window.visualViewport;
    const top=vv?.offsetTop||0,bottom=Math.min(innerHeight,top+(vv?.height||innerHeight));
    const above=rect.top-top-14,below=bottom-rect.bottom-14,up=above>below&&below<320;
    const maxHeight=Math.max(0,Math.min(320,up?above:below));if(maxHeight<40)return;
    menu.style.left=rect.left+"px";menu.style.width=rect.width+"px";menu.style.maxHeight=maxHeight+"px";
    menu.style.top=up?"auto":rect.bottom+6+"px";menu.style.bottom=up?innerHeight-rect.top+6+"px":"auto";
    menu.hidden=false;trigger.setAttribute("aria-expanded","true");openDropdown=entry;updateActive();
   }
   function choose(choice){
    select.value=choice.dataset.value;paint();close(true);select.dispatchEvent(new Event("change",{bubbles:true}));
   }
   const entry={close,paint,refresh(){
    rebuild();
    if((control.id.startsWith("navigation-")||control.syncValue===true)&&typeof control.value==="function"){select.value=String(control.value());select.dataset.previous=select.value}
    paint();
   },contains:node=>wrap.contains(node)||menu.contains(node)};
   dropdowns.set(control.id,entry);
   trigger.addEventListener("click",()=>menu.hidden?open():close());
   trigger.addEventListener("keydown",event=>{
    const key=event.key;
    if(["ArrowDown","ArrowUp","Home","End"].includes(key)){
     event.preventDefault();if(menu.hidden)open();if(menu.hidden)return;
     active=key==="Home"?0:key==="End"?options.length-1:(active+(key==="ArrowDown"?1:-1)+options.length)%options.length;updateActive();
    }else if(key==="Enter"||key===" "){
     event.preventDefault();if(menu.hidden)open();else choose(options[active]);
    }else if(key==="Escape"&&!menu.hidden){event.preventDefault();event.stopPropagation();close(true)}
    else if(key==="Tab")close();
   });
   select.addEventListener("change",async()=>{
    const previous=select.dataset.previous;select.disabled=true;trigger.disabled=true;
    try{if(await control.onChange(control.stringValue?select.value:Number(select.value))===false)select.value=previous;else select.dataset.previous=select.value}
    catch(error){select.value=previous;console.error("DEV Debug dropdown change failed:",error)}
    finally{select.disabled=false;trigger.disabled=false;paint();syncVisibility();if(!panel.hidden&&!trigger.disabled)trigger.focus({preventScroll:true})}
   });
   wrap.append(select,trigger);row.append(wrap);target.append(row);document.body.append(menu);paint();continue;
  }
  const row=element("label","fc-dev-widget-option");
  row.dataset.devControlRow=control.id;
  row.hidden=typeof control.visible==="function"?!control.visible():control.visible===false;
  row.append(element("span","",control.label));
  const input=element("input");
  input.type="checkbox";
  input.setAttribute("role","switch");
  input.dataset.devControl=control.id;
  input.checked=typeof control.checked==="function"?
   !!control.checked():!!control.checked;
  input.addEventListener("change",async()=>{
   const desired=input.checked;
   input.disabled=true;
   try { if(await control.onChange(desired)===false)input.checked=!desired; }
   catch(error){input.checked=!desired;console.error("DEV Debug transition failed:",error)}
   finally {input.disabled=false;syncVisibility()}
  });
  row.append(input);
  target.append(row);
 }
 root.syncVisibility=()=>{for(const control of controls){const row=panel.querySelector(`[data-dev-control-row="${control.id}"]`);if(row){row.hidden=typeof control.visible==="function"?!control.visible():control.visible===false;const disabled=typeof control.disabled==="function"?control.disabled():control.disabled===true;row.dataset.disabled=String(disabled);if(control.disabled!==undefined)for(const input of row.querySelectorAll("input,button,select"))input.disabled=disabled}}for(const control of controls)if(control.syncValue===true)dropdowns.get(control.id)?.refresh();};
 function syncVisibility(){root.syncVisibility();for(const dropdown of dropdowns.values())dropdown.refresh()}
 for(const details of sections.values())if(details.children.length>1)panel.append(details);
 syncVisibility();
 const backdrop=element("div","fc-dev-widget-backdrop");backdrop.hidden=true;
 root.append(button);
 document.head.append(style);
 document.body.append(root,backdrop,panel);
 let x=innerWidth-SIZE-16,y=innerHeight-SIZE-16;
 try{
  const saved=readDebugWidgetState(sessionStorage,POSITION_KEY,validPosition);
  if(Number.isFinite(saved?.x)&&Number.isFinite(saved?.y)){
   x=saved.x;y=saved.y;
  }
 }catch{ /* Session storage can be unavailable. */ }
 function placePanel(){
  if(panel.hidden)return;
  const doc=document.documentElement;
  // clientWidth excludes the classic vertical scrollbar; visualViewport additionally
  // protects against mobile browser chrome and pinch-zoom viewport changes.
  const vv=window.visualViewport;
  const viewportLeft=Math.max(0,vv?vv.offsetLeft:0);
  const viewportRight=Math.min(doc.clientWidth||innerWidth,vv?vv.offsetLeft+vv.width:innerWidth);
  const viewportTop=Math.max(0,vv?vv.offsetTop:0);
  const viewportHeight=Math.min(doc.clientHeight||innerHeight,vv?vv.offsetTop+vv.height:innerHeight);
  panel.style.position="fixed";
  panel.style.margin="0";
  panel.style.maxHeight=Math.max(160,viewportHeight-EDGE*2)+"px";
  if(matchMedia("(max-width:600px)").matches){
   panel.style.left="0";panel.style.right="0";panel.style.top="auto";panel.style.bottom="0";
   panel.style.width="100%";panel.style.maxWidth="100%";
   return;
  }
  panel.style.right="auto";
  panel.style.top="auto";
  panel.style.bottom="auto";
  panel.style.width="min(320px, calc(100vw - 24px))";
  panel.style.maxWidth="min(320px, calc(100vw - 24px))";
  // Anchor to the button's stored coordinates, not its animated panel geometry.
  const buttonLeft=x,buttonTop=y,buttonRight=x+SIZE,buttonBottom=y+SIZE;
  const panelWidth=Math.min(320,Math.max(0,viewportRight-viewportLeft-EDGE*2));
  const minLeft=viewportLeft+EDGE;
  const maxLeft=Math.max(minLeft,viewportRight-panelWidth-EDGE);
  const preferredLeft=buttonRight+panelWidth>viewportRight-EDGE?buttonRight-panelWidth:buttonLeft;
  const left=clamp(preferredLeft,minLeft,maxLeft);
  const gap=10;
  const spaceAbove=Math.max(0,buttonTop-viewportTop-EDGE-gap);
  const spaceBelow=Math.max(0,viewportHeight-EDGE-buttonBottom-gap);
  const openAbove=spaceAbove>=spaceBelow;
  const availableHeight=Math.max(0,openAbove?spaceAbove:spaceBelow);
  panel.style.maxHeight=availableHeight+"px";
  panel.style.left=left+"px";
  if(openAbove){
   panel.style.top="auto";
   panel.style.bottom=Math.max(0,innerHeight-buttonTop+gap)+"px";
  }else{
   panel.style.bottom="auto";
   panel.style.top=buttonBottom+gap+"px";
  }
 }
  function move(left,top){
  const doc=document.documentElement;
  const vv=window.visualViewport;
  const offsetLeft=Math.max(0,vv?.offsetLeft||0),offsetTop=Math.max(0,vv?.offsetTop||0);
  const width=Math.max(0,Math.min((doc.clientWidth||innerWidth)-offsetLeft,vv?.width||innerWidth));
  const height=Math.max(0,Math.min((doc.clientHeight||innerHeight)-offsetTop,vv?.height||innerHeight));
  const obstacle=avoidRect?.();
  const relative=obstacle?{left:obstacle.left-offsetLeft,right:obstacle.right-offsetLeft,top:obstacle.top-offsetTop,bottom:obstacle.bottom-offsetTop,width:obstacle.width,height:obstacle.height}:null;
  const position=resolveDebugWidgetPosition(left-offsetLeft,top-offsetTop,width,height,relative);
  x=position.x+offsetLeft;y=position.y+offsetTop;
  root.style.left=x+"px";root.style.top=y+"px";placePanel();
 }
 move(x,y);
 root.reposition=()=>move(x,y);
 let press=null,suppressClick=false,touchHandledUntil=0;
 button.addEventListener("pointerdown",event=>{button.classList.remove("dismiss-focus");
  if(event.pointerType==="mouse"&&event.button!==0)return;
  press={id:event.pointerId,px:event.clientX,py:event.clientY,x,y,moved:false};
  // Touch has implicit capture; avoid forcing it for a stationary tap on Safari.
  if(event.pointerType==="mouse")button.setPointerCapture(event.pointerId);
 });
 button.addEventListener("pointermove",event=>{
  if(!press||event.pointerId!==press.id)return;
  const dx=event.clientX-press.px,dy=event.clientY-press.py;
  if(Math.hypot(dx,dy)>6)press.moved=true;
  if(press.moved)move(press.x+dx,press.y+dy);
 });
 button.addEventListener("pointerup",event=>{
  if(!press||event.pointerId!==press.id)return;
  const moved=press.moved;
  if(moved){
   suppressClick=true;
   try{writeDebugWidgetState(sessionStorage,POSITION_KEY,{x,y})}catch{}
  }
  press=null;
  if(button.hasPointerCapture(event.pointerId))button.releasePointerCapture(event.pointerId);
  // A real touch tap must not depend on a compatibility click following drag capture.
  if(event.pointerType==="touch"){
   touchHandledUntil=Date.now()+700;
   if(!moved){suppressClick=false;setOpen(button.getAttribute("aria-expanded")!=="true")}
  }
 });
 button.addEventListener("pointercancel",()=>{press=null});
 // A close may finish by animationend or by its fallback timeout. Cancel
 // both before reopening: a late callback must never hide the new panel.
 let pendingCloseCleanup=null;
 function setOpen(open){
  if(pendingCloseCleanup){pendingCloseCleanup();pendingCloseCleanup=null}
  button.setAttribute("aria-expanded",String(open));
  if(open){window.dispatchEvent(new Event("fc:debug-panel-open"));panel.classList.remove("is-closing");panel.hidden=false;backdrop.hidden=false;placePanel();return}
  openDropdown?.close();panel.classList.add("is-closing");backdrop.hidden=true;
  let timeoutId;
  const cleanup=()=>{clearTimeout(timeoutId);panel.removeEventListener("animationend",onAnimationEnd)};
  const finish=()=>{
   if(pendingCloseCleanup!==cleanup)return;
   cleanup();pendingCloseCleanup=null;
   panel.hidden=true;panel.classList.remove("is-closing");
  };
  const onAnimationEnd=event=>{if(event.target===panel)finish()};
  panel.addEventListener("animationend",onAnimationEnd);
  pendingCloseCleanup=cleanup;
  timeoutId=setTimeout(finish,180);
 }
 root.resetWidgetState=()=>{
  window.fcNavigationPreview?.reset();
  const previewSelect=panel.querySelector('[data-dev-control="navigation-preview"]');
  if(previewSelect){previewSelect.value=previewSelect.dataset.previous='Default';panel.querySelector('[data-dev-control="navigation-distinct-coach"]').checked=false;syncVisibility()}
  try{const a=clearDebugWidgetState(sessionStorage,POSITION_KEY),b=clearDebugWidgetState(sessionStorage,SECTIONS_KEY);if(!a||!b)return false}catch{return false}for(const section of sections.values())section.open=true;move(innerWidth-SIZE-16,innerHeight-SIZE-16);panel.scrollTop=0;placePanel();return true};
 closeButton.addEventListener("click",()=>{setOpen(false);button.focus({preventScroll:true})});
 backdrop.addEventListener("click",()=>setOpen(false));
 let touchStart=null;
 panel.addEventListener("touchstart",e=>{touchStart=e.touches[0]?.clientY??null},{passive:true});
 panel.addEventListener("touchend",e=>{if(touchStart===null)return;const delta=(e.changedTouches[0]?.clientY??touchStart)-touchStart;if(delta>90&&panel.scrollTop===0)setOpen(false);touchStart=null},{passive:true});
 button.addEventListener("click",event=>{
  if(event.detail!==0&&(suppressClick||Date.now()<touchHandledUntil)){suppressClick=false;return}
  suppressClick=false;
  setOpen(button.getAttribute("aria-expanded")!=="true");
 });
 // Capture dismissal before nested controls consume touch/click events.
 const dismissDropdownOutside=event=>{if(openDropdown&&!openDropdown.contains(event.target))openDropdown.close()};
 document.addEventListener("pointerdown",dismissDropdownOutside,{capture:true});
 document.addEventListener("touchstart",dismissDropdownOutside,{capture:true,passive:true});
 document.addEventListener("click",dismissDropdownOutside,{capture:true});
 panel.addEventListener("scroll",()=>openDropdown?.close(),{passive:true});
 document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&openDropdown){event.preventDefault();event.stopPropagation();openDropdown.close(true);return}
  if(event.key==="Escape"&&!panel.hidden&&!document.querySelector("dialog.fc-dev-stats-dialog[open]")){
   event.preventDefault();event.stopPropagation();
   setOpen(false);button.classList.add("dismiss-focus");button.focus({preventScroll:true});
  }
 });
 window.addEventListener("fc:stats-dialog-open",()=>{if(!panel.hidden)setOpen(false)});
 window.addEventListener("resize",()=>{openDropdown?.close();move(x,y)});
 window.visualViewport?.addEventListener("resize",()=>{openDropdown?.close();move(x,y)});
 window.visualViewport?.addEventListener("scroll",()=>{openDropdown?.close();move(x,y)});
 return root;
}
