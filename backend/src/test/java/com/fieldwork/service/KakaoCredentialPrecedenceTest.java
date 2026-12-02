package com.fieldwork.service;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import static org.junit.jupiter.api.Assertions.*;

class KakaoCredentialPrecedenceTest {
    private StandardEnvironment environment(Map<String,Object> container) {
        var env = new StandardEnvironment();
        env.getPropertySources().remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        env.getPropertySources().remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
        env.getPropertySources().addLast(new MapPropertySource("ssm", Map.of("kakao.rest-api-key", "ssm-test-credential")));
        env.getPropertySources().addFirst(new SystemEnvironmentPropertySource("container", container));
        return env;
    }
    @Test void emptyContainerDefaultMasksValidSsmCredential() {
        assertEquals("", environment(Map.of("KAKAO_REST_API_KEY", "")).getProperty("kakao.rest-api-key"));
    }
    @Test void absentContainerOverridePreservesSsmAndExplicitOverrideStillWorks() {
        assertEquals("ssm-test-credential", environment(Map.of()).getProperty("kakao.rest-api-key"));
        assertEquals("explicit-test-credential", environment(Map.of("KAKAO_REST_API_KEY", "explicit-test-credential")).getProperty("kakao.rest-api-key"));
    }
}
