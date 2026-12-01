package com.hyperlocalmart.town.service;

import com.hyperlocalmart.town.entity.PlatformDriverHireSettings;
import com.hyperlocalmart.town.repository.PlatformDriverHireSettingsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PlatformDriverHireSettingsService {

    private final PlatformDriverHireSettingsRepository repository;

    @Transactional(readOnly = true)
    public PlatformDriverHireSettings get() {
        List<PlatformDriverHireSettings> rows = repository.findAll();
        return rows.isEmpty() ? null : rows.getFirst();
    }

    @Transactional
    public PlatformDriverHireSettings update(
            BigDecimal monthly,
            BigDecimal yearly,
            BigDecimal perRide,
            boolean tripOtpSmsEnabled,
            UUID actorId) {
        PlatformDriverHireSettings row = get();
        if (row == null) {
            row = new PlatformDriverHireSettings();
            row.setId(UUID.randomUUID());
        }
        row.setMonthlySubscriptionAmount(monthly);
        row.setYearlySubscriptionAmount(yearly);
        row.setPerRidePlatformFee(perRide);
        row.setTripOtpSmsEnabled(tripOtpSmsEnabled);
        row.setUpdatedAt(Instant.now());
        row.setUpdatedBy(actorId);
        return repository.save(row);
    }
}