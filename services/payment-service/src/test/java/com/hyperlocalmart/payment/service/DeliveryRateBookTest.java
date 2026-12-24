package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.client.TownClient;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class DeliveryRateBookTest {

    @Test
    void keepsDeliveryDayRatesAfterALaterChange() {
        TownClient.DeliveryPayoutConfig oldRates = payout("0", "0", "8");
        TownClient.DeliveryPayoutConfig newRates = payout("4", "0", "4");
        TownClient.PayoutRateTimeline timeline = new TownClient.PayoutRateTimeline(
                List.of(
                        new TownClient.PayoutRateSlice(Instant.EPOCH, oldRates),
                        new TownClient.PayoutRateSlice(Instant.parse("2026-12-05T19:15:59Z"), newRates)),
                List.of(
                        new TownClient.VendorAgentRateSlice(
                                Instant.parse("2026-10-04T09:17:11Z"),
                                Instant.parse("2026-11-14T09:45:22Z"),
                                true,
                                new BigDecimal("10"),
                                new BigDecimal("5")),
                        new TownClient.VendorAgentRateSlice(
                                Instant.parse("2026-11-14T09:45:42Z"),
                                null,
                                true,
                                new BigDecimal("11"),
                                BigDecimal.ZERO)));
        DeliveryRateBook book = DeliveryRateBook.of(timeline, newRates, new TownClient.VendorAgentDeliveryConfig(
                true, new BigDecimal("11"), BigDecimal.ZERO));

        assertThat(book.payoutAt(Instant.parse("2026-09-05T10:00:00Z")).hub().perOrder().completedOrderAmount())
                .isEqualByComparingTo("8");
        assertThat(book.payoutAt(Instant.parse("2026-12-24T10:00:00Z")).hub().perOrder().completedOrderAmount())
                .isEqualByComparingTo("4");
        assertThat(book.vendorAgentAt(Instant.parse("2026-10-19T19:40:37Z")).hubPayoutAmount())
                .isEqualByComparingTo("5");
        assertThat(book.vendorAgentAt(Instant.parse("2026-11-16T14:43:25Z")).hubPayoutAmount())
                .isEqualByComparingTo("0");
    }

    private static TownClient.DeliveryPayoutConfig payout(String pickup, String home, String order) {
        TownClient.DeliveryPayoutConfig.PerOrder perOrder = new TownClient.DeliveryPayoutConfig.PerOrder(
                true, new BigDecimal(pickup), new BigDecimal(home), new BigDecimal(order));
        TownClient.DeliveryPayoutConfig.Party party = new TownClient.DeliveryPayoutConfig.Party(
                true, perOrder, null, null);
        return new TownClient.DeliveryPayoutConfig(party, party);
    }
}
