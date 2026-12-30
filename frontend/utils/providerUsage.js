import { apiFetch } from './auth';

export async function reserveProviderUsage(product,units=1) {
  const response=await apiFetch(`${process.env.EXPO_PUBLIC_API_BASE_URL || ''}/api/maps/usage/permit`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({product,units}),
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Object.assign(new Error(data?.message || '지도·경로 사용량을 확인하지 못했습니다.'),{code:data?.code,resetAt:data?.resetAt});
  if(data?.allowed!==true || data.units!==units || !(Date.parse(data.validUntil)>Date.now()))
    throw new Error('지도·경로 사용량을 확인하지 못했습니다.');
  return data;
}
