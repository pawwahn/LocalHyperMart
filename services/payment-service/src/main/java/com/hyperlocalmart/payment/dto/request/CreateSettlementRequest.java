package com.hyperlocalmart.payment.dto.request;

import com.hyperlocalmart.payment.entity.SettlementDirection;
import com.hyperlocalmart.payment.entity.SettlementPeriodType;
import com.hyperlocalmart.payment.entity.VendorPayoutScope;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Data
public class CreateSettlementRequest {

    @NotNull
    private UUID townId;

    @NotNull
    private UUID vendorId;

    private String vendorName;

    @NotNull
    private LocalDate periodStart;

    @NotNull
    private LocalDate periodEnd;

    private SettlementPeriodType periodType = SettlementPeriodType.CUSTOM;

    /**
     * PAYOUT = KoyaKart pays vendor (platform/hub holds cash).
     * COLLECTION = vendor pays KoyaKart (shop holds COD and/or monthly fee due).
     * Null defaults to PAYOUT.
     */
    private SettlementDirection direction;

    /**
     * GOODS (default) = vendor merchandise payout. DELIVERY_PARTNER = rider pass-through for vendor-agent UPI bags.
     */
    private VendorPayoutScope vendorPayoutScope;

    /**
     * Required for PAYOUT. May be empty for COLLECTION (monthly-only collect).
     */
    private List<UUID> subOrderIds;

    /**
     * Ignored — payment-service always recalculates fees from Vendor Billing.
     * Kept for backward-compatible request bodies from older clients.
     */
    private BigDecimal commissionAmount = BigDecimal.ZERO;

    /** When true, settlement is created as PAID with payout details. */
    private boolean markPaid = true;

    /**
     * COLLECTION only: issue the bill to the vendor instead of recording payment.
     * The vendor pays and submits the UTR; admin confirms or rejects. Ignored when markPaid is true.
     */
    private boolean sendBill;

    private String payoutMethod;

    private String transactionReference;

    private String transactionNotes;

    private Instant paidAt;

    /**
     * Optional admin penalty / other charge deducted from this payout
     * (tracked as an OTHER_CHARGE line for the vendor).
     */
    @DecimalMin("0.0")
    private BigDecimal otherChargesAmount = BigDecimal.ZERO;

    @Size(max = 500)
    private String otherChargesReason;

    /**
     * When set with {@link #otherChargesAmount}, records a one-time cancellation penalty tied to this order
     * (line type CANCELLATION_PENALTY). A second penalty for the same order is rejected.
     */
    private UUID cancellationPenaltyOrderId;
}
