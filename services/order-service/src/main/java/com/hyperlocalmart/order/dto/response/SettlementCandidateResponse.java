package com.hyperlocalmart.order.dto.response;

import com.hyperlocalmart.order.entity.PaymentMethod;
import com.hyperlocalmart.order.entity.PaymentStatus;
import com.hyperlocalmart.order.entity.VendorSubOrderStatus;
import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Value
@Builder
public class SettlementCandidateResponse {
    UUID vendorId;
    UUID townId;
    String from;
    String to;
    List<Item> items;

    @Value
    @Builder
    public static class Item {
        UUID subOrderId;
        UUID orderId;
        String orderNumber;
        String subOrderNumber;
        Instant placedAt;
        Instant deliveredAt;
        VendorSubOrderStatus status;
        PaymentStatus paymentStatus;
        PaymentMethod paymentMethod;
        /** Shop's own delivery agent — COD is remitted to vendor, not hub close-day. */
        boolean vendorAgentDelivery;
        BigDecimal subtotal;
        /** Pieces on this order. Per-piece platform fees use this. Null counts as 0. */
        Integer pieceCount;
        /**
         * Town platform fee the buyer paid on this order. Billed back when the shop holds the cash.
         * This is separate from the vendor billing quote.
         */
        BigDecimal platformFee;
        /** Town COD charge the buyer paid. Billed back when the shop holds the cash. */
        BigDecimal codFee;
        /** Buyer membership / delivery plan on the order. Billed back when the shop holds the cash. */
        BigDecimal membershipFee;
        /** Glam pay-at-parlour buyer fee (not town platform fee). Billed back when the shop holds visit cash. */
        BigDecimal parlourPaymentFee;
        /**
         * SUCCESS UPI total KoyaKart must remit on Pay (glam online slice). Commission for the booking is billed
         * on the paired visit / send-bill slice — do not quote per-order flat again on Pay.
         */
        BigDecimal onlineRemittanceAmount;
        /** Store credit on the parent order allocated to this bag (reduces buyer cash / UPI). */
        BigDecimal storeCreditApplied;
        /** Snapshotted rider pay for vendor-agent delivery (town rate at deliver). */
        BigDecimal shopRiderPayAmount;
        /** Buyer delivery fee allocated to this bag (vendor-agent margin vs rider pay). */
        BigDecimal buyerDeliveryFee;
        /** InstaAssist / home-service: buyer payable at checkout (UPI total). */
        BigDecimal buyerPayableTotal;
        /**
         * Helper labour commission KoyaKart bills when the technician held buyer COD
         * (not InstaAssist split-pay — commission already collected online).
         */
        BigDecimal labourCommissionAmount;
    }
}
