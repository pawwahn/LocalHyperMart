package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.driverhire.DriverHireInviteStatus;
import com.hyperlocalmart.order.entity.DriverHireInvite;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DriverHireInviteRepository extends JpaRepository<DriverHireInvite, UUID> {

    List<DriverHireInvite> findByOrderIdOrderByRoundNoAscCreatedAtAsc(UUID orderId);

    List<DriverHireInvite> findByDriverUserIdAndInviteStatusOrderByCreatedAtDesc(
            UUID driverUserId, DriverHireInviteStatus status);

    Optional<DriverHireInvite> findByOrderIdAndDriverUserIdAndRoundNo(
            UUID orderId, UUID driverUserId, int roundNo);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update DriverHireInvite i
            set i.inviteStatus = com.hyperlocalmart.order.driverhire.DriverHireInviteStatus.ACCEPTED,
                i.respondedAt = CURRENT_TIMESTAMP
            where i.orderId = :orderId
              and i.driverUserId = :driverUserId
              and i.inviteStatus = com.hyperlocalmart.order.driverhire.DriverHireInviteStatus.PENDING
            """)
    int markAccepted(@Param("orderId") UUID orderId, @Param("driverUserId") UUID driverUserId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update DriverHireInvite i
            set i.inviteStatus = com.hyperlocalmart.order.driverhire.DriverHireInviteStatus.MISSED,
                i.respondedAt = CURRENT_TIMESTAMP
            where i.orderId = :orderId
              and i.inviteStatus = com.hyperlocalmart.order.driverhire.DriverHireInviteStatus.PENDING
              and i.driverUserId <> :winnerId
            """)
    int markOthersMissed(@Param("orderId") UUID orderId, @Param("winnerId") UUID winnerId);

    boolean existsByOrderIdAndInviteStatus(UUID orderId, DriverHireInviteStatus status);

    long countByDriverUserId(UUID driverUserId);

    long countByDriverUserIdAndInviteStatus(UUID driverUserId, DriverHireInviteStatus inviteStatus);
}