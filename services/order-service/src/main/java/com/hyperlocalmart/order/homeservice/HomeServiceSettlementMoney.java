package com.hyperlocalmart.order.homeservice;

import com.hyperlocalmart.order.entity.HomeServiceOrder;
import com.hyperlocalmart.order.money.RupeeCommissionRounding;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Money mapping for Accounts / payouts (PRD §14).
 * UPI → KoyaKart pays technician. COD → technician holds cash → Send bill.
 * InstaAssist fixed + UPI → buyer pays platform + booking fee + helper labour commission online;
 * helper labour net in cash at the visit (no send bill for labour commission).
 */
public final class HomeServiceSettlementMoney {

    private HomeServiceSettlementMoney() {
    }

    public static boolean settlementEligible(HomeServiceOrder order) {
        return order != null
                && order.getStatus() == HomeServiceOrderStatus.COMPLETED
                && order.getTechnicianUserId() != null;
    }

    public static BigDecimal labourGross(HomeServiceOrder order) {
        if (order.getPricingKind() == HomeServicePricingKind.FIXED) {
            return nz(order.getVisitOrFixedAmount());
        }
        // Visit-only (declined repair): visit fee is labour.
        if (nz(order.getLabourAmount()).signum() == 0) {
            return nz(order.getVisitOrFixedAmount());
        }
        return nz(order.getVisitOrFixedAmount()).add(nz(order.getLabourAmount()));
    }

    public static BigDecimal commissionAmount(HomeServiceOrder order) {
        BigDecimal percent = order.getLabourCommissionPercent() == null
                ? new BigDecimal("15")
                : order.getLabourCommissionPercent();
        return RupeeCommissionRounding.percentOf(labourGross(order), percent);
    }

    public static BigDecimal technicianLabourNet(HomeServiceOrder order) {
        return labourGross(order).subtract(commissionAmount(order)).max(BigDecimal.ZERO);
    }

    public static BigDecimal partsReimbursement(HomeServiceOrder order) {
        return nz(order.getPartsAmount());
    }

    /** InstaAssist fixed-price visit: UPI to KoyaKart for fees + helper commission; helper net cash at door. */
    public static boolean instaAssistVisitCashAtDoor(HomeServiceOrder order) {
        if (order == null || order.getPricingKind() != HomeServicePricingKind.FIXED) {
            return false;
        }
        if (order.getPaymentMethod() != HomeServicePaymentMethod.ONLINE) {
            return false;
        }
        return isInstaAssist(order);
    }

    /** Platform fee + booking fee (+ legacy buyer commission on old orders) collected online at booking. */
    public static BigDecimal onlineBookingFees(HomeServiceOrder order) {
        return nz(order.getPlatformFeeAmount())
                .add(nz(order.getBookingFeeAmount()))
                .add(nz(order.getBuyerCommissionAmount()))
                .setScale(2, RoundingMode.HALF_UP);
    }

    /**
     * Amount that must succeed online before dispatch.
     * InstaAssist split: platform + booking fee + helper labour commission (customer pass-through).
     */
    public static BigDecimal onlineAmountDueBeforeWallet(HomeServiceOrder order) {
        if (instaAssistVisitCashAtDoor(order)) {
            return onlineBookingFees(order)
                    .add(commissionAmount(order))
                    .setScale(2, RoundingMode.HALF_UP);
        }
        return order.buyerPayableSnapshot();
    }

    /** Cash the helper collects at the visit (labour net after commission). */
    public static BigDecimal cashDueAtVisit(HomeServiceOrder order) {
        if (!instaAssistVisitCashAtDoor(order)) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return technicianLabourNet(order).setScale(2, RoundingMode.HALF_UP);
    }

    /** True when technician held buyer cash (COD or InstaAssist visit cash → Send bill). */
    public static boolean technicianHeldCash(HomeServiceOrder order) {
        return order.getPaymentMethod() == HomeServicePaymentMethod.COD
                || order.getPaymentStatus() == HomeServicePaymentStatus.COD_COLLECTED;
    }

    public static BigDecimal platformAndCodFees(HomeServiceOrder order) {
        return nz(order.getPlatformFeeAmount())
                .add(nz(order.getBookingFeeAmount()))
                .add(nz(order.getBuyerCommissionAmount()))
                .add(nz(order.getCodFee()));
    }

    /** Fees to bill the helper when they held buyer cash (COD). Split UPI: nothing — commission already collected online from buyer. */
    public static BigDecimal technicianSendBillFees(HomeServiceOrder order) {
        if (!technicianHeldCash(order)) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (instaAssistVisitCashAtDoor(order)) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return platformAndCodFees(order);
    }

    private static boolean isInstaAssist(HomeServiceOrder order) {
        return "INSTA_ASSIST".equalsIgnoreCase(order.getSkillCode())
                || "INSTA_ASSIST".equalsIgnoreCase(order.getCategoryCode());
    }

    private static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }
}
