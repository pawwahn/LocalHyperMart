package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.PaymentInitiateClient;
import com.hyperlocalmart.user.dto.request.HireDriverSecurityDepositTopUpPaidRequest;
import com.hyperlocalmart.user.dto.request.HireDriverSecurityDepositTopUpPurchaseRequest;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityDepositTopUpLedgerRow;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityDepositTopUpPurchaseResponse;
import com.hyperlocalmart.user.entity.HireDriverProfile;
import com.hyperlocalmart.user.entity.HireDriverSecurityDepositTopUpPurchase;
import com.hyperlocalmart.user.entity.User;
import com.hyperlocalmart.user.repository.HireDriverProfileRepository;
import com.hyperlocalmart.user.repository.HireDriverSecurityDepositTopUpPurchaseRepository;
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
public class HireDriverSecurityDepositTopUpPurchaseService {

    public static final String DEPOSIT_TERMS_ACK_PLAN = "SECURITY_DEPOSIT_TOPUP";

    private final HireDriverProfileRepository profileRepository;
    private final HireDriverSecurityDepositTopUpPurchaseRepository purchaseRepository;
    private final UserRepository userRepository;
    private final PaymentInitiateClient paymentInitiateClient;
    private final HireDriverSecurityService securityService;

    @Transactional
    public HireDriverSecurityDepositTopUpPurchaseResponse startPurchase(
            UUID userId, HireDriverSecurityDepositTopUpPurchaseRequest request) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        BigDecimal depositDue = securityService.depositTopUpDue(profile, profile.getTownId());
        if (depositDue.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Security deposit is already at the required hold");
        }
        requireRecentDepositTermsAck(profile);
        BigDecimal amount = depositDue.setScale(2, RoundingMode.HALF_UP);

        HireDriverSecurityDepositTopUpPurchase purchase = HireDriverSecurityDepositTopUpPurchase.builder()
                .userId(userId)
                .profileId(profile.getId())
                .townId(profile.getTownId())
                .amount(amount)
                .status("PENDING_PAYMENT")
                .createdAt(Instant.now())
                .depositTermsAcknowledgedAt(profile.getPerRideFeeAcknowledgedAt())
                .build();
        purchaseRepository.save(purchase);

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "User not found"));
        String orderNumber = "HD-DEPOSIT-" + purchase.getId().toString().substring(0, 8).toUpperCase();
        PaymentInitiateClient.InitiateResult payment = paymentInitiateClient.initiate(
                userId,
                purchase.getId(),
                profile.getTownId(),
                request.getPaymentGateway(),
                purchase.getId() + "-hire-driver-deposit",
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

        return HireDriverSecurityDepositTopUpPurchaseResponse.builder()
                .purchaseId(purchase.getId())
                .amount(amount)
                .topUpDue(depositDue)
                .status(purchase.getStatus())
                .createdAt(purchase.getCreatedAt())
                .payment(payment)
                .build();
    }

    @Transactional(readOnly = true)
    public HireDriverSecurityDepositTopUpPurchaseResponse getPurchase(UUID userId, UUID purchaseId) {
        HireDriverSecurityDepositTopUpPurchase purchase = purchaseRepository.findByIdAndUserId(purchaseId, userId)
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
    public void applyPaymentSuccess(HireDriverSecurityDepositTopUpPaidRequest request) {
        HireDriverSecurityDepositTopUpPurchase purchase = purchaseRepository.findById(request.getPurchaseId())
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
    public List<HireDriverSecurityDepositTopUpLedgerRow> paidPurchasesForLedger(
            Instant start, Instant endExclusive, UUID townId) {
        return purchaseRepository
                .findByStatusAndPaidAtGreaterThanEqualAndPaidAtLessThanOrderByPaidAtAsc(
                        "PAID", start, endExclusive)
                .stream()
                .filter(p -> p.getPaidAt() != null)
                .filter(p -> townId == null || townId.equals(p.getTownId()))
                .map(p -> {
                    String phone = userRepository.findById(p.getUserId()).map(User::getPhone).orElse(null);
                    return HireDriverSecurityDepositTopUpLedgerRow.builder()
                            .purchaseId(p.getId())
                            .userId(p.getUserId())
                            .townId(p.getTownId())
                            .paymentId(p.getPaymentId())
                            .amount(p.getAmount())
                            .paidAt(p.getPaidAt())
                            .driverPhone(phone)
                            .build();
                })
                .toList();
    }

    private boolean applyPaid(HireDriverSecurityDepositTopUpPurchase purchase, UUID paymentId, String gatewayPaymentId) {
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

        securityService.creditDepositFromSecurityTopUp(profile, purchase.getAmount(), purchase.getId());
        return true;
    }

    private void requireRecentDepositTermsAck(HireDriverProfile profile) {
        Instant ack = profile.getPerRideFeeAcknowledgedAt();
        if (ack == null) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Confirm deposit terms (tap OK) before paying");
        }
        if (ack.isBefore(Instant.now().minus(6, ChronoUnit.HOURS))) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Deposit confirmation expired — open the alert and tap OK again");
        }
        String ackPlan = profile.getPerRideFeeAckPlan() == null ? "" : profile.getPerRideFeeAckPlan().trim();
        if (!DEPOSIT_TERMS_ACK_PLAN.equalsIgnoreCase(ackPlan)) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "Confirm security deposit terms before paying");
        }
    }

    private static HireDriverSecurityDepositTopUpPurchaseResponse toResponse(
            HireDriverSecurityDepositTopUpPurchase purchase, PaymentInitiateClient.InitiateResult payment) {
        return HireDriverSecurityDepositTopUpPurchaseResponse.builder()
                .purchaseId(purchase.getId())
                .amount(purchase.getAmount())
                .topUpDue(purchase.getAmount())
                .status(purchase.getStatus())
                .createdAt(purchase.getCreatedAt())
                .payment(payment)
                .build();
    }
}