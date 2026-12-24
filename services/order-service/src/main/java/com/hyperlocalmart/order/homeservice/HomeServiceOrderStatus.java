package com.hyperlocalmart.order.homeservice;

public enum HomeServiceOrderStatus {
    DRAFT,
    AWAITING_PAYMENT,
    SEARCHING,
    ASSIGNED,
    EN_ROUTE,
    STARTED,
    QUOTE_PENDING,
    BALANCE_DUE,
    IN_PROGRESS,
    COMPLETED,
    CANCELLED,
    NO_SHOW_BUYER,
    NO_SHOW_TECH,
    ON_HOLD,
    REVISIT;

    public String label() {
        return switch (this) {
            case DRAFT -> "Draft";
            case AWAITING_PAYMENT -> "Awaiting payment";
            case SEARCHING -> "Finding technician";
            case ASSIGNED -> "Technician assigned";
            case EN_ROUTE -> "Technician on the way";
            case STARTED -> "Work started";
            case QUOTE_PENDING -> "Quote pending approval";
            case BALANCE_DUE -> "Balance due";
            case IN_PROGRESS -> "In progress";
            case COMPLETED -> "Completed";
            case CANCELLED -> "Cancelled";
            case NO_SHOW_BUYER -> "Buyer no-show";
            case NO_SHOW_TECH -> "Technician no-show";
            case ON_HOLD -> "On hold";
            case REVISIT -> "Warranty revisit";
        };
    }

    public boolean isTerminal() {
        return this == COMPLETED
                || this == CANCELLED
                || this == NO_SHOW_BUYER
                || this == NO_SHOW_TECH;
    }

    public boolean workStarted() {
        return this == STARTED
                || this == QUOTE_PENDING
                || this == BALANCE_DUE
                || this == IN_PROGRESS
                || this == ON_HOLD
                || this == COMPLETED
                || this == REVISIT;
    }
}
