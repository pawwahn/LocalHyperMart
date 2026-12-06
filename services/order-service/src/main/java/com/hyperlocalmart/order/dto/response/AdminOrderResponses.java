package com.hyperlocalmart.order.dto.response;

import com.hyperlocalmart.order.entity.OrderStatus;
import com.hyperlocalmart.order.entity.PaymentMethod;
import com.hyperlocalmart.order.entity.PaymentStatus;
import com.hyperlocalmart.order.entity.VendorSubOrderStatus;
import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class AdminOrderResponses {

    private AdminOrderResponses() {
    }

    @Value
    @Builder
    public static class AdminOrderSummaryResponse {
        UUID orderId;
        String orderNumber;
        UUID townId;
        UUID buyerId;
        String buyerPhone;
        OrderStatus status;
        PaymentMethod paymentMethod;
        PaymentStatus paymentStatus;
        BigDecimal totalAmount;
        Instant placedAt;
        /** Active shop bags (excludes shop-rejected). */
        int subOrderCount;
        /** Shop bags rejected by the vendor (still on the order, not for pickup). */
        int rejectedSubOrderCount;
        /** Shop bags the buyer cancelled before pickup. */
        int buyerCancelledSubOrderCount;
        int readySubOrderCount;
        /** Sub-orders already brought to hub (vendor leg complete). */
        int atHubSubOrderCount;
        /** Lightweight assignment status so list badges match detail actions. */
        List<AdminAssignmentHintResponse> assignments;
        /** Shop delivers with vendor's agent; hub must not operate delivery legs. */
        boolean vendorAgentDelivery;
        /** Active shop bags in display order — item units per bag for hub list. */
        List<AdminBagItemCountHintResponse> bagItemCounts;
    }

    @Value
    @Builder
    public static class AdminBagItemCountHintResponse {
        /** 1-based bag index for hub list (Bag 1, Bag 2, …). */
        int bagIndex;
        int itemCount;
    }

    @Value
    @Builder
    public static class AdminAssignmentHintResponse {
        String legType;
        String status;
        String subOrderNumber;
    }

    @Value
    @Builder
    public static class AdminSubOrderItemResponse {
        String name;
        String unitCode;
        int quantity;
        BigDecimal lineTotal;
        String status;
    }

    @Value
    @Builder
    public static class AdminSubOrderResponse {
        UUID subOrderId;
        String subOrderNumber;
        UUID vendorId;
        UUID shopId;
        /** Snapshot shop/vendor name for hub staff (call the shop). */
        String shopName;
        VendorSubOrderStatus status;
        BigDecimal subtotal;
        Instant readyForPickupAt;
        /** Active (to-pack / in-bag) units. Excludes cancelled lines. */
        int itemCount;
        /** Cancelled units still listed for hub/admin visibility. */
        int cancelledItemCount;
        List<AdminSubOrderItemResponse> items;
        /** Latest hub reminder for this shop bag, if any. */
        AdminVendorAlertResponse vendorAlert;
    }

    @Value
    @Builder
    public static class AdminVendorAlertResponse {
        UUID alertId;
        String status;
        String message;
        Instant createdAt;
        Instant acknowledgedAt;
    }

    @Value
    @Builder
    public static class AdminAssignmentResponse {
        UUID assignmentId;
        String assignmentNumber;
        String orderNumber;
        String subOrderNumber;
        UUID agentId;
        String agentName;
        String agentPhone;
        String legType;
        String status;
        Instant assignedAt;
        Instant startedAt;
        Instant completedAt;
        List<AdminAssignmentEventResponse> events;
    }

    @Value
    @Builder
    public static class AdminAssignmentEventResponse {
        UUID eventId;
        String eventType;
        Instant createdAt;
        UUID createdBy;
        Map<String, Object> metadata;
    }

    @Value
    @Builder
    public static class AdminOrderDetailResponse {
        UUID orderId;
        String orderNumber;
        UUID townId;
        UUID buyerId;
        String buyerPhone;
        String recipientName;
        String deliveryAddress;
        OrderStatus status;
        PaymentMethod paymentMethod;
        PaymentStatus paymentStatus;
        BigDecimal itemsSubtotal;
        BigDecimal deliveryFee;
        BigDecimal membershipDeliveryWaived;
        BigDecimal membershipFee;
        String membershipSlab;
        BigDecimal platformFee;
        BigDecimal codFee;
        BigDecimal storeCreditApplied;
        BigDecimal promoDiscount;
        String promoCode;
        BigDecimal totalAmount;
        Instant placedAt;
        Instant deliveredAt;
        Instant cancelledAt;
        String cancelReason;
        List<AdminSubOrderResponse> subOrders;
        List<AdminAssignmentResponse> assignments;
        boolean vendorAgentDelivery;
    }
}
