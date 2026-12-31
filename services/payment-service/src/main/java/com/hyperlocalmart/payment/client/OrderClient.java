package com.hyperlocalmart.payment.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.payment.config.OrderServiceProperties;
import com.hyperlocalmart.payment.entity.PaymentGateway;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class OrderClient {

    private final RestClient.Builder restClientBuilder;
    private final OrderServiceProperties orderServiceProperties;

    public OrderSnapshot resolveOrder(String query) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<OrderSnapshot> response = client.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/orders/resolve")
                            .queryParam("q", query)
                            .build())
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<OrderSnapshot>>() {});
            if (response == null || response.getData() == null) {
                throw new com.hyperlocalmart.common.exception.BusinessException(
                        com.hyperlocalmart.common.exception.ErrorCode.NOT_FOUND, "Order not found");
            }
            return response.getData();
        } catch (org.springframework.web.client.RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                throw new com.hyperlocalmart.common.exception.BusinessException(
                        com.hyperlocalmart.common.exception.ErrorCode.NOT_FOUND, "Order not found");
            }
            throw ex;
        }
    }

    public OrderSnapshot getOrder(UUID orderId, UUID buyerId) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<OrderSnapshot> response = client.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/orders/{orderId}")
                            .queryParam("buyerId", buyerId)
                            .build(orderId))
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<OrderSnapshot>>() {});
            if (response == null || response.getData() == null) {
                throw new com.hyperlocalmart.common.exception.BusinessException(
                        com.hyperlocalmart.common.exception.ErrorCode.NOT_FOUND, "Order not found");
            }
            return response.getData();
        } catch (org.springframework.web.client.RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                throw new com.hyperlocalmart.common.exception.BusinessException(
                        com.hyperlocalmart.common.exception.ErrorCode.NOT_FOUND, "Order not found");
            }
            throw ex;
        }
    }

    public void markPaymentSuccess(UUID orderId, UUID buyerId, UUID paymentId, PaymentGateway gateway, BigDecimal amount) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        client.post()
                .uri("/api/v1/internal/orders/{orderId}/payment-success", orderId)
                .body(Map.of(
                        "buyerId", buyerId.toString(),
                        "paymentId", paymentId.toString(),
                        "gateway", gateway.name(),
                        "amount", amount != null ? amount : BigDecimal.ZERO
                ))
                .retrieve()
                .toBodilessEntity();
    }

    public void markPaymentFailed(UUID orderId, UUID buyerId, UUID paymentId, String reason) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        client.post()
                .uri("/api/v1/internal/orders/{orderId}/payment-failed", orderId)
                .body(Map.of(
                        "buyerId", buyerId.toString(),
                        "paymentId", paymentId.toString(),
                        "reason", reason
                ))
                .retrieve()
                .toBodilessEntity();
    }

    public SettlementCandidates getSettlementCandidates(
            UUID vendorId, UUID townId, LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<SettlementCandidates> response = client.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/orders/settlement-candidates")
                        .queryParam("vendorId", vendorId)
                        .queryParam("townId", townId)
                        .queryParam("from", from)
                        .queryParam("to", to)
                        .build())
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<SettlementCandidates>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Settlement candidates unavailable");
        }
        return response.getData();
    }

    /** Shops with a delivered bag in the window. Empty when the order service has nothing. */
    public List<VendorTown> deliveredVendorTowns(LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<List<VendorTown>> response = client.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/orders/settlement-candidates/vendor-towns")
                        .queryParam("from", from)
                        .queryParam("to", to)
                        .build())
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<VendorTown>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    /** Delivered bag ids in the window. Null when the order service does not offer this call yet. */
    public List<BagKey> settlementBagKeys(LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<List<BagKey>> response = client.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/orders/settlement-candidates/bag-keys")
                            .queryParam("from", from)
                            .queryParam("to", to)
                            .build())
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<BagKey>>>() {});
            if (response == null || response.getData() == null) {
                return List.of();
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                return null;
            }
            throw ex;
        }
    }

    public record BagKey(UUID vendorId, UUID townId, UUID subOrderId) {
    }

    public List<SettlementCandidateItem> resolveSettlementSubOrders(UUID vendorId, Collection<UUID> subOrderIds) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<List<SettlementCandidateItem>> response = client.post()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/orders/settlement-candidates/resolve")
                        .queryParam("vendorId", vendorId)
                        .build())
                .body(List.copyOf(subOrderIds))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<SettlementCandidateItem>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public Map<UUID, BigDecimal> shopRiderPayByOrders(UUID vendorId, Collection<UUID> orderIds) {
        if (vendorId == null || orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<Map<UUID, BigDecimal>> response = client.post()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/orders/shop-rider-pay/by-orders")
                        .queryParam("vendorId", vendorId)
                        .build())
                .body(List.copyOf(orderIds))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<Map<UUID, BigDecimal>>>() {});
        if (response == null || response.getData() == null) {
            return Map.of();
        }
        return response.getData();
    }

    public Map<UUID, ShopRiderEconomics> shopRiderEconomicsByOrders(UUID vendorId, Collection<UUID> orderIds) {
        if (vendorId == null || orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<Map<UUID, ShopRiderEconomics>> response = client.post()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/orders/shop-rider-pay/economics-by-orders")
                        .queryParam("vendorId", vendorId)
                        .build())
                .body(List.copyOf(orderIds))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<Map<UUID, ShopRiderEconomics>>>() {});
        if (response == null || response.getData() == null) {
            return Map.of();
        }
        return response.getData();
    }

    public record ShopRiderEconomics(java.math.BigDecimal riderPay, java.math.BigDecimal buyerDeliveryFee) {
    }

    public CodDeliveredOrders getCodDelivered(UUID townId, UUID agentId, LocalDate date) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<CodDeliveredOrders> response = client.get()
                .uri(uriBuilder -> {
                    var b = uriBuilder
                            .path("/api/v1/internal/orders/cod-delivered")
                            .queryParam("townId", townId)
                            .queryParam("date", date);
                    if (agentId != null) {
                        b.queryParam("agentId", agentId);
                    }
                    return b.build();
                })
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<CodDeliveredOrders>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("COD delivered orders unavailable");
        }
        return response.getData();
    }

    public CodDeliveredOrders getCodDeliveredRange(UUID townId, UUID agentId, LocalDate from, LocalDate to) {
        return getCodDeliveredRange(townId, agentId, from, to, null);
    }

    /**
     * @param vendorAgentDelivery false = hub-route COD only, true = shop-agent COD only, null = all town COD
     */
    public CodDeliveredOrders getCodDeliveredRange(
            UUID townId, UUID agentId, LocalDate from, LocalDate to, Boolean vendorAgentDelivery) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<CodDeliveredOrders> response = client.get()
                .uri(uriBuilder -> {
                    var b = uriBuilder
                            .path("/api/v1/internal/orders/cod-delivered/range")
                            .queryParam("townId", townId)
                            .queryParam("from", from)
                            .queryParam("to", to);
                    if (agentId != null) {
                        b.queryParam("agentId", agentId);
                    }
                    if (vendorAgentDelivery != null) {
                        b.queryParam("vendorAgentDelivery", vendorAgentDelivery);
                    }
                    return b.build();
                })
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<CodDeliveredOrders>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("COD delivered orders unavailable");
        }
        return response.getData();
    }

    public List<CodCashBreakdown> codCashBreakdown(Collection<UUID> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) {
            return List.of();
        }
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<List<CodCashBreakdown>> response = client.post()
                .uri("/api/v1/internal/orders/cod-cash/breakdown")
                .body(List.copyOf(orderIds))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<CodCashBreakdown>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public List<CodDeliveredItem> resolveCodDelivered(Collection<UUID> orderIds) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<List<CodDeliveredItem>> response = client.post()
                .uri("/api/v1/internal/orders/cod-delivered/resolve")
                .body(List.copyOf(orderIds))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<CodDeliveredItem>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public List<CashHolderContext> resolveCashHolderContext(Collection<UUID> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) {
            return List.of();
        }
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<List<CashHolderContext>> response = client.post()
                .uri("/api/v1/internal/orders/cash-holder-context")
                .body(List.copyOf(orderIds))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<CashHolderContext>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public record OrderSnapshot(
            UUID orderId,
            UUID buyerId,
            UUID townId,
            String orderNumber,
            String status,
            String paymentStatus,
            String paymentMethod,
            BigDecimal totalAmount,
            String buyerPhone
    ) {
    }

    public record VendorTown(UUID vendorId, UUID townId) {
    }

    public record SettlementCandidates(
            UUID vendorId,
            UUID townId,
            String from,
            String to,
            List<SettlementCandidateItem> items
    ) {
    }

    public record SettlementCandidateItem(
            UUID subOrderId,
            UUID orderId,
            String orderNumber,
            String subOrderNumber,
            Instant placedAt,
            String status,
            String paymentStatus,
            String paymentMethod,
            boolean vendorAgentDelivery,
            BigDecimal subtotal,
            Instant deliveredAt,
            Integer pieceCount,
            BigDecimal platformFee,
            BigDecimal codFee,
            BigDecimal membershipFee,
            BigDecimal parlourPaymentFee,
            BigDecimal onlineRemittanceAmount,
            BigDecimal storeCreditApplied,
            BigDecimal shopRiderPayAmount,
            BigDecimal buyerDeliveryFee,
            BigDecimal buyerPayableTotal,
            BigDecimal labourCommissionAmount
    ) {
    }

    public record CashHolderContext(
            UUID orderId,
            String paymentMethod,
            boolean vendorAgentDelivery,
            UUID townId,
            UUID vendorId) {
    }

    private final ShortCallCache<List<DeliveryCompleteOrder>> deliveryCompleteCache = new ShortCallCache<>();

    public void beginReplay() {
        deliveryCompleteCache.begin();
    }

    public void endReplay() {
        deliveryCompleteCache.end();
    }

    public List<DeliveryCompleteOrder> listDeliveryComplete(UUID townId, LocalDate from, LocalDate to) {
        return deliveryCompleteCache.get(townId + "|" + from + "|" + to, () -> loadDeliveryComplete(townId, from, to));
    }

    private List<DeliveryCompleteOrder> loadDeliveryComplete(UUID townId, LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<List<DeliveryCompleteOrder>> response = client.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/orders/delivery-complete")
                        .queryParam("townId", townId)
                        .queryParam("from", from)
                        .queryParam("to", to)
                        .build())
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<DeliveryCompleteOrder>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public List<DeliveryCompleteOrder> resolveDeliveryComplete(Collection<UUID> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) {
            return List.of();
        }
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<List<DeliveryCompleteOrder>> response = client.post()
                .uri("/api/v1/internal/orders/delivery-complete/resolve")
                .body(List.copyOf(orderIds))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<DeliveryCompleteOrder>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public List<VendorAgentPayTrip> resolveVendorAgentPayTrips(Collection<VendorAgentPayTrip> trips) {
        if (trips == null || trips.isEmpty()) {
            return List.of();
        }
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<List<VendorAgentPayTrip>> response = client.post()
                .uri("/api/v1/internal/orders/vendor-agent-pay/resolve")
                .body(List.copyOf(trips))
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<List<VendorAgentPayTrip>>>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public record VendorAgentPayTrip(UUID orderId, UUID vendorSubOrderId, UUID vendorId) {
        public static String key(UUID orderId, UUID vendorSubOrderId, UUID vendorId) {
            return String.valueOf(orderId) + '|' + String.valueOf(vendorSubOrderId) + '|' + String.valueOf(vendorId);
        }

        public String key() {
            return key(orderId, vendorSubOrderId, vendorId);
        }
    }

    public record DeliveryCompleteOrder(
            UUID orderId,
            UUID townId,
            String orderNumber,
            String status,
            String paymentStatus,
            Instant deliveredAt,
            BigDecimal totalAmount,
            boolean vendorAgentDelivery
    ) {
    }

    public record CodDeliveredOrders(
            UUID townId,
            UUID agentId,
            String date,
            boolean agentFilterApplied,
            List<CodDeliveredItem> items
    ) {
    }

    public record CodDeliveredItem(
            UUID orderId,
            String orderNumber,
            BigDecimal totalAmount,
            Instant deliveredAt,
            String custodianType
    ) {
    }

    public record CodCashBreakdown(
            UUID orderId,
            String orderNumber,
            java.time.Instant deliveredAt,
            BigDecimal collectAmount,
            String custodianType,
            UUID hubId,
            UUID vendorId,
            List<VendorAllocation> vendorAllocations
    ) {
    }

    public record VendorAllocation(
            UUID subOrderId,
            UUID vendorId,
            String subOrderNumber,
            BigDecimal goodsSubtotal,
            BigDecimal allocatedCash
    ) {
    }

    public FinanceAccrual getFinanceAccrual(UUID townId, LocalDate from, LocalDate to) {
        RestClient client = restClientBuilder.baseUrl(orderServiceProperties.getBaseUrl()).build();
        ApiResponse<FinanceAccrual> response = client.get()
                .uri(uriBuilder -> {
                    var b = uriBuilder.path("/api/v1/internal/finance/accrual")
                            .queryParam("from", from.toString())
                            .queryParam("to", to.toString());
                    if (townId != null) {
                        b.queryParam("townId", townId.toString());
                    }
                    return b.build();
                })
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<FinanceAccrual>>() {});
        if (response == null || response.getData() == null) {
            return new FinanceAccrual(from, to, townId, 0, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                    BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                    BigDecimal.ZERO, List.of());
        }
        return response.getData();
    }

    public record FinanceAccrual(
            LocalDate from,
            LocalDate to,
            UUID townId,
            long ordersDelivered,
            BigDecimal deliveredOrderValue,
            BigDecimal platformFeesOnDelivered,
            BigDecimal deliveryFeesOnDelivered,
            BigDecimal codFeesOnDelivered,
            BigDecimal orderLevelTaxAmount,
            BigDecimal itemCgst,
            BigDecimal itemSgst,
            BigDecimal itemIgst,
            BigDecimal itemGstTotal,
            BigDecimal estimatedPlatformRevenueFromOrders,
            List<DailyAccrualRow> daily
    ) {
        public record DailyAccrualRow(
                LocalDate date,
                long ordersDelivered,
                BigDecimal platformFees,
                BigDecimal deliveredGmv,
                BigDecimal gstTotal
        ) {
        }
    }
}
