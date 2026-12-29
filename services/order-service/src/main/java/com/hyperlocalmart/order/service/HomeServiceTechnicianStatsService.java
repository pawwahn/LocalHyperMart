package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.dto.homeservice.HomeServiceTechnicianStatsResponse;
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
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HomeServiceTechnicianStatsService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private static final Collection<String> OPEN_INVITE_STATUSES = List.of("PENDING", "NOTIFIED");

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
    public HomeServiceTechnicianStatsResponse stats(UUID technicianUserId) {
        if (technicianUserId == null) {
            return HomeServiceTechnicianStatsResponse.builder().build();
        }
        long received = inviteRepository.countByTechnicianUserId(technicianUserId);
        long accepted = inviteRepository.countByTechnicianUserIdAndInviteStatus(technicianUserId, "ACCEPTED");
        YearMonth month = YearMonth.now(IST);
        Instant monthStart = month.atDay(1).atStartOfDay(IST).toInstant();
        Instant monthEnd = month.plusMonths(1).atDay(1).atStartOfDay(IST).toInstant();

        BigDecimal lifetime = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal thisMonth = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        List<HomeServiceOrder> completed =
                orderRepository.findByTechnicianUserIdAndStatusOrderBySlotStartAsc(
                        technicianUserId, HomeServiceOrderStatus.COMPLETED);
        for (HomeServiceOrder order : completed) {
            BigDecimal net = HomeServiceSettlementMoney.technicianLabourNet(order);
            if (net == null) {
                continue;
            }
            lifetime = lifetime.add(net);
            Instant doneAt = order.getCompletedAt() != null ? order.getCompletedAt() : order.getPlacedAt();
            if (doneAt != null && !doneAt.isBefore(monthStart) && doneAt.isBefore(monthEnd)) {
                thisMonth = thisMonth.add(net);
            }
        }

        return HomeServiceTechnicianStatsResponse.builder()
                .invitesReceived(received)
                .invitesAccepted(accepted)
                .invitesDeclined(inviteRepository.countByTechnicianUserIdAndInviteStatus(technicianUserId, "DECLINED"))
                .invitesIgnored(inviteRepository.countByTechnicianUserIdAndInviteStatus(technicianUserId, "EXPIRED"))
                .invitesMissed(inviteRepository.countByTechnicianUserIdAndInviteStatus(technicianUserId, "MISSED"))
                .invitesPending(inviteRepository.countByTechnicianUserIdAndInviteStatusIn(
                        technicianUserId, OPEN_INVITE_STATUSES))
                .inviteAcceptRatePercent(acceptRatePercent(received, accepted))
                .jobsCompleted(completed.size())
                .jobsActive(orderRepository.countByTechnicianUserIdAndStatusIn(technicianUserId, ACTIVE_JOB_STATUSES))
                .earningsLifetime(lifetime.setScale(2, RoundingMode.HALF_UP))
                .earningsThisMonth(thisMonth.setScale(2, RoundingMode.HALF_UP))
                .build();
    }

    private static int acceptRatePercent(long received, long accepted) {
        if (received <= 0) {
            return 0;
        }
        return (int) Math.round(100.0 * accepted / received);
    }
}