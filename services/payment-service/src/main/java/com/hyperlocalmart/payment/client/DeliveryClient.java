package com.hyperlocalmart.payment.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.config.DeliveryServiceProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class DeliveryClient {

    private final RestClient.Builder restClientBuilder;
    private final DeliveryServiceProperties deliveryServiceProperties;
    private final ShortCallCache<List<OrderLegs>> legsCache = new ShortCallCache<>();

    public void beginReplay() {
        legsCache.begin();
    }

    public void endReplay() {
        legsCache.end();
    }

    public HubAdminContext getHubAdminContext(UUID userId) {
        RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<HubAdminContext> response = client.get()
                    .uri("/api/v1/internal/hub-admins/{userId}/context", userId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<HubAdminContext>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "Hub admin context not found");
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "Hub admin context not found");
            }
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not load hub admin context");
        }
    }

    public void verifyHubPin(UUID userId, String pin) {
        RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<VerifyHubPinResult> response = client.post()
                    .uri("/api/v1/internal/hub-admins/{userId}/verify-pin", userId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("pin", pin))
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<VerifyHubPinResult>>() {});
            if (response == null || response.getData() == null || !response.getData().valid()) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Invalid hub PIN");
            }
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 403) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Invalid hub PIN");
            }
            if (ex.getStatusCode().value() == 400) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid hub PIN");
            }
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not verify hub PIN");
        }
    }

    public AgentContext getAgentByUserId(UUID userId) {
        RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<AgentContext> response = client.get()
                    .uri("/api/v1/internal/agents/by-user/{userId}", userId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<AgentContext>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found");
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found");
            }
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not load delivery agent");
        }
    }

    public List<OrderLegs> resolveDeliveryLegs(Collection<UUID> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) {
            return List.of();
        }
        List<UUID> sorted = new ArrayList<>(orderIds);
        sorted.sort(Comparator.comparing(UUID::toString));
        return legsCache.get(legKey(sorted), () -> loadDeliveryLegs(sorted));
    }

    private static String legKey(List<UUID> sorted) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            for (UUID id : sorted) {
                digest.update(id.toString().getBytes(StandardCharsets.UTF_8));
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (Exception ex) {
            return sorted.size() + ":" + sorted.getFirst() + ":" + sorted.getLast();
        }
    }

    private List<OrderLegs> loadDeliveryLegs(List<UUID> orderIds) {
        RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<List<OrderLegs>> response = client.post()
                    .uri("/api/v1/internal/orders/delivery-legs/resolve")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(List.copyOf(orderIds))
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<OrderLegs>>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not load delivery trips for payout");
            }
            return response.getData();
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not load delivery trips for payout");
        }
    }

    public record AgentContext(
            UUID agentId,
            UUID userId,
            String name,
            String phone,
            UUID hubId,
            UUID townId,
            String agentType) {
    }

    public record AgentSummary(UUID agentId, String name, String phone) {
    }

    public String getHubDisplayName(UUID hubId) {
        if (hubId == null) {
            return null;
        }
        RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<HubSnapshot> response = client.get()
                    .uri("/api/v1/internal/hubs/{hubId}", hubId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<HubSnapshot>>() {});
            if (response == null || response.getData() == null) {
                return null;
            }
            return response.getData().hubName();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                return null;
            }
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not load hub name");
        }
    }

    public String getAgentDisplayName(UUID agentId) {
        if (agentId == null) {
            return null;
        }
        RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<Map<String, String>> response = client.get()
                    .uri("/api/v1/internal/agents/{agentId}/display-name", agentId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, String>>>() {});
            if (response == null || response.getData() == null) {
                return null;
            }
            return response.getData().get("name");
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                return null;
            }
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not load agent name");
        }
    }

    public List<AgentSummary> listHubAgents(UUID hubId) {
        return listAgentsInternal("/api/v1/internal/hubs/{hubId}/agents", hubId);
    }

    public List<AgentSummary> listVendorAgents(UUID vendorId) {
        return listAgentsInternal("/api/v1/internal/vendors/{vendorId}/agents", vendorId);
    }

    public List<VendorDirectCompletedTrip> listVendorDirectCompleted(
            UUID agentId, LocalDate from, LocalDate to, UUID vendorId) {
        RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
        try {
            var spec = client.get()
                    .uri(uriBuilder -> {
                        var b = uriBuilder
                                .path("/api/v1/internal/agents/{agentId}/vendor-direct-completed")
                                .queryParam("from", from.toString())
                                .queryParam("to", to.toString());
                        if (vendorId != null) {
                            b = b.queryParam("vendorId", vendorId.toString());
                        }
                        return b.build(agentId);
                    });
            ApiResponse<List<VendorDirectCompletedTrip>> response = spec
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<VendorDirectCompletedTrip>>>() {});
            if (response == null || response.getData() == null) {
                return List.of();
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not load shop delivery trips");
        }
    }

    private List<AgentSummary> listAgentsInternal(String uriTemplate, UUID id) {
        RestClient client = restClientBuilder.baseUrl(deliveryServiceProperties.getBaseUrl()).build();
        ApiResponse<List<AgentSummary>> response = client.get()
                .uri(uriTemplate, id)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<AgentSummary>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public record OrderLegs(
            UUID orderId,
            UUID hubId,
            UUID agentId,
            boolean lastMileCompleted,
            Instant lastMileCompletedAt,
            boolean pickupCompleted,
            Instant pickupCompletedAt,
            boolean vendorDirectCompleted,
            Instant vendorDirectCompletedAt,
            boolean laundryDropCompleted,
            Instant laundryDropCompletedAt
    ) {
    }

    public record HubAdminContext(UUID userId, UUID hubId, UUID townId, String hubName) {
    }

    public record HubSnapshot(UUID hubId, String hubName, String phone) {
    }

    public record VerifyHubPinResult(boolean valid) {
    }

    public record VendorDirectCompletedTrip(
            UUID orderId,
            UUID vendorSubOrderId,
            String orderNumber,
            UUID vendorId,
            String shopName,
            String shopPhone,
            Instant completedAt) {
    }
}
