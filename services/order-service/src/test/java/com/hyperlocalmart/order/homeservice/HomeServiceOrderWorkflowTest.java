package com.hyperlocalmart.order.homeservice;

import com.hyperlocalmart.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class HomeServiceOrderWorkflowTest {

    @Test
    void paymentThenAssignThenVisitForFixedJob() {
        assertThat(HomeServiceOrderWorkflow.afterPaymentSuccess(HomeServiceOrderStatus.AWAITING_PAYMENT))
                .isEqualTo(HomeServiceOrderStatus.SEARCHING);
        assertThat(HomeServiceOrderWorkflow.afterAssign(HomeServiceOrderStatus.SEARCHING))
                .isEqualTo(HomeServiceOrderStatus.ASSIGNED);
        assertThat(HomeServiceOrderWorkflow.afterEnRoute(HomeServiceOrderStatus.ASSIGNED))
                .isEqualTo(HomeServiceOrderStatus.EN_ROUTE);
        assertThat(HomeServiceOrderWorkflow.afterStart(
                        HomeServiceOrderStatus.EN_ROUTE, HomeServicePricingKind.FIXED))
                .isEqualTo(HomeServiceOrderStatus.IN_PROGRESS);
        assertThat(HomeServiceOrderWorkflow.afterComplete(HomeServiceOrderStatus.IN_PROGRESS))
                .isEqualTo(HomeServiceOrderStatus.COMPLETED);
    }

    @Test
    void visitThenQuoteDeclineCompletesWithVisitOnly() {
        assertThat(HomeServiceOrderWorkflow.afterStart(
                        HomeServiceOrderStatus.EN_ROUTE, HomeServicePricingKind.VISIT_THEN_QUOTE))
                .isEqualTo(HomeServiceOrderStatus.STARTED);
        assertThat(HomeServiceOrderWorkflow.afterQuoteSubmitted(HomeServiceOrderStatus.STARTED))
                .isEqualTo(HomeServiceOrderStatus.QUOTE_PENDING);
        assertThat(HomeServiceOrderWorkflow.afterQuoteDeclined(HomeServiceOrderStatus.QUOTE_PENDING))
                .isEqualTo(HomeServiceOrderStatus.COMPLETED);
    }

    @Test
    void quoteApproveWithBalanceGoesToBalanceDue() {
        assertThat(HomeServiceOrderWorkflow.afterQuoteApproved(HomeServiceOrderStatus.QUOTE_PENDING, true))
                .isEqualTo(HomeServiceOrderStatus.BALANCE_DUE);
        assertThat(HomeServiceOrderWorkflow.afterPaymentSuccess(HomeServiceOrderStatus.BALANCE_DUE))
                .isEqualTo(HomeServiceOrderStatus.IN_PROGRESS);
    }

    @Test
    void cannotCancelAfterWorkStarted() {
        assertThatThrownBy(() -> HomeServiceOrderWorkflow.afterCancel(HomeServiceOrderStatus.STARTED))
                .isInstanceOf(BusinessException.class);
    }
}
