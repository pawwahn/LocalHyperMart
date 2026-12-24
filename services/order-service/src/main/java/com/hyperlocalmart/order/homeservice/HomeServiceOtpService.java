package com.hyperlocalmart.order.homeservice;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.order.entity.HomeServiceOtp;
import com.hyperlocalmart.order.repository.HomeServiceOtpRepository;
import com.hyperlocalmart.order.util.HashUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HomeServiceOtpService {

    private static final int OTP_LENGTH = 4;
    private static final int MAX_ATTEMPTS = 5;
    private static final int OTP_VALID_MINUTES = 30;

    private final HomeServiceOtpRepository otpRepository;
    private final SecureRandom random = new SecureRandom();

    @Transactional
    public HomeServiceOtp issue(UUID orderId, HomeServiceOtpPurpose purpose) {
        String otp = randomOtp();
        HomeServiceOtp record = HomeServiceOtp.builder()
                .orderId(orderId)
                .purpose(purpose)
                .otpHash(HashUtils.sha256(otp))
                .otpCode(otp)
                .expiresAt(Instant.now().plus(OTP_VALID_MINUTES, ChronoUnit.MINUTES))
                .build();
        return otpRepository.save(record);
    }

    @Transactional(readOnly = true)
    public HomeServiceOtp openOtp(UUID orderId, HomeServiceOtpPurpose purpose) {
        return otpRepository
                .findFirstByOrderIdAndPurposeAndVerifiedAtIsNullOrderByCreatedAtDesc(orderId, purpose)
                .filter(row -> row.getExpiresAt() != null && row.getExpiresAt().isAfter(Instant.now()))
                .orElse(null);
    }

    @Transactional
    public void verify(UUID orderId, String otp, HomeServiceOtpPurpose purpose) {
        HomeServiceOtp record = otpRepository
                .findFirstByOrderIdAndPurposeAndVerifiedAtIsNullOrderByCreatedAtDesc(orderId, purpose)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Ask for the OTP first"));
        if (record.getExpiresAt().isBefore(Instant.now())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "OTP expired — ask again");
        }
        if (record.getAttempts() >= MAX_ATTEMPTS) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "OTP verification locked");
        }
        String entered = otp == null ? "" : otp.trim();
        if (!HashUtils.sha256(entered).equals(record.getOtpHash())) {
            record.setAttempts(record.getAttempts() + 1);
            otpRepository.save(record);
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid OTP");
        }
        record.setVerifiedAt(Instant.now());
        otpRepository.save(record);
    }

    private String randomOtp() {
        int n = random.nextInt((int) Math.pow(10, OTP_LENGTH));
        return String.format("%0" + OTP_LENGTH + "d", n);
    }
}
