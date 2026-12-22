// Shared CDP/Playwright witness. The caller must navigate to a real DEV LAB
// and wait for Rapier initialization. No engine state or browser APIs mocked.
import assert from 'node:assert/strict';

export async function verifyUNI03BrowserArchiveIsolation(evalJs){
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
  el('action-labs-open').click();el('movement-labs-open').click();
  const dialogs=el('action-labs-dialog').open||el('movement-labs-dialog').open;
  el('preset').dispatchEvent(new Event('change',{bubbles:true}));
  const presetInert=el('tick').textContent===before&&el('preset-value').textContent===selection&&!el('status').classList.contains('error');
  el('me-inline-side').value='invalid';
  select('action:pass-pair');
  const failed=el('status').classList.contains('error');
  const noLegacyMetrics=!el('metrics-dialog').open;
  el('measure').click();el('compare').click();
  const tick=el('tick').textContent;
  el('step').click();
  const noStep=el('tick').textContent===tick&&el('status').classList.contains('error');
  el('me-inline-side').value='home';
  el('reset').click();
  const recovered=el('status').textContent==='Ready'&&el('preset-value').textContent==='Pass · Ground'&&el('tick').textContent==='Tick 0 · 0.00 s'&&!el('status').classList.contains('error');
  const metricsStillClosed=!el('metrics-dialog').open;
  el('step').click();
  const liveAfter=el('tick').textContent.startsWith('Tick 1 ·')&&!el('status').classList.contains('error');
  return {initial,liveBefore,presetInert,liveAfter,isolation:{dialogs,failed,noStep,recovered,noLegacyMetrics,metricsStillClosed}};
 })()`);
 assert.deepEqual(receipt,{initial:true,liveBefore:true,presetInert:true,liveAfter:true,
  isolation:{dialogs:false,failed:true,noStep:true,recovered:true,noLegacyMetrics:true,metricsStillClosed:true}});
 return receipt.isolation;
}
