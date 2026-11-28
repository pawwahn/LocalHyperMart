package com.hyperlocalmart.payment.repository;

import com.hyperlocalmart.payment.entity.DriverHirePerRideFee;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DriverHirePerRideFeeRepository extends JpaRepository<DriverHirePerRideFee, UUID> {

    Optional<DriverHirePerRideFee> findByOrderId(UUID orderId);

    List<DriverHirePerRideFee> findByDriverUserIdOrderByRecordedAtDesc(UUID driverUserId, Pageable pageable);

    @Query("""
            SELECT f FROM DriverHirePerRideFee f
            WHERE f.settlementId IS NULL
              AND (:townId IS NULL OR f.townId = :townId)
              AND f.recordedAt >= :from
              AND f.recordedAt < :toExclusive
            ORDER BY f.recordedAt ASC
            """)
    List<DriverHirePerRideFee> findUnbilledBetween(
            @Param("townId") UUID townId,
            @Param("from") Instant from,
            @Param("toExclusive") Instant toExclusive);
}