/** Reserve before SDK use. Unused permits are intentionally not refunded. */
export function createProviderPermitPool(reserve, { batchSize = 10, now = Date.now } = {}) {
  let remaining=0, expires=0, pending=null, failure=null;
  const expire=()=>{if(now()>=expires)remaining=0;};
  async function refill() {
    if(pending)return pending;
    pending=Promise.resolve().then(()=>reserve(batchSize)).then(grant=>{
      const until=Date.parse(grant?.validUntil);
      if(grant?.allowed!==true || grant.units!==batchSize || !Number.isFinite(until) || until<=now())
        throw new Error('지도 사용량을 확인하지 못했습니다. 다시 열어 주세요.');
      expire();
      if(expires!==until)remaining=0;
      expires=until;remaining+=batchSize;failure=null;
    }).catch(error=>{failure=error;throw error;}).finally(()=>{pending=null;});
    return pending;
  }
  return {
    async ready(){expire();if(!remaining)await refill();},
    take(){
      expire();
      if(!remaining)throw failure || new Error('지도 사용량을 확인 중입니다. 잠시 후 다시 열어 주세요.');
      remaining--;
      if(remaining<2 && !failure)void refill().catch(()=>{});
    },
  };
}
