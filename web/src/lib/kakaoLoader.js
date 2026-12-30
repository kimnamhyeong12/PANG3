// 카카오맵 JS SDK를 한 번만 로드한다 (services: 주소 검색용 Geocoder/Places)
import { api } from '../api/client.js';
import { createProviderPermitPool } from '../../../frontend/utils/providerPermitPool.js';
let loadingPromise = null;
const permits=createProviderPermitPool(units=>api.post('/api/maps/usage/permit',{product:'map-web',units}));
async function admitted(kakao) {
  await permits.ready();
  if(!kakao.maps.Map.__pinworkQuotaWrapped) {
    const Original=kakao.maps.Map;
    function BudgetedMap(...args){permits.take();return Reflect.construct(Original,args);}
    BudgetedMap.prototype=Original.prototype;
    Object.setPrototypeOf(BudgetedMap,Original);
    BudgetedMap.__pinworkQuotaWrapped=true;
    kakao.maps.Map=BudgetedMap;
  }
  return kakao;
}

export function loadKakaoMaps() {
  if (window.kakao?.maps?.LatLng) return admitted(window.kakao);
  if (loadingPromise) return loadingPromise;

  loadingPromise = permits.ready().then(()=>import.meta.env.VITE_KAKAO_MAP_KEY || null)
    .then(async key => key || (await api.get('/api/client-config')).kakaoMapKey)
    .then(appKey => {
      if (!appKey) throw new Error('지도 설정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
      return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${appKey}&autoload=false&libraries=services`;
    script.async = true;
    script.onload = () => {
      if (!window.kakao?.maps) {
        reject(new Error('카카오맵 SDK를 초기화하지 못했습니다.'));
        return;
      }
      window.kakao.maps.load(() => {admitted(window.kakao).then(resolve,reject);});
    };
    script.onerror = () => {
      loadingPromise = null;
      script.remove();
      reject(new Error('카카오맵 SDK를 불러오지 못했습니다. 앱 키와 카카오 개발자 콘솔의 사이트 도메인 등록을 확인해주세요.'));
    };
    document.head.appendChild(script);
      });
    }).catch(error => { loadingPromise = null; throw error; });
  return loadingPromise;
}
