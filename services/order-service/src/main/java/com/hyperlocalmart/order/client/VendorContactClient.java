package com.hyperlocalmart.order.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.config.RestClientFactory;
import com.hyperlocalmart.order.config.VendorServiceProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class VendorContactClient {

    private final RestClientFactory restClients;
    private final VendorServiceProperties vendorServiceProperties;

    public VendorNotifyContact findContact(UUID vendorId) {
        if (vendorId == null) {
            return null;
        }
        try {
            RestClient client = restClients.forBaseUrl(vendorServiceProperties.getBaseUrl());
            ApiResponse<VendorNotifyContact> response = client.get()
                    .uri("/api/v1/internal/vendors/{vendorId}/notify-contact", vendorId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<VendorNotifyContact>>() {});
            if (response == null || response.getData() == null) {
                return null;
            }
            return response.getData();
        } catch (Exception ex) {
            log.warn("Vendor notify contact lookup failed for {}: {}", vendorId, ex.getMessage());
            return null;
        }
    }

    public record VendorNotifyContact(UUID vendorId, UUID userId, String phone) {
    }
}