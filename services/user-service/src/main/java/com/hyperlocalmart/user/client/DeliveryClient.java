package com.hyperlocalmart.user.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.user.config.DeliveryServiceProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Map;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class DeliveryClient {

    private final RestClient.Builder restClientBuilder;
    private final DeliveryServiceProperties deliveryServiceProperties;

  /**
   * Super-admin switch on the delivery agent: when true, staff may sign in on the delivery portal
   * while the user account is still {@code PENDING_PHONE}.
   */
    public boolean isAgentLoginWithoutPhoneVerificationAllowed(UUID userId) {
        if (userId == null) {
            return false;
        }
        try {
            RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/users/{userId}/agent-login-without-phone-verification", userId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return response != null
                    && response.getData() != null
                    && Boolean.TRUE.equals(response.getData().get("allowed"));
        } catch (Exception ex) {
            log.warn("Agent login bypass lookup failed for user {}: {}", userId, ex.getMessage());
            return false;
        }
    }
}