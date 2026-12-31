package com.hyperlocalmart.order.wallet;

import com.hyperlocalmart.order.client.PaymentClient;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

/** Shared checkout wallet debit/refund for service bookings (not grocery cart store credit). */
@Component
@RequiredArgsConstructor
public class BookingWalletSupport {

    private final PaymentClient paymentClient;

    public static BigDecimal applied(BigDecimal field) {
        if (field == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return field.max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    public static BigDecimal onlineDueAfterWallet(BigDecimal grossOnline, BigDecimal walletApplied) {
        return grossOnline.subtract(applied(walletApplied)).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    /**
     * Debits wallet up to {@code amountDue} minus {@code currentApplied}.
     *
     * @return new total wallet applied on the order
     */
    public BigDecimal applyTowardDue(
            UUID buyerId,
            UUID orderId,
            String orderNumber,
            BigDecimal amountDue,
            BigDecimal currentApplied,
            boolean useWallet,
            String debitReferenceType,
            String debitNote) {
        if (!useWallet || amountDue == null || amountDue.compareTo(BigDecimal.ZERO) <= 0) {
            return applied(currentApplied);
        }
        BigDecimal already = applied(currentApplied);
        BigDecimal remaining = amountDue.subtract(already).max(BigDecimal.ZERO);
        if (remaining.compareTo(BigDecimal.ZERO) <= 0) {
            return already;
        }
        BigDecimal balance = paymentClient.getWalletBalance(buyerId);
        if (balance == null || balance.compareTo(BigDecimal.ZERO) <= 0) {
            return already;
        }
        BigDecimal toApply = balance.min(remaining).setScale(2, RoundingMode.HALF_UP);
        if (toApply.compareTo(BigDecimal.ZERO) <= 0) {
            return already;
        }
        paymentClient.debitWallet(buyerId, toApply, debitReferenceType, orderId, orderId, debitNote);
        return already.add(toApply).setScale(2, RoundingMode.HALF_UP);
    }

    public void refundApplied(
            UUID buyerId,
            UUID orderId,
            String orderNumber,
            BigDecimal walletApplied,
            String creditReferenceType,
            String reason) {
        BigDecimal applied = applied(walletApplied);
        if (applied.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        paymentClient.creditWallet(
                buyerId,
                applied,
                creditReferenceType,
                orderId,
                orderId,
                null,
                reason + " — " + orderNumber);
    }
}