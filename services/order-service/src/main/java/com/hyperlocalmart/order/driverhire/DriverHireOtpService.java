package com.hyperlocalmart.order.driverhire;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.order.entity.DriverHireTripOtp;
import com.hyperlocalmart.order.repository.DriverHireTripOtpRepository;
import com.hyperlocalmart.order.util.HashUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DriverHireOtpService {

    private static final int OTP_LENGTH = 6;
    private static final int MAX_ATTEMPTS = 5;
    private static final int OTP_VALID_MINUTES = 30;

    private final DriverHireTripOtpRepository otpRepository;
    private final SecureRandom random = new SecureRandom();

    @Value("${hyperlocalmart.driver-hire.fixed-otp:}")
    private String fixedOtp;

    @Transactional
    public String issueTripOtp(UUID orderId, DriverHireOtpPurpose purpose) {
        String otp = resolveOtp();
        DriverHireTripOtp record = DriverHireTripOtp.builder()
                .orderId(orderId)
                .otpHash(HashUtils.sha256(otp))
                .expiresAt(Instant.now().plus(OTP_VALID_MINUTES, ChronoUnit.MINUTES))
                .purpose(purpose == null ? DriverHireOtpPurpose.START : purpose)
                .build();
        otpRepository.save(record);
        return otp;
    }

    @Transactional
    public void verifyTripOtp(UUID orderId, String otp, DriverHireOtpPurpose purpose) {
        DriverHireOtpPurpose p = purpose == null ? DriverHireOtpPurpose.START : purpose;
        DriverHireTripOtp record = otpRepository
                .findFirstByOrderIdAndPurposeAndVerifiedAtIsNullOrderByCreatedAtDesc(orderId, p)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Trip OTP not found"));

        if (StringUtils.hasText(fixedOtp) && fixedOtp.trim().equals(otp)) {
            record.setVerifiedAt(Instant.now());
            otpRepository.save(record);
            return;
        }
        if (record.getExpiresAt().isBefore(Instant.now())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "OTP expired");
        }
        if (record.getAttempts() >= MAX_ATTEMPTS) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "OTP verification locked");
        }
        if (!HashUtils.sha256(otp).equals(record.getOtpHash())) {
            record.setAttempts(record.getAttempts() + 1);
            otpRepository.save(record);
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid OTP");
        }
        record.setVerifiedAt(Instant.now());
        otpRepository.save(record);
    }

    private String resolveOtp() {
        if (StringUtils.hasText(fixedOtp)) {
            return fixedOtp.trim();
        }
        int n = random.nextInt((int) Math.pow(10, OTP_LENGTH));
        return String.format("%0" + OTP_LENGTH + "d", n);
    }
}