package com.hyperlocalmart.payment.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Value
@Builder
public class AgentPaySummaryResponse {

    UUID agentId;
    String agentName;
    UUID townId;
    String from;
    String to;

    boolean payEnabled;
    /** HUB_NETWORK or VENDOR_SHOP */
    String payModel;
    BigDecimal pickupRate;
    BigDecimal lastMileRate;
    BigDecimal completedOrderRate;
    /** Per delivered order for vendor shop agents (town x). */
    BigDecimal vendorDirectOrderRate;

    long payableOrders;
    /** Deliveries completed by this agent in range (including when town pay is off or rate is ₹0). */
    long yourDeliveries;
    long unpaidOrderCount;
    BigDecimal earned;
    BigDecimal paid;
    /** Shop → rider trips: amount the vendor has paid the agent (not KoyaKart hub payout). */
    BigDecimal paidByShop;
    BigDecimal due;

    @Builder.Default
    List<UnpaidOrder> unpaidOrders = new ArrayList<>();
    @Builder.Default
    List<Payout> payouts = new ArrayList<>();
    /** Payments this agent reported that KoyaKart did not receive. */
    @Builder.Default
    List<PayerNotice> payerNotices = new ArrayList<>();

    /** Vendor shop agents: earnings split by assigning shop. */
    @Builder.Default
    List<VendorShopPayGroup> vendorShops = new ArrayList<>();

    @Value
    @Builder
    public static class VendorShopPayGroup {
        UUID vendorId;
        String shopName;
        String shopPhone;
        long deliveriesCompleted;
        BigDecimal earned;
        BigDecimal paidByShop;
        BigDecimal due;
        @Builder.Default
        List<VendorShopTrip> trips = new ArrayList<>();
    }

    @Value
    @Builder
    public static class VendorShopTrip {
        UUID orderId;
        String orderNumber;
        Instant completedAt;
        BigDecimal amount;
        boolean paidByShop;
        Instant paidAt;
    }

    @Value
    @Builder
    public static class UnpaidOrder {
        UUID orderId;
        String orderNumber;
        Instant deliveredAt;
        BigDecimal amount;
        boolean pickupCompleted;
        boolean lastMileCompleted;
    }

    @Value
    @Builder
    public static class Payout {
        UUID settlementId;
        String status;
        String periodStart;
        String periodEnd;
        BigDecimal netAmount;
        String payoutMethod;
        String transactionReference;
        Instant paidAt;
        int orderCount;
        Instant acknowledgedAt;
        Instant notReceivedAt;
        String notReceivedNote;
    }

    @Value
    @Builder
    public static class PayerNotice {
        UUID settlementId;
        String reference;
        BigDecimal amount;
        String comment;
    }
}
