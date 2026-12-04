package com.hyperlocalmart.payment.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class DeliveryPartnerReconciliationResponse {

    private LocalDate from;
    private LocalDate to;
    private UUID townId;

    /** KoyaKart bank pass-through paid to shops (VENDOR_AGENT_RIDER settlements). */
    private BigDecimal platformPassThroughPaid;
    /** Shops marked paid to delivery partners (vendor_shop_rider_payments). */
    private BigDecimal shopsPaidToAgents;
    /** Sum of buyer delivery − rider pay on flagged UPI vendor-agent trips with pass-through paid. */
    private BigDecimal deliveryMarginOnPassThrough;

    @Builder.Default
    private List<VendorRow> vendors = new ArrayList<>();

    @Builder.Default
    private List<IssueRow> issues = new ArrayList<>();

    private boolean issuesTruncated;

    @Data
    @Builder
    public static class VendorRow {
        private UUID vendorId;
        private String vendorName;
        private BigDecimal passThroughPaid;
        private BigDecimal shopPaidToAgents;
        private int passThroughTrips;
        private int shopPayTrips;
        private BigDecimal deliveryMargin;
    }

    @Data
    @Builder
    public static class IssueRow {
        private UUID orderId;
        private String orderNumber;
        private UUID vendorId;
        private String vendorName;
        private String kind;
        private String kindLabel;
        private BigDecimal passThroughAmount;
        private BigDecimal shopPaidAmount;
        private BigDecimal buyerDeliveryFee;
        private BigDecimal riderPayAmount;
        private String paymentMethod;
    }
}