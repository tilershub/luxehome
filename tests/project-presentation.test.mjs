import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicProjectStory} from '../src/lib/project-presentation.mjs';
test('retains facts and removes publishing notes',()=>assert.equal(publicProjectStory('A completed renovation in Kotte. This bathroom was previously shown under a design name. It is now presented under its real project identity. The detailed scope, investment, testing record and handover notes will be added from the original project file.'),'A completed renovation in Kotte.'));
test('does not alter detailed project records',()=>assert.equal(publicProjectStory('The project cost LKR 1,881,000. Plumbing testing passed.'),'The project cost LKR 1,881,000. Plumbing testing passed.'));
import {layoutPlan,plainDate,splitTimeline,TEST_NAMES,TEST_STATUS} from '../src/lib/project-presentation.mjs';
test('dates read plainly and never shift a day',()=>{assert.equal(plainDate('2026-12-24'),'24 December 2026');assert.equal(plainDate(null),null)});
test('long timelines keep every entry in order',()=>{
  const rows=Array.from({length:30},(_,i)=>i);
  for(const ongoing of [true,false]){const {early,shown,late}=splitTimeline(rows,ongoing);assert.deepEqual([...early,...shown,...late],rows);assert.equal(shown.length,8)}
  assert.deepEqual(splitTimeline(rows,true).shown.at(-1),29);
  assert.equal(splitTimeline(rows.slice(0,10),true).shown.length,10);
});
test('the plan draws only recorded dimensions and positions',()=>{
  assert.equal(layoutPlan(null),null);
  assert.equal(layoutPlan({zones:[{name:'Shower'}]}),null);
  assert.equal(layoutPlan({length:13.5,width:9.5,zones:[{name:'Shower'}]}).zones.length,0);
  assert.deepEqual(layoutPlan({length:10,width:8,zones:[{name:'A'},{name:'B',x:50,y:0,w:50,h:25}]}).zones,[{index:1,name:'B',x:5,y:0,length:5,width:2}]);
});
test('a started test is never labelled passed',()=>{
  assert.equal(TEST_STATUS.in_progress,'In progress');assert.equal(TEST_STATUS.pending,'Pending');
  assert.equal(Object.values(TEST_STATUS).filter(s=>s==='Passed').length,1);assert.equal(Object.keys(TEST_NAMES).length,9);
});
