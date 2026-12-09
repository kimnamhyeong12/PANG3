export const PLAY_PRODUCT = 'pinwork_premium';
export const PLAY_BASE_PLAN = 'monthly';

// Select only the advertised plan; never silently purchase another period or an installment plan.
export function selectPlayOffer(products) {
  const product = products?.find(item => item.id === PLAY_PRODUCT && item.type === 'subs');
  const candidates = (product?.subscriptionOffers || []).flatMap(offer => {
    const phases = offer.pricingPhasesAndroid?.pricingPhaseList || [];
    const regular = phases.at(-1);
    if (offer.basePlanIdAndroid !== PLAY_BASE_PLAN || !offer.offerTokenAndroid || offer.installmentPlanDetailsAndroid
      || !regular || regular.billingPeriod !== 'P1M' || regular.recurrenceMode !== 1
      || regular.priceCurrencyCode !== 'KRW' || Number(regular.priceAmountMicros) !== 2900000000) return [];
    const trial = phases.length === 2 && Number(phases[0].priceAmountMicros) === 0
      && ['P7D', 'P1W'].includes(phases[0].billingPeriod) && phases[0].billingCycleCount === 1;
    // The seven-day, seven-visit/report trial is granted by Pinwork without a Play purchase.
    // Do not stack a second Google Play free trial onto that approved policy.
    if (trial || phases.length !== 1) return [];
    return [{ token: offer.offerTokenAndroid, price: regular.formattedPrice, trialDays: trial ? 7 : 0 }];
  });
  return candidates[0] || null;
}

export function createPlayBillingFlow({ store, request, platform, onState, onNotice, onVerified }) {
  let disposed = false, busy = false, connected = false, selection = null, config = null;
  let updates, errors;
  const inFlight = new Map();
  const update = state => { if (!disposed) onState(state); };
  const notice = (title, text) => { if (!disposed) onNotice({ title, text }); };
  const verify = purchase => {
    if (disposed || purchase.productId !== PLAY_PRODUCT || purchase.purchaseState !== 'purchased' || !purchase.purchaseToken) return Promise.resolve(false);
    const token = purchase.purchaseToken;
    if (inFlight.has(token)) return inFlight.get(token);
    const work = (async () => {
      try {
        const result = await request('/verify', { purchaseToken: token });
        if (disposed) return false;
        if (!result.active || !result.acknowledged) {
          notice('구독 상태를 확인해 주세요', '아직 이용 가능한 구독으로 확인되지 않았어요. 결제를 반복하지 말고 구매 복원을 이용해 주세요.');
          return false;
        }
        await store.finishTransaction({ purchase, isConsumable: false });
        if (!disposed) onVerified(result);
        return true;
      } finally { inFlight.delete(token); }
    })();
    inFlight.set(token, work);
    return work;
  };
  const restore = async (silent = false) => {
    if (disposed || !connected) return;
    config = await request('/config');
    if (!config.ready) { if (!silent) notice('구매 확인을 준비 중이에요', '서버의 Google Play 구매 확인 설정이 완료된 뒤 이용할 수 있어요.'); return; }
    let restored = false;
    for (const purchase of await store.getAvailablePurchases()) restored = await verify(purchase) || restored;
    if (!restored && !silent) notice('구독 내역 확인', '현재 Google Play 계정에서 이용 가능한 핀워크 구독을 찾지 못했어요.');
  };
  return {
    async start() {
      if (platform !== 'android') { update({ loading: false, ready: false, message: 'Google Play 구독은 Android에서 이용할 수 있어요.' }); return; }
      try {
        updates = store.purchaseUpdatedListener(purchase => {
          if (purchase.purchaseState === 'pending') notice('결제 승인 대기 중', '승인이 끝나면 구독을 다시 확인해요. 아직 구독이 활성화되지 않았어요.');
          else void verify(purchase).catch(() => notice('구매 확인이 필요해요', 'Google Play 결제가 완료됐다면 다시 결제하지 말고 구매 복원을 눌러 주세요.'));
        });
        errors = store.purchaseErrorListener(error => {
          busy = false; update({ busy: false });
          if (!['user-cancelled', 'E_USER_CANCELLED'].includes(error.code)) notice('결제하지 못했어요', 'Google Play 연결 상태를 확인한 뒤 다시 시도해 주세요.');
        });
        connected = await store.initConnection();
        if (disposed) { if (connected) await store.endConnection(); return; }
        if (!connected) throw Error('store-unavailable');
        const products = await store.fetchProducts({ skus: [PLAY_PRODUCT], type: 'subs' });
        if (disposed) return;
        selection = selectPlayOffer(products);
        try { config = await request('/config'); } catch { config = { ready: false }; }
        update({ loading: false, ready: Boolean(selection && config.ready), selection,
          message: !selection ? 'Google Play 구독 상품을 준비 중이에요.' : !config.ready ? '구매 확인 서비스를 준비 중이에요.' : '' });
        if (config.ready) await restore(true);
      } catch {
        update({ loading: false, ready: false, message: 'Google Play에서 구독 정보를 불러오지 못했어요. Play 스토어에서 설치한 앱인지 확인해 주세요.' });
      }
    },
    async buy() {
      if (disposed || busy) return;
      if (!selection) { notice('구독 상품을 준비 중이에요', 'Play 스토어에 구독 상품이 등록되면 이용할 수 있어요.'); return; }
      busy = true; update({ busy: true });
      try {
        // Recheck authenticated backend readiness immediately before opening the payment sheet.
        config = await request('/config');
        if (!config.ready || !config.accountId) throw Error('verification-not-ready');
        await store.requestPurchase({ type: 'subs', request: { google: {
          skus: [PLAY_PRODUCT], obfuscatedAccountId: config.accountId,
          subscriptionOffers: [{ sku: PLAY_PRODUCT, offerToken: selection.token }],
        } } });
      } catch (error) {
        if (!['user-cancelled', 'E_USER_CANCELLED'].includes(error.code)) notice('결제를 시작하지 못했어요', '구독 상품과 서버 연결을 확인한 뒤 다시 시도해 주세요.');
      } finally { busy = false; update({ busy: false }); }
    },
    async restore() {
      if (busy || disposed) return;
      busy = true; update({ busy: true });
      try { await restore(); } catch { notice('구매 확인을 완료하지 못했어요', '같은 Google Play 계정과 핀워크 계정으로 로그인했는지 확인하고 다시 시도해 주세요.'); }
      finally { busy = false; update({ busy: false }); }
    },
    dispose() { disposed = true; updates?.remove(); errors?.remove(); if (connected) void Promise.resolve(store.endConnection()).catch(() => {}); },
  };
}
