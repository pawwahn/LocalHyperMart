package com.hyperlocalmart.order.homeservice;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;

/**
 * Status transitions for home-service bookings (PRD §8).
 */
public final class HomeServiceOrderWorkflow {

    private HomeServiceOrderWorkflow() {
    }

    public static HomeServiceOrderStatus afterPaymentSuccess(HomeServiceOrderStatus current) {
        if (current == HomeServiceOrderStatus.AWAITING_PAYMENT || current == HomeServiceOrderStatus.DRAFT) {
            return HomeServiceOrderStatus.SEARCHING;
        }
        if (current == HomeServiceOrderStatus.BALANCE_DUE) {
            return HomeServiceOrderStatus.IN_PROGRESS;
        }
        throw illegal(current, "payment success");
    }

    public static HomeServiceOrderStatus afterCodConfirm(HomeServiceOrderStatus current) {
        if (current == HomeServiceOrderStatus.AWAITING_PAYMENT || current == HomeServiceOrderStatus.DRAFT) {
            return HomeServiceOrderStatus.SEARCHING;
        }
        throw illegal(current, "COD confirm");
    }

    public static HomeServiceOrderStatus afterAssign(HomeServiceOrderStatus current) {
        if (current == HomeServiceOrderStatus.SEARCHING) {
            return HomeServiceOrderStatus.ASSIGNED;
        }
        throw illegal(current, "assign");
    }

    public static HomeServiceOrderStatus afterEnRoute(HomeServiceOrderStatus current) {
        if (current == HomeServiceOrderStatus.ASSIGNED) {
            return HomeServiceOrderStatus.EN_ROUTE;
        }
        throw illegal(current, "en route");
    }

    public static HomeServiceOrderStatus afterStart(HomeServiceOrderStatus current, HomeServicePricingKind pricingKind) {
        if (current != HomeServiceOrderStatus.EN_ROUTE && current != HomeServiceOrderStatus.ASSIGNED) {
            throw illegal(current, "start");
        }
        if (pricingKind == HomeServicePricingKind.FIXED) {
            return HomeServiceOrderStatus.IN_PROGRESS;
        }
        return HomeServiceOrderStatus.STARTED;
    }

    public static HomeServiceOrderStatus afterQuoteSubmitted(HomeServiceOrderStatus current) {
        if (current == HomeServiceOrderStatus.STARTED) {
            return HomeServiceOrderStatus.QUOTE_PENDING;
        }
        throw illegal(current, "quote submit");
    }

    public static HomeServiceOrderStatus afterQuoteDeclined(HomeServiceOrderStatus current) {
        if (current == HomeServiceOrderStatus.QUOTE_PENDING || current == HomeServiceOrderStatus.STARTED) {
            return HomeServiceOrderStatus.COMPLETED;
        }
        throw illegal(current, "quote decline");
    }

    public static HomeServiceOrderStatus afterQuoteApproved(HomeServiceOrderStatus current, boolean balanceDue) {
        if (current != HomeServiceOrderStatus.QUOTE_PENDING && current != HomeServiceOrderStatus.STARTED) {
            throw illegal(current, "quote approve");
        }
        return balanceDue ? HomeServiceOrderStatus.BALANCE_DUE : HomeServiceOrderStatus.IN_PROGRESS;
    }

    public static HomeServiceOrderStatus afterComplete(HomeServiceOrderStatus current) {
        if (current == HomeServiceOrderStatus.IN_PROGRESS
                || current == HomeServiceOrderStatus.STARTED
                || current == HomeServiceOrderStatus.REVISIT) {
            return HomeServiceOrderStatus.COMPLETED;
        }
        throw illegal(current, "complete");
    }

    public static HomeServiceOrderStatus afterCancel(HomeServiceOrderStatus current) {
        if (current.isTerminal() || current.workStarted()) {
            throw illegal(current, "cancel");
        }
        return HomeServiceOrderStatus.CANCELLED;
    }

    private static BusinessException illegal(HomeServiceOrderStatus current, String action) {
        return new BusinessException(
                ErrorCode.CONFLICT,
                "Cannot " + action + " from status " + current.name());
    }
}
