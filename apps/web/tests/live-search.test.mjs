import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindSearchInput,createLiveSearch,matchesSearch} from '../public/live-search.js';

test('pending synchronously clears old rows, late response cannot win', async()=>{
  let state='original';const resolve={};
  const search=createLiveSearch({
    pending(){state='loading';},
    async run(q,{isCurrent}){
      await new Promise(r=>resolve[q]=r);
      if(isCurrent())state=q;
    }
  });
  const a=search.schedule('A',{immediate:true});
  assert.equal(state,'loading');
  const b=search.schedule('AB',{immediate:true});
  resolve.A(); await a;
  assert.equal(state,'loading');
  resolve.AB();await b;
  assert.equal(state,'AB');
});
test('debounces rapid typing and cancel resolves scheduled work',async()=>{
  const sent=[];const search=createLiveSearch({delay:2,run(q){sent.push(q);}});
  const a=search.schedule('A');
  const ab=search.schedule('AB');
  assert.equal(await a,false);await ab;
  assert.deepEqual(sent,['AB']);
  const queued=search.schedule('ABC');search.cancel();
  assert.equal(await queued,false);
});
test('IME does not send intermediate characters and unaccented text finds Vietnamese names',()=>{
  const input=new EventTarget();input.value='';const seen=[];
  bindSearchInput(input,v=>seen.push(v));
  input.dispatchEvent(new Event('compositionstart'));
  input.value='D';input.dispatchEvent(new Event('input'));
  input.value='Đỗ';input.dispatchEvent(new Event('compositionend'));
  input.dispatchEvent(new Event('input'));
  assert.deepEqual(seen,['Đỗ']);
  assert.equal(matchesSearch('do hs-217','Đỗ Nguyễn','HS-217'),true);
});
