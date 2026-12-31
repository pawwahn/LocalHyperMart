package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.driverhire.DriverHireOrderStatus;
import com.hyperlocalmart.order.entity.DriverHireOrder;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DriverHireOrderRepository extends JpaRepository<DriverHireOrder, UUID> {

    Optional<DriverHireOrder> findByIdAndBuyerId(UUID id, UUID buyerId);

    Optional<DriverHireOrder> findByOrderNumber(String orderNumber);

    List<DriverHireOrder> findByBuyerIdAndTownIdOrderByPlacedAtDesc(UUID buyerId, UUID townId);

    List<DriverHireOrder> findByAssignedDriverUserIdAndStatusInOrderByTripStartAtAsc(
            UUID driverUserId, List<DriverHireOrderStatus> statuses);

    List<DriverHireOrder> findByAssignedDriverUserIdAndStatusOrderByCompletedAtDesc(
            UUID driverUserId, DriverHireOrderStatus status);

    @Query("""
            select o from DriverHireOrder o
            where o.assignedDriverUserId = :driverUserId
              and o.status = com.hyperlocalmart.order.driverhire.DriverHireOrderStatus.COMPLETED
              and coalesce(o.completedAt, o.placedAt) >= :fromInclusive
              and coalesce(o.completedAt, o.placedAt) < :toExclusive
            order by coalesce(o.completedAt, o.placedAt) desc
            """)
    List<DriverHireOrder> findCompletedForDriverInInstantRange(
            @Param("driverUserId") UUID driverUserId,
            @Param("fromInclusive") Instant fromInclusive,
            @Param("toExclusive") Instant toExclusive);

    long countByAssignedDriverUserIdAndStatus(UUID assignedDriverUserId, DriverHireOrderStatus status);

    long countByAssignedDriverUserIdAndStatusIn(
            UUID assignedDriverUserId, List<DriverHireOrderStatus> statuses);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update DriverHireOrder o
            set o.assignedDriverUserId = :driverUserId,
                o.status = com.hyperlocalmart.order.driverhire.DriverHireOrderStatus.DRIVER_ASSIGNED
            where o.id = :orderId
              and o.status = com.hyperlocalmart.order.driverhire.DriverHireOrderStatus.DRIVER_ACCEPTANCE_PENDING
              and o.assignedDriverUserId is null
            """)
    int claimForDriver(@Param("orderId") UUID orderId, @Param("driverUserId") UUID driverUserId);

    @Query("""
            select o from DriverHireOrder o
            where o.status = com.hyperlocalmart.order.driverhire.DriverHireOrderStatus.DRIVER_ASSIGNED
              and o.tripStartedAt is null
              and o.driverNoShowAt is null
            """)
    List<DriverHireOrder> findOpenAssignedDuty();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update DriverHireOrder o
            set o.status = com.hyperlocalmart.order.driverhire.DriverHireOrderStatus.DRIVER_NO_SHOW,
                o.driverNoShowAt = :markedAt,
                o.updatedBy = :driverUserId
            where o.id = :orderId
              and o.driverNoShowAt is null
              and o.status = com.hyperlocalmart.order.driverhire.DriverHireOrderStatus.DRIVER_ASSIGNED
            """)
    int markNoShowIfAbsent(
            @Param("orderId") UUID orderId,
            @Param("driverUserId") UUID driverUserId,
            @Param("markedAt") Instant markedAt);

    @Query("""
            select o.assignedDriverUserId, count(o)
            from DriverHireOrder o
            where o.status = com.hyperlocalmart.order.driverhire.DriverHireOrderStatus.COMPLETED
              and o.assignedDriverUserId is not null
              and (:townId is null or o.townId = :townId)
              and coalesce(o.completedAt, o.placedAt) >= :from
              and coalesce(o.completedAt, o.placedAt) < :to
            group by o.assignedDriverUserId
            """)
    List<Object[]> countCompletedGroupedByDriver(
            @Param("townId") UUID townId,
            @Param("from") Instant from,
            @Param("to") Instant to);
}