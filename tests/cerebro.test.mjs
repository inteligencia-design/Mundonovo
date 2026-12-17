import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {buildGraph,probes,related,summarizeTrade} from '../cerebro/catalog.mjs';
import {assess,createMonitor} from '../cerebro/monitor.mjs';
import {nextCron} from '../cerebro/schedule.mjs';
import workflows from '../cerebro/workflows.mjs';
import trade from '../cerebro/trade.mjs';

const probe = probes.find(item => item.id === 'ptax');
const now = Date.parse('2026-12-17T16:00:00Z');
const readData = file => JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url),'utf8'));

test('inventário tem IDs únicos, vínculos resolvidos e automações versionadas', () => {
  const {nodes,edges} = buildGraph(workflows);
  const ids = new Set(nodes.map(item=>item.id));
  assert.equal(ids.size,nodes.length);
  for (const edge of edges) assert.ok(ids.has(edge.from) && ids.has(edge.to),JSON.stringify(edge));
  for (const workflow of workflows) assert.ok(existsSync(new URL('../.github/workflows/'+workflow.file,import.meta.url)));
  for (const item of probes) assert.ok(existsSync(new URL('../data/'+item.file,import.meta.url)));
  assert.ok(related('bcb',edges).includes('quotes'));
  assert.ok(related('quotes',edges,true).includes('bcb'));
  assert.ok(!related('bcb',edges).includes('brain'));
});

test('classifica separadamente estrutura, atualidade e janelas indisponíveis', () => {
  const base = {pair:'USD/BRL',value:5,reference_datetime:'2026-12-17T12:00:00Z'};
  assert.equal(assess(probe,base,now).status,'operational');
  assert.equal(assess(probe,{...base,value:'5'},now).status,'failed');
  assert.equal(assess(probe,{...base,reference_datetime:'2026-12-01'},now).status,'stale');
  assert.equal(assess(probe,{...base,reference_datetime:'2026-12-01'},now).referenceDay,'2026-12-01');
  assert.equal(assess(probe,{...base,reference_datetime:'2026-02-31'},now).observed,null);
  assert.equal(assess(probe,{...base,reference_datetime:'2027-02-01'},now).status,'stale');
  assert.equal(assess(probes.find(item=>item.id==='ticker-feed'),{quotes:[]},now).status,'failed');
});

test('resultados reais da base e trajetos agregados são reproduzíveis', () => {
  const byId = id => probes.find(item=>item.id===id);
  for (const id of ['comex-feed','news-feed','futures-feed','weather-feed','lineup-feed']) {
    const item=byId(id);
    assert.notEqual(assess(item,readData(item.file),now).status,'failed',id);
  }
  assert.deepEqual(summarizeTrade(readData('mundo-comex.json')),trade);
  assert.ok(trade.routes.every(item=>item.kg>0));
  assert.equal(summarizeTrade({latestMonth:'2026-11',products:{palma:{months:[{month:'2026-11',origins:[{country:'constructor',kg:3}]}]}}}),null);
});

test('fila limita concorrência, une duplicatas e registra início e fim', async () => {
  const releases=[];
  let calls=0;
  const monitor=createMonitor({concurrency:1,fetchData:()=>new Promise(resolve=>{
    calls+=1;
    releases.push(()=>resolve(new Response(JSON.stringify({pair:'USD/BRL',value:5,reference_datetime:new Date().toISOString()}))));
  })});
  const first=monitor.enqueue(probe);
  assert.strictEqual(monitor.enqueue(probe),first);
  const second=monitor.enqueue({...probe,id:'other'});
  assert.equal(calls,1);
  assert.equal(monitor.history[0].state,'Aguardando processamento');
  releases.shift()();
  assert.equal((await first).status,'operational');
  assert.equal(calls,2);
  releases.shift()();
  await second;
  assert.equal(monitor.pending.size,0);
  assert.ok(monitor.history.every(item=>item.finished>=item.started && item.started>=item.requested));
});

test('não repete limite do fornecedor e preserva ausência de evidência', async () => {
  let calls=0;
  const monitor=createMonitor({fetchData:async()=>{
    calls+=1;
    return new Response(null,{status:429});
  }});
  assert.equal((await monitor.enqueue(probe)).status,'unknown');
  assert.equal(calls,1);
});

test('nova tentativa para HTTP 5xx é limitada e erro de JSON é explícito', async () => {
  let calls=0;
  const monitor=createMonitor({fetchData:async()=>{
    calls+=1;
    return calls===1?new Response(null,{status:503}):new Response('incompleto');
  }});
  const report=await monitor.enqueue(probe);
  assert.equal(report.status,'failed');
  assert.equal(report.attempts,2);
  assert.equal(report.availability,'Artefato acessível');
  assert.equal(report.counts.failed,1);
});

test('estima a próxima janela UTC de cron e ignora expressão inválida', () => {
  assert.equal(nextCron(['25 13 * * 1-5'],now),Date.parse('2026-12-18T13:25:00Z'));
  assert.equal(nextCron(['7,22,37,52 * * * *'],now),Date.parse('2026-12-17T16:07:00Z'));
  assert.equal(nextCron(['0 0 1 * 0'],now),Date.parse('2026-12-20T00:00:00Z'));
  assert.equal(nextCron(['60 12 * * *','* * * * bogus'],now),null);
});
