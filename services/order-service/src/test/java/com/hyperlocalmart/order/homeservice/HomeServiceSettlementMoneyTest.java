package com.hyperlocalmart.order.homeservice;

import com.hyperlocalmart.order.entity.HomeServiceOrder;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class HomeServiceSettlementMoneyTest {

    @Test
    void fixedJobCommissionFifteenPercent() {
        HomeServiceOrder order = HomeServiceOrder.builder()
                .status(HomeServiceOrderStatus.COMPLETED)
                .technicianUserId(UUID.randomUUID())
                .pricingKind(HomeServicePricingKind.FIXED)
                .visitOrFixedAmount(new BigDecimal("449.00"))
                .labourCommissionPercent(new BigDecimal("15.00"))
                .paymentMethod(HomeServicePaymentMethod.ONLINE)
                .paymentStatus(HomeServicePaymentStatus.PAID)
                .build();

        assertThat(HomeServiceSettlementMoney.settlementEligible(order)).isTrue();
        assertThat(HomeServiceSettlementMoney.commissionAmount(order)).isEqualByComparingTo("67.35");
        assertThat(HomeServiceSettlementMoney.technicianLabourNet(order)).isEqualByComparingTo("381.65");
        assertThat(HomeServiceSettlementMoney.technicianHeldCash(order)).isFalse();
    }

    @Test
    void visitOnlyDeclineUsesVisitFeeAsLabour() {
        HomeServiceOrder order = HomeServiceOrder.builder()
                .status(HomeServiceOrderStatus.COMPLETED)
                .technicianUserId(UUID.randomUUID())
                .pricingKind(HomeServicePricingKind.VISIT_THEN_QUOTE)
                .visitOrFixedAmount(new BigDecimal("179.00"))
                .labourAmount(BigDecimal.ZERO)
                .labourCommissionPercent(new BigDecimal("15.00"))
                .paymentMethod(HomeServicePaymentMethod.COD)
                .paymentStatus(HomeServicePaymentStatus.COD_COLLECTED)
                .build();

        assertThat(HomeServiceSettlementMoney.labourGross(order)).isEqualByComparingTo("179.00");
        assertThat(HomeServiceSettlementMoney.technicianHeldCash(order)).isTrue();
    }

    @Test
    void instaAssistSplitPay_onlineDueIsBookingFeesOnly() {
        HomeServiceOrder order = HomeServiceOrder.builder()
                .categoryCode("INSTA_ASSIST")
                .pricingKind(HomeServicePricingKind.FIXED)
                .visitOrFixedAmount(new BigDecimal("599.00"))
                .platformFeeAmount(new BigDecimal("5.00"))
                .buyerCommissionAmount(new BigDecimal("12.00"))
                .labourCommissionPercent(new BigDecimal("15.00"))
                .paymentMethod(HomeServicePaymentMethod.ONLINE)
                .build();

        assertThat(HomeServiceSettlementMoney.instaAssistVisitCashAtDoor(order)).isTrue();
        assertThat(HomeServiceSettlementMoney.onlineAmountDueBeforeWallet(order)).isEqualByComparingTo("106.85");
        assertThat(HomeServiceSettlementMoney.cashDueAtVisit(order)).isEqualByComparingTo("509.15");
    }

    @Test
    void instaAssistSplitPayAfterVisitCash_noSendBillHelperCommissionAlreadyOnline() {
        HomeServiceOrder order = HomeServiceOrder.builder()
                .status(HomeServiceOrderStatus.COMPLETED)
                .technicianUserId(UUID.randomUUID())
                .categoryCode("INSTA_ASSIST")
                .pricingKind(HomeServicePricingKind.FIXED)
                .visitOrFixedAmount(new BigDecimal("599.00"))
                .platformFeeAmount(new BigDecimal("5.00"))
                .buyerCommissionAmount(new BigDecimal("12.00"))
                .labourCommissionPercent(new BigDecimal("15.00"))
                .paymentMethod(HomeServicePaymentMethod.ONLINE)
                .paymentStatus(HomeServicePaymentStatus.COD_COLLECTED)
                .build();

        assertThat(HomeServiceSettlementMoney.technicianHeldCash(order)).isTrue();
        assertThat(HomeServiceSettlementMoney.technicianSendBillFees(order)).isEqualByComparingTo("0.00");
        assertThat(HomeServiceSettlementMoney.technicianLabourNet(order)).isEqualByComparingTo("509.15");
    }

    @Test
    void repairBookingFeeAddsToPlatformFeesOnCod() {
        HomeServiceOrder order = HomeServiceOrder.builder()
                .status(HomeServiceOrderStatus.COMPLETED)
                .technicianUserId(UUID.randomUUID())
                .categoryCode("AC")
                .pricingKind(HomeServicePricingKind.FIXED)
                .visitOrFixedAmount(new BigDecimal("449.00"))
                .platformFeeAmount(new BigDecimal("5.00"))
                .bookingFeeAmount(new BigDecimal("25.00"))
                .codFee(BigDecimal.ZERO)
                .labourCommissionPercent(new BigDecimal("15.00"))
                .paymentMethod(HomeServicePaymentMethod.COD)
                .paymentStatus(HomeServicePaymentStatus.COD_COLLECTED)
                .build();

        assertThat(HomeServiceSettlementMoney.platformAndCodFees(order)).isEqualByComparingTo("30.00");
        assertThat(HomeServiceSettlementMoney.technicianSendBillFees(order)).isEqualByComparingTo("30.00");
    }

    @Test
    void buyerCommissionAddsToPlatformAndCodFees() {
        HomeServiceOrder order = HomeServiceOrder.builder()
                .status(HomeServiceOrderStatus.COMPLETED)
                .technicianUserId(UUID.randomUUID())
                .pricingKind(HomeServicePricingKind.FIXED)
                .visitOrFixedAmount(new BigDecimal("650.00"))
                .platformFeeAmount(new BigDecimal("5.00"))
                .buyerCommissionAmount(new BigDecimal("65.00"))
                .codFee(BigDecimal.ZERO)
                .labourCommissionPercent(new BigDecimal("15.00"))
                .paymentMethod(HomeServicePaymentMethod.COD)
                .paymentStatus(HomeServicePaymentStatus.COD_COLLECTED)
                .build();

        assertThat(HomeServiceSettlementMoney.platformAndCodFees(order)).isEqualByComparingTo("70.00");
        assertThat(HomeServiceSettlementMoney.commissionAmount(order)).isEqualByComparingTo("97.50");
    }
}
