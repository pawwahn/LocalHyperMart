package com.hyperlocalmart.notification.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.notification.config.TownServiceProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Map;

@Slf4j
@Component
@RequiredArgsConstructor
public class TownPlatformClient {

    private final RestClient.Builder restClientBuilder;
    private final TownServiceProperties townServiceProperties;

    /**
     * Super-admin platform flag for hire-driver trip OTP SMS ({@code DRIVER_HIRE_TRIP_OTP},
     * {@code DRIVER_HIRE_TRIP_COMPLETE_OTP}). Defaults to false when unset or town-service is unreachable.
     */
    public boolean isDriverHireTripOtpSmsEnabled() {
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/platform/driver-hire")
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (response == null || response.getData() == null) {
                return false;
            }
            Object raw = response.getData().get("tripOtpSmsEnabled");
            if (raw instanceof Boolean b) {
                return b;
            }
            if (raw != null) {
                return Boolean.parseBoolean(String.valueOf(raw));
            }
            return false;
        } catch (Exception ex) {
            log.warn("Could not load driver-hire platform settings: {}", ex.getMessage());
            return false;
        }
    }
}