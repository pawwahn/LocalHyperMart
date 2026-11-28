package com.hyperlocalmart.order.driverhire;

import com.hyperlocalmart.order.client.HireDriverClient.HireDriverCard;
import com.hyperlocalmart.order.entity.DriverHireOrder;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

/** Indicative fare from assigned driver rates and trip window (matches buyer-web estimate). */
public final class DriverHireFareEstimator {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private DriverHireFareEstimator() {}

    public static BigDecimal estimate(HireDriverCard driver, DriverHireOrder order) {
        if (driver == null || order == null) {
            return null;
        }
        Instant start = order.getTripStartAt();
        Instant end = order.getReturnAt() != null ? order.getReturnAt() : order.getTripEndAt();
        if (start == null || end == null || !end.isAfter(start)) {
            return null;
        }
        double hours = ChronoUnit.SECONDS.between(start, end) / 3600.0;
        if (hours <= 0) {
            return null;
        }
        BigDecimal base;
        if (hours > 24 && nz(driver.ratePerDay()).compareTo(BigDecimal.ZERO) > 0) {
            int fullDays = (int) Math.floor(hours / 24.0);
            double rem = hours - fullDays * 24.0;
            base = driver.ratePerDay().multiply(BigDecimal.valueOf(fullDays));
            if (rem > 0) {
                base = base.add(BigDecimal.valueOf(shortHireRate(driver, rem)));
            }
        } else {
            base = BigDecimal.valueOf(shortHireRate(driver, hours));
        }
        if (base.compareTo(BigDecimal.ZERO) <= 0) {
            return null;
        }
        int nights = overnightNights(start, order.getReturnAt());
        if (nights > 0 && driver.haltingAvailable() && nz(driver.rateNightStayPerDay()).compareTo(BigDecimal.ZERO) > 0) {
            base = base.add(driver.rateNightStayPerDay().multiply(BigDecimal.valueOf(nights)));
        }
        if (nz(driver.serviceCharge()).compareTo(BigDecimal.ZERO) > 0) {
            base = base.add(driver.serviceCharge());
        }
        return base.setScale(2, RoundingMode.HALF_UP);
    }

    private static double shortHireRate(HireDriverCard driver, double hours) {
        java.util.List<BigDecimal> options = new java.util.ArrayList<>();
        if (hours <= 6 && nz(driver.ratePer6Hours()).compareTo(BigDecimal.ZERO) > 0) {
            options.add(driver.ratePer6Hours());
        }
        if (hours <= 12 && nz(driver.ratePer12Hours()).compareTo(BigDecimal.ZERO) > 0) {
            options.add(driver.ratePer12Hours());
        }
        if (hours <= 24 && nz(driver.ratePerDay()).compareTo(BigDecimal.ZERO) > 0) {
            options.add(driver.ratePerDay());
        }
        if (nz(driver.ratePerHour()).compareTo(BigDecimal.ZERO) > 0) {
            options.add(driver.ratePerHour().multiply(BigDecimal.valueOf(Math.ceil(hours))));
        }
        return options.stream().mapToDouble(BigDecimal::doubleValue).min().orElse(0);
    }

    private static int overnightNights(Instant tripStart, Instant returnAt) {
        if (returnAt == null || !returnAt.isAfter(tripStart)) {
            return 0;
        }
        var startDate = tripStart.atZone(IST).toLocalDate();
        var returnDate = returnAt.atZone(IST).toLocalDate();
        return Math.max(0, (int) ChronoUnit.DAYS.between(startDate, returnDate));
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }
}