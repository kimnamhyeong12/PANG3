package com.fieldwork.service;

import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;

/** Authenticated, bounded local search relay. Neither host nor credentials come from the client. */
@Service
public class KakaoLocalService {
    private static final Set<String> PATHS = Set.of("search/address.json","search/keyword.json","geo/coord2address.json","geo/coord2regioncode.json");
    private static final Set<String> PARAMETERS = Set.of("query","x","y","radius","page","size","sort","analyze_type","input_coord","output_coord");
    private final String key;
    private final RestTemplate rest;
    private static final com.fieldwork.security.RequestBudget PROVIDER_BUDGET = new com.fieldwork.security.RequestBudget();
    @org.springframework.beans.factory.annotation.Autowired
    public KakaoLocalService(@Value("${kakao.rest-api-key:}") String key, @Value("${KAKAO_REST_API_KEY:}") String envKey) {
        this(configuredClient(), key.isBlank() ? envKey : key);
    }
    KakaoLocalService(RestTemplate rest, String key) { this.rest=rest; this.key=key; }
    @org.springframework.beans.factory.annotation.Autowired
    void enforceQuota(ExternalApiQuotaService quota) {
        rest.setInterceptors(java.util.List.of(new ProviderQuotaInterceptor(quota)));
    }
    private static RestTemplate configuredClient() {
        var factory=new SimpleClientHttpRequestFactory(); factory.setConnectTimeout(3000); factory.setReadTimeout(5000);
        return new RestTemplate(factory);
    }
    public Map<String,Object> lookup(String path, Map<String,String> parameters) {
        if (!PATHS.contains(path) || parameters.size()>10 || !PARAMETERS.containsAll(parameters.keySet())) throw invalid();
        for (var entry:parameters.entrySet()) {
            String value=entry.getValue();
            if (value==null || value.length()>255 || value.chars().anyMatch(Character::isISOControl)) throw invalid();
            switch(entry.getKey()) {
                case "x" -> number(value,-180,180);
                case "y" -> number(value,-90,90);
                case "radius" -> integer(value,0,20000);
                case "page" -> integer(value,1,45);
                case "size" -> integer(value,1,30);
                case "sort" -> { if(!Set.of("accuracy","distance").contains(value))throw invalid(); }
                case "analyze_type" -> { if(!Set.of("similar","exact").contains(value))throw invalid(); }
                case "input_coord", "output_coord" -> { if(!value.equals("WGS84"))throw invalid(); }
                default -> { if(value.isBlank())throw invalid(); }
            }
        }
        if (path.startsWith("search/") && !parameters.containsKey("query")
                || path.startsWith("geo/") && (!parameters.containsKey("x") || !parameters.containsKey("y"))) throw invalid();
        if (key.isBlank()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"지도 검색을 준비 중입니다.");
        if (!reserveLookup())
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"지도 검색 요청이 많습니다. 잠시 후 다시 시도해 주세요.");
        var uri=UriComponentsBuilder.fromUriString("https://dapi.kakao.com/v2/local/"+path);
        parameters.forEach(uri::queryParam);
        var headers=new HttpHeaders();headers.set("Authorization","KakaoAK "+key);
        try {
            var body=rest.exchange(uri.build().encode().toUri(),HttpMethod.GET,new HttpEntity<>(headers),new ParameterizedTypeReference<Map<String,Object>>(){}).getBody();
            if(body==null)throw new RestClientException("Empty lookup response");
            return body;
        } catch(RestClientException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"지도 검색을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        }
    }
    static boolean reserveLookup() {
        return PROVIDER_BUDGET.allow("local-search", 300, 60000, System.currentTimeMillis());
    }
    private static void integer(String value,int min,int max){try{int n=Integer.parseInt(value);if(n<min||n>max)throw invalid();}catch(NumberFormatException e){throw invalid();}}
    private static void number(String value,double min,double max){try{double n=Double.parseDouble(value);if(!Double.isFinite(n)||n<min||n>max)throw invalid();}catch(NumberFormatException e){throw invalid();}}
    private static ResponseStatusException invalid(){return new ResponseStatusException(HttpStatus.BAD_REQUEST,"지도 검색 조건을 확인해 주세요.");}
}
