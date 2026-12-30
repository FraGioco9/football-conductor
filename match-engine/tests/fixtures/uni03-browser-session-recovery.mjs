// Shared CDP/Playwright witness. The caller must navigate to a real DEV LAB
// and wait for Rapier initialization. No engine state or browser APIs mocked.
import assert from 'node:assert/strict';

export async function verifyUNI03BrowserSessionRecovery(evalJs){
 const receipt=await evalJs(`(()=>{
  const el=id=>document.getElementById(id);
  const select=value=>{
   el('preset-trigger').click();
   el('preset-options').querySelector('[data-value="'+value+'"]').click();
  };
  el('me-inline-side').value='home';
  select('action:pass-pair:moving');
  const initial=el('status').textContent==='Ready'&&el('tick').textContent==='Tick 0 · 0.00 s'&&el('preset-value').textContent==='Pass · Ground (moving)';
  el('step').click();
  const liveBefore=el('tick').textContent.startsWith('Tick 1 ·')&&!el('status').classList.contains('error');
  const before=el('tick').textContent,selection=el('preset-value').textContent;
  el('preset').dispatchEvent(new Event('change',{bubbles:true}));
  const presetInert=el('tick').textContent===before&&el('preset-value').textContent===selection&&!el('status').classList.contains('error');
  el('me-inline-side').value='invalid';
  select('action:pass-pair');
  const failed=el('status').classList.contains('error');
  const tick=el('tick').textContent;
  el('step').click();
  const noStep=el('tick').textContent===tick&&el('status').classList.contains('error');
  el('me-inline-side').value='home';
  el('reset').click();
  const recovered=el('status').textContent==='Ready'&&el('preset-value').textContent==='Pass · Ground'&&el('tick').textContent==='Tick 0 · 0.00 s'&&!el('status').classList.contains('error');
  el('step').click();
  const liveAfter=el('tick').textContent.startsWith('Tick 1 ·')&&!el('status').classList.contains('error');
  return {initial,liveBefore,presetInert,liveAfter,recovery:{failed,noStep,recovered}};
 })()`);
 assert.deepEqual(receipt,{initial:true,liveBefore:true,presetInert:true,liveAfter:true,
  recovery:{failed:true,noStep:true,recovered:true}});
 return receipt.recovery;
}
