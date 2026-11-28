package com.hyperlocalmart.delivery.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.delivery.config.VendorServiceProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class VendorClient {

    private final RestClient.Builder restClientBuilder;
    private final VendorServiceProperties vendorServiceProperties;

    public ShopSnapshot getShop(UUID shopId) {
        RestClient client = restClientBuilder.baseUrl(vendorServiceProperties.getBaseUrl()).build();
        ApiResponse<ShopSnapshot> response = client.get()
                .uri("/api/v1/internal/shops/{shopId}", shopId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<ShopSnapshot>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Shop not found");
        }
        return response.getData();
    }

    public record ShopSnapshot(
            UUID id,
            UUID vendorId,
            String shopName,
            String address,
            String pincode,
            String phone
    ) {
    }

    public long countVendorsInTown(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(vendorServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<Map<String, Long>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/vendors/count", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Long>>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not count vendors for town");
            }
            Long count = response.getData().get("count");
            return count == null ? 0L : count;
        } catch (RestClientResponseException ex) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not count vendors for town");
        }
    }

    public void syncDiagnosticsFieldAgent(SyncFieldAgentRequest request) {
        RestClient client = restClientBuilder.baseUrl(vendorServiceProperties.getBaseUrl()).build();
        client.post()
                .uri("/api/v1/internal/vendors/diagnostics/field-agents/sync")
                .body(request)
                .retrieve()
                .toBodilessEntity();
    }
}
