package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.client.TownClient;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** Delivery-day rates. A later town rate change does not reprice an older trip. */
final class DeliveryRateBook {

    private final List<TownClient.PayoutRateSlice> payout;
    private final List<TownClient.VendorAgentRateSlice> vendorAgent;
    private final TownClient.DeliveryPayoutConfig fallbackPayout;
    private final TownClient.VendorAgentDeliveryConfig fallbackVendorAgent;

    private DeliveryRateBook(
            List<TownClient.PayoutRateSlice> payout,
            List<TownClient.VendorAgentRateSlice> vendorAgent,
            TownClient.DeliveryPayoutConfig fallbackPayout,
            TownClient.VendorAgentDeliveryConfig fallbackVendorAgent) {
        this.payout = payout;
        this.vendorAgent = vendorAgent;
        this.fallbackPayout = fallbackPayout;
        this.fallbackVendorAgent = fallbackVendorAgent;
    }

    static DeliveryRateBook of(
            TownClient.PayoutRateTimeline timeline,
            TownClient.DeliveryPayoutConfig fallbackPayout,
            TownClient.VendorAgentDeliveryConfig fallbackVendorAgent) {
        List<TownClient.PayoutRateSlice> payout = timeline == null || timeline.payout() == null
                ? List.of()
                : new ArrayList<>(timeline.payout());
        payout.sort(Comparator.comparing(
                TownClient.PayoutRateSlice::effectiveFrom, Comparator.nullsLast(Comparator.naturalOrder())));
        List<TownClient.VendorAgentRateSlice> vendor = timeline == null || timeline.vendorAgent() == null
                ? List.of()
                : new ArrayList<>(timeline.vendorAgent());
        vendor.sort(Comparator.comparing(
                TownClient.VendorAgentRateSlice::effectiveFrom, Comparator.nullsLast(Comparator.naturalOrder())));
        return new DeliveryRateBook(payout, vendor, fallbackPayout, fallbackVendorAgent);
    }

    TownClient.DeliveryPayoutConfig payoutAt(Instant at) {
        TownClient.PayoutRateSlice chosen = null;
        Instant point = at == null ? Instant.now() : at;
        for (TownClient.PayoutRateSlice slice : payout) {
            if (slice == null || slice.config() == null) {
                continue;
            }
            if (slice.effectiveFrom() == null || !slice.effectiveFrom().isAfter(point)) {
                chosen = slice;
            }
        }
        return chosen != null ? chosen.config() : fallbackPayout;
    }

    TownClient.VendorAgentDeliveryConfig vendorAgentAt(Instant at) {
        TownClient.VendorAgentRateSlice chosen = null;
        Instant point = at == null ? Instant.now() : at;
        for (TownClient.VendorAgentRateSlice slice : vendorAgent) {
            if (slice == null) {
                continue;
            }
            boolean started = slice.effectiveFrom() == null || !slice.effectiveFrom().isAfter(point);
            boolean open = slice.effectiveTo() == null || slice.effectiveTo().isAfter(point);
            if (started && open) {
                chosen = slice;
            }
        }
        if (chosen != null) {
            return chosen.asConfig();
        }
        return fallbackVendorAgent != null
                ? fallbackVendorAgent
                : new TownClient.VendorAgentDeliveryConfig(false, BigDecimal.ZERO, BigDecimal.ZERO);
    }
}
