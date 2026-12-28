package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.NotificationClient;
import com.hyperlocalmart.user.client.PaymentInitiateClient;
import com.hyperlocalmart.user.client.TownPlatformClient;
import com.hyperlocalmart.user.dto.request.HireDriverSubscriptionPaidRequest;
import com.hyperlocalmart.user.dto.request.HireDriverSubscriptionPurchaseRequest;
import com.hyperlocalmart.user.dto.response.HireDriverSubscriptionLedgerRow;
import com.hyperlocalmart.user.dto.response.HireDriverSubscriptionHistoryItem;
import com.hyperlocalmart.user.dto.response.HireDriverSubscriptionPurchaseResponse;
import com.hyperlocalmart.user.entity.HireDriverProfile;
import com.hyperlocalmart.user.entity.HireDriverSubscriptionPurchase;
import com.hyperlocalmart.user.entity.User;
import com.hyperlocalmart.user.repository.HireDriverProfileRepository;
import com.hyperlocalmart.user.repository.HireDriverSubscriptionPurchaseRepository;
import com.hyperlocalmart.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HireDriverSubscriptionService {

    private final HireDriverProfileRepository profileRepository;
    private final HireDriverSubscriptionPurchaseRepository purchaseRepository;
    private final UserRepository userRepository;
    private final TownPlatformClient townPlatformClient;
    private final PaymentInitiateClient paymentInitiateClient;
    private final NotificationClient notificationClient;
    private final HireDriverService hireDriverService;
    private final HireDriverSecurityService securityService;

    private static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter VALID_UNTIL_SMS =
            DateTimeFormatter.ofPattern("dd-MMM-yyyy").withZone(INDIA);

    @Transactional
    public HireDriverSubscriptionPurchaseResponse startPurchase(
            UUID userId, HireDriverSubscriptionPurchaseRequest request) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        if (!townPlatformClient.resolveDriverHireSubscriptionModeEnabled(profile.getTownId())) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Subscription billing is off in your town — use accept top-up packs instead");
        }
        hireDriverService.expireSubscriptionIfNeeded(profile);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        String plan = normalizePlan(request.getPlan());
        requireRecentPerRideAck(profile, plan);
        BigDecimal subscriptionPortion = subscriptionAmount(plan, profile.getTownId());
        if (subscriptionPortion.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Subscription amount is not configured");
        }
        BigDecimal depositDue = securityService.depositTopUpDue(profile, profile.getTownId());
        BigDecimal amount = subscriptionPortion.add(depositDue).setScale(2, RoundingMode.HALF_UP);

        HireDriverSubscriptionPurchase purchase = HireDriverSubscriptionPurchase.builder()
                .userId(userId)
                .profileId(profile.getId())
                .townId(profile.getTownId())
                .plan(plan)
                .amount(amount)
                .subscriptionAmount(subscriptionPortion)
                .securityDepositAmount(depositDue)
                .status("PENDING_PAYMENT")
                .createdAt(Instant.now())
                .perRideFeeAcknowledgedAt(profile.getPerRideFeeAcknowledgedAt())
                .build();
        purchaseRepository.save(purchase);

        String orderNumber = "HD-SUB-" + purchase.getId().toString().substring(0, 8).toUpperCase();
        PaymentInitiateClient.InitiateResult payment = paymentInitiateClient.initiate(
                userId,
                purchase.getId(),
                profile.getTownId(),
                request.getPaymentGateway(),
                purchase.getId() + "-hire-driver-sub",
                user.getPhone(),
                amount,
                orderNumber);

        if (payment.checkout() != null && payment.checkout().gatewayOrderId() != null) {
            purchase.setGatewayOrderId(payment.checkout().gatewayOrderId());
            purchase.setPaymentId(payment.paymentId());
            purchaseRepository.save(purchase);
        } else if (payment.paymentId() != null) {
            purchase.setPaymentId(payment.paymentId());
            purchaseRepository.save(purchase);
        }

        return HireDriverSubscriptionPurchaseResponse.builder()
                .purchaseId(purchase.getId())
                .plan(plan)
                .amount(amount)
                .subscriptionAmount(subscriptionPortion)
                .securityDepositAmount(depositDue)
                .status(purchase.getStatus())
                .createdAt(purchase.getCreatedAt())
                .payment(payment)
                .build();
    }

    @Transactional(readOnly = true)
    public List<HireDriverSubscriptionHistoryItem> listHistory(UUID userId, int limit) {
        int cap = Math.min(Math.max(limit, 1), 50);
        return purchaseRepository
                .findByUserIdOrderByCreatedAtDesc(userId, org.springframework.data.domain.PageRequest.of(0, cap))
                .stream()
                .map(p -> HireDriverSubscriptionHistoryItem.builder()
                        .purchaseId(p.getId())
                        .plan(p.getPlan())
                        .amount(p.getAmount())
                        .status(p.getStatus())
                        .createdAt(p.getCreatedAt())
                        .paidAt(p.getPaidAt())
                        .build())
                .toList();
    }

    @Transactional(readOnly = true)
    public HireDriverSubscriptionPurchaseResponse getPurchase(UUID userId, UUID purchaseId) {
        HireDriverSubscriptionPurchase purchase = purchaseRepository.findByIdAndUserId(purchaseId, userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Purchase not found"));
        return HireDriverSubscriptionPurchaseResponse.builder()
                .purchaseId(purchase.getId())
                .plan(purchase.getPlan())
                .amount(purchase.getAmount())
                .status(purchase.getStatus())
                .createdAt(purchase.getCreatedAt())
                .payment(null)
                .build();
    }

    @Transactional
    public boolean completeOnlineFromGateway(String gatewayOrderId, String gatewayPaymentId) {
        if (gatewayOrderId == null || gatewayOrderId.isBlank()) {
            return false;
        }
        return purchaseRepository.findByGatewayOrderId(gatewayOrderId)
                .map(p -> applyPaid(p, p.getPaymentId(), gatewayPaymentId))
                .orElse(false);
    }

    @Transactional
    public void applyPaymentSuccess(HireDriverSubscriptionPaidRequest request) {
        HireDriverSubscriptionPurchase purchase = purchaseRepository.findById(request.getPurchaseId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Purchase not found"));
        if (!purchase.getUserId().equals(request.getUserId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Purchase does not belong to driver");
        }
        applyPaid(purchase, request.getPaymentId(), request.getGatewayPaymentId());
        if (request.getGatewayOrderId() != null && purchase.getGatewayOrderId() == null) {
            purchase.setGatewayOrderId(request.getGatewayOrderId());
            purchaseRepository.save(purchase);
        }
    }

    private boolean applyPaid(
            HireDriverSubscriptionPurchase purchase, UUID paymentId, String gatewayPaymentId) {
        if ("PAID".equals(purchase.getStatus())) {
            return true;
        }
        if (!"PENDING_PAYMENT".equals(purchase.getStatus())) {
            return false;
        }
        HireDriverProfile profile = profileRepository.findById(purchase.getProfileId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "Profile missing"));
        Instant now = Instant.now();
        Instant base = profile.getSubscriptionValidUntil() != null
                && profile.getSubscriptionValidUntil().isAfter(now)
                ? profile.getSubscriptionValidUntil()
                : now;
        Instant validUntil = "YEARLY".equals(purchase.getPlan())
                ? base.plus(365, ChronoUnit.DAYS)
                : base.plus(30, ChronoUnit.DAYS);

        purchase.setStatus("PAID");
        purchase.setPaidAt(now);
        if (paymentId != null) {
            purchase.setPaymentId(paymentId);
        }
        purchaseRepository.save(purchase);

        profile.setSubscriptionPlan(purchase.getPlan());
        profile.setSubscriptionStatus("ACTIVE");
        profile.setSubscriptionValidUntil(validUntil);
        profile.setUpdatedBy(purchase.getUserId());
        profileRepository.save(profile);

        BigDecimal depositCollected = purchase.getSecurityDepositAmount() == null
                ? BigDecimal.ZERO
                : purchase.getSecurityDepositAmount();
        securityService.creditDepositFromSubscription(profile, depositCollected, purchase.getId());

        User user = userRepository.findById(purchase.getUserId()).orElse(null);
        if (user != null) {
            String validLabel = VALID_UNTIL_SMS.format(validUntil);
            String planLabel = "YEARLY".equals(purchase.getPlan()) ? "Yearly" : "Monthly";
            notificationClient.notifyDriverSubscriptionActive(
                    purchase.getTownId(),
                    purchase.getId(),
                    purchase.getUserId(),
                    user.getPhone(),
                    planLabel,
                    validLabel);
        }
        return true;
    }

    private void requireRecentPerRideAck(HireDriverProfile profile, String plan) {
        Instant ack = profile.getPerRideFeeAcknowledgedAt();
        if (ack == null) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Confirm the per-ride charge (tap OK) before paying subscription");
        }
        if (ack.isBefore(Instant.now().minus(6, ChronoUnit.HOURS))) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Per-ride confirmation expired — open the alert and tap OK again");
        }
        String ackPlan = profile.getPerRideFeeAckPlan() == null ? "" : profile.getPerRideFeeAckPlan().trim().toUpperCase();
        if (!plan.equals(ackPlan)) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Per-ride confirmation must match the subscription plan you selected");
        }
    }

    private BigDecimal subscriptionAmount(String plan, UUID townId) {
        TownPlatformClient.DriverHirePlatformConfig config = townPlatformClient.resolveDriverSubscription(townId);
        BigDecimal raw = "YEARLY".equals(plan)
                ? config.getYearlySubscriptionAmount()
                : config.getMonthlySubscriptionAmount();
        return raw == null ? BigDecimal.ZERO : raw.setScale(2, RoundingMode.HALF_UP);
    }

    private static String normalizePlan(String plan) {
        String p = plan == null ? "" : plan.trim().toUpperCase();
        return "YEARLY".equals(p) ? "YEARLY" : "MONTHLY";
    }

    @Transactional(readOnly = true)
    public List<HireDriverSubscriptionLedgerRow> paidPurchasesForLedger(
            Instant start, Instant endExclusive, UUID townId) {
        return purchaseRepository
                .findByStatusAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
                        "PAID", start, endExclusive)
                .stream()
                .filter(p -> p.getPaidAt() != null)
                .filter(p -> townId == null || townId.equals(p.getTownId()))
                .map(p -> {
                    String phone = userRepository.findById(p.getUserId()).map(User::getPhone).orElse(null);
                    return HireDriverSubscriptionLedgerRow.builder()
                            .purchaseId(p.getId())
                            .userId(p.getUserId())
                            .townId(p.getTownId())
                            .paymentId(p.getPaymentId())
                            .amount(p.getAmount())
                            .plan(p.getPlan())
                            .paidAt(p.getPaidAt())
                            .driverPhone(phone)
                            .build();
                })
                .toList();
    }
}