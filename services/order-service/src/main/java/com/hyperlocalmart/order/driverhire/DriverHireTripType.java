package com.hyperlocalmart.order.driverhire;

public enum DriverHireTripType {
    ONE_WAY,
    ROUND_TRIP;

    public String driverLabel() {
        return this == ONE_WAY ? "One side trip" : "Round trip";
    }
}