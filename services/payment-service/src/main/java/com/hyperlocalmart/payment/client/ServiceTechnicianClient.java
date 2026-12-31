package com.hyperlocalmart.payment.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.payment.client.dto.ServiceTechnicianSecurityDepositRefundRow;
import com.hyperlocalmart.payment.config.UserServiceProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Component
@RequiredArgsConstructor
@Slf4j
public class ServiceTechnicianClient {

    private final RestClient.Builder restClientBuilder;
    private final UserServiceProperties userServiceProperties;

    public Optional<String> displayName(UUID technicianUserId) {
        if (technicianUserId == null) {
            return Optional.empty();
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/service-technicians/{userId}", technicianUserId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return Optional.empty();
            }
            Object name = response.getData().get("displayName");
            if (name == null) {
                return Optional.empty();
            }
            String text = name.toString().trim();
            return text.isEmpty() ? Optional.empty() : Optional.of(text);
        } catch (RestClientResponseException ex) {
            log.debug("Technician name lookup failed for {}: {}", technicianUserId, ex.getMessage());
            return Optional.empty();
        }
    }

    public List<ServiceTechnicianSecurityDepositRefundRow> listSecurityDepositRefundRequests(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<List<ServiceTechnicianSecurityDepositRefundRow>> response = client.get()
                    .uri(uriBuilder -> {
                        var b = uriBuilder.path("/api/v1/internal/service-technicians/security-deposit/refund-requests");
                        if (townId != null) {
                            b.queryParam("townId", townId);
                        }
                        return b.build();
                    })
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<ServiceTechnicianSecurityDepositRefundRow>>>() {});
            if (response == null || response.getData() == null) {
                return Collections.emptyList();
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            log.debug("Technician deposit refund list skipped: {}", ex.getMessage());
            return Collections.emptyList();
        }
    }

    public void applySecurityDepositRefundPaid(UUID refundRequestId, UUID settlementId) {
        if (refundRequestId == null || settlementId == null) {
            return;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = new HashMap<>();
        body.put("refundRequestId", refundRequestId);
        body.put("settlementId", settlementId);
        client.post()
                .uri("/api/v1/internal/service-technicians/security-deposit/refund-paid")
                .body(body)
                .retrieve()
                .toBodilessEntity();
    }
}