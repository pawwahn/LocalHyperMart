package com.hyperlocalmart.order.driverhire;

public enum DriverHireOrderStatus {
    AWAITING_PAYMENT,
    DRIVER_ACCEPTANCE_PENDING,
    DRIVER_ASSIGNED,
    TRIP_IN_PROGRESS,
    COMPLETED,
    CANCELLED,
    REFUNDED,
    DRIVER_NO_SHOW;

    public String buyerLabel() {
        return switch (this) {
            case AWAITING_PAYMENT -> "Awaiting payment";
            case DRIVER_ACCEPTANCE_PENDING -> "Driver acceptance pending";
            case DRIVER_ASSIGNED -> "Driver assigned";
            case TRIP_IN_PROGRESS -> "Trip in progress";
            case COMPLETED -> "Completed";
            case CANCELLED -> "Cancelled";
            case REFUNDED -> "Refunded to wallet";
            case DRIVER_NO_SHOW -> "Driver did not arrive";
        };
    }
}