package com.hyperlocalmart.payment.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Value
@Builder
public class TownDuesLineBreakdownResponse {
    String summary;

    @Builder.Default
    List<Item> items = new ArrayList<>();

    @Value
    @Builder
    public static class Item {
        String orderNumber;
        String subOrderNumber;
        /** COD | ONLINE */
        String paymentMethod;
        Instant deliveredAt;
        /** Goods or remittance base before fees on this bag. */
        BigDecimal goodsAmount;
        BigDecimal platformFee;
        BigDecimal codFee;
        BigDecimal membershipFee;
        BigDecimal parlourPaymentFee;
        BigDecimal onlineRemittanceAmount;
        BigDecimal labourCommissionAmount;
        BigDecimal shopRiderPayAmount;
        BigDecimal buyerDeliveryFee;
        /** Delivery-fee payout rows (hub/agent). */
        BigDecimal deliveryPayoutAmount;
        String lineType;
        String description;
    }
}