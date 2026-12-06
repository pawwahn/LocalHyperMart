package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.DeliveryClient;
import com.hyperlocalmart.user.config.InviteProperties;
import com.hyperlocalmart.user.config.LoginProperties;
import com.hyperlocalmart.user.config.OtpProperties;
import com.hyperlocalmart.user.config.SmsGatewayHubProperties;
import com.hyperlocalmart.user.dto.request.*;
import com.hyperlocalmart.user.dto.response.AuthLoginConfigResponse;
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
import java.util.Optional;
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
    private final DeliveryClient deliveryClient;

    @Transactional
    public RegisterResponse register(RegisterRequest request) {
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        if (inviteProperties.isRequireTerms() && !Boolean.TRUE.equals(request.getAcceptedTerms())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Accept Terms to register");
        }
        phoneOtpService.verifyForPurpose(phone, PhoneOtpPurpose.REGISTER, request.getOtp());

        Optional<User> existing = userRepository.findByPhone(phone);
        if (existing.isPresent()) {
            return enrollBuyerOnExistingUser(existing.get(), request);
        }

        assertInviteAllowed(phone, request.getReferralCode());
        if (request.getEmail() != null && !request.getEmail().isBlank()
                && userRepository.existsByEmail(request.getEmail())) {
            throw new BusinessException(ErrorCode.CONFLICT, "Email already registered");
        }

        User user = createNewBuyerUser(phone, request);
        userRepository.save(user);
        applyReferralOnBuyerSignup(user.getId(), request.getReferralCode());
        return RegisterResponse.builder()
                .userId(user.getId())
                .role(RoleName.BUYER.name())
                .build();
    }

    @Transactional
    public void requestPhoneOtp(PhoneOtpRequest request) {
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        if (request.getPurpose() == PhoneOtpPurpose.REGISTER) {
            Optional<User> existing = userRepository.findByPhone(phone);
            if (existing.isPresent()) {
                assertCanRequestBuyerRegisterOtp(existing.get());
            } else {
                assertInviteAllowed(phone, request.getReferralCode());
            }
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

    @Transactional(readOnly = true)
    public AuthLoginConfigResponse loginConfig() {
        return AuthLoginConfigResponse.builder()
                .passwordlessLogin(smsGatewayHubProperties.isPasswordlessLogin())
                .loginRequiresOtp(smsGatewayHubProperties.isRequireLoginOtp())
                .build();
    }

    @Transactional
    public LoginFlowResponse requestLoginOtp(LoginOtpRequest request) {
        if (!smsGatewayHubProperties.isPasswordlessLogin()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "SMS-only sign-in is not enabled");
        }
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        User user = userRepository.findByPhone(phone)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "No account for this phone"));

        if (requiresPhoneActivation(user)) {
            return LoginFlowResponse.builder()
                    .step(LoginFlowResponse.Step.ACTIVATION_REQUIRED)
                    .message("Verify your phone with the SMS code to activate this account.")
                    .build();
        }
        if (user.getStatus() == UserStatus.DISABLED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Account is disabled");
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
    public LoginFlowResponse login(LoginRequest request) {
        if (smsGatewayHubProperties.isPasswordlessLogin()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Sign in with your phone and SMS code");
        }
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        User user = userRepository.findByPhone(phone)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid phone or password"));

        if (requiresPhoneActivation(user)) {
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

    private RegisterResponse enrollBuyerOnExistingUser(User user, RegisterRequest request) {
        if (user.getStatus() == UserStatus.PENDING_PHONE) {
            throw new BusinessException(ErrorCode.CONFLICT,
                    "Activate your account first, then add buyer access or sign in.");
        }
        if (user.getStatus() == UserStatus.DISABLED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Account is disabled");
        }
        if (hasRole(user, RoleName.BUYER)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Already registered as a buyer — sign in");
        }
        if (!passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED,
                    "Password does not match this phone number. Use your existing password or sign in.");
        }
        String email = blankToNull(request.getEmail());
        if (email != null) {
            if (user.getEmail() == null) {
                if (userRepository.existsByEmail(email)) {
                    throw new BusinessException(ErrorCode.CONFLICT, "Email already registered");
                }
                user.setEmail(email);
            } else if (!email.equalsIgnoreCase(user.getEmail())) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Email does not match this account");
            }
        }

        Role buyerRole = roleRepository.findByName(RoleName.BUYER)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "BUYER role not configured"));
        user.getUserRoles().add(UserRole.builder().user(user).role(buyerRole).build());
        applyBuyerTerms(user, request);
        if (!StringUtils.hasText(user.getFirstName()) && StringUtils.hasText(request.getFirstName())) {
            user.setFirstName(request.getFirstName().trim());
        }
        if (!StringUtils.hasText(user.getLastName()) && request.getLastName() != null && !request.getLastName().isBlank()) {
            user.setLastName(request.getLastName().trim());
        }
        userRepository.save(user);
        applyReferralOnBuyerSignup(user.getId(), request.getReferralCode());
        return RegisterResponse.builder()
                .userId(user.getId())
                .role(RoleName.BUYER.name())
                .build();
    }

    private User createNewBuyerUser(String phone, RegisterRequest request) {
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
                .build();
        applyBuyerTerms(user, request);
        user.getUserRoles().add(UserRole.builder().user(user).role(buyerRole).build());
        return user;
    }

    private void applyBuyerTerms(User user, RegisterRequest request) {
        if (!Boolean.TRUE.equals(request.getAcceptedTerms())) {
            return;
        }
        Instant now = Instant.now();
        user.setTermsAcceptedAt(now);
        user.setTermsVersion(request.getAcceptedLegalVersion() == null || request.getAcceptedLegalVersion() < 1
                ? 1
                : request.getAcceptedLegalVersion());
    }

    private void applyReferralOnBuyerSignup(UUID userId, String referralCode) {
        if (!StringUtils.hasText(referralCode)) {
            return;
        }
        var referralCheck = referralService.validate(referralCode);
        if (referralCheck.isProgramEnabled() && referralCheck.isValid()) {
            referralService.applyAtRegistration(userId, referralCode);
        }
    }

    private void assertCanRequestBuyerRegisterOtp(User user) {
        if (user.getStatus() == UserStatus.PENDING_PHONE) {
            throw new BusinessException(ErrorCode.CONFLICT,
                    "Activate your account first before registering as a buyer.");
        }
        if (user.getStatus() == UserStatus.DISABLED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Account is disabled");
        }
        if (hasRole(user, RoleName.BUYER)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Phone number already registered");
        }
    }

    private boolean requiresPhoneActivation(User user) {
        if (user.getStatus() != UserStatus.PENDING_PHONE) {
            return false;
        }
        if (!hasRole(user, RoleName.DELIVERY_AGENT)) {
            return true;
        }
        return !deliveryClient.isAgentLoginWithoutPhoneVerificationAllowed(user.getId());
    }

    private boolean hasRole(User user, RoleName roleName) {
        return user.getUserRoles().stream()
                .anyMatch(ur -> ur.getRole() != null && ur.getRole().getName() == roleName);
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