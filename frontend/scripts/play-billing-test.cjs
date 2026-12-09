const assert = require('node:assert/strict');
const babel = require('@babel/core');
const path = require('node:path');
const moduleValue = { exports: {} };
new Function('module', 'exports', babel.transformFileSync(path.join(__dirname, '../utils/playBillingFlow.js'), {
  configFile: false, babelrc: false, plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
}).code)(moduleValue, moduleValue.exports);
const { selectPlayOffer, createPlayBillingFlow } = moduleValue.exports;
const regular = { billingPeriod: 'P1M', recurrenceMode: 1, priceCurrencyCode: 'KRW', priceAmountMicros: '2900000000', formattedPrice: '₩2,900' };
const offer = (trial = false, changes = {}) => ({ basePlanIdAndroid: 'monthly', offerTokenAndroid: trial ? 'trial-token' : 'base-token',
  pricingPhasesAndroid: { pricingPhaseList: [...(trial ? [{ billingPeriod: 'P7D', billingCycleCount: 1, priceAmountMicros: '0' }] : []), regular] }, ...changes });
const product = offers => [{ id: 'pinwork_premium', type: 'subs', subscriptionOffers: offers }];
const purchase = { productId: 'pinwork_premium', purchaseState: 'purchased', purchaseToken: 'fixture-token' };
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture({ ready = true, products = product([offer(), offer(true)]), purchases = [], platform = 'android', rejectVerification = false } = {}) {
  const calls = [], states = [], notices = [], verified = [];
  let update, error;
  const store = {
    purchaseUpdatedListener: fn => { update = fn; return { remove: () => calls.push('remove-updates') }; },
    purchaseErrorListener: fn => { error = fn; return { remove: () => calls.push('remove-errors') }; },
    initConnection: async () => true, endConnection: async () => calls.push('end'),
    fetchProducts: async args => { assert.deepEqual(args, { skus: ['pinwork_premium'], type: 'subs' }); return products; },
    getAvailablePurchases: async () => purchases,
    requestPurchase: async args => { calls.push(['buy', args]); },
    finishTransaction: async args => { calls.push(['finish', args]); },
  };
  const flow = createPlayBillingFlow({ store, platform, request: async (url, body) => {
    calls.push([url, body]);
    if (url === '/config') return { ready, accountId: 'bound-account' };
    if (rejectVerification) throw Error('verification-rejected');
    return { active: true, acknowledged: true, expiresAt: '2099-01-01T00:00:00Z' };
  }, onState: value => states.push(value), onNotice: value => notices.push(value), onVerified: value => verified.push(value) });
  return { flow, calls, states, notices, verified, emit: value => update(value), error: value => error(value) };
}
(async () => {
  assert.equal(selectPlayOffer([]), null);
  assert.equal(selectPlayOffer(product([offer(), offer(true)])).trialDays, 0, 'app trial never stacks a Play trial');
  assert.equal(selectPlayOffer(product([offer(true)])), null, 'a trial-only offer is not substituted for the paid base plan');
  assert.equal(selectPlayOffer(product([offer()])).trialDays, 0, 'ineligible accounts get no trial claim');
  for (const invalid of [offer(false, { basePlanIdAndroid: 'annual' }), offer(false, { offerTokenAndroid: '' }),
    offer(false, { installmentPlanDetailsAndroid: {} }), offer(false, { pricingPhasesAndroid: { pricingPhaseList: [{ ...regular, priceAmountMicros: '15000000000' }] } }),
    offer(false, { pricingPhasesAndroid: { pricingPhaseList: [{ ...regular, billingPeriod: 'P1Y' }] } })])
    assert.equal(selectPlayOffer(product([invalid])), null, 'unadvertised plans/prices are never silently purchased');
  const good = fixture(); await good.flow.start(); await good.flow.buy();
  const params = good.calls.find(call => call[0] === 'buy')[1];
  assert.equal(params.request.google.obfuscatedAccountId, 'bound-account');
  assert.equal(params.request.google.subscriptionOffers[0].offerToken, 'base-token');
  good.emit(purchase); good.emit(purchase); await tick();
  assert.equal(good.calls.filter(call => call[0] === '/verify').length, 1, 'duplicate callbacks share verification');
  assert.equal(good.calls.filter(call => call[0] === 'finish').length, 1);
  assert.equal(good.verified.length, 1);
  good.flow.dispose(); assert.ok(good.calls.includes('remove-updates')); assert.ok(good.calls.includes('remove-errors'));
  const blocked = fixture({ ready: false }); await blocked.flow.start(); await blocked.flow.buy();
  assert.equal(blocked.calls.some(call => call[0] === 'buy'), false, 'no payment sheet before backend readiness');
  const missing = fixture({ products: [] }); await missing.flow.start(); await missing.flow.buy();
  assert.equal(missing.calls.some(call => call[0] === 'buy'), false);
  const denied = fixture({ rejectVerification: true }); await denied.flow.start(); denied.emit(purchase); await tick();
  assert.equal(denied.calls.some(call => call[0] === 'finish'), false); assert.equal(denied.verified.length, 0);
  const pending = fixture(); await pending.flow.start(); pending.emit({ ...purchase, purchaseState: 'pending' }); await tick();
  assert.equal(pending.calls.some(call => call[0] === '/verify'), false); assert.equal(pending.verified.length, 0);
  const restored = fixture({ purchases: [purchase] }); await restored.flow.start(); assert.equal(restored.verified.length, 1);
  const canceled = fixture(); await canceled.flow.start(); canceled.error({ code: 'user-cancelled' }); assert.equal(canceled.notices.length, 0);
  const stale = fixture(); await stale.flow.start(); stale.flow.dispose(); stale.emit(purchase); await tick(); assert.equal(stale.verified.length, 0);
  const ios = fixture({ platform: 'ios' }); await ios.flow.start(); assert.equal(ios.states.at(-1).ready, false);
  console.log('PASS Play billing: eligible offers, exact plan/price, server gate, account binding, duplicate callbacks, pending/cancel/failure, restore and cleanup');
})().catch(error => { console.error(error); process.exitCode = 1; });
