package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.AdminAuditClient;
import com.hyperlocalmart.user.client.NotificationClient;
import com.hyperlocalmart.user.client.TownPlatformClient;
import com.hyperlocalmart.user.dto.request.ApplyServiceTechnicianRatingAggregateRequest;
import com.hyperlocalmart.user.dto.request.CreateServiceTechnicianAdminRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianApplyRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianApprovalRequest;
import com.hyperlocalmart.user.dto.request.UpdateServiceTechnicianAdminRequest;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianAvailableCard;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianProfileResponse;
import com.hyperlocalmart.user.entity.*;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianRegisterOtpVerifyResponse;
import com.hyperlocalmart.user.repository.RoleRepository;
import com.hyperlocalmart.user.repository.ServiceTechnicianProfileRepository;
import com.hyperlocalmart.user.repository.ServiceTechnicianRegisterChallengeRepository;
import com.hyperlocalmart.user.repository.ServiceTechnicianSecurityDepositRefundRequestRepository;
import com.hyperlocalmart.user.repository.UserRepository;
import com.hyperlocalmart.user.repository.UserRoleRepository;
import com.hyperlocalmart.user.security.HireDriverRegisterRateLimiter;
import com.hyperlocalmart.user.sms.PhoneNumberSupport;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ServiceTechnicianService {

    private static final long REGISTER_CHALLENGE_MINUTES = 45;

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final UserRoleRepository userRoleRepository;
    private final ServiceTechnicianProfileRepository profileRepository;
    private final PasswordEncoder passwordEncoder;
    private final TownPlatformClient townPlatformClient;
    private final NotificationClient notificationClient;
    private final AdminAuditClient adminAuditClient;
    private final PhoneOtpService phoneOtpService;
    private final ServiceTechnicianRegisterChallengeRepository registerChallengeRepository;
    private final HireDriverRegisterRateLimiter registerRateLimiter;
    private final ServiceTechnicianSecurityDepositRefundRequestRepository securityDepositRefundRepository;

    @Transactional
    public void requestRegisterOtp(String phoneRaw) {
        registerRateLimiter.check(phoneRaw);
        String phone = PhoneNumberSupport.normalizePhone(phoneRaw);
        ensureNoExistingTechnicianApplicationForPhone(phone);
        phoneOtpService.issueAndSend(phone, PhoneOtpPurpose.SERVICE_TECHNICIAN_REGISTER, null);
    }

    @Transactional
    public ServiceTechnicianRegisterOtpVerifyResponse verifyRegisterOtp(String phoneRaw, String otp) {
        registerRateLimiter.check(phoneRaw);
        String phone = PhoneNumberSupport.normalizePhone(phoneRaw);
        ensureNoExistingTechnicianApplicationForPhone(phone);
        phoneOtpService.verifyForPurpose(phone, PhoneOtpPurpose.SERVICE_TECHNICIAN_REGISTER, otp);

        Instant expiresAt = Instant.now().plus(REGISTER_CHALLENGE_MINUTES, ChronoUnit.MINUTES);
        ServiceTechnicianRegisterChallenge challenge = ServiceTechnicianRegisterChallenge.builder()
                .phone(phone)
                .expiresAt(expiresAt)
                .build();
        registerChallengeRepository.save(challenge);

        return ServiceTechnicianRegisterOtpVerifyResponse.builder()
                .registerChallengeId(challenge.getId())
                .validForMinutes(REGISTER_CHALLENGE_MINUTES)
                .build();
    }

    @Transactional
    public ServiceTechnicianProfileResponse adminCreate(UUID actorId, CreateServiceTechnicianAdminRequest request) {
        User user = resolveOrCreateUser(request);
        if (user.getStatus() == UserStatus.DISABLED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Account is disabled");
        }
        if (profileRepository.existsByUserId(user.getId())) {
            throw new BusinessException(ErrorCode.CONFLICT, "User already has a service technician profile");
        }

        String aadhaar = requireAadhaar(request.getAadhaarNumber());
        if (profileRepository.existsByAadhaarNumber(aadhaar)) {
            throw new BusinessException(ErrorCode.CONFLICT, "This Aadhaar is already on a technician profile");
        }

        PayoutDetails payout = parsePayout(
                request.getBankAccount(), request.getIfsc(), request.getUpiPhone(), request.getUpiApps());
        List<String> skills = ServiceTechnicianSkill.normalizeDistinct(request.getSkills());
        Role technicianRole = roleRepository.findByName(RoleName.SERVICE_TECHNICIAN)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "SERVICE_TECHNICIAN role missing"));

        if (!hasRole(user, RoleName.SERVICE_TECHNICIAN)) {
            user.getUserRoles().add(UserRole.builder().user(user).role(technicianRole).build());
        }
        if (!StringUtils.hasText(user.getFirstName())) {
            user.setFirstName(request.getDisplayName().trim());
        }
        if (user.getDefaultTownId() == null) {
            user.setDefaultTownId(request.getTownId());
        }

        ServiceTechnicianProfile profile = ServiceTechnicianProfile.builder()
                .userId(user.getId())
                .townId(request.getTownId())
                .displayName(request.getDisplayName().trim())
                .phoneSnapshot(user.getPhone())
                .aadhaarNumber(aadhaar)
                .bankAccount(payout.bankAccount())
                .ifsc(payout.ifsc())
                .upiPhone(payout.upiPhone())
                .upiApps(payout.upiApps())
                .approvalStatus(ServiceTechnicianApprovalStatus.PENDING)
                .appliedVia("ADMIN")
                .onlineStatus(false)
                .skills(skills)
                .build();
        profile.setCreatedBy(actorId);
        profile.setUpdatedBy(actorId);

        userRepository.save(user);
        profileRepository.save(profile);
        notifyStaffOfApplication(profile);
        return toResponse(profile, user.getPhone(), true);
    }

    @Transactional
    public ServiceTechnicianProfileResponse apply(ServiceTechnicianApplyRequest request) {
        registerRateLimiter.check(request.getPhone());
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        assertApplyPhoneVerified(request, phone);

        CreateServiceTechnicianAdminRequest create = new CreateServiceTechnicianAdminRequest();
        create.setPhone(request.getPhone());
        create.setPassword(request.getPassword());
        create.setTownId(request.getTownId());
        create.setDisplayName(request.getDisplayName());
        create.setSkills(request.getSkills());
        create.setAadhaarNumber(request.getAadhaarNumber());
        create.setBankAccount(request.getBankAccount());
        create.setIfsc(request.getIfsc());
        create.setUpiPhone(request.getUpiPhone());
        create.setUpiApps(request.getUpiApps());
        userRepository.findWithRolesByPhone(phone).ifPresent(existing -> {
            if (existing.getPasswordHash() == null
                    || !passwordEncoder.matches(request.getPassword(), existing.getPasswordHash())) {
                throw new BusinessException(
                        ErrorCode.UNAUTHORIZED, "Wrong password for this mobile. Use your existing login password.");
            }
        });
        User user = resolveOrCreateUser(create);
        if (user.getStatus() == UserStatus.DISABLED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Account is disabled");
        }
        if (profileRepository.existsByUserId(user.getId())) {
            throw new BusinessException(ErrorCode.CONFLICT, "This phone already has a technician application");
        }
        String aadhaar = requireAadhaar(request.getAadhaarNumber());
        if (profileRepository.existsByAadhaarNumber(aadhaar)) {
            throw new BusinessException(ErrorCode.CONFLICT, "This Aadhaar is already on a technician profile");
        }
        PayoutDetails payout = parsePayout(
                request.getBankAccount(), request.getIfsc(), request.getUpiPhone(), request.getUpiApps());
        List<String> skills = ServiceTechnicianSkill.normalizeDistinct(request.getSkills());
        Role technicianRole = roleRepository.findByName(RoleName.SERVICE_TECHNICIAN)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "SERVICE_TECHNICIAN role missing"));
        if (!hasRole(user, RoleName.SERVICE_TECHNICIAN)) {
            user.getUserRoles().add(UserRole.builder().user(user).role(technicianRole).build());
        }
        if (!StringUtils.hasText(user.getFirstName())) {
            user.setFirstName(request.getDisplayName().trim());
        }
        if (user.getDefaultTownId() == null) {
            user.setDefaultTownId(request.getTownId());
        }
        ServiceTechnicianProfile profile = ServiceTechnicianProfile.builder()
                .userId(user.getId())
                .townId(request.getTownId())
                .displayName(request.getDisplayName().trim())
                .phoneSnapshot(user.getPhone())
                .aadhaarNumber(aadhaar)
                .bankAccount(payout.bankAccount())
                .ifsc(payout.ifsc())
                .upiPhone(payout.upiPhone())
                .upiApps(payout.upiApps())
                .addressText(blankToNull(request.getAddressText()))
                .approvalStatus(ServiceTechnicianApprovalStatus.PENDING)
                .appliedVia("SELF")
                .onlineStatus(false)
                .skills(skills)
                .build();
        profile.setCreatedBy(user.getId());
        profile.setUpdatedBy(user.getId());
        if (user.getPhoneVerifiedAt() == null) {
            user.setPhoneVerifiedAt(Instant.now());
        }
        userRepository.save(user);
        profileRepository.save(profile);
        notifyStaffOfApplication(profile);
        return toResponse(profile, user.getPhone(), false);
    }

    @Transactional
    public ServiceTechnicianProfileResponse adminUpdate(
            UUID profileId, UUID actorId, UpdateServiceTechnicianAdminRequest request) {
        ServiceTechnicianProfile profile = profileRepository.findById(profileId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician not found"));
        User actor = userRepository.findWithRolesById(actorId)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "Login required"));
        if (!hasRole(actor, RoleName.SUPER_ADMIN)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Only app admin can edit technician skills");
        }

        User user = userRepository.findById(profile.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        Map<String, Object> beforeSnapshot = technicianAuditSnapshot(profile, user.getPhone());
        List<String> changeLines = new ArrayList<>();

        if (StringUtils.hasText(request.getPhone())) {
            String nextPhone = PhoneNumberSupport.normalizePhone(request.getPhone());
            String prevPhone = user.getPhone();
            if (!nextPhone.equals(prevPhone)) {
                userRepository.findByPhone(nextPhone).ifPresent(other -> {
                    if (!other.getId().equals(user.getId())) {
                        throw new BusinessException(ErrorCode.CONFLICT, "This mobile is already on another account");
                    }
                });
                changeLines.add("Login mobile: " + prevPhone + " → " + nextPhone);
                user.setPhone(nextPhone);
                profile.setPhoneSnapshot(nextPhone);
            }
        }

        if (StringUtils.hasText(request.getDisplayName())) {
            String next = request.getDisplayName().trim();
            String prev = profile.getDisplayName();
            if (!next.equals(prev)) {
                changeLines.add("Display name: " + dash(prev) + " → " + next);
                profile.setDisplayName(next);
            }
        }
        if (request.getTownId() != null && !request.getTownId().equals(profile.getTownId())) {
            changeLines.add("Town: " + profile.getTownId() + " → " + request.getTownId());
            profile.setTownId(request.getTownId());
        }
        if (request.getAddressText() != null) {
            String next = blankToNull(request.getAddressText());
            String prev = blankToNull(profile.getAddressText());
            if ((next == null && prev != null) || (next != null && !next.equals(prev))) {
                changeLines.add("Address: " + dash(prev) + " → " + dash(next));
                profile.setAddressText(next);
            }
        }
        if (request.getSkills() != null) {
            List<String> nextSkills = ServiceTechnicianSkill.normalizeDistinct(request.getSkills());
            List<String> prevSkills = profile.getSkills() == null ? List.of() : profile.getSkills();
            if (!prevSkills.equals(nextSkills)) {
                changeLines.add(
                        "Skills: " + formatSkillsForAudit(prevSkills) + " → " + formatSkillsForAudit(nextSkills));
                profile.setSkills(nextSkills);
            }
        }
        if (StringUtils.hasText(request.getAadhaarNumber())) {
            String aadhaar = requireAadhaar(request.getAadhaarNumber());
            if (!aadhaar.equals(profile.getAadhaarNumber())) {
                if (profileRepository.existsByAadhaarNumber(aadhaar)) {
                    throw new BusinessException(ErrorCode.CONFLICT, "This Aadhaar is already on a technician profile");
                }
                changeLines.add(
                        "Aadhaar: "
                                + dash(maskAadhaar(profile.getAadhaarNumber()))
                                + " → "
                                + dash(maskAadhaar(aadhaar)));
                profile.setAadhaarNumber(aadhaar);
            }
        }
        if (request.getBankAccount() != null || request.getIfsc() != null
                || request.getUpiPhone() != null || request.getUpiApps() != null) {
            PayoutDetails payout = parsePayout(
                    request.getBankAccount() != null ? request.getBankAccount() : profile.getBankAccount(),
                    request.getIfsc() != null ? request.getIfsc() : profile.getIfsc(),
                    request.getUpiPhone() != null ? request.getUpiPhone() : profile.getUpiPhone(),
                    request.getUpiApps() != null ? request.getUpiApps() : profile.getUpiApps());
            String prevPayout = formatPayoutForAudit(profile);
            profile.setBankAccount(payout.bankAccount());
            profile.setIfsc(payout.ifsc());
            profile.setUpiPhone(payout.upiPhone());
            profile.setUpiApps(payout.upiApps());
            String nextPayout = formatPayoutForAudit(profile);
            if (!prevPayout.equals(nextPayout)) {
                changeLines.add("Payout: " + dash(prevPayout) + " → " + dash(nextPayout));
            }
        }

        profile.setUpdatedBy(actorId);
        profileRepository.save(profile);

        if (changeLines.stream().anyMatch(line -> line.startsWith("Town:"))) {
            user.setDefaultTownId(profile.getTownId());
        }
        if (changeLines.stream().anyMatch(line -> line.startsWith("Login mobile:"))
                || changeLines.stream().anyMatch(line -> line.startsWith("Town:"))) {
            userRepository.save(user);
        }
        if (!changeLines.isEmpty()) {
            recordTechnicianProfileUpdate(profile, user, actorId, actor, beforeSnapshot, changeLines);
        }
        return toResponse(profile, user.getPhone(), true);
    }

    @Transactional
    public ServiceTechnicianProfileResponse moderateApproval(
            UUID profileId, UUID actorId, Collection<String> roles, ServiceTechnicianApprovalRequest request) {
        ServiceTechnicianProfile profile = profileRepository.findById(profileId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician not found"));
        boolean superAdmin = hasRoleName(roles, RoleName.SUPER_ADMIN);
        boolean hubAdmin = hasRoleName(roles, RoleName.HUB_ADMIN);
        if (hubAdmin && !superAdmin) {
            if (!townPlatformClient.getHomeServicesPlatform().isHubTechnicianApprovalEnabled()) {
                throw new BusinessException(
                        ErrorCode.FORBIDDEN, "App admin has not enabled hub approval for technician applications");
            }
            User actor = userRepository.findById(actorId)
                    .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "Login required"));
            if (actor.getDefaultTownId() != null && !actor.getDefaultTownId().equals(profile.getTownId())) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "This application is not for your town");
            }
        }

        ServiceTechnicianApprovalStatus status = parseApprovalStatus(request.getApprovalStatus());
        String comment = blankToNull(request.getComment());
        if (comment == null) {
            comment = blankToNull(request.getRejectionReason());
        }
        String previousStatus = profile.getApprovalStatus() == null ? "PENDING" : profile.getApprovalStatus().name();
        String previousReason = profile.getRejectionReason();
        if (status == ServiceTechnicianApprovalStatus.APPROVED) {
            profile.setApprovalStatus(ServiceTechnicianApprovalStatus.APPROVED);
            profile.setRejectionReason(comment);
            profile.setOnlineStatus(false);
        } else if (status == ServiceTechnicianApprovalStatus.REJECTED) {
            if (comment == null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Add a comment when rejecting");
            }
            profile.setApprovalStatus(ServiceTechnicianApprovalStatus.REJECTED);
            profile.setRejectionReason(comment);
            profile.setOnlineStatus(false);
        } else {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Approval must be APPROVED or REJECTED");
        }
        String actorRole = superAdmin ? "SUPER_ADMIN" : hubAdmin ? "HUB_ADMIN" : "ADMIN";
        profile.setLastModeratedByRole(actorRole);
        profile.setUpdatedBy(actorId);
        profileRepository.save(profile);

        User actor = userRepository.findById(actorId).orElse(null);
        recordTechnicianDecision(profile, actorId, actorRole, actor, previousStatus, previousReason, comment);

        User user = userRepository.findById(profile.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        return toResponse(profile, user.getPhone(), true);
    }

    private void recordTechnicianDecision(
            ServiceTechnicianProfile profile,
            UUID actorId,
            String actorRole,
            User actor,
            String previousStatus,
            String previousReason,
            String comment) {
        String nextStatus = profile.getApprovalStatus().name();
        String roleLabel = "HUB_ADMIN".equals(actorRole) ? "Town Hub Admin" : "App admin";
        String actorName = actorDisplayName(actor);
        List<String> lines = new ArrayList<>();
        lines.add("Status: " + titleStatus(previousStatus) + " → " + titleStatus(nextStatus));
        if (comment != null || previousReason != null) {
            lines.add("Reason: " + dash(previousReason) + " → " + dash(comment));
        }
        lines.add("By: " + roleLabel);
        Map<String, Object> before = new LinkedHashMap<>();
        before.put("displayName", profile.getDisplayName());
        before.put("approvalStatus", previousStatus);
        before.put("rejectionReason", previousReason);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("displayName", profile.getDisplayName());
        after.put("approvalStatus", nextStatus);
        after.put("rejectionReason", comment);
        after.put("moderatedByRole", actorRole);
        after.put("moderatedByName", actorName);
        String action = "APPROVED".equals(nextStatus) ? "APPROVE_TECHNICIAN" : "REJECT_TECHNICIAN";
        String summary = ("APPROVED".equals(nextStatus) ? "Approved " : "Rejected ") + profile.getDisplayName();
        adminAuditClient.record(
                "home-services-technicians",
                action,
                summary,
                actorId,
                actorRole,
                actorName,
                profile.getTownId(),
                "SERVICE_TECHNICIAN",
                profile.getId(),
                before,
                after,
                lines);
    }

    private void recordTechnicianProfileUpdate(
            ServiceTechnicianProfile profile,
            User user,
            UUID actorId,
            User actor,
            Map<String, Object> beforeSnapshot,
            List<String> changeLines) {
        Map<String, Object> afterSnapshot = technicianAuditSnapshot(profile, user.getPhone());
        String actorName = actorDisplayName(actor);
        changeLines.add("By: App admin");
        adminAuditClient.record(
                "home-services-technicians",
                "UPDATE_TECHNICIAN",
                "Updated " + profile.getDisplayName(),
                actorId,
                "SUPER_ADMIN",
                actorName,
                profile.getTownId(),
                "SERVICE_TECHNICIAN",
                profile.getId(),
                beforeSnapshot,
                afterSnapshot,
                changeLines);
    }

    private static Map<String, Object> technicianAuditSnapshot(ServiceTechnicianProfile profile, String loginPhone) {
        Map<String, Object> snap = new LinkedHashMap<>();
        snap.put("displayName", profile.getDisplayName());
        snap.put("phone", loginPhone);
        snap.put("townId", profile.getTownId() == null ? null : profile.getTownId().toString());
        snap.put("approvalStatus", profile.getApprovalStatus() == null ? null : profile.getApprovalStatus().name());
        snap.put("skills", profile.getSkills() == null ? List.of() : profile.getSkills());
        snap.put("aadhaarMasked", maskAadhaar(profile.getAadhaarNumber()));
        snap.put("payout", formatPayoutForAudit(profile));
        snap.put("addressText", blankToNull(profile.getAddressText()));
        return snap;
    }

    private static String formatSkillsForAudit(List<String> skills) {
        if (skills == null || skills.isEmpty()) {
            return "—";
        }
        return String.join(", ", skills);
    }

    private static String formatPayoutForAudit(ServiceTechnicianProfile profile) {
        List<String> bits = new ArrayList<>();
        if (StringUtils.hasText(profile.getUpiPhone())) {
            String apps = profile.getUpiApps() == null
                    ? ""
                    : String.join(", ", profile.getUpiApps());
            bits.add(apps.isBlank() ? "UPI " + profile.getUpiPhone() : "UPI " + profile.getUpiPhone() + " · " + apps);
        }
        if (StringUtils.hasText(profile.getBankAccount())) {
            String bank = maskBankAccount(profile.getBankAccount());
            bits.add(StringUtils.hasText(profile.getIfsc()) ? "Bank " + bank + " · " + profile.getIfsc() : "Bank " + bank);
        }
        if (bits.isEmpty()) {
            return "";
        }
        return String.join(" · ", bits);
    }

    private static String actorDisplayName(User actor) {
        if (actor == null) {
            return null;
        }
        String name = ((actor.getFirstName() == null ? "" : actor.getFirstName().trim()) + " "
                + (actor.getLastName() == null ? "" : actor.getLastName().trim())).trim();
        if (!name.isEmpty()) {
            return name;
        }
        return actor.getPhone();
    }

    private static String titleStatus(String raw) {
        if (raw == null || raw.isBlank()) {
            return "Pending";
        }
        String value = raw.trim().toLowerCase();
        return Character.toUpperCase(value.charAt(0)) + value.substring(1);
    }

    private static String dash(String value) {
        return value == null || value.isBlank() ? "—" : value.trim();
    }

    @Transactional(readOnly = true)
    public List<ServiceTechnicianProfileResponse> adminList(UUID townId, UUID actorId, Collection<String> roles) {
        UUID scopedTown = townId;
        if (hasRoleName(roles, RoleName.HUB_ADMIN) && !hasRoleName(roles, RoleName.SUPER_ADMIN) && actorId != null) {
            User actor = userRepository.findById(actorId).orElse(null);
            if (actor != null && actor.getDefaultTownId() != null) {
                scopedTown = actor.getDefaultTownId();
            }
        }
        List<ServiceTechnicianProfile> rows;
        if (scopedTown == null) {
            rows = profileRepository.findAll().stream()
                    .sorted(Comparator.comparing(ServiceTechnicianProfile::getDisplayName))
                    .toList();
        } else {
            rows = profileRepository.findByTownIdOrderByDisplayNameAsc(scopedTown);
        }
        return rows.stream()
                .map(p -> {
                    String phone = userRepository.findById(p.getUserId()).map(User::getPhone).orElse(null);
                    return toResponse(p, phone, true);
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public ServiceTechnicianAvailableCard cardByUserId(UUID userId) {
        ServiceTechnicianProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found"));
        String phone = userRepository.findById(userId).map(User::getPhone).orElse(null);
        return toAvailableCard(profile, phone);
    }

    @Transactional(readOnly = true)
    public ServiceTechnicianProfileResponse me(UUID userId) {
        ServiceTechnicianProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found"));
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        return toResponse(profile, user.getPhone(), false);
    }

    @Transactional
    public ServiceTechnicianProfileResponse setOnline(UUID userId, boolean online) {
        ServiceTechnicianProfile profile = requireApprovedProfile(userId);
        profile.setOnlineStatus(online);
        profile.setUpdatedBy(userId);
        profileRepository.save(profile);
        User user = userRepository.findById(userId).orElseThrow();
        return toResponse(profile, user.getPhone(), false);
    }

    @Transactional
    public void applyRatingAggregate(UUID userId, ApplyServiceTechnicianRatingAggregateRequest request) {
        if (request == null || request.getRatingScore() == null || request.getRatingCount() == null) {
            return;
        }
        ServiceTechnicianProfile profile = profileRepository.findByUserId(userId).orElse(null);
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
        profile.setRatingCount(Math.max(0, request.getRatingCount()));
        profileRepository.save(profile);
    }

    @Transactional(readOnly = true)
    public List<ServiceTechnicianAvailableCard> available(UUID townId, String skillRaw) {
        if (townId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "townId is required");
        }
        String skill = normalizeSkillFilter(skillRaw);
        return profileRepository.findAvailableInTown(townId).stream()
                .filter(p -> p.getSkills() != null && p.getSkills().contains(skill))
                .map(this::toAvailableCard)
                .toList();
    }

    private void ensureNoExistingTechnicianApplicationForPhone(String phone) {
        userRepository.findWithRolesByPhone(phone).ifPresent(user -> {
            if (profileRepository.existsByUserId(user.getId())) {
                throw new BusinessException(ErrorCode.CONFLICT, "This phone already has a technician application");
            }
        });
    }

    private void assertApplyPhoneVerified(ServiceTechnicianApplyRequest request, String phone) {
        if (request.getRegisterChallengeId() != null) {
            consumeRegisterChallenge(request.getRegisterChallengeId(), phone);
            return;
        }
        if (StringUtils.hasText(request.getOtp())) {
            phoneOtpService.verifyForPurpose(phone, PhoneOtpPurpose.SERVICE_TECHNICIAN_REGISTER, request.getOtp());
            return;
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Verify your phone with OTP before submitting");
    }

    private void consumeRegisterChallenge(UUID challengeId, String phone) {
        ServiceTechnicianRegisterChallenge challenge = registerChallengeRepository.findById(challengeId)
                .orElseThrow(() -> new BusinessException(
                        ErrorCode.VALIDATION_ERROR, "Phone verification expired — verify OTP again"));
        if (!challenge.getPhone().equals(phone)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Phone verification does not match");
        }
        if (!challenge.isUsable()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Phone verification expired — verify OTP again");
        }
        challenge.setUsedAt(Instant.now());
        registerChallengeRepository.save(challenge);
    }

    private User resolveOrCreateUser(CreateServiceTechnicianAdminRequest request) {
        if (request.getUserId() != null) {
            return userRepository.findWithRolesById(request.getUserId())
                    .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        }
        if (!StringUtils.hasText(request.getPhone())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "userId or phone is required");
        }
        String phone = PhoneNumberSupport.normalizePhone(request.getPhone());
        return userRepository.findWithRolesByPhone(phone).orElseGet(() -> createTechnicianUser(request, phone));
    }

    private User createTechnicianUser(CreateServiceTechnicianAdminRequest request, String phone) {
        if (!StringUtils.hasText(request.getPassword()) || request.getPassword().trim().length() < 8) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Password is required to create a new login");
        }
        Role buyerRole = roleRepository.findByName(RoleName.BUYER)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "BUYER role missing"));
        User user = User.builder()
                .phone(phone)
                .passwordHash(passwordEncoder.encode(request.getPassword().trim()))
                .firstName(request.getDisplayName().trim())
                .status(UserStatus.ACTIVE)
                .phoneVerifiedAt(Instant.now())
                .defaultTownId(request.getTownId())
                .build();
        user.getUserRoles().add(UserRole.builder().user(user).role(buyerRole).build());
        return userRepository.save(user);
    }

    private static String requireAadhaar(String raw) {
        String value = raw == null ? "" : raw.trim();
        if (!value.matches("^[0-9]{12}$")) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Aadhaar must be 12 digits");
        }
        return value;
    }

    private static PayoutDetails parsePayout(String bankRaw, String ifscRaw, String upiPhoneRaw, List<String> upiAppsRaw) {
        String bankAccount = optionalBankAccount(bankRaw);
        String ifsc = optionalIfsc(ifscRaw);
        if ((bankAccount == null) != (ifsc == null)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Enter both bank account and IFSC, or leave both blank");
        }
        String upiPhone = optionalUpiPhone(upiPhoneRaw);
        List<String> upiApps = ServiceTechnicianUpiApp.normalizeDistinct(upiAppsRaw);
        if (upiPhone == null && !upiApps.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Enter the UPI phone number");
        }
        if (upiPhone != null && upiApps.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Pick at least one UPI app");
        }
        if (bankAccount == null && upiPhone == null) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Add UPI phone and an app, or bank account and IFSC");
        }
        return new PayoutDetails(bankAccount, ifsc, upiPhone, upiApps);
    }

    private static String optionalBankAccount(String raw) {
        String value = blankToNull(raw);
        if (value == null) {
            return null;
        }
        if (!value.matches("^[0-9]{9,18}$")) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Bank account must be 9 to 18 digits");
        }
        return value;
    }

    private static String optionalIfsc(String raw) {
        String value = blankToNull(raw);
        if (value == null) {
            return null;
        }
        value = value.toUpperCase();
        if (!value.matches("^[A-Z]{4}0[A-Z0-9]{6}$")) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid IFSC");
        }
        return value;
    }

    private static String optionalUpiPhone(String raw) {
        String value = blankToNull(raw);
        if (value == null) {
            return null;
        }
        String digits = value.replaceAll("\\D", "");
        if (digits.length() > 10) {
            digits = digits.substring(digits.length() - 10);
        }
        if (!digits.matches("^[6-9]\\d{9}$")) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "UPI phone must be a 10-digit mobile");
        }
        return digits;
    }

    private record PayoutDetails(String bankAccount, String ifsc, String upiPhone, List<String> upiApps) {}

    private static boolean hasRole(User user, RoleName roleName) {
        return user.getUserRoles().stream()
                .anyMatch(ur -> ur.getRole() != null && ur.getRole().getName() == roleName);
    }

    private static boolean hasRoleName(Collection<String> roles, RoleName roleName) {
        return roles != null && roles.contains(roleName.name());
    }

    private void notifyStaffOfApplication(ServiceTechnicianProfile profile) {
        String skills = profile.getSkills() == null
                ? ""
                : profile.getSkills().stream().collect(Collectors.joining(", "));
        Set<UUID> recipients = new java.util.HashSet<>(
                userRoleRepository.findUserIdsByRoleNames(EnumSet.of(RoleName.SUPER_ADMIN)));
        List<UUID> hubIds = userRoleRepository.findUserIdsByRoleNames(EnumSet.of(RoleName.HUB_ADMIN));
        for (User hub : userRepository.findAllById(hubIds)) {
            if (hub.getDefaultTownId() != null && hub.getDefaultTownId().equals(profile.getTownId())) {
                recipients.add(hub.getId());
            }
        }
        for (User staff : userRepository.findAllById(recipients)) {
            notificationClient.notifyTechnicianApplication(
                    profile.getTownId(),
                    profile.getId(),
                    staff.getId(),
                    staff.getPhone(),
                    profile.getDisplayName(),
                    skills,
                    "town");
        }
    }

    private ServiceTechnicianProfile requireApprovedProfile(UUID userId) {
        ServiceTechnicianProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found"));
        if (profile.getApprovalStatus() != ServiceTechnicianApprovalStatus.APPROVED) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Profile not approved yet");
        }
        return profile;
    }

    private static ServiceTechnicianApprovalStatus parseApprovalStatus(String raw) {
        if (!StringUtils.hasText(raw)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "approvalStatus is required");
        }
        try {
            return ServiceTechnicianApprovalStatus.valueOf(raw.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid approvalStatus");
        }
    }

    private static String normalizeSkillFilter(String skillRaw) {
        if (!StringUtils.hasText(skillRaw)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "skill is required");
        }
        String normalized = skillRaw.trim().toUpperCase();
        try {
            ServiceTechnicianSkill.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unknown skill: " + skillRaw);
        }
        return normalized;
    }

    private ServiceTechnicianAvailableCard toAvailableCard(ServiceTechnicianProfile profile) {
        return toAvailableCard(profile, null);
    }

    private ServiceTechnicianAvailableCard toAvailableCard(ServiceTechnicianProfile profile, String phone) {
        String resolvedPhone = phone != null && !phone.isBlank()
                ? phone.trim()
                : profile.getPhoneSnapshot();
        return ServiceTechnicianAvailableCard.builder()
                .profileId(profile.getId())
                .userId(profile.getUserId())
                .townId(profile.getTownId())
                .displayName(profile.getDisplayName())
                .phone(resolvedPhone)
                .skills(profile.getSkills())
                .displayRating(profile.getDisplayRating())
                .ratingCount(profile.getRatingCount())
                .build();
    }

    private ServiceTechnicianProfileResponse toResponse(
            ServiceTechnicianProfile profile, String phone, boolean revealKyc) {
        var refundPending = securityDepositRefundRepository.findFirstByUserIdAndStatus(
                profile.getUserId(), ServiceTechnicianSecurityDepositRefundStatus.REQUESTED);
        BigDecimal depositBalance = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        return ServiceTechnicianProfileResponse.builder()
                .id(profile.getId())
                .userId(profile.getUserId())
                .townId(profile.getTownId())
                .phone(phone != null ? phone : profile.getPhoneSnapshot())
                .displayName(profile.getDisplayName())
                .aadhaarMasked(maskAadhaar(profile.getAadhaarNumber()))
                .aadhaarNumber(revealKyc ? blankToNull(profile.getAadhaarNumber()) : null)
                .bankAccountMasked(maskBankAccount(profile.getBankAccount()))
                .bankAccount(revealKyc ? blankToNull(profile.getBankAccount()) : null)
                .ifsc(profile.getIfsc())
                .upiPhone(profile.getUpiPhone())
                .upiApps(profile.getUpiApps() == null ? List.of() : profile.getUpiApps())
                .approvalStatus(profile.getApprovalStatus().name())
                .rejectionReason(profile.getRejectionReason())
                .appliedVia(profile.getAppliedVia())
                .addressText(profile.getAddressText())
                .lastModeratedByRole(profile.getLastModeratedByRole())
                .onlineStatus(profile.isOnlineStatus())
                .skills(profile.getSkills())
                .updatedAt(profile.getUpdatedAt())
                .securityDepositBalance(depositBalance)
                .securityDepositRefundStatus(refundPending.map(r -> r.getStatus().name()).orElse(null))
                .securityDepositRefundRequestedAt(refundPending.map(r -> r.getRequestedAt()).orElse(null))
                .securityDepositRefundRequestedAmount(refundPending.map(r -> r.getRequestedAmount()).orElse(null))
                .securityDepositRefundPenaltiesDeducted(
                        refundPending.map(r -> r.getPenaltiesDeductedAmount()).orElse(null))
                .securityDepositRefundPenaltyJobCount(refundPending.map(r -> r.getPenaltyTripCount()).orElse(null))
                .build();
    }

    private static String maskAadhaar(String raw) {
        if (!StringUtils.hasText(raw) || raw.length() < 4) {
            return null;
        }
        return "XXXXXXXX" + raw.substring(raw.length() - 4);
    }

    private static String maskBankAccount(String raw) {
        if (!StringUtils.hasText(raw) || raw.length() < 4) {
            return null;
        }
        return "****" + raw.substring(raw.length() - 4);
    }

    private static String blankToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}