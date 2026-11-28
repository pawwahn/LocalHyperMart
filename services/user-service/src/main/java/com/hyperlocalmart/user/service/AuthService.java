package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.config.InviteProperties;
import com.hyperlocalmart.user.config.LoginProperties;
import com.hyperlocalmart.user.config.OtpProperties;
import com.hyperlocalmart.user.config.SmsGatewayHubProperties;
import com.hyperlocalmart.user.dto.request.*;
import com.hyperlocalmart.user.dto.response.AuthResponse;
import com.hyperlocalmart.user.dto.response.LoginFlowResponse;
import com.hyperlocalmart.user.dto.response.RegisterResponse;
import com.hyperlocalmart.user.entity.*;
import com.hyperlocalmart.user.repository.LoginChallengeRepository;
import com.hyperlocalmart.user.repository.RefreshTokenRepository;
import com.hyperlocalmart.user.repository.RoleRepository;
import com.hyperlocalmart.user.repository.UserRepository;
import com.hyperlocalmart.user.security.HashUtils;
import com.hyperlocalmart.user.security.JwtService;
import com.hyperlocalmart.user.sms.PhoneNumberSupport;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final LoginChallengeRepository loginChallengeRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final LoginProperties loginProperties;
    private final OtpProperties otpProperties;
    private final InviteProperties inviteProperties;
    private final ReferralService referralService;
    private final PhoneOtpService phoneOtpService;
    private final SmsGatewayHubProperties smsGatewayHubProperties;

    @Transactional
    public RegisterResponse register(RegisterRequest request) {
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        assertEligibleForBuyerRegister(request, phone);
        phoneOtpService.verifyForPurpose(phone, PhoneOtpPurpose.REGISTER, request.getOtp());

        if (userRepository.existsByPhone(phone)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Phone number already registered");
        }
        if (request.getEmail() != null && !request.getEmail().isBlank()
                && userRepository.existsByEmail(request.getEmail())) {
            throw new BusinessException(ErrorCode.CONFLICT, "Email already registered");
        }

        Role buyerRole = roleRepository.findByName(RoleName.BUYER)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "BUYER role not configured"));

        Instant now = Instant.now();
        User user = User.builder()
                .phone(phone)
                .email(blankToNull(request.getEmail()))
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .firstName(request.getFirstName())
                .lastName(request.getLastName())
                .status(UserStatus.ACTIVE)
                .phoneVerifiedAt(now)
                .termsAcceptedAt(Boolean.TRUE.equals(request.getAcceptedTerms()) ? now : null)
                .termsVersion(Boolean.TRUE.equals(request.getAcceptedTerms())
                        ? (request.getAcceptedLegalVersion() == null || request.getAcceptedLegalVersion() < 1
                                ? 1
                                : request.getAcceptedLegalVersion())
                        : null)
                .build();

        UserRole userRole = UserRole.builder().user(user).role(buyerRole).build();
        user.getUserRoles().add(userRole);

        userRepository.save(user);
        if (StringUtils.hasText(request.getReferralCode())) {
            var referralCheck = referralService.validate(request.getReferralCode());
            if (referralCheck.isProgramEnabled() && referralCheck.isValid()) {
                referralService.applyAtRegistration(user.getId(), request.getReferralCode());
            }
        }
        return RegisterResponse.builder()
                .userId(user.getId())
                .role(RoleName.BUYER.name())
                .build();
    }

    @Transactional
    public void requestPhoneOtp(PhoneOtpRequest request) {
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        if (request.getPurpose() == PhoneOtpPurpose.REGISTER) {
            if (userRepository.existsByPhone(phone)) {
                throw new BusinessException(ErrorCode.CONFLICT, "Phone number already registered");
            }
            assertInviteAllowed(phone, request.getReferralCode());
            phoneOtpService.issueAndSend(phone, PhoneOtpPurpose.REGISTER, null);
            return;
        }
        if (request.getPurpose() == PhoneOtpPurpose.ACTIVATE) {
            User user = userRepository.findByPhone(phone)
                    .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "No account for this phone"));
            if (user.getStatus() != UserStatus.PENDING_PHONE) {
                throw new BusinessException(ErrorCode.CONFLICT, "Account does not require activation");
            }
            phoneOtpService.issueAndSend(phone, PhoneOtpPurpose.ACTIVATE, null);
            return;
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unsupported OTP purpose for this request");
    }

    @Transactional
    public void activateAccount(ActivateAccountRequest request) {
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        User user = userRepository.findByPhone(phone)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        if (user.getStatus() != UserStatus.PENDING_PHONE) {
            throw new BusinessException(ErrorCode.CONFLICT, "Account is already active");
        }

        phoneOtpService.verifyForPurpose(phone, PhoneOtpPurpose.ACTIVATE, request.getOtp());

        if (request.getNewPassword() != null && !request.getNewPassword().isBlank()) {
            String pwd = request.getNewPassword().trim();
            if (!pwd.matches("^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&]).+$")) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Password must include upper, lower, digit and special character");
            }
            user.setPasswordHash(passwordEncoder.encode(pwd));
        }
        user.setStatus(UserStatus.ACTIVE);
        user.setPhoneVerifiedAt(Instant.now());
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        userRepository.save(user);
    }

    @Transactional
    public LoginFlowResponse login(LoginRequest request) {
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        User user = userRepository.findByPhone(phone)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid phone or password"));

        if (user.getStatus() == UserStatus.PENDING_PHONE) {
            return LoginFlowResponse.builder()
                    .step(LoginFlowResponse.Step.ACTIVATION_REQUIRED)
                    .message("Verify your phone with the SMS code to activate this account.")
                    .build();
        }
        if (user.getStatus() == UserStatus.DISABLED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Account is disabled");
        }
        clearExpiredLock(user);
        if (isLocked(user)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Account is temporarily locked");
        }

        if (!passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            handleFailedLogin(user);
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid phone or password");
        }

        user.setFailedLoginCount(0);
        user.setLockedUntil(null);

        if (!smsGatewayHubProperties.isRequireLoginOtp()) {
            user.setLastLoginAt(Instant.now());
            if (user.getPhoneVerifiedAt() == null) {
                user.setPhoneVerifiedAt(Instant.now());
            }
            userRepository.save(user);
            return LoginFlowResponse.builder()
                    .step(LoginFlowResponse.Step.COMPLETE)
                    .auth(issueTokenPair(user))
                    .build();
        }

        UUID challengeId = phoneOtpService.beginLoginChallenge(user);
        userRepository.save(user);
        return LoginFlowResponse.builder()
                .step(LoginFlowResponse.Step.OTP_REQUIRED)
                .loginChallengeId(challengeId)
                .otpExpiresInSeconds(otpProperties.getExpirationMinutes() * 60L)
                .message("Enter the SMS code sent to your phone.")
                .build();
    }

    @Transactional
    public AuthResponse verifyLoginOtp(VerifyLoginOtpRequest request) {
        LoginChallenge challenge = loginChallengeRepository.findById(request.getLoginChallengeId())
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid login session"));

        User user = userRepository.findById(challenge.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid login session"));

        phoneOtpService.requireUsableChallenge(challenge.getId(), user.getId());
        phoneOtpService.verifyLoginOtp(challenge.getId(), request.getOtp());

        user.setLastLoginAt(Instant.now());
        if (user.getPhoneVerifiedAt() == null) {
            user.setPhoneVerifiedAt(Instant.now());
        }
        userRepository.save(user);

        return issueTokenPair(user);
    }

    @Transactional
    public AuthResponse refresh(RefreshTokenRequest request) {
        String hash = HashUtils.sha256(request.getRefreshToken());
        RefreshToken existing = refreshTokenRepository.findByTokenHash(hash)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid refresh token"));

        if (!existing.isActive()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Refresh token expired or revoked");
        }

        User user = existing.getUser();
        existing.setRevokedAt(Instant.now());
        refreshTokenRepository.save(existing);

        return issueTokenPair(user, existing.getId());
    }

    @Transactional
    public void logout(RefreshTokenRequest request) {
        String hash = HashUtils.sha256(request.getRefreshToken());
        refreshTokenRepository.findByTokenHash(hash).ifPresent(token -> {
            token.setRevokedAt(Instant.now());
            refreshTokenRepository.save(token);
        });
    }

    @Transactional
    public void forgotPassword(ForgotPasswordRequest request) {
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        userRepository.findByPhone(phone).ifPresent(user -> phoneOtpService.issueAndSend(phone, PhoneOtpPurpose.PASSWORD_RESET, null));
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());

        phoneOtpService.verifyPasswordReset(phone, request.getOtp());

        User user = userRepository.findByPhone(phone)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));

        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        userRepository.save(user);
        revokeActiveRefreshTokens(user.getId());
    }

    @Transactional
    public void changePassword(UUID userId, ChangePasswordRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));

        if (!passwordEncoder.matches(request.getCurrentPassword(), user.getPasswordHash())) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Current password is incorrect");
        }
        if (passwordEncoder.matches(request.getNewPassword(), user.getPasswordHash())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "New password must be different from current password");
        }

        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        userRepository.save(user);
        revokeActiveRefreshTokens(userId);
    }

    private void assertEligibleForBuyerRegister(RegisterRequest request, String phone) {
        if (inviteProperties.isRequireTerms() && !Boolean.TRUE.equals(request.getAcceptedTerms())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Accept Terms to register");
        }
        assertInviteAllowed(phone, request.getReferralCode());
    }

    private void assertInviteAllowed(String phone, String referralCode) {
        if (inviteProperties.isPhoneAllowed(phone)) {
            return;
        }
        if (StringUtils.hasText(referralCode)) {
            var referralCheck = referralService.validate(referralCode);
            if (referralCheck.isProgramEnabled()) {
                if (!referralCheck.isValid()) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid referral code");
                }
                return;
            }
        }
        throw new BusinessException(ErrorCode.CONFLICT,
                "Invite-only soft launch. This number is not on the invite list.");
    }

    private void revokeActiveRefreshTokens(UUID userId) {
        Instant now = Instant.now();
        for (RefreshToken token : refreshTokenRepository.findByUser_IdAndRevokedAtIsNull(userId)) {
            token.setRevokedAt(now);
            refreshTokenRepository.save(token);
        }
    }

    private AuthResponse issueTokenPair(User user) {
        return issueTokenPair(user, null);
    }

    private AuthResponse issueTokenPair(User user, UUID replacedBy) {
        List<String> roles = user.getUserRoles().stream()
                .map(ur -> ur.getRole().getName().name())
                .toList();

        String accessToken = jwtService.generateAccessToken(user.getId(), user.getPhone(), roles);
        String refreshTokenRaw = HashUtils.randomToken();

        RefreshToken refreshToken = RefreshToken.builder()
                .user(user)
                .tokenHash(HashUtils.sha256(refreshTokenRaw))
                .expiresAt(jwtService.refreshTokenExpiresAt())
                .replacedBy(replacedBy)
                .build();
        refreshTokenRepository.save(refreshToken);

        return AuthResponse.builder()
                .accessToken(accessToken)
                .refreshToken(refreshTokenRaw)
                .expiresIn(jwtService.accessTokenExpiresInSeconds())
                .userId(user.getId())
                .roles(roles)
                .build();
    }

    private boolean isLocked(User user) {
        return user.getLockedUntil() != null && user.getLockedUntil().isAfter(Instant.now());
    }

    private void clearExpiredLock(User user) {
        if (user.getLockedUntil() != null && !user.getLockedUntil().isAfter(Instant.now())) {
            user.setLockedUntil(null);
            user.setFailedLoginCount(0);
        }
    }

    private void handleFailedLogin(User user) {
        int attempts = user.getFailedLoginCount() + 1;
        user.setFailedLoginCount(attempts);
        if (attempts >= loginProperties.getMaxFailedAttempts()) {
            user.setLockedUntil(Instant.now().plus(loginProperties.getLockDurationMinutes(), ChronoUnit.MINUTES));
        }
        userRepository.save(user);
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}