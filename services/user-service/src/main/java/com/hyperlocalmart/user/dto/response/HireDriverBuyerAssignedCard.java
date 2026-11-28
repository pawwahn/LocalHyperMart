package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.util.UUID;

/** Buyer-facing assigned driver row (limited trust fields after booking match). */
@Data
@Builder
public class HireDriverBuyerAssignedCard {
    private UUID userId;
    private String displayName;
    private BigDecimal displayRating;
    private BigDecimal ratePerDay;
    private BigDecimal ratePerHour;
    private BigDecimal ratePer6Hours;
    private BigDecimal ratePer12Hours;
    private BigDecimal rateNightStayPerDay;
    private BigDecimal rateNightPerHour;
    private BigDecimal serviceCharge;
    private BigDecimal experienceYears;
    private String experienceNotes;
    private boolean online;
    private boolean haltingAvailable;
    private String phone;
    private String aadhaarLast4;
    private String drivingLicenseLast4;
}