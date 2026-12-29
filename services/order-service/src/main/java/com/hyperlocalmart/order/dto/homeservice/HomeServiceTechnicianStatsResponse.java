package com.hyperlocalmart.order.dto.homeservice;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;

@Data
@Builder
public class HomeServiceTechnicianStatsResponse {

    /** All job invites ever sent to this technician. */
    private long invitesReceived;

    private long invitesAccepted;

    private long invitesDeclined;

    /** Invites that expired without accept or decline. */
    private long invitesIgnored;

    /** Another helper accepted first. */
    private long invitesMissed;

    private long invitesPending;

    private int inviteAcceptRatePercent;

    private long jobsCompleted;

    private long jobsActive;

    /** Labour net earned on completed jobs (lifetime). */
    private BigDecimal earningsLifetime;

    /** Labour net earned on jobs completed this calendar month (IST). */
    private BigDecimal earningsThisMonth;
}