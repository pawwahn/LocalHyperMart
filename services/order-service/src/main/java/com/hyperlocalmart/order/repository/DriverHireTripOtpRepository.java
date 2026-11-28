package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.driverhire.DriverHireOtpPurpose;
import com.hyperlocalmart.order.entity.DriverHireTripOtp;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface DriverHireTripOtpRepository extends JpaRepository<DriverHireTripOtp, UUID> {

    Optional<DriverHireTripOtp> findFirstByOrderIdAndPurposeAndVerifiedAtIsNullOrderByCreatedAtDesc(
            UUID orderId, DriverHireOtpPurpose purpose);
}