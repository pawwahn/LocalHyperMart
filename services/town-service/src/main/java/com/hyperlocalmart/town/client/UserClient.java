package com.hyperlocalmart.town.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.town.config.UserServiceProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class UserClient {

    private final RestClient.Builder restClientBuilder;
    private final UserServiceProperties userServiceProperties;

    public ActorProfile findActor(UUID userId) {
        if (userId == null) {
            return null;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<ActorProfile> response = client.get()
                    .uri("/api/v1/internal/users/{userId}", userId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<ActorProfile>>() {});
            return response == null ? null : response.getData();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                return null;
            }
            log.warn("Could not load user {} for audit name: {}", userId, ex.getMessage());
            return null;
        } catch (Exception ex) {
            log.warn("Could not load user {} for audit name: {}", userId, ex.getMessage());
            return null;
        }
    }

    public record ActorProfile(UUID id, String phone, String firstName, String lastName) {}
}