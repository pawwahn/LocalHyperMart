package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.PhoneOtpPurpose;
import com.hyperlocalmart.user.entity.PhoneVerificationOtp;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface PhoneVerificationOtpRepository extends JpaRepository<PhoneVerificationOtp, UUID> {

    Optional<PhoneVerificationOtp> findFirstByPhoneAndPurposeAndUsedAtIsNullOrderByCreatedAtDesc(
            String phone, PhoneOtpPurpose purpose);

    Optional<PhoneVerificationOtp> findFirstByLoginChallengeIdAndPurposeAndUsedAtIsNullOrderByCreatedAtDesc(
            UUID loginChallengeId, PhoneOtpPurpose purpose);

    @Query("SELECT COUNT(p) FROM PhoneVerificationOtp p WHERE p.phone = :phone AND p.createdAt >= :since")
    long countByPhoneSince(String phone, Instant since);
}