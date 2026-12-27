package com.hyperlocalmart.order.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.common.security.PlatformAdminRoles;
import com.hyperlocalmart.order.dto.driverhire.DriverHireFulfillmentMetricsResponse;
import com.hyperlocalmart.order.repository.DriverHireOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DriverHireFulfillmentMetricsService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final int MAX_RANGE_DAYS = 366;

    private final DriverHireOrderRepository orderRepository;

    @Transactional(readOnly = true)
    public DriverHireFulfillmentMetricsResponse metrics(
            List<String> roles, UUID townId, LocalDate from, LocalDate to) {
        requirePlatformStaff(roles);
        if (townId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "townId is required");
        }
        validateDateRange(from, to);
        Instant rangeStart = from.atStartOfDay(IST).toInstant();
        Instant rangeEnd = to.plusDays(1).atStartOfDay(IST).toInstant();
        Instant lifeStart = Instant.EPOCH;

        Map<UUID, Long> rangeByDriver = new HashMap<>();
        Map<UUID, Long> lifetimeByDriver = new HashMap<>();

        for (Object[] row : orderRepository.countCompletedGroupedByDriver(townId, rangeStart, rangeEnd)) {
            UUID driverId = (UUID) row[0];
            long count = ((Number) row[1]).longValue();
            rangeByDriver.put(driverId, count);
        }
        for (Object[] row : orderRepository.countCompletedGroupedByDriver(townId, lifeStart, rangeEnd)) {
            UUID driverId = (UUID) row[0];
            long count = ((Number) row[1]).longValue();
            lifetimeByDriver.put(driverId, count);
        }

        long totalRange = rangeByDriver.values().stream().mapToLong(Long::longValue).sum();
        List<DriverHireFulfillmentMetricsResponse.Row> rows = rangeByDriver.entrySet().stream()
                .map(entry -> DriverHireFulfillmentMetricsResponse.Row.builder()
                        .driverUserId(entry.getKey())
                        .completedInRange(entry.getValue())
                        .lifetimeCompleted(lifetimeByDriver.getOrDefault(entry.getKey(), 0L))
                        .build())
                .sorted((a, b) -> Long.compare(b.getCompletedInRange(), a.getCompletedInRange()))
                .toList();

        return DriverHireFulfillmentMetricsResponse.builder()
                .from(from)
                .to(to)
                .summary(DriverHireFulfillmentMetricsResponse.Summary.builder()
                        .completedInRange(totalRange)
                        .driversWithTripsInRange(rows.size())
                        .build())
                .rows(rows)
                .build();
    }

    private static void requirePlatformStaff(List<String> roles) {
        if (roles == null || !PlatformAdminRoles.isPlatformStaff(roles)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "App admin role required");
        }
    }

    private static void validateDateRange(LocalDate from, LocalDate to) {
        if (from == null || to == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "from and to dates are required");
        }
        if (to.isBefore(from)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "to must be on or after from");
        }
        long days = ChronoUnit.DAYS.between(from, to) + 1;
        if (days > MAX_RANGE_DAYS) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Date range cannot exceed " + MAX_RANGE_DAYS + " days");
        }
    }
}