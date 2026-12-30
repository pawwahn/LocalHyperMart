package com.hyperlocalmart.user.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.user.config.OrderServiceProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class OrderDriverHireClient {

    private final RestClient.Builder restClientBuilder;
    private final OrderServiceProperties orderServiceProperties;

    public boolean hasOpenDriverAssignment(UUID driverUserId) {
        if (driverUserId == null) {
            return false;
        }
        try {
            RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/driver-hire/drivers/{driverUserId}/assignment-open", driverUserId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return true;
            }
            Object raw = response.getData().get("open");
            if (raw instanceof Boolean b) {
                return b;
            }
            return "true".equalsIgnoreCase(String.valueOf(raw));
        } catch (Exception ex) {
            return true;
        }
    }
}