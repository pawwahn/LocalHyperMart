package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.driverhire.DriverHireOrderStatus;
import com.hyperlocalmart.order.entity.DriverHireOrder;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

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
}