import test from 'node:test';
import assert from 'node:assert/strict';
import { alignHeatmapObservations, heatmapBreadth, heatmapDate } from '../lib/heatmap-observations.ts';
test('mixed equity sessions and rolling crypto observations cannot inflate latest breadth',()=>{
 const items = [
  {symbol:'AAA',move:8,date:'2026-12-24'},
  {symbol:'BBB',move:7,date:'2026-12-23'},
  {symbol:'CCC',move:0,date:'2026-12-25T01:00:00Z'},
  {symbol:'DDD',move:3,date:null},
  {symbol:'BTC/USD',move:-2,date:'2026-12-25T02:00:00Z'},
 ];
 const aligned=alignHeatmapObservations(items);
 assert.deepEqual(aligned.map(x=>x.move),[8,null,0,null,-2]);
 assert.deepEqual(heatmapBreadth(aligned),[
  {kind:'Equities',date:'2026-12-24',advancing:1,declining:0,unchanged:1},
  {kind:'Crypto',date:'2026-12-25',advancing:0,declining:1,unchanged:0},
 ]);
});
test('calendar labels and invalid observations are not interpreted as arbitrary local dates',()=>{
 assert.equal(heatmapDate('AAA','2026-12-24'),'2026-12-24');
 assert.equal(heatmapDate('AAA','2026-12-25T01:00:00Z'),'2026-12-24');
 assert.equal(heatmapDate('BTC/USD','2026-12-25T01:00:00Z'),'2026-12-25');
 assert.equal(heatmapDate('AAA','2026-02-30'),null);
 assert.equal(heatmapDate('AAA','2026-12-24T01:00:00'),null);
 assert.equal(alignHeatmapObservations([{symbol:'AAA',move:Infinity,date:'2026-12-24'}])[0].move,null);
});
