package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.TownPlatformClient;
import com.hyperlocalmart.user.dto.request.HireDriverModerationRequest;
import com.hyperlocalmart.user.dto.request.HireDriverRatesRequest;
import com.hyperlocalmart.user.dto.request.ApplyHireDriverRatingAggregateRequest;
import com.hyperlocalmart.user.dto.request.HireDriverRegisterRequest;
import com.hyperlocalmart.user.dto.response.HireDriverRegisterOtpVerifyResponse;
import com.hyperlocalmart.user.dto.response.HireDriverBlockedDateView;
import com.hyperlocalmart.user.dto.response.HireDriverBuyerAssignedCard;
import com.hyperlocalmart.user.dto.response.HireDriverProfileResponse;
import com.hyperlocalmart.user.dto.response.HireDriverPublicCard;
import com.hyperlocalmart.user.entity.*;
import com.hyperlocalmart.user.repository.HireDriverBlockedDateRepository;
import com.hyperlocalmart.user.repository.HireDriverProfileRepository;
import com.hyperlocalmart.user.repository.HireDriverSecurityDepositRefundRequestRepository;
import com.hyperlocalmart.user.repository.HireDriverRegisterChallengeRepository;
import com.hyperlocalmart.user.repository.RoleRepository;
import com.hyperlocalmart.user.repository.UserRepository;
import com.hyperlocalmart.user.security.HashUtils;
import com.hyperlocalmart.user.security.HireDriverRegisterRateLimiter;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class HireDriverService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final Instant COMPLIMENTARY_SUBSCRIPTION_UNTIL =
            Instant.parse("2099-12-31T18:29:59Z");
    /** Phone verified for hire-driver self-registration (OTP consumed; challenge used at register). */
    private static final long REGISTER_CHALLENGE_MINUTES = 45;
    private static final String ADMIN_REMOVAL_REASON = "Removed by admin";

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final HireDriverProfileRepository profileRepository;
    private final HireDriverBlockedDateRepository blockedDateRepository;
    private final PasswordEncoder passwordEncoder;
    private final HireDriverRegisterRateLimiter registerRateLimiter;
    private final TownPlatformClient townPlatformClient;
    private final PhoneOtpService phoneOtpService;
    private final HireDriverRegisterChallengeRepository registerChallengeRepository;
    private final HireDriverAcceptWalletService acceptWalletService;
    private final HireDriverSecurityDepositRefundRequestRepository securityDepositRefundRepository;

    @Transactional
    public void requestRegisterOtp(String phoneRaw) {
        registerRateLimiter.check(phoneRaw);
        String phone = phoneRaw.trim();
        ensureNoExistingDriverProfileForPhone(phone);
        phoneOtpService.issueAndSend(phone, PhoneOtpPurpose.HIRE_DRIVER_REGISTER, null);
    }

    @Transactional
    public HireDriverRegisterOtpVerifyResponse verifyRegisterOtp(String phoneRaw, String otp) {
        registerRateLimiter.check(phoneRaw);
        String phone = phoneRaw.trim();
        ensureNoExistingDriverProfileForPhone(phone);
        phoneOtpService.verifyForPurpose(phone, PhoneOtpPurpose.HIRE_DRIVER_REGISTER, otp);

        Instant expiresAt = Instant.now().plus(REGISTER_CHALLENGE_MINUTES, ChronoUnit.MINUTES);
        HireDriverRegisterChallenge challenge = HireDriverRegisterChallenge.builder()
                .phone(phone)
                .expiresAt(expiresAt)
                .build();
        registerChallengeRepository.save(challenge);

        return HireDriverRegisterOtpVerifyResponse.builder()
                .registerChallengeId(challenge.getId())
                .validForMinutes(REGISTER_CHALLENGE_MINUTES)
                .build();
    }

    @Transactional
    public HireDriverProfileResponse register(HireDriverRegisterRequest request) {
        registerRateLimiter.check(request.getPhone());
        String phone = request.getPhone().trim();
        assertRegisterPhoneVerified(request, phone);
        Role driverRole = roleRepository.findByName(RoleName.HIRE_DRIVER)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "HIRE_DRIVER role missing"));

        User user = resolveRegisterUser(request, phone, driverRole);
        assertAadhaarAvailableForRegister(request.getAadhaarNumber().trim(), user.getId());
        userRepository.save(user);

        HireDriverProfile profile = profileRepository.findByUserId(user.getId())
                .filter(HireDriverService::isAdminRemovedProfile)
                .map(existing -> resetProfileForRegister(existing, request, user.getId()))
                .orElseGet(() -> newDriverProfile(request, user.getId()));
        applyComplimentarySubscriptionIfModeOff(profile);
        profileRepository.save(profile);
        return toResponse(profile, user, List.of());
    }

    private void assertAadhaarAvailableForRegister(String aadhaar, UUID registeringUserId) {
        profileRepository.findByAadhaarNumber(aadhaar).ifPresent(profile -> {
            boolean sameUserReRegistering = profile.getUserId().equals(registeringUserId)
                    && isAdminRemovedProfile(profile);
            if (!sameUserReRegistering) {
                throw new BusinessException(ErrorCode.CONFLICT, "This Aadhaar is already on a driver profile");
            }
        });
    }

    private void ensureNoExistingDriverProfileForPhone(String phone) {
        userRepository.findWithRolesByPhone(phone).ifPresent(user -> {
            if (blocksHireDriverSelfRegister(user)) {
                throw new BusinessException(ErrorCode.CONFLICT, "Phone already registered — use login");
            }
        });
    }

    private boolean blocksHireDriverSelfRegister(User user) {
        if (hasRole(user, RoleName.HIRE_DRIVER)) {
            return true;
        }
        return profileRepository.findByUserId(user.getId())
                .map(p -> !isAdminRemovedProfile(p))
                .orElse(false);
    }

    private static boolean isAdminRemovedProfile(HireDriverProfile profile) {
        return profile.getApprovalStatus() == HireDriverApprovalStatus.REJECTED
                && ADMIN_REMOVAL_REASON.equals(profile.getRejectionReason());
    }

    private void assertRegisterPhoneVerified(HireDriverRegisterRequest request, String phone) {
        if (request.getRegisterChallengeId() != null) {
            consumeRegisterChallenge(request.getRegisterChallengeId(), phone);
            return;
        }
        if (StringUtils.hasText(request.getOtp())) {
            phoneOtpService.verifyForPurpose(phone, PhoneOtpPurpose.HIRE_DRIVER_REGISTER, request.getOtp());
            return;
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Verify your phone with OTP before submitting");
    }

    private void consumeRegisterChallenge(UUID challengeId, String phone) {
        HireDriverRegisterChallenge challenge = registerChallengeRepository.findById(challengeId)
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "Phone verification expired — verify OTP again"));
        if (!challenge.getPhone().equals(phone)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Phone verification does not match");
        }
        if (!challenge.isUsable()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Phone verification expired — verify OTP again");
        }
        challenge.setUsedAt(Instant.now());
        registerChallengeRepository.save(challenge);
    }

    private User resolveRegisterUser(HireDriverRegisterRequest request, String phone, Role driverRole) {
        Optional<User> existing = userRepository.findWithRolesByPhone(phone);
        if (existing.isEmpty()) {
            User user = User.builder()
                    .phone(phone)
                    .passwordHash(passwordEncoder.encode(request.getPassword()))
                    .firstName(request.getDisplayName())
                    .status(UserStatus.ACTIVE)
                    .phoneVerifiedAt(Instant.now())
                    .defaultTownId(request.getTownId())
                    .build();
            user.getUserRoles().add(UserRole.builder().user(user).role(driverRole).build());
            return user;
        }
        User user = existing.get();
        if (blocksHireDriverSelfRegister(user)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Phone already registered — use login");
        }
        assertEligibleForHireDriverRegister(user);
        if (!passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            throw new BusinessException(
                    ErrorCode.FORBIDDEN,
                    "Wrong password — this number already has a KoyaKart login. Use that password on step 1, or reset it via OTP first.");
        }
        if (user.getDefaultTownId() == null) {
            user.setDefaultTownId(request.getTownId());
        }
        if (!StringUtils.hasText(user.getFirstName())) {
            user.setFirstName(request.getDisplayName());
        }
        if (!hasRole(user, RoleName.HIRE_DRIVER)) {
            user.getUserRoles().add(UserRole.builder().user(user).role(driverRole).build());
        }
        return user;
    }

    private void assertEligibleForHireDriverRegister(User user) {
        if (hasRole(user, RoleName.HIRE_DRIVER)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Phone already registered — use login");
        }
    }

    private static boolean hasRole(User user, RoleName roleName) {
        return user.getUserRoles().stream().anyMatch(ur -> ur.getRole().getName() == roleName);
    }

    private HireDriverProfile newDriverProfile(HireDriverRegisterRequest request, UUID userId) {
        String plan = normalizePlan(request.getSubscriptionPlan());
        HireDriverProfile profile = HireDriverProfile.builder()
                .userId(userId)
                .townId(request.getTownId())
                .displayName(request.getDisplayName().trim())
                .emergencyContactName(request.getEmergencyContactName().trim())
                .emergencyContactPhone(request.getEmergencyContactPhone().trim())
                .aadhaarNumber(request.getAadhaarNumber().trim())
                .drivingLicenseNumber(request.getDrivingLicenseNumber().trim())
                .drivingLicenseValidUntil(requireDlValidUntil(request.getDrivingLicenseValidUntil()))
                .aadhaarMediaId(request.getAadhaarMediaId())
                .drivingLicenseMediaId(request.getDrivingLicenseMediaId())
                .subscriptionPlan(plan)
                .subscriptionStatus("PENDING_PAYMENT")
                .approvalStatus(HireDriverApprovalStatus.PENDING)
                .onlineStatus(false)
                .displayRating(new BigDecimal("4.50"))
                .build();
        profile.setCreatedBy(userId);
        profile.setUpdatedBy(userId);
        return profile;
    }

    private HireDriverProfile resetProfileForRegister(
            HireDriverProfile profile, HireDriverRegisterRequest request, UUID userId) {
        String plan = normalizePlan(request.getSubscriptionPlan());
        profile.setTownId(request.getTownId());
        profile.setDisplayName(request.getDisplayName().trim());
        profile.setEmergencyContactName(request.getEmergencyContactName().trim());
        profile.setEmergencyContactPhone(request.getEmergencyContactPhone().trim());
        profile.setAadhaarNumber(request.getAadhaarNumber().trim());
        profile.setDrivingLicenseNumber(request.getDrivingLicenseNumber().trim());
        profile.setDrivingLicenseValidUntil(requireDlValidUntil(request.getDrivingLicenseValidUntil()));
        profile.setAadhaarMediaId(request.getAadhaarMediaId());
        profile.setDrivingLicenseMediaId(request.getDrivingLicenseMediaId());
        profile.setSubscriptionPlan(plan);
        profile.setSubscriptionStatus("PENDING_PAYMENT");
        profile.setSubscriptionValidUntil(null);
        profile.setPerRideFeeAcknowledgedAt(null);
        profile.setApprovalStatus(HireDriverApprovalStatus.PENDING);
        profile.setRejectionReason(null);
        profile.setOnlineStatus(false);
        profile.setUpdatedBy(userId);
        return profile;
    }

    @Transactional
    public HireDriverProfileResponse me(UUID userId) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        expireSubscriptionIfNeeded(profile);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    /** Record driver acceptance of per-ride town fee before subscription or accept top-up payment. */
    @Transactional
    public HireDriverProfileResponse acknowledgePerRideFee(UUID userId, String planRaw) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        String plan = normalizeAckPlan(planRaw);
        profile.setPerRideFeeAcknowledgedAt(Instant.now());
        profile.setPerRideFeeAckPlan(plan);
        profile.setUpdatedBy(userId);
        profileRepository.save(profile);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional
    public HireDriverProfileResponse updateRates(UUID userId, HireDriverRatesRequest request) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        profile.setRatePerDay(scale(rateOrZero(request.getRatePerDay())));
        profile.setRatePerHour(scale(rateOrZero(request.getRatePerHour())));
        profile.setRatePer6Hours(scale(rateOrZero(request.getRatePer6Hours())));
        profile.setRatePer12Hours(scale(rateOrZero(request.getRatePer12Hours())));
        profile.setRateNightStayPerDay(scale(rateOrZero(request.getRateNightStayPerDay())));
        profile.setRateNightPerHour(scale(rateOrZero(request.getRateNightPerHour())));
        profile.setServiceCharge(scale(rateOrZero(request.getServiceCharge())));
        BigDecimal experienceYears = scale(rateOrZero(request.getExperienceYears()));
        if (experienceYears.signum() < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Experience years must be a positive value");
        }
        profile.setExperienceYears(experienceYears);
        if (request.getExperienceNotes() != null) {
            profile.setExperienceNotes(request.getExperienceNotes().trim());
        }
        profile.setHaltingAvailable(
                request.getHaltingAvailable() != null && Boolean.TRUE.equals(request.getHaltingAvailable()));
        profile.setUpdatedBy(userId);
        profileRepository.save(profile);
        User user = userRepository.findById(userId).orElseThrow();
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional
    public HireDriverProfileResponse setOnline(UUID userId, boolean online) {
        HireDriverProfile profile = requireApprovedProfile(userId);
        expireSubscriptionIfNeeded(profile);
        if (subscriptionModeEnabled(profile.getTownId()) && !hasActiveSubscription(profile)) {
            throw new BusinessException(
                    ErrorCode.FORBIDDEN, "Active subscription required to go online — renew if yours has ended");
        }
        if (!subscriptionModeEnabled(profile.getTownId())) {
            applyComplimentarySubscriptionIfModeOff(profile);
        }
        profile.setOnlineStatus(online);
        profile.setUpdatedBy(userId);
        profileRepository.save(profile);
        User user = userRepository.findById(userId).orElseThrow();
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional
    public void blockBookingDates(UUID userId, UUID bookingOrderId, List<LocalDate> dates) {
        if (userId == null || bookingOrderId == null || dates == null || dates.isEmpty()) {
            return;
        }
        HireDriverProfile profile = profileRepository.findByUserId(userId).orElse(null);
        if (profile == null) {
            return;
        }
        for (LocalDate date : dates) {
            if (date == null) {
                continue;
            }
            var existing = blockedDateRepository.findByProfileIdAndBlockDate(profile.getId(), date);
            if (existing.isPresent()) {
                HireDriverBlockedDate row = existing.get();
                if ("BOOKING".equals(row.getBlockSource())) {
                    continue;
                }
                row.setBlockSource("BOOKING");
                row.setBookingOrderId(bookingOrderId);
                blockedDateRepository.save(row);
            } else {
                blockedDateRepository.save(HireDriverBlockedDate.builder()
                        .profileId(profile.getId())
                        .blockDate(date)
                        .blockSource("BOOKING")
                        .bookingOrderId(bookingOrderId)
                        .build());
            }
        }
    }

    @Transactional
    public HireDriverProfileResponse blockDate(UUID userId, LocalDate date) {
        HireDriverProfile profile = requireApprovedProfile(userId);
        if (date == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Date required");
        }
        if (!blockedDateRepository.existsByProfileIdAndBlockDate(profile.getId(), date)) {
            blockedDateRepository.save(HireDriverBlockedDate.builder()
                    .profileId(profile.getId())
                    .blockDate(date)
                    .blockSource("MANUAL")
                    .build());
        }
        User user = userRepository.findById(userId).orElseThrow();
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional
    public HireDriverProfileResponse unblockDate(UUID userId, LocalDate date) {
        HireDriverProfile profile = requireApprovedProfile(userId);
        HireDriverBlockedDate row =
                blockedDateRepository.findByProfileIdAndBlockDate(profile.getId(), date).orElse(null);
        if (row != null) {
            if ("BOOKING".equals(row.getBlockSource())) {
                throw new BusinessException(
                        ErrorCode.CONFLICT,
                        "This day is blocked for an accepted trip. Buyers already cannot book you on this date.");
            }
            blockedDateRepository.delete(row);
        }
        User user = userRepository.findById(userId).orElseThrow();
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional(readOnly = true)
    public List<HireDriverProfileResponse> adminList(UUID townId, String statusFilter) {
        HireDriverApprovalStatus status = null;
        if (StringUtils.hasText(statusFilter)) {
            status = HireDriverApprovalStatus.valueOf(statusFilter.trim().toUpperCase());
        }
        List<HireDriverProfile> rows;
        if (status == null) {
            rows = profileRepository.findAll().stream()
                    .filter(p -> townId == null || townId.equals(p.getTownId()))
                    .sorted(Comparator.comparing(HireDriverProfile::getDisplayName))
                    .toList();
        } else if (townId == null) {
            rows = profileRepository.findByApprovalStatusOrderByDisplayNameAsc(status);
        } else {
            rows = profileRepository.findByTownIdAndApprovalStatusOrderByDisplayNameAsc(townId, status);
        }
        return rows.stream()
                .map(p -> {
                    User user = userRepository.findWithRolesById(p.getUserId()).orElse(null);
                    if (user == null || user.getAccountDeletedAt() != null || !hasRole(user, RoleName.HIRE_DRIVER)) {
                        return null;
                    }
                    return toResponse(p, user, blockedRows(p.getId()));
                })
                .filter(Objects::nonNull)
                .toList();
    }

    @Transactional
    public HireDriverProfileResponse updateKyc(UUID userId, UUID aadhaarMediaId, UUID drivingLicenseMediaId) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        if (profile.getApprovalStatus() == HireDriverApprovalStatus.REJECTED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Profile was rejected — contact support");
        }
        profile.setAadhaarMediaId(aadhaarMediaId);
        profile.setDrivingLicenseMediaId(drivingLicenseMediaId);
        profile.setUpdatedBy(userId);
        profileRepository.save(profile);
        User user = userRepository.findById(userId).orElseThrow();
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional
    public HireDriverProfileResponse moderate(UUID profileId, UUID actorId, HireDriverModerationRequest request) {
        HireDriverProfile profile = profileRepository.findById(profileId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver not found"));
        if (request.isApprove()) {
            if (profile.getAadhaarMediaId() == null || profile.getDrivingLicenseMediaId() == null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Aadhaar and driving licence uploads are required before approval");
            }
            profile.setApprovalStatus(HireDriverApprovalStatus.APPROVED);
            profile.setRejectionReason(null);
            applyComplimentarySubscriptionIfModeOff(profile);
        } else {
            profile.setApprovalStatus(HireDriverApprovalStatus.REJECTED);
            profile.setRejectionReason(request.getRejectionReason());
            profile.setOnlineStatus(false);
        }
        profile.setUpdatedBy(actorId);
        profileRepository.save(profile);
        User user = userRepository.findById(profile.getUserId()).orElseThrow();
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional
    public HireDriverProfileResponse adminDeactivateAccount(UUID profileId, UUID actorId) {
        HireDriverProfile profile = requireProfileForAccountChange(profileId);
        User user = loadHireDriverUser(profile.getUserId());
        user.setStatus(UserStatus.DISABLED);
        userRepository.save(user);
        profile.setOnlineStatus(false);
        profile.setUpdatedBy(actorId);
        profileRepository.save(profile);
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional
    public HireDriverProfileResponse adminActivateAccount(UUID profileId, UUID actorId) {
        HireDriverProfile profile = requireProfileForAccountChange(profileId);
        if (profile.getApprovalStatus() != HireDriverApprovalStatus.APPROVED) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Only approved drivers can be activated — approve KYC first");
        }
        User user = loadHireDriverUser(profile.getUserId());
        user.setStatus(UserStatus.ACTIVE);
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        userRepository.save(user);
        profile.setUpdatedBy(actorId);
        profileRepository.save(profile);
        return toResponse(profile, user, blockedRows(profile.getId()));
    }

    @Transactional
    public void adminDeleteDriver(UUID profileId, UUID actorId) {
        HireDriverProfile profile = requireProfileForAccountChange(profileId);
        User user = userRepository.findWithRolesById(profile.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver login not found"));
        if (user.getAccountDeletedAt() != null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Driver was already removed");
        }
        markProfileRemovedByAdmin(profile, actorId);
        if (isPlatformStaff(user)) {
            removeHireDriverRole(user);
            if (user.getStatus() == UserStatus.DISABLED) {
                user.setStatus(UserStatus.ACTIVE);
            }
            user.setFailedLoginCount(0);
            user.setLockedUntil(null);
            userRepository.save(user);
            return;
        }
        Instant now = Instant.now();
        user.setPhone(deletedPhoneMarker(user.getId()));
        user.setEmail(null);
        user.setFirstName("Deleted");
        user.setLastName("Driver");
        user.setPasswordHash(passwordEncoder.encode(HashUtils.randomToken()));
        user.setDefaultTownId(null);
        user.setStatus(UserStatus.DISABLED);
        user.setAccountDeletedAt(now);
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        userRepository.save(user);
    }

    private void markProfileRemovedByAdmin(HireDriverProfile profile, UUID actorId) {
        profile.setOnlineStatus(false);
        profile.setApprovalStatus(HireDriverApprovalStatus.REJECTED);
        profile.setRejectionReason(ADMIN_REMOVAL_REASON);
        profile.setUpdatedBy(actorId);
        profileRepository.save(profile);
    }

    private void removeHireDriverRole(User user) {
        user.getUserRoles().removeIf(ur -> ur.getRole().getName() == RoleName.HIRE_DRIVER);
    }

    private static boolean isPlatformStaff(User user) {
        return user.getUserRoles().stream()
                .map(UserRole::getRole)
                .map(Role::getName)
                .anyMatch(name -> name == RoleName.SUPER_ADMIN
                        || name == RoleName.APP_ADMIN_WRITE
                        || name == RoleName.APP_ADMIN_READ);
    }

    private HireDriverProfile requireProfileForAccountChange(UUID profileId) {
        return profileRepository.findById(profileId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver not found"));
    }

    private User loadHireDriverUser(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver login not found"));
        if (user.getAccountDeletedAt() != null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Driver was already removed");
        }
        return user;
    }

    private static String deletedPhoneMarker(UUID userId) {
        String hex = userId.toString().replace("-", "");
        return "DEL" + hex.substring(hex.length() - 12);
    }

    @Transactional
    public List<HireDriverPublicCard> bookableDrivers(UUID townId, LocalDate tripDate) {
        Instant now = Instant.now();
        List<HireDriverProfile> online = subscriptionModeEnabled(townId)
                ? profileRepository.findBookableOnline(townId, now)
                : profileRepository.findBookableOnlineWithoutSubscription(townId);
        if (online.isEmpty()) {
            return List.of();
        }
        Set<UUID> profileIds = online.stream().map(HireDriverProfile::getId).collect(Collectors.toSet());
        Set<UUID> blocked = blockedDateRepository
                .findByProfileIdInAndBlockDate(profileIds, tripDate).stream()
                .map(HireDriverBlockedDate::getProfileId)
                .collect(Collectors.toSet());
        return online.stream()
                .filter(p -> !blocked.contains(p.getId()))
                .map(this::toPublicCard)
                .toList();
    }

    @Transactional(readOnly = true)
    public Optional<HireDriverPublicCard> publicCard(UUID userId) {
        return profileRepository.findByUserId(userId)
                .filter(p -> p.getApprovalStatus() == HireDriverApprovalStatus.APPROVED)
                .map(this::toPublicCard);
    }

    @Transactional(readOnly = true)
    public Map<UUID, HireDriverPublicCard> publicCards(Collection<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, HireDriverPublicCard> out = new LinkedHashMap<>();
        for (UUID userId : userIds) {
            profileRepository.findByUserId(userId).ifPresent(p -> out.put(userId, toPublicCard(p)));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public Map<UUID, HireDriverBuyerAssignedCard> buyerAssignedCards(Collection<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, HireDriverBuyerAssignedCard> out = new LinkedHashMap<>();
        for (UUID userId : userIds) {
            profileRepository.findByUserId(userId).ifPresent(p -> {
                String phone = userRepository.findById(userId).map(User::getPhone).orElse(null);
                out.put(userId, toBuyerAssignedCard(p, phone));
            });
        }
        return out;
    }

  private HireDriverProfile requireApprovedProfile(UUID userId) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        if (profile.getApprovalStatus() != HireDriverApprovalStatus.APPROVED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Driver profile not approved yet");
        }
        return profile;
    }

    private List<HireDriverBlockedDate> blockedRows(UUID profileId) {
        return blockedDateRepository.findByProfileIdOrderByBlockDateAsc(profileId);
    }

    private HireDriverPublicCard toPublicCard(HireDriverProfile p) {
        return HireDriverPublicCard.builder()
                .userId(p.getUserId())
                .displayName(p.getDisplayName())
                .displayRating(p.getDisplayRating())
                .ratePerDay(p.getRatePerDay())
                .ratePerHour(p.getRatePerHour())
                .ratePer6Hours(p.getRatePer6Hours())
                .ratePer12Hours(p.getRatePer12Hours())
                .rateNightStayPerDay(p.getRateNightStayPerDay())
                .rateNightPerHour(p.getRateNightPerHour())
                .serviceCharge(p.getServiceCharge())
                .experienceYears(p.getExperienceYears())
                .experienceNotes(p.getExperienceNotes())
                .online(p.isOnlineStatus())
                .haltingAvailable(p.isHaltingAvailable())
                .homeTownId(p.getTownId())
                .build();
    }

    private HireDriverBuyerAssignedCard toBuyerAssignedCard(HireDriverProfile p, String phone) {
        HireDriverPublicCard base = toPublicCard(p);
        return HireDriverBuyerAssignedCard.builder()
                .userId(base.getUserId())
                .displayName(base.getDisplayName())
                .displayRating(base.getDisplayRating())
                .ratePerDay(base.getRatePerDay())
                .ratePerHour(base.getRatePerHour())
                .ratePer6Hours(base.getRatePer6Hours())
                .ratePer12Hours(base.getRatePer12Hours())
                .rateNightStayPerDay(base.getRateNightStayPerDay())
                .rateNightPerHour(base.getRateNightPerHour())
                .serviceCharge(base.getServiceCharge())
                .experienceYears(base.getExperienceYears())
                .experienceNotes(base.getExperienceNotes())
                .online(base.isOnline())
                .haltingAvailable(base.isHaltingAvailable())
                .phone(phone)
                .aadhaarLast4(last4Digits(p.getAadhaarNumber()))
                .drivingLicenseLast4(last4Digits(p.getDrivingLicenseNumber()))
                .build();
    }

    private HireDriverProfileResponse toResponse(HireDriverProfile profile, User user, List<HireDriverBlockedDate> blockedRows) {
        String phone = user == null ? null : user.getPhone();
        List<LocalDate> blocked = blockedRows.stream().map(HireDriverBlockedDate::getBlockDate).toList();
        List<HireDriverBlockedDateView> blockedDetails = blockedRows.stream()
                .map(row -> HireDriverBlockedDateView.builder()
                        .date(row.getBlockDate())
                        .source(row.getBlockSource() == null ? "MANUAL" : row.getBlockSource())
                        .bookingOrderId(row.getBookingOrderId())
                        .build())
                .toList();
        TownPlatformClient.DriverHirePlatformConfig sub = townPlatformClient.resolveDriverSubscription(profile.getTownId());
        TownPlatformClient.DriverHireDutyPolicy duty = townPlatformClient.resolveDriverHireDutyPolicy(profile.getTownId());
        var refundPending = securityDepositRefundRepository.findFirstByUserIdAndStatus(
                profile.getUserId(), HireDriverSecurityDepositRefundStatus.REQUESTED);
        return HireDriverProfileResponse.builder()
                .id(profile.getId())
                .userId(profile.getUserId())
                .townId(profile.getTownId())
                .phone(phone)
                .displayName(profile.getDisplayName())
                .emergencyContactName(profile.getEmergencyContactName())
                .emergencyContactPhone(profile.getEmergencyContactPhone())
                .aadhaarMasked(maskAadhaar(profile.getAadhaarNumber()))
                .drivingLicenseNumber(profile.getDrivingLicenseNumber())
                .drivingLicenseValidUntil(profile.getDrivingLicenseValidUntil())
                .aadhaarMediaId(profile.getAadhaarMediaId())
                .drivingLicenseMediaId(profile.getDrivingLicenseMediaId())
                .subscriptionPlan(profile.getSubscriptionPlan())
                .subscriptionStatus(profile.getSubscriptionStatus())
                .subscriptionValidUntil(profile.getSubscriptionValidUntil())
                .perRideFeeAcknowledgedAt(profile.getPerRideFeeAcknowledgedAt())
                .perRideFeeAckPlan(profile.getPerRideFeeAckPlan())
                .subscriptionMonthlyAmount(sub.getMonthlySubscriptionAmount())
                .subscriptionYearlyAmount(sub.getYearlySubscriptionAmount())
                .subscriptionModeEnabled(sub.isSubscriptionModeEnabled())
                .acceptCreditsBalance(acceptWalletService.balance(profile.getUserId()))
                .approvalStatus(profile.getApprovalStatus().name())
                .accountStatus(accountStatusLabel(user))
                .rejectionReason(profile.getRejectionReason())
                .updatedAt(profile.getUpdatedAt())
                .onlineStatus(profile.isOnlineStatus())
                .displayRating(profile.getDisplayRating())
                .ratePerDay(profile.getRatePerDay())
                .ratePerHour(profile.getRatePerHour())
                .ratePer6Hours(profile.getRatePer6Hours())
                .ratePer12Hours(profile.getRatePer12Hours())
                .rateNightStayPerDay(profile.getRateNightStayPerDay())
                .rateNightPerHour(profile.getRateNightPerHour())
                .serviceCharge(profile.getServiceCharge())
                .experienceYears(profile.getExperienceYears())
                .experienceNotes(profile.getExperienceNotes())
                .blockedDates(blocked)
                .blockedDateDetails(blockedDetails)
                .haltingAvailable(profile.isHaltingAvailable())
                .securityDepositBalance(
                        profile.getSecurityDepositBalance() == null
                                ? BigDecimal.ZERO
                                : profile.getSecurityDepositBalance())
                .securityDepositRequired(duty.getSecurityDepositAmount())
                .securityDepositRefundStatus(refundPending.map(r -> r.getStatus().name()).orElse(null))
                .securityDepositRefundRequestedAt(refundPending.map(r -> r.getRequestedAt()).orElse(null))
                .securityDepositRefundRequestedAmount(
                        refundPending.map(r -> r.getRequestedAmount()).orElse(null))
                .securityDepositRefundPenaltiesDeducted(
                        refundPending.map(r -> r.getPenaltiesDeductedAmount()).orElse(null))
                .securityDepositRefundPenaltyTripCount(
                        refundPending.map(r -> r.getPenaltyTripCount()).orElse(null))
                .noShowPenaltyAmount(duty.getNoShowPenaltyAmount())
                .noShowGraceMinutes(duty.getNoShowGraceMinutes())
                .dutyReminderMinutesBefore(duty.getDutyReminderMinutesBefore())
                .build();
    }

    @Transactional
    public void releaseBookingBlocks(UUID userId, UUID bookingOrderId) {
        if (userId == null || bookingOrderId == null) {
            return;
        }
        HireDriverProfile profile = profileRepository.findByUserId(userId).orElse(null);
        if (profile == null) {
            return;
        }
        blockedDateRepository.deleteByProfileIdAndBookingOrderId(profile.getId(), bookingOrderId);
    }

    private static String accountStatusLabel(User user) {
        if (user == null) {
            return UserStatus.DISABLED.name();
        }
        if (user.getAccountDeletedAt() != null) {
            return "DELETED";
        }
        return user.getStatus().name();
    }

    void expireSubscriptionIfNeeded(HireDriverProfile profile) {
        if (profile == null || !subscriptionModeEnabled(profile.getTownId())) {
            return;
        }
        if (!"ACTIVE".equals(profile.getSubscriptionStatus())) {
            return;
        }
        Instant until = profile.getSubscriptionValidUntil();
        if (until != null && until.isAfter(Instant.now())) {
            return;
        }
        profile.setSubscriptionStatus("EXPIRED");
        profile.setOnlineStatus(false);
        profileRepository.save(profile);
    }

    static boolean hasActiveSubscription(HireDriverProfile profile) {
        if (profile == null || !"ACTIVE".equals(profile.getSubscriptionStatus())) {
            return false;
        }
        Instant until = profile.getSubscriptionValidUntil();
        return until != null && until.isAfter(Instant.now());
    }

    boolean subscriptionModeEnabled(UUID townId) {
        return townPlatformClient.resolveDriverHireSubscriptionModeEnabled(townId);
    }

    private void applyComplimentarySubscriptionIfModeOff(HireDriverProfile profile) {
        if (profile == null || subscriptionModeEnabled(profile.getTownId())) {
            return;
        }
        profile.setSubscriptionStatus("ACTIVE");
        profile.setSubscriptionValidUntil(COMPLIMENTARY_SUBSCRIPTION_UNTIL);
    }

    private static String maskAadhaar(String raw) {
        if (raw == null || raw.length() < 4) {
            return "****";
        }
        return "XXXXXXXX" + raw.substring(raw.length() - 4);
    }

    private static String last4Digits(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "****";
        }
        String digits = raw.replaceAll("\\D", "");
        if (digits.length() < 4) {
            return "****";
        }
        return digits.substring(digits.length() - 4);
    }

    private static BigDecimal scale(BigDecimal value) {
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal rateOrZero(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }

    private static String normalizePlan(String plan) {
        if (plan == null) {
            return "MONTHLY";
        }
        String p = plan.trim().toUpperCase();
        return "YEARLY".equals(p) ? "YEARLY" : "MONTHLY";
    }

    private static String normalizeAckPlan(String plan) {
        if (plan == null || plan.isBlank()) {
            return "MONTHLY";
        }
        String trimmed = plan.trim();
        if (HireDriverSecurityDepositTopUpPurchaseService.DEPOSIT_TERMS_ACK_PLAN.equalsIgnoreCase(trimmed)) {
            return HireDriverSecurityDepositTopUpPurchaseService.DEPOSIT_TERMS_ACK_PLAN;
        }
        if (trimmed.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) {
            return trimmed.toLowerCase();
        }
        return normalizePlan(trimmed);
    }

    @Transactional
    public void applyRatingAggregate(UUID userId, ApplyHireDriverRatingAggregateRequest request) {
        if (userId == null || request == null || request.getRatingScore() == null) {
            return;
        }
        HireDriverProfile profile = profileRepository.findByUserId(userId).orElse(null);
        if (profile == null) {
            return;
        }
        BigDecimal score = request.getRatingScore().setScale(2, RoundingMode.HALF_UP);
        if (score.compareTo(BigDecimal.ONE) < 0) {
            score = BigDecimal.ONE.setScale(2, RoundingMode.HALF_UP);
        }
        if (score.compareTo(BigDecimal.valueOf(5)) > 0) {
            score = BigDecimal.valueOf(5).setScale(2, RoundingMode.HALF_UP);
        }
        profile.setDisplayRating(score);
        profileRepository.save(profile);
    }

    static LocalDate requireDlValidUntil(LocalDate date) {
        if (date == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Driving licence valid-to date required");
        }
        LocalDate today = LocalDate.now(IST);
        if (date.isBefore(today)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Driving licence valid-to date cannot be in the past");
        }
        return date;
    }
}