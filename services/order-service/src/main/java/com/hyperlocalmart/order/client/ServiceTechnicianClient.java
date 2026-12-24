package com.hyperlocalmart.order.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.config.RestClientFactory;
import com.hyperlocalmart.order.config.UserServiceProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class ServiceTechnicianClient {

    private final RestClientFactory restClients;
    private final UserServiceProperties userServiceProperties;

    public List<TechnicianCard> available(UUID townId, String skill) {
        if (townId == null || skill == null || skill.isBlank()) {
            return List.of();
        }
        try {
            RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
            ApiResponse<List<TechnicianCard>> response = client.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/service-technicians/available")
                            .queryParam("townId", townId)
                            .queryParam("skill", skill)
                            .build())
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (response == null || response.getData() == null) {
                return List.of();
            }
            return response.getData();
        } catch (Exception ex) {
            return List.of();
        }
    }

    public TechnicianCard byUserId(UUID userId) {
        if (userId == null) {
            return null;
        }
        try {
            RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
            ApiResponse<TechnicianCard> response = client.get()
                    .uri("/api/v1/internal/service-technicians/{userId}", userId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return response == null ? null : response.getData();
        } catch (Exception ex) {
            return null;
        }
    }

    public record TechnicianCard(UUID userId, String displayName, String phone, List<String> skills) {
    }
}
