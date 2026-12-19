import test from 'node:test';
import assert from 'node:assert/strict';
import {marketHandler,marketSnapshot,verifyPortalSession} from '../supabase/functions/mn-market-close/handler.mjs';
import {assess} from '../cerebro/monitor.mjs';

const token = 'x'.repeat(43);
const ids = ['dow','sp500','nasdaq','ibov','cme','klci','nifty','idx','shcomp','nikkei','hsi','dax'];
const quote = (id, as_of='2026-12-18') => ({
  id, symbol:id, source:'Fonte simulada', price:105, previous_close:100, as_of
});
const snapshot = quotes => JSON.stringify({schema_version:1, quotes});
const probe = {schema:'ticker', privateFeed:true, date:'reference_date', days:5};
const now = Date.parse('2026-12-19T10:00:00Z');
const request = authorization => new Request('https://example.com/market-close', {
  method:'POST', headers:authorization?{Authorization:'Bearer '+token}:{},
});

test('Blocks missing or rejected sessions and valid sessions without stocks access',async () => {
  let snapshotReads = 0;
  const readSnapshot = () => {snapshotReads++;return '{}';};
  const denied = marketHandler({verifySession:async()=>false,authorizeMarket:async()=>true,readSnapshot});
  assert.equal((await denied(request(false))).status,401);
  assert.equal((await denied(request(true))).status,401);
  const noGrant = marketHandler({verifySession:async()=>true,authorizeMarket:async()=>false,readSnapshot});
  assert.equal((await noGrant(request(true))).status,403);
  assert.equal(snapshotReads,0);
});

test('Returns an empty feed only after both access checks and disables caching',async () => {
  const handle = marketHandler({
    verifySession:async value=>value===token,
    authorizeMarket:async value=>value===token,
    readSnapshot:()=>undefined,
  });
  const response = await handle(request(true));
  assert.equal(response.status,200);
  assert.match(response.headers.get('Cache-Control'),/no-store/);
  const report = assess(probe,await response.json(),now);
  assert.equal(report.issue,'ticker-unpublished');
});

test('Counts a complete fresh feed and flags incomplete or old observations',() => {
  const read = rows => marketSnapshot(snapshot(rows),new Date(now));
  assert.equal(assess(probe,read(ids.map(id=>quote(id))),now).status,'operational');
  assert.equal(assess(probe,read([quote('dow')]),now).issue,'ticker-incomplete');
  const rows = ids.map(id=>quote(id,id==='cme'?'2026-12-12':undefined));
  assert.equal(assess(probe,read(rows),now).status,'stale');
  assert.throws(()=>read([quote('dow'),quote('dow')]));
  assert.throws(()=>read([quote('dow','2026-12-32')]));
});

test('Sends the portal origin and delegates session validation to the existing route',async () => {
  const signal = AbortSignal.timeout(1000);
  const result = await verifyPortalSession('https://example.com/portal-v7',token,signal,async (url,options) => {
    assert.equal(url,'https://example.com/portal-v7');
    assert.equal(options.headers.Origin,'https://inteligencia-design.github.io');
    assert.equal(options.headers.Authorization,'Bearer '+token);
    assert.equal(options.redirect,'error');
    assert.equal(options.signal,signal);
    assert.deepEqual(JSON.parse(options.body),{action:'validate',screen:'home'});
    return new Response(null,{status:204});
  });
  assert.equal(result,true);
  assert.equal(await verifyPortalSession('https://example.com/portal-v7',token,signal,async()=>new Response(null,{status:401})),false);
});
