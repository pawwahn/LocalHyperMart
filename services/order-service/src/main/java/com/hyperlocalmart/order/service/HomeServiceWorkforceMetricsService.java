package com.hyperlocalmart.order.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.common.security.PlatformAdminRoles;
import com.hyperlocalmart.order.client.DeliveryClient;
import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceWorkforceMetricsResponse;
import com.hyperlocalmart.order.repository.HomeServiceOrderRepository;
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
public class HomeServiceWorkforceMetricsService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final int MAX_RANGE_DAYS = 366;
    private static final String INSTA_SKILL = "INSTA_ASSIST";

    private final HomeServiceOrderRepository orderRepository;
    private final DeliveryClient deliveryClient;
    private final TownClient townClient;

    @Transactional(readOnly = true)
    public HomeServiceWorkforceMetricsResponse metrics(
            UUID actorUserId,
            List<String> roles,
            UUID townId,
            LocalDate from,
            LocalDate to) {
        if (townId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "townId is required");
        }
        validateHubAccess(actorUserId, roles, townId);
        validateDateRange(from, to);
        Instant rangeStart = from.atStartOfDay(IST).toInstant();
        Instant rangeEnd = to.plusDays(1).atStartOfDay(IST).toInstant();
        Instant lifeStart = Instant.EPOCH;

        Map<UUID, long[]> rangeByTech = new HashMap<>();
        Map<UUID, Long> lifetimeByTech = new HashMap<>();

        mergeSkillCounts(rangeByTech, orderRepository.countCompletedGroupedByTechnicianAndSkill(
                townId, rangeStart, rangeEnd));
        for (Object[] row : orderRepository.countCompletedGroupedByTechnicianAndSkill(
                townId, lifeStart, rangeEnd)) {
            UUID userId = (UUID) row[0];
            long count = ((Number) row[2]).longValue();
            lifetimeByTech.merge(userId, count, Long::sum);
        }

        long instaRange = 0;
        long applianceRange = 0;
        long totalRange = 0;
        List<HomeServiceWorkforceMetricsResponse.Row> rows = rangeByTech.entrySet().stream()
                .map(entry -> {
                    UUID userId = entry.getKey();
                    long[] bits = entry.getValue();
                    long insta = bits[0];
                    long appliance = bits[1];
                    long total = insta + appliance;
                    return HomeServiceWorkforceMetricsResponse.Row.builder()
                            .technicianUserId(userId)
                            .completedInRange(total)
                            .instaAssistCompletedInRange(insta)
                            .applianceCompletedInRange(appliance)
                            .lifetimeCompleted(lifetimeByTech.getOrDefault(userId, 0L))
                            .build();
                })
                .sorted((a, b) -> Long.compare(b.getCompletedInRange(), a.getCompletedInRange()))
                .toList();

        for (long[] bits : rangeByTech.values()) {
            instaRange += bits[0];
            applianceRange += bits[1];
            totalRange += bits[0] + bits[1];
        }

        return HomeServiceWorkforceMetricsResponse.builder()
                .from(from)
                .to(to)
                .summary(HomeServiceWorkforceMetricsResponse.Summary.builder()
                        .completedInRange(totalRange)
                        .instaAssistCompletedInRange(instaRange)
                        .applianceCompletedInRange(applianceRange)
                        .build())
                .rows(rows)
                .build();
    }

    private void validateHubAccess(UUID actorUserId, List<String> roles, UUID townId) {
        if (PlatformAdminRoles.isPlatformStaff(roles)) {
            return;
        }
        if (roles == null || !roles.contains("HUB_ADMIN") || actorUserId == null) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Hub admin or app admin role required");
        }
        DeliveryClient.HubAdminContext context = deliveryClient.getHubAdminContext(actorUserId);
        if (!context.townId().equals(townId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "This town is outside your hub");
        }
        if (!townClient.isHubTechnicianRosterEnabled(townId)) {
            throw new BusinessException(
                    ErrorCode.FORBIDDEN, "App admin has not enabled the workforce roster for this town");
        }
    }

    private static void mergeSkillCounts(Map<UUID, long[]> target, List<Object[]> grouped) {
        for (Object[] row : grouped) {
            UUID userId = (UUID) row[0];
            String skill = row[1] == null ? "" : String.valueOf(row[1]).trim().toUpperCase();
            long count = ((Number) row[2]).longValue();
            long[] bits = target.computeIfAbsent(userId, ignored -> new long[2]);
            if (INSTA_SKILL.equals(skill)) {
                bits[0] += count;
            } else {
                bits[1] += count;
            }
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