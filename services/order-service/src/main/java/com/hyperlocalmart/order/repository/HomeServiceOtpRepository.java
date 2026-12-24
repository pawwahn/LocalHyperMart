package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.entity.HomeServiceOtp;
import com.hyperlocalmart.order.homeservice.HomeServiceOtpPurpose;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface HomeServiceOtpRepository extends JpaRepository<HomeServiceOtp, UUID> {

    Optional<HomeServiceOtp> findFirstByOrderIdAndPurposeAndVerifiedAtIsNullOrderByCreatedAtDesc(
            UUID orderId, HomeServiceOtpPurpose purpose);

    Optional<HomeServiceOtp> findFirstByOrderIdAndPurposeOrderByCreatedAtDesc(
            UUID orderId, HomeServiceOtpPurpose purpose);
}
