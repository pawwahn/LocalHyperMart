package com.hyperlocalmart.town.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Value
@Builder
public class TownPayoutRateTimelineResponse {

    @Builder.Default
    List<PayoutSlice> payout = new ArrayList<>();

    @Builder.Default
    List<VendorAgentSlice> vendorAgent = new ArrayList<>();

    @Value
    @Builder
    public static class PayoutSlice {
        Instant effectiveFrom;
        TownDeliveryPayoutConfigResponse config;
    }

    @Value
    @Builder
    public static class VendorAgentSlice {
        Instant effectiveFrom;
        Instant effectiveTo;
        boolean enabled;
        BigDecimal vendorAgentPayoutAmount;
        BigDecimal hubPayoutAmount;
    }
}
