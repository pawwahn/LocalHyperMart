package com.hyperlocalmart.payment.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.config.UserServiceProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Component
@RequiredArgsConstructor
public class UserClient {

    private final RestClient.Builder restClientBuilder;
    private final UserServiceProperties userServiceProperties;

    public UserProfile findByPhone(String phone) {
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<UserProfile> response = client.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/users/by-phone")
                            .queryParam("phone", phone)
                            .build())
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<UserProfile>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "Customer not found");
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "Customer not found");
            }
            throw new IllegalStateException("User lookup failed: " + ex.getMessage(), ex);
        }
    }

    public UserProfileInternal getById(UUID userId) {
        if (userId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "User id required");
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<UserProfileInternal> response = client.get()
                    .uri("/api/v1/internal/users/{userId}", userId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<UserProfileInternal>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "User not found");
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "User not found");
            }
            throw new IllegalStateException("User lookup failed: " + ex.getMessage(), ex);
        }
    }

    /** Human label for finance wallet drill-down — never fails the ledger. */
    public Map<UUID, String> buyerDisplayLabels(Set<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, String> out = new HashMap<>();
        for (UUID id : userIds) {
            try {
                out.put(id, formatBuyerLabel(getById(id)));
            } catch (RuntimeException ex) {
                out.put(id, "Buyer");
            }
        }
        return out;
    }

    private static String formatBuyerLabel(UserProfileInternal profile) {
        if (profile == null) {
            return "Buyer";
        }
        String name = Stream.of(profile.firstName(), profile.lastName())
                .filter(s -> s != null && !s.isBlank())
                .collect(Collectors.joining(" "))
                .trim();
        String phone = profile.phone() == null ? "" : profile.phone().trim();
        if (!name.isEmpty() && !phone.isEmpty()) {
            return name + " · " + phone;
        }
        if (!name.isEmpty()) {
            return name;
        }
        return phone.isEmpty() ? "Buyer" : phone;
    }

    public record UserProfile(UUID id, String phone, List<String> roles, String status) {
        public boolean isBuyer() {
            return roles != null && roles.stream().anyMatch(r -> "BUYER".equalsIgnoreCase(r));
        }
    }

    public record UserProfileInternal(
            UUID id,
            String phone,
            String firstName,
            String lastName,
            String email,
            List<String> roles,
            UUID defaultTownId,
            String status) {}
}
