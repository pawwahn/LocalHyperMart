package com.hyperlocalmart.order.dto.driverhire;

import com.hyperlocalmart.order.dto.response.PaymentInfoResponse;
import com.hyperlocalmart.order.client.HireDriverClient.HireDriverCard;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class DriverHireOrderResponse {
    private UUID id;
    private String orderNumber;
    private UUID townId;
    private String status;
    private String statusLabel;
    private String paymentStatus;
    private BigDecimal platformFeeAmount;
    /** Wallet debited toward booking fee at checkout. */
    private BigDecimal walletAppliedAmount;
    /** Remaining booking fee to collect online (after wallet). */
    private BigDecimal onlineAmountDue;
    private UUID assignedDriverUserId;
    private HireDriverCard assignedDriver;
    private String pickupText;
    private String dropText;
    private String tripType;
    private String tripTypeLabel;
    private String routeDisplay;
    private Instant tripStartAt;
    private Instant tripEndAt;
    private Instant returnAt;
    private int acceptanceRound;
    private int acceptanceRoundLimit;
    private Instant acceptanceDeadlineAt;
    private boolean acceptanceExhausted;
    private boolean canInviteMoreDrivers;
    private long acceptanceSecondsRemaining;
    private boolean refundCredited;
    private Instant placedAt;
    private Instant tripStartedAt;
    private Instant completedAt;
    /** Indicative driver fare from assigned rates and schedule (not platform booking fee). */
    private BigDecimal estimatedFareAmount;
    /** Koyakart per-ride platform fee charged to driver when trip starts. */
    private BigDecimal driverPerRidePlatformFee;
    private Instant driverPerRidePlatformFeeAt;
    /** True when this fee was included in a settlement bill to the driver. */
    private Boolean driverPerRidePlatformFeeBilled;
    private List<UUID> invitedDriverUserIds;
    private PaymentInfoResponse payment;
    private BigDecimal searchRadiusKm;
    private BigDecimal driverHireSearchRingKm;
    private BigDecimal driverHireSearchMaxRadiusKm;
    private Double searchLatitude;
    private Double searchLongitude;
    private Double pickupLatitude;
    private Double pickupLongitude;
    private Double dropLatitude;
    private Double dropLongitude;
    private BigDecimal routeOneWayKm;
    private boolean scheduleRiskWarning;
    private String scheduleRiskMessage;
    private BigDecimal suggestedMinHireHours;
    private Integer myRatingStars;
    private String myRatingComment;
    private Boolean canRateDriver;
}