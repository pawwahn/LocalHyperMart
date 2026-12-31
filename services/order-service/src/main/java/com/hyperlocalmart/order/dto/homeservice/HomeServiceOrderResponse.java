package com.hyperlocalmart.order.dto.homeservice;

import com.hyperlocalmart.order.dto.response.PaymentInfoResponse;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class HomeServiceOrderResponse {
    private UUID id;
    private String orderNumber;
    private UUID townId;
    private String categoryCode;
    private String categoryName;
    private String subJobCode;
    private String subJobName;
    private String pricingKind;
    private String skillCode;
    private Integer durationMinutes;
    private List<String> workItems;
    private String buyerWorkNote;
    private String status;
    private String statusLabel;
    private String paymentMethod;
    private String paymentStatus;
    private BigDecimal visitOrFixedAmount;
    private BigDecimal labourAmount;
    private BigDecimal partsAmount;
    private BigDecimal platformFeeAmount;
    /** Fixed town booking fee (repair categories). InstaAssist uses buyer commission instead. */
    private BigDecimal bookingFeeAmount;
    private BigDecimal buyerCommissionPercent;
    private BigDecimal buyerCommissionAmount;
    private BigDecimal codFee;
    private BigDecimal amountCollected;
    private BigDecimal buyerPayable;
    private BigDecimal walletAppliedAmount;
    private BigDecimal onlineAmountDue;
    /** InstaAssist fixed + UPI: service amount is cash to helper at visit. */
    private boolean visitCashAtDoor;
    private BigDecimal cashDueAtVisit;
    private BigDecimal labourCommissionPercent;
    private BigDecimal labourCommissionAmount;
    private BigDecimal technicianLabourNet;
    private String addressText;
    private String areaText;
    private String contactName;
    private String contactPhone;
    private Instant slotStart;
    private Instant slotEnd;
    private Instant inviteExpiresAt;
    /** Technician invite card only; false when helper already has another visit that day. */
    private boolean inviteAcceptAllowed;
    /** Buyer view while status is SEARCHING. */
    private boolean canRealertHelpers;
    private Instant realertHelpersAvailableAt;
    private boolean noTechnicianRefundToWallet;
    private boolean searchExhausted;
    private boolean noTechnicianRefundCredited;
    private boolean canRefundNoTechnicianToWallet;
    private UUID technicianUserId;
    private String technicianDisplayName;
    private String technicianPhone;
    private BigDecimal technicianDisplayRating;
    private Integer technicianRatingCount;
    private Integer myRatingStars;
    private String myRatingComment;
    private Boolean canRateBooking;
    private boolean freeCancelBeforeTravel;
    private Instant placedAt;
    private Instant assignedAt;
    private Instant enRouteAt;
    private Instant startedAt;
    private Instant completedAt;
    private Instant cancelledAt;
    private String cancelReason;
    private boolean startOtpRequested;
    private boolean completeOtpRequested;
    private Instant startOtpRequestedAt;
    private Instant completeOtpRequestedAt;
    private List<TimelineItem> timeline;
    private PaymentInfoResponse payment;

    @Data
    @Builder
    public static class TimelineItem {
        private String code;
        private String label;
        private Instant at;
    }
}
