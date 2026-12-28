package com.hyperlocalmart.town.service;

import com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan;
import com.hyperlocalmart.town.entity.PlatformDriverHireSettings;
import com.hyperlocalmart.town.repository.PlatformDriverHireSettingsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PlatformDriverHireSettingsService {

    private final PlatformDriverHireSettingsRepository repository;

    @Transactional(readOnly = true)
    public PlatformDriverHireSettings get() {
        List<PlatformDriverHireSettings> rows = repository.findAll();
        if (rows.isEmpty()) {
            return null;
        }
        PlatformDriverHireSettings row = rows.getFirst();
        ensureAcceptRechargePlans(row);
        return row;
    }

    @Transactional(readOnly = true)
    public List<DriverHireAcceptRechargePlan> platformAcceptRechargePlans() {
        PlatformDriverHireSettings row = get();
        if (row == null || row.getAcceptRechargePlans() == null || row.getAcceptRechargePlans().isEmpty()) {
            return DriverHireAcceptRechargePlanSupport.defaultPlatformPlans();
        }
        return DriverHireAcceptRechargePlanSupport.activeSorted(row.getAcceptRechargePlans());
    }

    @Transactional
    public PlatformDriverHireSettings update(
            BigDecimal monthly,
            BigDecimal yearly,
            BigDecimal perRide,
            boolean tripOtpSmsEnabled,
            BigDecimal searchRingKm,
            BigDecimal searchMaxRadiusKm,
            BigDecimal securityDepositAmount,
            BigDecimal noShowPenaltyAmount,
            Integer noShowGraceMinutes,
            Integer dutyReminderMinutesBefore,
            BigDecimal routeAvgSpeedKmh,
            BigDecimal routeFeasibilityBufferHours,
            List<DriverHireAcceptRechargePlan> acceptRechargePlans,
            Boolean subscriptionModeEnabled,
            UUID actorId) {
        PlatformDriverHireSettings row = get();
        if (row == null) {
            row = new PlatformDriverHireSettings();
            row.setId(UUID.randomUUID());
            row.setSubscriptionModeEnabled(false);
            row.setSecurityDepositAmount(new BigDecimal("1000"));
            row.setNoShowPenaltyAmount(new BigDecimal("500"));
            row.setNoShowGraceMinutes(90);
            row.setDutyReminderMinutesBefore(60);
            row.setRouteAvgSpeedKmh(new BigDecimal("65"));
            row.setRouteFeasibilityBufferHours(new BigDecimal("3"));
        }
        row.setMonthlySubscriptionAmount(monthly);
        row.setYearlySubscriptionAmount(yearly);
        row.setPerRidePlatformFee(perRide);
        if (subscriptionModeEnabled != null) {
            row.setSubscriptionModeEnabled(subscriptionModeEnabled);
        }
        row.setTripOtpSmsEnabled(tripOtpSmsEnabled);
        row.setSearchRingKm(normalizeRadius(searchRingKm, new BigDecimal("5")));
        row.setSearchMaxRadiusKm(normalizeRadius(searchMaxRadiusKm, new BigDecimal("50")));
        row.setSecurityDepositAmount(normalizeMoney(securityDepositAmount, new BigDecimal("1000")));
        row.setNoShowPenaltyAmount(normalizeMoney(noShowPenaltyAmount, new BigDecimal("500")));
        row.setNoShowGraceMinutes(normalizeMinutes(noShowGraceMinutes, 90));
        row.setDutyReminderMinutesBefore(normalizeMinutes(dutyReminderMinutesBefore, 60));
        row.setRouteAvgSpeedKmh(normalizeSpeed(routeAvgSpeedKmh, new BigDecimal("65")));
        row.setRouteFeasibilityBufferHours(normalizeBufferHours(routeFeasibilityBufferHours, new BigDecimal("3")));
        if (acceptRechargePlans != null) {
            row.setAcceptRechargePlans(new ArrayList<>(
                    DriverHireAcceptRechargePlanSupport.normalizeForSave(acceptRechargePlans, true)));
        } else {
            ensureAcceptRechargePlans(row);
        }
        row.setUpdatedAt(Instant.now());
        row.setUpdatedBy(actorId);
        return repository.save(row);
    }

    private static void ensureAcceptRechargePlans(PlatformDriverHireSettings row) {
        if (row.getAcceptRechargePlans() == null || row.getAcceptRechargePlans().isEmpty()) {
            row.setAcceptRechargePlans(new ArrayList<>(DriverHireAcceptRechargePlanSupport.defaultPlatformPlans()));
        }
    }

    private static BigDecimal normalizeRadius(BigDecimal value, BigDecimal fallback) {
        if (value == null || value.compareTo(BigDecimal.ZERO) <= 0) {
            return fallback;
        }
        return value.setScale(2, java.math.RoundingMode.HALF_UP);
    }

    private static BigDecimal normalizeMoney(BigDecimal value, BigDecimal fallback) {
        if (value == null || value.compareTo(BigDecimal.ZERO) < 0) {
            return fallback.setScale(2, java.math.RoundingMode.HALF_UP);
        }
        return value.setScale(2, java.math.RoundingMode.HALF_UP);
    }

    private static int normalizeMinutes(Integer value, int fallback) {
        if (value == null || value < 5) {
            return fallback;
        }
        return Math.min(value, 24 * 60);
    }

    private static BigDecimal normalizeSpeed(BigDecimal value, BigDecimal fallback) {
        if (value == null || value.compareTo(BigDecimal.valueOf(20)) < 0) {
            return fallback.setScale(2, java.math.RoundingMode.HALF_UP);
        }
        return value.min(BigDecimal.valueOf(120)).setScale(2, java.math.RoundingMode.HALF_UP);
    }

    private static BigDecimal normalizeBufferHours(BigDecimal value, BigDecimal fallback) {
        if (value == null || value.compareTo(BigDecimal.ZERO) < 0) {
            return fallback.setScale(2, java.math.RoundingMode.HALF_UP);
        }
        return value.min(BigDecimal.valueOf(24)).setScale(2, java.math.RoundingMode.HALF_UP);
    }
}