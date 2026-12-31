package com.hyperlocalmart.order.entity;

import com.hyperlocalmart.common.domain.BaseAuditEntity;
import com.hyperlocalmart.order.homeservice.HomeServiceBookedVia;
import com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus;
import com.hyperlocalmart.order.homeservice.HomeServicePaymentMethod;
import com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus;
import com.hyperlocalmart.order.homeservice.HomeServicePricingKind;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "home_service_orders")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class HomeServiceOrder extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "order_number", nullable = false, length = 24)
    private String orderNumber;

    @Column(name = "town_id", nullable = false)
    private UUID townId;

    @Column(name = "buyer_id", nullable = false)
    private UUID buyerId;

    @Column(name = "category_code", nullable = false, length = 40)
    private String categoryCode;

    @Column(name = "sub_job_code", nullable = false, length = 60)
    private String subJobCode;

    @Column(name = "sub_job_name", nullable = false, length = 150)
    private String subJobName;

    @Enumerated(EnumType.STRING)
    @Column(name = "pricing_kind", nullable = false, length = 30)
    private HomeServicePricingKind pricingKind;

    @Column(name = "skill_code", nullable = false, length = 40)
    private String skillCode;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private HomeServiceOrderStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", nullable = false, length = 20)
    private HomeServicePaymentMethod paymentMethod;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_status", nullable = false, length = 20)
    private HomeServicePaymentStatus paymentStatus;

    @Column(name = "visit_or_fixed_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal visitOrFixedAmount;

    @Column(name = "labour_amount", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal labourAmount = BigDecimal.ZERO;

    @Column(name = "parts_amount", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal partsAmount = BigDecimal.ZERO;

    @Column(name = "platform_fee_amount", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal platformFeeAmount = BigDecimal.ZERO;

    /** Town fixed booking fee on repair categories (InstaAssist uses buyer commission % instead). */
    @Column(name = "booking_fee_amount", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal bookingFeeAmount = BigDecimal.ZERO;

    @Column(name = "cod_fee", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal codFee = BigDecimal.ZERO;

    @Column(name = "amount_collected", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal amountCollected = BigDecimal.ZERO;

    @Column(name = "wallet_applied_amount", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal walletAppliedAmount = BigDecimal.ZERO;

    @Column(name = "buyer_commission_percent", nullable = false, precision = 5, scale = 2)
    @Builder.Default
    private BigDecimal buyerCommissionPercent = BigDecimal.ZERO;

    @Column(name = "buyer_commission_amount", nullable = false, precision = 12, scale = 2)
    @Builder.Default
    private BigDecimal buyerCommissionAmount = BigDecimal.ZERO;

    @Column(name = "labour_commission_percent", nullable = false, precision = 5, scale = 2)
    @Builder.Default
    private BigDecimal labourCommissionPercent = new BigDecimal("15.00");

    @Column(name = "price_source", nullable = false, length = 20)
    @Builder.Default
    private String priceSource = "APP_DEFAULT";

    @Column(name = "address_id", nullable = false)
    private UUID addressId;

    @Column(name = "address_text", nullable = false, length = 500)
    private String addressText;

    @Column(name = "contact_name", length = 120)
    private String contactName;

    @Column(name = "contact_phone", length = 15)
    private String contactPhone;

    @Column(name = "slot_start", nullable = false)
    private Instant slotStart;

    @Column(name = "slot_end", nullable = false)
    private Instant slotEnd;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "questionnaire_json", columnDefinition = "jsonb")
    private String questionnaireJson;

    @Column(name = "buyer_work_note", length = 400)
    private String buyerWorkNote;

    @Column(name = "technician_user_id")
    private UUID technicianUserId;

    @Column(name = "technician_display_name", length = 150)
    private String technicianDisplayName;

    @Column(name = "technician_phone", length = 15)
    private String technicianPhone;

    @Enumerated(EnumType.STRING)
    @Column(name = "booked_via", nullable = false, length = 20)
    @Builder.Default
    private HomeServiceBookedVia bookedVia = HomeServiceBookedVia.BUYER_APP;

    @Column(name = "free_cancel_before_travel", nullable = false)
    @Builder.Default
    private boolean freeCancelBeforeTravel = true;

    /** Buyer agreed at checkout: if nobody accepts, paid amount credits to KoyaKart wallet. */
    @Column(name = "no_technician_refund_to_wallet", nullable = false)
    @Builder.Default
    private boolean noTechnicianRefundToWallet = false;

    @Column(name = "search_exhausted", nullable = false)
    @Builder.Default
    private boolean searchExhausted = false;

    @Column(name = "no_technician_refund_credited", nullable = false)
    @Builder.Default
    private boolean noTechnicianRefundCredited = false;

    @Column(name = "warranty_days", nullable = false)
    @Builder.Default
    private int warrantyDays = 30;

    @Column(name = "warranty_until")
    private LocalDate warrantyUntil;

    @Column(name = "placed_at", nullable = false)
    private Instant placedAt;

    @Column(name = "assigned_at")
    private Instant assignedAt;

    @Column(name = "en_route_at")
    private Instant enRouteAt;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancel_reason", length = 500)
    private String cancelReason;

    public BigDecimal buyerPayableSnapshot() {
        return nz(visitOrFixedAmount)
                .add(nz(labourAmount))
                .add(nz(partsAmount))
                .add(nz(platformFeeAmount))
                .add(nz(bookingFeeAmount))
                .add(nz(buyerCommissionAmount))
                .add(nz(codFee));
    }

    private static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }
}
