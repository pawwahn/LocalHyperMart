package com.hyperlocalmart.order.driverhire;

import com.hyperlocalmart.common.util.GeoDistance;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

public final class DriverHireScheduleRisk {

    private DriverHireScheduleRisk() {
    }

    public record Result(
            boolean scheduleRiskWarning,
            String scheduleRiskMessage,
            double oneWayKm,
            Double suggestedMinHireHours,
            Double hireSpanHours) {
    }

    public static Result evaluate(
            double pickupLat,
            double pickupLng,
            double dropLat,
            double dropLng,
            DriverHireTripType tripType,
            Instant tripStartAt,
            Instant hireEndAt,
            double avgSpeedKmh,
            double bufferHours) {
        double oneWay = roundKm(GeoDistance.haversineKm(pickupLat, pickupLng, dropLat, dropLng));
        Double hireSpan = hireSpanHours(tripStartAt, hireEndAt);
        if (hireSpan == null || avgSpeedKmh <= 0) {
            return new Result(false, null, oneWay, null, hireSpan);
        }
        double legs = tripType == DriverHireTripType.ONE_WAY ? 1.0 : 2.0;
        double driveHours = (oneWay * legs) / avgSpeedKmh;
        double suggestedMin = driveHours + Math.max(0, bufferHours);
        if (hireSpan >= suggestedMin) {
            return new Result(false, null, oneWay, roundHours(suggestedMin), hireSpan);
        }
        String message = String.format(
                "Hire window ~%s is shorter than typical driving (~%s incl. %s h buffer). "
                        + "Fare follows actual trip end — this schedule may not be achievable.",
                formatHours(hireSpan),
                formatHours(suggestedMin),
                formatHours(bufferHours));
        return new Result(true, message, oneWay, roundHours(suggestedMin), hireSpan);
    }

    private static Double hireSpanHours(Instant start, Instant end) {
        if (start == null || end == null || !end.isAfter(start)) {
            return null;
        }
        long minutes = ChronoUnit.MINUTES.between(start, end);
        return minutes / 60.0;
    }

    private static double roundKm(double km) {
        return Math.round(km * 10.0) / 10.0;
    }

    private static double roundHours(double hours) {
        return Math.round(hours * 10.0) / 10.0;
    }

    private static String formatHours(double hours) {
        if (hours < 1) {
            int m = (int) Math.ceil(hours * 60);
            return m == 1 ? "1 min" : m + " min";
        }
        if (hours < 24) {
            double h = Math.round(hours * 10.0) / 10.0;
            return (h % 1 == 0 ? String.valueOf((int) h) : String.valueOf(h)) + " hr";
        }
        int days = (int) Math.floor(hours / 24);
        double rem = hours - days * 24;
        String dayPart = days == 1 ? "1 day" : days + " days";
        if (rem <= 0.05) {
            return dayPart;
        }
        return dayPart + " " + formatHours(rem);
    }
}