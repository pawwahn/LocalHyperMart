package com.hyperlocalmart.order.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceTechnicianStatsResponse;
import com.hyperlocalmart.order.entity.HomeServiceInvite;
import com.hyperlocalmart.order.entity.HomeServiceOrder;
import com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus;
import com.hyperlocalmart.order.homeservice.HomeServiceSettlementMoney;
import com.hyperlocalmart.order.repository.HomeServiceInviteRepository;
import com.hyperlocalmart.order.repository.HomeServiceOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HomeServiceTechnicianStatsService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final int MAX_RANGE_DAYS = 92;
    private static final int MAX_ACTIVITY_LINES = 80;

    private static final Collection<HomeServiceOrderStatus> ACTIVE_JOB_STATUSES = List.of(
            HomeServiceOrderStatus.ASSIGNED,
            HomeServiceOrderStatus.EN_ROUTE,
            HomeServiceOrderStatus.STARTED,
            HomeServiceOrderStatus.QUOTE_PENDING,
            HomeServiceOrderStatus.BALANCE_DUE,
            HomeServiceOrderStatus.IN_PROGRESS,
            HomeServiceOrderStatus.REVISIT);

    private final HomeServiceInviteRepository inviteRepository;
    private final HomeServiceOrderRepository orderRepository;

    @Transactional(readOnly = true)
    public HomeServiceTechnicianStatsResponse stats(UUID technicianUserId, LocalDate fromDay, LocalDate toDay) {
        if (technicianUserId == null) {
            return HomeServiceTechnicianStatsResponse.builder().build();
        }
        LocalDate from = fromDay != null ? fromDay : LocalDate.now(IST).withDayOfMonth(1);
        LocalDate to = toDay != null ? toDay : LocalDate.now(IST);
        if (to.isBefore(from)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "From date must be on or before to date");
        }
        if (ChronoUnit.DAYS.between(from, to) > MAX_RANGE_DAYS) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Choose a range of " + MAX_RANGE_DAYS + " days or less");
        }
        Instant fromInstant = from.atStartOfDay(IST).toInstant();
        Instant toExclusive = to.plusDays(1).atStartOfDay(IST).toInstant();

        long received = inviteRepository.countByTechnicianUserIdAndInvitedAtGreaterThanEqualAndInvitedAtLessThan(
                technicianUserId, fromInstant, toExclusive);
        long accepted = inviteRepository.countByTechnicianUserIdAndInviteStatusAndRespondedAtGreaterThanEqualAndRespondedAtLessThan(
                technicianUserId, "ACCEPTED", fromInstant, toExclusive);
        long declined = inviteRepository.countByTechnicianUserIdAndInviteStatusAndRespondedAtGreaterThanEqualAndRespondedAtLessThan(
                technicianUserId, "DECLINED", fromInstant, toExclusive);
        long ignored = inviteRepository.countByTechnicianUserIdAndInviteStatusAndRespondedAtGreaterThanEqualAndRespondedAtLessThan(
                technicianUserId, "EXPIRED", fromInstant, toExclusive);
        long missed = inviteRepository.countByTechnicianUserIdAndInviteStatusAndRespondedAtGreaterThanEqualAndRespondedAtLessThan(
                technicianUserId, "MISSED", fromInstant, toExclusive);

        List<HomeServiceOrder> completedInRange = orderRepository
                .findByTechnicianUserIdAndStatusAndCompletedAtGreaterThanEqualAndCompletedAtLessThanOrderByCompletedAtDesc(
                        technicianUserId, HomeServiceOrderStatus.COMPLETED, fromInstant, toExclusive);

        BigDecimal earningsInRange = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        for (HomeServiceOrder order : completedInRange) {
            earningsInRange = earningsInRange.add(safeNet(order));
        }

        BigDecimal lifetime = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        for (HomeServiceOrder order : orderRepository.findByTechnicianUserIdAndStatusOrderBySlotStartAsc(
                technicianUserId, HomeServiceOrderStatus.COMPLETED)) {
            lifetime = lifetime.add(safeNet(order));
        }

        long notAttended = orderRepository.countAcceptedNotAttendedForTechnician(
                technicianUserId, fromInstant, toExclusive);

        List<HomeServiceTechnicianStatsResponse.ActivityLine> activity = buildActivity(
                technicianUserId, fromInstant, toExclusive, completedInRange);

        return HomeServiceTechnicianStatsResponse.builder()
                .from(fromInstant)
                .to(toExclusive.minusNanos(1))
                .invitesReceived(received)
                .invitesAccepted(accepted)
                .invitesDeclined(declined)
                .invitesIgnored(ignored)
                .invitesMissed(missed)
                .invitesPending(0)
                .inviteAcceptRatePercent(acceptRatePercent(received, accepted))
                .jobsCompleted(completedInRange.size())
                .jobsNotAttended(notAttended)
                .jobsActive(orderRepository.countByTechnicianUserIdAndStatusIn(technicianUserId, ACTIVE_JOB_STATUSES))
                .earningsInRange(earningsInRange)
                .earningsLifetime(lifetime)
                .activity(activity)
                .build();
    }

    private List<HomeServiceTechnicianStatsResponse.ActivityLine> buildActivity(
            UUID technicianUserId,
            Instant from,
            Instant toExclusive,
            List<HomeServiceOrder> completedInRange) {
        List<HomeServiceInvite> invited = inviteRepository
                .findByTechnicianUserIdAndInvitedAtGreaterThanEqualAndInvitedAtLessThanOrderByInvitedAtDesc(
                        technicianUserId, from, toExclusive);
        List<HomeServiceInvite> responded = inviteRepository
                .findByTechnicianUserIdAndRespondedAtGreaterThanEqualAndRespondedAtLessThanOrderByRespondedAtDesc(
                        technicianUserId, from, toExclusive);

        Set<UUID> orderIds = new HashSet<>();
        for (HomeServiceInvite invite : invited) {
            orderIds.add(invite.getOrderId());
        }
        for (HomeServiceInvite invite : responded) {
            orderIds.add(invite.getOrderId());
        }
        Map<UUID, HomeServiceOrder> ordersById = loadOrders(orderIds);

        List<HomeServiceTechnicianStatsResponse.ActivityLine> lines = new ArrayList<>();
        for (HomeServiceInvite invite : invited) {
            HomeServiceOrder order = ordersById.get(invite.getOrderId());
            lines.add(HomeServiceTechnicianStatsResponse.ActivityLine.builder()
                    .at(invite.getInvitedAt())
                    .kind("RECEIVED")
                    .orderNumber(orderNumber(order))
                    .detail(jobLabel(order))
                    .build());
        }
        for (HomeServiceInvite invite : responded) {
            if (invite.getRespondedAt() == null) {
                continue;
            }
            HomeServiceOrder order = ordersById.get(invite.getOrderId());
            String kind = inviteKind(invite.getInviteStatus());
            if (kind == null) {
                continue;
            }
            lines.add(HomeServiceTechnicianStatsResponse.ActivityLine.builder()
                    .at(invite.getRespondedAt())
                    .kind(kind)
                    .orderNumber(orderNumber(order))
                    .detail(jobLabel(order))
                    .build());
        }
        for (HomeServiceOrder order : completedInRange) {
            Instant at = order.getCompletedAt() != null ? order.getCompletedAt() : order.getPlacedAt();
            lines.add(HomeServiceTechnicianStatsResponse.ActivityLine.builder()
                    .at(at)
                    .kind("EARNED")
                    .orderNumber(order.getOrderNumber())
                    .detail(order.getSubJobName())
                    .amount(safeNet(order))
                    .build());
        }
        for (HomeServiceOrder order : orderRepository.findAcceptedNotAttendedForTechnician(
                technicianUserId, from, toExclusive)) {
            Instant at = order.getCancelledAt() != null
                    ? order.getCancelledAt()
                    : (order.getUpdatedAt() != null ? order.getUpdatedAt() : order.getAssignedAt());
            lines.add(HomeServiceTechnicianStatsResponse.ActivityLine.builder()
                    .at(at)
                    .kind("NOT_ATTENDED")
                    .orderNumber(order.getOrderNumber())
                    .detail(notAttendedDetail(order))
                    .build());
        }
        lines.sort(Comparator.comparing(HomeServiceTechnicianStatsResponse.ActivityLine::getAt).reversed());
        if (lines.size() > MAX_ACTIVITY_LINES) {
            return lines.subList(0, MAX_ACTIVITY_LINES);
        }
        return lines;
    }

    private Map<UUID, HomeServiceOrder> loadOrders(Set<UUID> orderIds) {
        Map<UUID, HomeServiceOrder> map = new HashMap<>();
        if (orderIds.isEmpty()) {
            return map;
        }
        for (HomeServiceOrder order : orderRepository.findAllById(orderIds)) {
            map.put(order.getId(), order);
        }
        return map;
    }

    private static String inviteKind(String status) {
        if (status == null) {
            return null;
        }
        return switch (status) {
            case "ACCEPTED" -> "ACCEPTED";
            case "DECLINED" -> "DECLINED";
            case "EXPIRED" -> "IGNORED";
            case "MISSED" -> "MISSED";
            default -> null;
        };
    }

    private static String orderNumber(HomeServiceOrder order) {
        return order == null ? "—" : order.getOrderNumber();
    }

    private static String jobLabel(HomeServiceOrder order) {
        if (order == null) {
            return "Home service job";
        }
        if (order.getSubJobName() != null && !order.getSubJobName().isBlank()) {
            return order.getSubJobName();
        }
        return order.getCategoryCode();
    }

    private static String notAttendedDetail(HomeServiceOrder order) {
        String job = jobLabel(order);
        if (order.getStatus() == HomeServiceOrderStatus.NO_SHOW_TECH) {
            return job + " · technician no-show";
        }
        return job + " · accepted but did not travel";
    }

    private static BigDecimal safeNet(HomeServiceOrder order) {
        BigDecimal net = HomeServiceSettlementMoney.technicianLabourNet(order);
        if (net == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return net.setScale(2, RoundingMode.HALF_UP);
    }

    private static int acceptRatePercent(long received, long accepted) {
        if (received <= 0) {
            return 0;
        }
        return (int) Math.round(100.0 * accepted / received);
    }
}