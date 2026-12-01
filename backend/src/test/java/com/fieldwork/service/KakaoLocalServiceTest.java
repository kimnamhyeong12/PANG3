package com.fieldwork.service;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;
import org.springframework.http.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class KakaoLocalServiceTest {
    @Test void relayUsesOnlyServerCredentialAndTheFixedHost(){
        var rest=new RestTemplate();var server=MockRestServiceServer.bindTo(rest).build();
        server.expect(requestTo("https://dapi.kakao.com/v2/local/search/address.json?query=test"))
            .andExpect(header("Authorization","KakaoAK server-only"))
            .andRespond(withSuccess("{\"documents\":[]}",MediaType.APPLICATION_JSON));
        assertEquals(java.util.List.of(),new KakaoLocalService(rest,"server-only").lookup("search/address.json",Map.of("query","test")).get("documents"));
        server.verify();
    }
    @Test void arbitraryDestinationsInvalidCoordinatesAndCredentialsCannotBeSubmitted(){
        var service=new KakaoLocalService(new RestTemplate(),"server-only");
        for(var params:java.util.List.of(Map.of("url","https://internal"),Map.of("x","NaN","y","35"),Map.of("x","129","y","91"),Map.of("query","test","key","client-key")))
            assertEquals(400,assertThrows(ResponseStatusException.class,()->service.lookup("geo/coord2address.json",params)).getStatusCode().value());
        assertEquals(400,assertThrows(ResponseStatusException.class,()->service.lookup("../../metadata",Map.of())).getStatusCode().value());
    }
    @Test void upstreamErrorsDoNotExposeResponseBodiesOrSecrets(){
        var rest=new RestTemplate();var server=MockRestServiceServer.bindTo(rest).build();
        server.expect(anything()).andRespond(withStatus(HttpStatus.UNAUTHORIZED).body("secret provider diagnostic /app/private"));
        var error=assertThrows(ResponseStatusException.class,()->new KakaoLocalService(rest,"server-only").lookup("search/address.json",Map.of("query","test")));
        assertEquals(502,error.getStatusCode().value());assertFalse(error.getReason().contains("secret"));server.verify();
    }
}
