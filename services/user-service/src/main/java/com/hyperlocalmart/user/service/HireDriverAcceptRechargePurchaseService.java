package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.PaymentInitiateClient;
import com.hyperlocalmart.user.client.TownAcceptRechargePlan;
import com.hyperlocalmart.user.client.TownPlatformClient;
import com.hyperlocalmart.user.dto.request.HireDriverAcceptRechargePaidRequest;
import com.hyperlocalmart.user.dto.request.HireDriverAcceptRechargePurchaseRequest;
import com.hyperlocalmart.user.dto.response.HireDriverAcceptRechargeLedgerRow;
import com.hyperlocalmart.user.dto.response.HireDriverAcceptRechargePurchaseResponse;
import com.hyperlocalmart.user.entity.HireDriverAcceptRechargePurchase;
import com.hyperlocalmart.user.entity.HireDriverProfile;
import com.hyperlocalmart.user.entity.User;
import com.hyperlocalmart.user.repository.HireDriverAcceptRechargePurchaseRepository;
import com.hyperlocalmart.user.repository.HireDriverProfileRepository;
import com.hyperlocalmart.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HireDriverAcceptRechargePurchaseService {

    private final HireDriverProfileRepository profileRepository;
    private final HireDriverAcceptRechargePurchaseRepository purchaseRepository;
    private final UserRepository userRepository;
    private final TownPlatformClient townPlatformClient;
    private final PaymentInitiateClient paymentInitiateClient;
    private final HireDriverSecurityService securityService;
    private final HireDriverAcceptWalletService acceptWalletService;

    @Transactional
    public HireDriverAcceptRechargePurchaseResponse startPurchase(
            UUID userId, HireDriverAcceptRechargePurchaseRequest request) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        if (townPlatformClient.resolveDriverHireSubscriptionModeEnabled(profile.getTownId())) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Your town uses monthly/yearly subscription — use subscription purchase instead");
        }
        TownAcceptRechargePlan plan = resolvePlan(profile.getTownId(), request.getPlanId());
        requireRecentPerRideAck(profile, plan.getId());
        BigDecimal packAmount = plan.getAmountInr().setScale(2, RoundingMode.HALF_UP);
        BigDecimal depositDue = securityService.depositTopUpDue(profile, profile.getTownId());
        BigDecimal amount = packAmount.add(depositDue).setScale(2, RoundingMode.HALF_UP);

        HireDriverAcceptRechargePurchase purchase = HireDriverAcceptRechargePurchase.builder()
                .userId(userId)
                .profileId(profile.getId())
                .townId(profile.getTownId())
                .planId(plan.getId())
                .planLabel(plan.getLabel())
                .packAmount(packAmount)
                .acceptCredits(plan.getAcceptCredits())
                .securityDepositAmount(depositDue)
                .amount(amount)
                .status("PENDING_PAYMENT")
                .createdAt(Instant.now())
                .perRideFeeAcknowledgedAt(profile.getPerRideFeeAcknowledgedAt())
                .build();
        purchaseRepository.save(purchase);

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        String orderNumber = "HD-ACCEPT-" + purchase.getId().toString().substring(0, 8).toUpperCase();
        PaymentInitiateClient.InitiateResult payment = paymentInitiateClient.initiate(
                userId,
                purchase.getId(),
                profile.getTownId(),
                request.getPaymentGateway(),
                purchase.getId() + "-hire-driver-accept",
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

        return HireDriverAcceptRechargePurchaseResponse.builder()
                .purchaseId(purchase.getId())
                .planId(plan.getId())
                .planLabel(plan.getLabel())
                .acceptCredits(plan.getAcceptCredits())
                .packAmount(packAmount)
                .securityDepositAmount(depositDue)
                .amount(amount)
                .status(purchase.getStatus())
                .createdAt(purchase.getCreatedAt())
                .payment(payment)
                .build();
    }

    @Transactional(readOnly = true)
    public HireDriverAcceptRechargePurchaseResponse getPurchase(UUID userId, UUID purchaseId) {
        HireDriverAcceptRechargePurchase purchase = purchaseRepository.findByIdAndUserId(purchaseId, userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Purchase not found"));
        return toResponse(purchase, null);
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
    public void applyPaymentSuccess(HireDriverAcceptRechargePaidRequest request) {
        HireDriverAcceptRechargePurchase purchase = purchaseRepository.findById(request.getPurchaseId())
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

    @Transactional(readOnly = true)
    public List<HireDriverAcceptRechargeLedgerRow> paidPurchasesForLedger(
            Instant start, Instant endExclusive, UUID townId) {
        return purchaseRepository
                .findByStatusAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
                        "PAID", start, endExclusive)
                .stream()
                .filter(p -> p.getPaidAt() != null)
                .filter(p -> townId == null || townId.equals(p.getTownId()))
                .map(p -> {
                    String phone = userRepository.findById(p.getUserId()).map(User::getPhone).orElse(null);
                    return HireDriverAcceptRechargeLedgerRow.builder()
                            .purchaseId(p.getId())
                            .userId(p.getUserId())
                            .townId(p.getTownId())
                            .paymentId(p.getPaymentId())
                            .amount(p.getAmount())
                            .packAmount(p.getPackAmount())
                            .securityDepositAmount(p.getSecurityDepositAmount())
                            .planLabel(p.getPlanLabel())
                            .acceptCredits(p.getAcceptCredits())
                            .paidAt(p.getPaidAt())
                            .driverPhone(phone)
                            .build();
                })
                .toList();
    }

    private boolean applyPaid(HireDriverAcceptRechargePurchase purchase, UUID paymentId, String gatewayPaymentId) {
        if ("PAID".equals(purchase.getStatus())) {
            return true;
        }
        if (!"PENDING_PAYMENT".equals(purchase.getStatus())) {
            return false;
        }
        HireDriverProfile profile = profileRepository.findById(purchase.getProfileId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "Profile missing"));
        Instant now = Instant.now();
        purchase.setStatus("PAID");
        purchase.setPaidAt(now);
        if (paymentId != null) {
            purchase.setPaymentId(paymentId);
        }
        purchaseRepository.save(purchase);

        acceptWalletService.credit(profile.getUserId(), purchase.getAcceptCredits());

        BigDecimal depositCollected = purchase.getSecurityDepositAmount() == null
                ? BigDecimal.ZERO
                : purchase.getSecurityDepositAmount();
        securityService.creditDepositFromAcceptTopUp(profile, depositCollected, purchase.getId());

        return true;
    }

    private TownAcceptRechargePlan resolvePlan(UUID townId, UUID planId) {
        if (planId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Choose a top-up plan");
        }
        return townPlatformClient.resolveAcceptRechargePlans(townId).stream()
                .filter(p -> planId.equals(p.getId()))
                .findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "Top-up plan is not available"));
    }

    private void requireRecentPerRideAck(HireDriverProfile profile, UUID planId) {
        Instant ack = profile.getPerRideFeeAcknowledgedAt();
        if (ack == null) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Confirm the per-ride charge (tap OK) before paying");
        }
        if (ack.isBefore(Instant.now().minus(6, ChronoUnit.HOURS))) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Per-ride confirmation expired — open the alert and tap OK again");
        }
        String ackPlan = profile.getPerRideFeeAckPlan() == null ? "" : profile.getPerRideFeeAckPlan().trim();
        if (!planId.toString().equalsIgnoreCase(ackPlan)) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Per-ride confirmation must match the top-up plan you selected");
        }
    }

    private static HireDriverAcceptRechargePurchaseResponse toResponse(
            HireDriverAcceptRechargePurchase purchase, PaymentInitiateClient.InitiateResult payment) {
        return HireDriverAcceptRechargePurchaseResponse.builder()
                .purchaseId(purchase.getId())
                .planId(purchase.getPlanId())
                .planLabel(purchase.getPlanLabel())
                .acceptCredits(purchase.getAcceptCredits())
                .packAmount(purchase.getPackAmount())
                .securityDepositAmount(purchase.getSecurityDepositAmount())
                .amount(purchase.getAmount())
                .status(purchase.getStatus())
                .createdAt(purchase.getCreatedAt())
                .payment(payment)
                .build();
    }
}