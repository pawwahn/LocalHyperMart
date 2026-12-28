package com.hyperlocalmart.order.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.common.security.PlatformAdminRoles;
import com.hyperlocalmart.order.driverhire.DriverHireInviteStatus;
import com.hyperlocalmart.order.driverhire.DriverHireOrderStatus;
import com.hyperlocalmart.order.dto.driverhire.DriverHireDriverStatsResponse;
import com.hyperlocalmart.order.repository.DriverHireInviteRepository;
import com.hyperlocalmart.order.repository.DriverHireOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DriverHireDriverStatsService {

    private static final List<DriverHireOrderStatus> ACTIVE_TRIP_STATUSES =
            List.of(DriverHireOrderStatus.DRIVER_ASSIGNED, DriverHireOrderStatus.TRIP_IN_PROGRESS);

    private final DriverHireInviteRepository inviteRepository;
    private final DriverHireOrderRepository orderRepository;

    @Transactional(readOnly = true)
    public DriverHireDriverStatsResponse stats(UUID driverUserId) {
        return buildStats(driverUserId);
    }

    @Transactional(readOnly = true)
    public DriverHireDriverStatsResponse statsForPlatformStaff(List<String> roles, UUID driverUserId) {
        requirePlatformStaff(roles);
        return buildStats(driverUserId);
    }

    private DriverHireDriverStatsResponse buildStats(UUID driverUserId) {
        if (driverUserId == null) {
            return DriverHireDriverStatsResponse.builder().build();
        }
        long received = inviteRepository.countByDriverUserId(driverUserId);
        long accepted = inviteRepository.countByDriverUserIdAndInviteStatus(
                driverUserId, DriverHireInviteStatus.ACCEPTED);
        return DriverHireDriverStatsResponse.builder()
                .invitesReceived(received)
                .invitesAccepted(accepted)
                .invitesRejected(inviteRepository.countByDriverUserIdAndInviteStatus(
                        driverUserId, DriverHireInviteStatus.REJECTED))
                .invitesMissed(inviteRepository.countByDriverUserIdAndInviteStatus(
                        driverUserId, DriverHireInviteStatus.MISSED))
                .invitesPending(inviteRepository.countByDriverUserIdAndInviteStatus(
                        driverUserId, DriverHireInviteStatus.PENDING))
                .tripsCompleted(orderRepository.countByAssignedDriverUserIdAndStatus(
                        driverUserId, DriverHireOrderStatus.COMPLETED))
                .tripsActive(orderRepository.countByAssignedDriverUserIdAndStatusIn(
                        driverUserId, ACTIVE_TRIP_STATUSES))
                .tripsNoShow(orderRepository.countByAssignedDriverUserIdAndStatus(
                        driverUserId, DriverHireOrderStatus.DRIVER_NO_SHOW))
                .inviteAcceptRatePercent(acceptRatePercent(received, accepted))
                .build();
    }

    private static int acceptRatePercent(long received, long accepted) {
        if (received <= 0) {
            return 0;
        }
        return (int) Math.round(100.0 * accepted / received);
    }

    private static void requirePlatformStaff(List<String> roles) {
        if (roles == null || !PlatformAdminRoles.isPlatformStaff(roles)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "App admin role required");
        }
    }
}