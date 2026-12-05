package com.hyperlocalmart.delivery.client;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.delivery.config.OrderServiceProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class OrderClient {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final RestClient.Builder restClientBuilder;
    private final OrderServiceProperties orderServiceProperties;

    public SubOrderSnapshot getSubOrder(UUID subOrderId) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<SubOrderSnapshot> response = client.get()
                .uri("/api/v1/internal/orders/sub-orders/{subOrderId}", subOrderId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<SubOrderSnapshot>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Sub-order not found");
        }
        return response.getData();
    }

    public DeliveryOrderSnapshot getDeliveryOrder(UUID orderId) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        // Use a Map so older/newer order-service payloads both deserialize safely.
        ApiResponse<Map<String, Object>> response = client.get()
                .uri("/api/v1/internal/orders/{orderId}/delivery-info", orderId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Order not found");
        }
        Map<String, Object> data = response.getData();
        return new DeliveryOrderSnapshot(
                uuidVal(data.get("orderId")),
                uuidVal(data.get("buyerId")),
                uuidVal(data.get("townId")),
                strVal(data.get("status")),
                strVal(data.get("orderNumber")),
                strVal(data.get("buyerPhone")),
                strVal(data.get("recipientName")),
                strVal(data.get("recipientPhone")),
                strVal(data.get("addressLine1")),
                strVal(data.get("addressLine2")),
                strVal(data.get("landmark")),
                strVal(data.get("pincode")),
                strVal(data.get("addressLabel")),
                boolVal(data.get("vendorAgentDelivery")),
                boolVal(data.get("stillPacking")),
                strVal(data.get("paymentMethod")),
                decimalVal(data.get("collectCashAmount")));
    }

    private static java.math.BigDecimal decimalVal(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof java.math.BigDecimal bd) {
            return bd;
        }
        if (value instanceof Number n) {
            return java.math.BigDecimal.valueOf(n.doubleValue());
        }
        String text = String.valueOf(value).trim();
        if (text.isEmpty() || "null".equals(text)) {
            return null;
        }
        return new java.math.BigDecimal(text);
    }

    private static boolean boolVal(Object value) {
        if (value instanceof Boolean b) {
            return b;
        }
        if (value == null) {
            return false;
        }
        return "true".equalsIgnoreCase(String.valueOf(value));
    }

    private static String strVal(Object value) {
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        return text.isEmpty() || "null".equals(text) ? null : text;
    }

    private static UUID uuidVal(Object value) {
        String text = strVal(value);
        return text == null ? null : UUID.fromString(text);
    }

    public PickupManifest getPickupManifest(UUID subOrderId) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<OrderPickupManifestDto> response = client.get()
                .uri("/api/v1/internal/orders/sub-orders/{subOrderId}/pickup-manifest", subOrderId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<OrderPickupManifestDto>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Pickup manifest not found");
        }
        OrderPickupManifestDto dto = response.getData();
        List<PickupManifestLine> lines = dto.getItems() == null
                ? List.of()
                : dto.getItems().stream()
                .map(line -> new PickupManifestLine(
                        line.getName(),
                        line.getQuantity(),
                        line.resolvedUnitCode(),
                        line.getLineTotal()))
                .toList();
        return new PickupManifest(
                dto.getSubOrderId(),
                dto.getSubOrderNumber(),
                dto.getOrderNumber(),
                dto.getShopId(),
                dto.getShopName(),
                dto.getSubtotal(),
                dto.getTotalItemCount(),
                lines);
    }

    public DeliveryManifest getDeliveryManifest(UUID orderId) {
        return fetchDeliveryManifest("/api/v1/internal/orders/{orderId}/delivery-manifest", orderId);
    }

    public DeliveryManifest getSubOrderDeliveryManifest(UUID subOrderId) {
        return fetchDeliveryManifest("/api/v1/internal/orders/sub-orders/{subOrderId}/delivery-manifest", subOrderId);
    }

    private DeliveryManifest fetchDeliveryManifest(String uriTemplate, UUID id) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<OrderDeliveryManifestDto> response = client.get()
                .uri(uriTemplate, id)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<OrderDeliveryManifestDto>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Delivery manifest not found");
        }
        OrderDeliveryManifestDto dto = response.getData();
        List<DeliveryManifestLine> lines = dto.getItems() == null
                ? List.of()
                : dto.getItems().stream()
                .map(line -> new DeliveryManifestLine(
                        line.getShopName(),
                        line.getName(),
                        line.getQuantity(),
                        line.getUnitCode(),
                        line.getLineTotal()))
                .toList();
        return new DeliveryManifest(
                dto.getOrderId(),
                dto.getOrderNumber(),
                dto.getPaymentMethod(),
                dto.getCollectCashAmount(),
                dto.getSubtotal(),
                dto.getTotalItemCount(),
                dto.getBuyerOrderItemCount(),
                lines);
    }

    public void markDelivered(UUID orderId, UUID agentUserId, String recipientName) {
        markDelivered(orderId, agentUserId, recipientName, null);
    }

    public void markDelivered(UUID orderId, UUID agentUserId, String recipientName, UUID vendorSubOrderId) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = new HashMap<>();
        body.put("agentUserId", agentUserId);
        if (recipientName != null) {
            body.put("recipientName", recipientName);
        }
        if (vendorSubOrderId != null) {
            body.put("vendorSubOrderId", vendorSubOrderId);
        }
        try {
            client.post()
                    .uri("/api/v1/internal/orders/{orderId}/delivered", orderId)
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            throw mapOrderClientError(ex, "Could not mark order delivered");
        }
    }

    private static BusinessException mapOrderClientError(RestClientResponseException ex, String fallback) {
        String message = extractApiMessage(ex.getResponseBodyAsString());
        if (message == null || message.isBlank()) {
            message = fallback;
        }
        int status = ex.getStatusCode().value();
        if (status == 409) {
            return new BusinessException(ErrorCode.CONFLICT, message);
        }
        if (status == 404) {
            return new BusinessException(ErrorCode.NOT_FOUND, message);
        }
        if (status == 400) {
            return new BusinessException(ErrorCode.VALIDATION_ERROR, message);
        }
        return new BusinessException(ErrorCode.INTERNAL_ERROR, message);
    }

    private static String extractApiMessage(String body) {
        if (body == null || body.isBlank()) {
            return null;
        }
        try {
            JsonNode root = JSON.readTree(body);
            JsonNode msg = root.get("message");
            return msg != null && msg.isTextual() ? msg.asText() : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    public void completeLaundryAgentTrip(UUID laundryOrderId, UUID agentUserId, String tripKind) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = Map.of(
                "agentUserId", agentUserId,
                "tripKind", tripKind == null ? "" : tripKind);
        client.post()
                .uri("/api/v1/internal/laundry-orders/{orderId}/agent-trip-complete", laundryOrderId)
                .body(body)
                .retrieve()
                .toBodilessEntity();
    }

    public void recordLaundryAgentCash(UUID laundryOrderId, UUID agentUserId, String tripKind, String outcome) {
        if (outcome == null || outcome.isBlank()) {
            return;
        }
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = Map.of(
                "agentUserId", agentUserId,
                "tripKind", tripKind == null ? "" : tripKind,
                "outcome", outcome.trim().toUpperCase());
        client.post()
                .uri("/api/v1/internal/laundry-orders/{orderId}/agent-cash", laundryOrderId)
                .body(body)
                .retrieve()
                .toBodilessEntity();
    }

    public LaundryAgentCollect getLaundryAgentCollect(UUID laundryOrderId, String tripKind) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        String kind = tripKind == null || tripKind.isBlank() ? "DROP_TO_CUSTOMER" : tripKind;
        ApiResponse<Map<String, Object>> response = client.get()
                .uri("/api/v1/internal/laundry-orders/{orderId}/agent-collect?tripKind={tripKind}",
                        laundryOrderId, kind)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Laundry collect snapshot missing");
        }
        Map<String, Object> data = response.getData();
        return new LaundryAgentCollect(
                strVal(data.get("paymentMethod")),
                decimalVal(data.get("collectCashAmount")),
                strVal(data.get("paymentStatus")),
                strVal(data.get("laundryStatus")),
                strVal(data.get("laundryStatusLabel")));
    }

    public record LaundryAgentCollect(
            String paymentMethod,
            java.math.BigDecimal collectCashAmount,
            String paymentStatus,
            String laundryStatus,
            String laundryStatusLabel) {
    }

    public record SubOrderSnapshot(
            UUID subOrderId,
            UUID orderId,
            UUID townId,
            UUID vendorId,
            UUID shopId,
            String shopName,
            String status,
            String orderNumber,
            String subOrderNumber
    ) {
    }

    public record DeliveryOrderSnapshot(
            UUID orderId,
            UUID buyerId,
            UUID townId,
            String status,
            String orderNumber,
            String buyerPhone,
            String recipientName,
            String recipientPhone,
            String addressLine1,
            String addressLine2,
            String landmark,
            String pincode,
            String addressLabel,
            boolean vendorAgentDelivery,
            boolean stillPacking,
            String paymentMethod,
            java.math.BigDecimal collectCashAmount
    ) {
    }

    public HubOrderStats getHubOrderStats(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<HubOrderStats> response = client.get()
                .uri("/api/v1/internal/towns/{townId}/hub-order-stats", townId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<HubOrderStats>>() {});
        if (response == null || response.getData() == null) {
            return new HubOrderStats(0, 0);
        }
        return response.getData();
    }

    public HubTownDailyReportStats getHubTownDailyReportStats(UUID townId, LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<HubTownDailyReportStats> response = client.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/towns/{townId}/hub-report-daily")
                        .queryParam("from", from.toString())
                        .queryParam("to", to.toString())
                        .build(townId))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<HubTownDailyReportStats>>() {});
        if (response == null || response.getData() == null) {
            return new HubTownDailyReportStats(from, to, List.of());
        }
        return response.getData();
    }

    public HubTownReportStats getHubTownReportStats(UUID townId, LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<HubTownReportStats> response = client.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/towns/{townId}/hub-report-stats")
                        .queryParam("from", from.toString())
                        .queryParam("to", to.toString())
                        .build(townId))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<HubTownReportStats>>() {});
        if (response == null || response.getData() == null) {
            return new HubTownReportStats(from, to, 0, 0, 0, 0, 0, java.math.BigDecimal.ZERO, java.math.BigDecimal.ZERO, java.math.BigDecimal.ZERO);
        }
        return response.getData();
    }

    public HubTownPaymentMix getHubTownPaymentMix(UUID townId, LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<HubTownPaymentMix> response = client.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/towns/{townId}/hub-report-payment-mix")
                        .queryParam("from", from.toString())
                        .queryParam("to", to.toString())
                        .build(townId))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<HubTownPaymentMix>>() {});
        if (response == null || response.getData() == null) {
            return new HubTownPaymentMix(from, to, 0, 0, 0, java.math.BigDecimal.ZERO, java.math.BigDecimal.ZERO, java.math.BigDecimal.ZERO);
        }
        return response.getData();
    }

    public HubTownQualityReport getHubTownQualityReport(UUID townId, LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<HubTownQualityReport> response = client.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/towns/{townId}/hub-report-quality")
                        .queryParam("from", from.toString())
                        .queryParam("to", to.toString())
                        .build(townId))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<HubTownQualityReport>>() {});
        if (response == null || response.getData() == null) {
            return new HubTownQualityReport(from, to, 0, 0, 0, 0.0, List.of());
        }
        return response.getData();
    }

    public record HubOrderStats(long readyForPickupCount, long placedOrdersCount) {
    }

    public record HubTownPaymentMix(
            LocalDate from,
            LocalDate to,
            long deliveredOrders,
            long codDeliveredOrders,
            long onlineDeliveredOrders,
            java.math.BigDecimal deliveredGmv,
            java.math.BigDecimal codDeliveredGmv,
            java.math.BigDecimal onlineDeliveredGmv) {
    }

    public record HubTownQualityReport(
            LocalDate from,
            LocalDate to,
            long ordersCancelled,
            long shopBagsPlaced,
            long shopBagsRejected,
            double rejectRatePercent,
            List<QualityReason> cancelReasons) {
        public record QualityReason(String reason, long count) {
        }
    }

    public record HubTownReportStats(
            LocalDate from,
            LocalDate to,
            long ordersPlaced,
            long ordersDelivered,
            long ordersCancelled,
            long subOrdersPlaced,
            long bagsMarkedReady,
            java.math.BigDecimal placedGmv,
            java.math.BigDecimal deliveredGmv,
            java.math.BigDecimal codGmv
    ) {
    }

    public record HubTownDailyReportStats(
            LocalDate from,
            LocalDate to,
            List<DailyRow> days
    ) {
        public record DailyRow(
                LocalDate date,
                long ordersPlaced,
                long ordersDelivered,
                long ordersCancelled,
                java.math.BigDecimal deliveredGmv,
                java.math.BigDecimal codDeliveredGmv
        ) {
        }
    }

    public record PickupManifestLine(
            String name,
            int quantity,
            String unitCode,
            java.math.BigDecimal lineTotal
    ) {
    }

    public record PickupManifest(
            UUID subOrderId,
            String subOrderNumber,
            String orderNumber,
            UUID shopId,
            String shopName,
            java.math.BigDecimal subtotal,
            int totalItemCount,
            java.util.List<PickupManifestLine> items
    ) {
    }

    public record DeliveryManifestLine(
            String shopName,
            String name,
            int quantity,
            String unitCode,
            java.math.BigDecimal lineTotal
    ) {
    }

    public record DeliveryManifest(
            UUID orderId,
            String orderNumber,
            String paymentMethod,
            java.math.BigDecimal collectCashAmount,
            java.math.BigDecimal subtotal,
            int totalItemCount,
            Integer buyerOrderItemCount,
            java.util.List<DeliveryManifestLine> items
    ) {
    }
}
