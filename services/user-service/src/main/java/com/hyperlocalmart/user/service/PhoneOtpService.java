package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.config.OtpProperties;
import com.hyperlocalmart.user.config.SmsGatewayHubProperties;
import com.hyperlocalmart.user.entity.LoginChallenge;
import com.hyperlocalmart.user.entity.PhoneOtpPurpose;
import com.hyperlocalmart.user.entity.PhoneVerificationOtp;
import com.hyperlocalmart.user.entity.User;
import com.hyperlocalmart.user.repository.LoginChallengeRepository;
import com.hyperlocalmart.user.repository.PhoneVerificationOtpRepository;
import com.hyperlocalmart.user.security.HashUtils;
import com.hyperlocalmart.user.sms.PhoneNumberSupport;
import com.hyperlocalmart.user.sms.SmsGatewayHubClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class PhoneOtpService {

    private final PhoneVerificationOtpRepository phoneVerificationOtpRepository;
    private final LoginChallengeRepository loginChallengeRepository;
    private final OtpProperties otpProperties;
    private final SmsGatewayHubProperties smsProperties;
    private final SmsGatewayHubClient smsGatewayHubClient;

    @Transactional
    public void issueAndSend(String phone, PhoneOtpPurpose purpose, UUID loginChallengeId) {
        checkRateLimit(phone);
        String code = resolveOtpCode();
        Instant expiresAt = Instant.now().plus(otpProperties.getExpirationMinutes(), ChronoUnit.MINUTES);

        PhoneVerificationOtp entity = PhoneVerificationOtp.builder()
                .phone(phone)
                .purpose(purpose)
                .otpHash(HashUtils.sha256(code))
                .loginChallengeId(loginChallengeId)
                .expiresAt(expiresAt)
                .build();
        phoneVerificationOtpRepository.save(entity);

        String message = formatMessage(purpose, code);
        String dltTemplateId = resolveDltTemplateId(purpose);
        SmsGatewayHubClient.SendSmsResult result =
                smsGatewayHubClient.sendTransactional(
                        PhoneNumberSupport.toSmsGatewayNumber(phone), message, dltTemplateId);

        if (!smsProperties.isEnabled()) {
            log.info("Phone OTP issued purpose={} (SMS disabled, code not logged)", purpose);
        } else if (!result.success()) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not send SMS. Try again later.");
        }
    }

    @Transactional
    public UUID beginLoginChallenge(User user) {
        Instant expiresAt = Instant.now().plus(otpProperties.getExpirationMinutes(), ChronoUnit.MINUTES);
        LoginChallenge challenge = LoginChallenge.builder()
                .userId(user.getId())
                .expiresAt(expiresAt)
                .build();
        loginChallengeRepository.save(challenge);
        issueAndSend(user.getPhone(), PhoneOtpPurpose.LOGIN, challenge.getId());
        return challenge.getId();
    }

    public LoginChallenge requireUsableChallenge(UUID challengeId, UUID userId) {
        LoginChallenge challenge = loginChallengeRepository.findById(challengeId)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid login session"));
        if (!challenge.getUserId().equals(userId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid login session");
        }
        if (!challenge.isUsable()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Login session expired. Sign in again.");
        }
        return challenge;
    }

    @Transactional
    public void verifyLoginOtp(UUID challengeId, String otp) {
        LoginChallenge challenge = loginChallengeRepository.findById(challengeId)
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid or expired OTP"));

        if (!challenge.isUsable()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid or expired OTP");
        }

        PhoneVerificationOtp record = phoneVerificationOtpRepository
                .findFirstByLoginChallengeIdAndPurposeAndUsedAtIsNullOrderByCreatedAtDesc(
                        challengeId, PhoneOtpPurpose.LOGIN)
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid or expired OTP"));

        consumeOtpRecord(record, otp);
        challenge.setUsedAt(Instant.now());
        loginChallengeRepository.save(challenge);
    }

    @Transactional
    public void verifyForPurpose(String phone, PhoneOtpPurpose purpose, String otp) {
        PhoneVerificationOtp record = phoneVerificationOtpRepository
                .findFirstByPhoneAndPurposeAndUsedAtIsNullOrderByCreatedAtDesc(phone, purpose)
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid or expired OTP"));
        consumeOtpRecord(record, otp);
    }

    @Transactional
    public void verifyPasswordReset(String phone, String otp) {
        verifyForPurpose(phone, PhoneOtpPurpose.PASSWORD_RESET, otp);
    }

    public boolean matchesFixedDevOtp(String otp) {
        String fixed = otpProperties.getFixedCode();
        return StringUtils.hasText(fixed) && fixed.trim().equals(otp == null ? null : otp.trim());
    }

    private void consumeOtpRecord(PhoneVerificationOtp record, String otp) {
        if (matchesFixedDevOtp(otp)) {
            record.setUsedAt(Instant.now());
            phoneVerificationOtpRepository.save(record);
            return;
        }
        if (!record.isUsable()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid or expired OTP");
        }
        if (record.getAttempts() >= otpProperties.getMaxVerifyAttempts()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "OTP verification locked");
        }
        if (!HashUtils.sha256(otp.trim()).equals(record.getOtpHash())) {
            record.setAttempts(record.getAttempts() + 1);
            phoneVerificationOtpRepository.save(record);
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid OTP");
        }
        record.setUsedAt(Instant.now());
        phoneVerificationOtpRepository.save(record);
    }

    private void checkRateLimit(String phone) {
        Instant oneHourAgo = Instant.now().minus(1, ChronoUnit.HOURS);
        long recent = phoneVerificationOtpRepository.countByPhoneSince(phone, oneHourAgo);
        if (recent >= otpProperties.getMaxRequestsPerHour()) {
            throw new BusinessException(ErrorCode.RATE_LIMITED, "Too many OTP requests. Try again later.");
        }
    }

    private String resolveOtpCode() {
        String fixed = otpProperties.getFixedCode();
        if (StringUtils.hasText(fixed)) {
            return fixed.trim();
        }
        return HashUtils.randomNumericOtp(6);
    }

    private String formatMessage(PhoneOtpPurpose purpose, String code) {
        String template = resolveMessageTemplate(purpose);
        String out = template.replace("{{otp}}", code);
        out = out.replace("{#var#}", code);
        return out.replace("{#num#}", code);
    }

    private String resolveMessageTemplate(PhoneOtpPurpose purpose) {
        return switch (purpose) {
            case PASSWORD_RESET -> smsProperties.getMessageTemplatePasswordReset();
            case HIRE_DRIVER_REGISTER -> smsProperties.getMessageTemplateHireDriverRegister();
            case SERVICE_TECHNICIAN_REGISTER -> smsProperties.getMessageTemplateServiceTechnicianRegister();
            case REGISTER, LOGIN, ACTIVATE -> smsProperties.getMessageTemplateLogin();
        };
    }

    private String resolveDltTemplateId(PhoneOtpPurpose purpose) {
        return switch (purpose) {
            case PASSWORD_RESET -> smsProperties.getDltTemplateIdPasswordReset();
            case HIRE_DRIVER_REGISTER -> smsProperties.getDltTemplateIdHireDriverRegister();
            case SERVICE_TECHNICIAN_REGISTER -> smsProperties.getDltTemplateIdServiceTechnicianRegister();
            case REGISTER, LOGIN, ACTIVATE -> smsProperties.getDltTemplateIdLogin();
        };
    }
}