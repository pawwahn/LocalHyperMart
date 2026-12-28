package com.hyperlocalmart.order.dto.driverhire;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class DriverHireDriverStatsResponse {

    /** All hire invites ever sent to this driver (each round / buyer pick counts). */
    private long invitesReceived;

    /** Invites this driver accepted (won the assign). */
    private long invitesAccepted;

    /** Invites declined by this driver. */
    private long invitesRejected;

    /** Invites lost to another driver or expired as missed. */
    private long invitesMissed;

    /** Current open invites awaiting response. */
    private long invitesPending;

    /** Hire trips completed with this driver assigned. */
    private long tripsCompleted;

    /** Assigned or in-progress trips (not yet completed). */
    private long tripsActive;

    /** Times marked driver no-show on an assigned duty. */
    private long tripsNoShow;

    /** Rounded 0–100; share of received invites that this driver accepted. */
    private int inviteAcceptRatePercent;
}