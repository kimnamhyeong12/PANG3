import { useEffect,useMemo,useRef,useState } from 'react';
import { reserveProviderUsage } from './providerUsage';

/** Mount a new provider session only after the server has charged its shared budget. */
export function useProviderAdmission(product,identity,units,onError,enabled=true) {
  const [state,setState]=useState(null),errorRef=useRef(onError);
  errorRef.current=onError;
  const key=`${product}:${identity}:${units}`;
  // A -> B -> A must not reuse the old A grant while the new admission is pending.
  const ticket=useMemo(()=>({}),[key,enabled]);
  useEffect(()=>{
    let live=true;
    if(!enabled)return()=>{live=false;};
    reserveProviderUsage(product,units).then(grant=>{if(live)setState({ticket,grant});})
      .catch(error=>{if(live){setState({ticket,error});errorRef.current?.({nativeEvent:{message:error.message,code:error.code,resetAt:error.resetAt}});}});
    return()=>{live=false;};
  },[ticket]);
  return enabled && state?.ticket===ticket?state:null;
}
