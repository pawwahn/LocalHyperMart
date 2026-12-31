package com.hyperlocalmart.order.dto.homeservice;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

@Data
@Builder
public class HomeServiceTechnicianStatsResponse {

    private Instant from;
    private Instant to;

    private long invitesReceived;

    private long invitesAccepted;

    private long invitesDeclined;

    private long invitesIgnored;

    private long invitesMissed;

    private long invitesPending;

    private int inviteAcceptRatePercent;

    private long jobsCompleted;

    /** Accepted assignment but did not travel / attend (terminal orders in date range). */
    private long jobsNotAttended;

    /** Assigned or in-progress right now (not filtered by date range). */
    private long jobsActive;

    private BigDecimal earningsInRange;

    private BigDecimal earningsLifetime;

    private List<ActivityLine> activity;

    @Data
    @Builder
    public static class ActivityLine {
        private Instant at;
        /** RECEIVED, ACCEPTED, DECLINED, IGNORED, MISSED, EARNED, NOT_ATTENDED */
        private String kind;
        private String orderNumber;
        private String detail;
        private BigDecimal amount;
    }
}