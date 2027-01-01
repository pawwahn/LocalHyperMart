package com.hyperlocalmart.payment.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hyperlocalmart.common.util.IndianMobilePhones;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.client.HireDriverClient;
import com.hyperlocalmart.payment.client.OrderClient;
import com.hyperlocalmart.payment.config.PaymentProperties;
import com.hyperlocalmart.payment.dto.request.ConfirmGatewayPaymentRequest;
import com.hyperlocalmart.payment.dto.request.InitiatePaymentRequest;
import com.hyperlocalmart.payment.dto.request.InitiateRefundRequest;
import com.hyperlocalmart.payment.dto.response.GatewayCheckoutResponse;
import com.hyperlocalmart.payment.dto.response.PaymentDetailResponse;
import com.hyperlocalmart.payment.dto.response.PaymentResponse;
import com.hyperlocalmart.payment.dto.response.RefundResponse;
import com.hyperlocalmart.payment.entity.Payment;
import com.hyperlocalmart.payment.entity.PaymentGateway;
import com.hyperlocalmart.payment.entity.PaymentStatus;
import com.hyperlocalmart.payment.entity.PaymentWebhookLog;
import com.hyperlocalmart.payment.entity.Refund;
import com.hyperlocalmart.payment.entity.RefundStatus;
import com.hyperlocalmart.payment.cashfree.CashfreeClient;
import com.hyperlocalmart.payment.cashfree.CashfreeSignatures;
import com.hyperlocalmart.payment.phonepe.PhonePeClient;
import com.hyperlocalmart.payment.phonepe.PhonePeSignatures;
import com.hyperlocalmart.payment.razorpay.RazorpayClient;
import com.hyperlocalmart.payment.razorpay.RazorpayMaps;
import com.hyperlocalmart.payment.razorpay.RazorpayMoney;
import com.hyperlocalmart.payment.razorpay.RazorpayPayment;
import com.hyperlocalmart.payment.razorpay.RazorpayRefund;
import com.hyperlocalmart.payment.razorpay.RazorpaySignatures;
import com.hyperlocalmart.payment.repository.PaymentRepository;
import com.hyperlocalmart.payment.repository.PaymentWebhookLogRepository;
import com.hyperlocalmart.payment.repository.RefundRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PaymentService {

    private final PaymentRepository paymentRepository;
    private final PaymentWebhookLogRepository paymentWebhookLogRepository;
    private final RefundRepository refundRepository;
    private final OrderClient orderClient;
    private final HireDriverClient hireDriverClient;
    private final PaymentOrderNotificationService paymentOrderNotificationService;
    private final PaymentProperties paymentProperties;
    private final RazorpayClient razorpayClient;
    private final CashfreeClient cashfreeClient;
    private final PhonePeClient phonePeClient;
    private final MembershipService membershipService;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;
    private final RazorpayGatewaySyncService razorpayGatewaySync;
    private final PaymentAdmissionService paymentAdmissionService;

    public PaymentResponse initiate(UUID buyerId, InitiatePaymentRequest request, String idempotencyKey) {
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            var existing = paymentRepository.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                Payment payment = existing.get();
                if (needsGatewaySync(payment)) {
                    ensureOrderGatewayCreated(payment.getId());
                    payment = paymentRepository.findById(payment.getId()).orElse(payment);
                }
                return buildInitiateResponse(buyerId, payment, request);
            }
        }
        paymentAdmissionService.awaitInitiateSlot();
        return createPayment(buyerId, request, idempotencyKey);
    }

    public PaymentResponse getPaymentCheckout(UUID buyerId, UUID paymentId) {
        Payment payment = paymentRepository.findByIdAndBuyerId(paymentId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Payment not found"));
        if (needsGatewaySync(payment)) {
            ensureOrderGatewayCreated(payment.getId());
            payment = paymentRepository.findById(payment.getId()).orElse(payment);
        }
        InitiatePaymentRequest stub = new InitiatePaymentRequest();
        stub.setOrderId(payment.getOrderId());
        stub.setTownId(payment.getTownId());
        return buildInitiateResponse(buyerId, payment, stub);
    }

    private static boolean needsGatewaySync(Payment payment) {
        if (payment.getStatus() != PaymentStatus.PENDING) {
            return false;
        }
        if (payment.getGatewayOrderId() == null || payment.getGatewayOrderId().isBlank()) {
            return true;
        }
        return payment.getGateway() == PaymentGateway.CASHFREE
                && (payment.getGatewaySession() == null || payment.getGatewaySession().isBlank());
    }

    @Transactional(readOnly = true)
    public PaymentDetailResponse getPayment(UUID buyerId, UUID paymentId) {
        Payment payment = paymentRepository.findByIdAndBuyerId(paymentId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Payment not found"));
        return toDetail(payment);
    }

    @Transactional(readOnly = true)
    public BigDecimal sumSuccessfulPaymentsForOrder(UUID orderId) {
        return sumSuccessfulPaymentsForOrders(List.of(orderId)).getOrDefault(orderId, BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
    }

    @Transactional(readOnly = true)
    public Map<UUID, BigDecimal> sumSuccessfulPaymentsForOrders(Collection<UUID> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = orderIds.stream().filter(java.util.Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<UUID, BigDecimal> out = new HashMap<>();
        for (int i = 0; i < ids.size(); i += 400) {
            List<UUID> chunk = ids.subList(i, Math.min(i + 400, ids.size()));
            for (Object[] row : paymentRepository.sumSuccessAmountsByOrderId(chunk)) {
                if (row == null || row.length < 2 || row[0] == null) {
                    continue;
                }
                UUID orderId = row[0] instanceof UUID id ? id : UUID.fromString(row[0].toString());
                BigDecimal amount = row[1] instanceof BigDecimal bd
                        ? bd
                        : new BigDecimal(row[1].toString());
                out.put(orderId, amount.setScale(2, RoundingMode.HALF_UP));
            }
        }
        return out;
    }

    @Transactional
    public PaymentResponse confirmCheckout(UUID buyerId, ConfirmGatewayPaymentRequest request) {
        PaymentGateway gateway = request.getGateway() == null ? PaymentGateway.RAZORPAY : request.getGateway();
        if (gateway == PaymentGateway.CASHFREE) {
            return confirmCashfree(buyerId, request);
        }
        if (gateway == PaymentGateway.PHONEPE) {
            return confirmPhonePe(buyerId, request);
        }
        if (blank(request.getRazorpayOrderId()) || blank(request.getRazorpayPaymentId()) || blank(request.getRazorpaySignature())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Razorpay payment details are missing");
        }
        RazorpaySignatures.verifyPayment(
                request.getRazorpayOrderId(),
                request.getRazorpayPaymentId(),
                request.getRazorpaySignature(),
                paymentProperties.getRazorpayKeySecret());
        Payment payment = paymentRepository.findByGatewayOrderId(request.getRazorpayOrderId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Payment not found for Razorpay order"));
        if (!payment.getBuyerId().equals(buyerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Payment does not belong to buyer");
        }
        assertGatewayPaymentOk(request.getRazorpayPaymentId(), request.getRazorpayOrderId());
        markSuccess(payment, request.getRazorpayPaymentId());
        return toInitiateResponse(payment);
    }

    /**
     * Buyer paid at Razorpay but {@code /payments/confirm} or webhooks never updated our row — pull gateway state.
     */
    @Transactional
    public boolean reconcileOrderFromGateway(UUID buyerId, UUID orderId) {
        if (buyerId == null || orderId == null) {
            return false;
        }
        BigDecimal captured = sumSuccessfulPaymentsForOrder(orderId);
        if (captured != null && captured.signum() > 0) {
            return true;
        }
        Payment payment = paymentRepository.findFirstByOrderIdAndStatusOrderByCreatedAtDesc(orderId, PaymentStatus.PENDING)
                .orElse(null);
        if (payment == null) {
            return false;
        }
        if (!buyerId.equals(payment.getBuyerId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Payment does not belong to buyer");
        }
        PaymentGateway gateway = payment.getGateway() == null ? PaymentGateway.RAZORPAY : payment.getGateway();
        if (gateway == PaymentGateway.CASHFREE) {
            String orderIdGw = payment.getGatewayOrderId();
            if (orderIdGw == null || orderIdGw.isBlank()) {
                return false;
            }
            CashfreeClient.PaidOrder paid = cashfreeClient.requirePaid(orderIdGw);
            markSuccess(payment, paid.paymentId());
            return true;
        }
        if (gateway == PaymentGateway.PHONEPE) {
            String orderIdGw = payment.getGatewayOrderId();
            if (orderIdGw == null || orderIdGw.isBlank()) {
                return false;
            }
            PhonePeClient.CompletedOrder paid = phonePeClient.requireCompleted(orderIdGw);
            markSuccess(payment, paid.transactionId());
            return true;
        }
        String gatewayOrderId = payment.getGatewayOrderId();
        if (gatewayOrderId == null || gatewayOrderId.isBlank()) {
            return false;
        }
        for (RazorpayPayment rp : razorpayClient.fetchPaymentsForOrder(gatewayOrderId)) {
            if (!rp.isSuccessful()) {
                continue;
            }
            if (membershipService.completeOnlineFromGateway(gatewayOrderId, rp.id())) {
                Payment refreshed = paymentRepository.findByGatewayOrderId(gatewayOrderId).orElse(payment);
                if (refreshed.getStatus() != PaymentStatus.SUCCESS) {
                    markSuccess(refreshed, rp.id());
                }
                return true;
            }
            if (completeHireDriverSubscriptionFromGateway(gatewayOrderId, rp.id())) {
                return true;
            }
            markSuccess(payment, rp.id());
            return true;
        }
        return false;
    }

    private PaymentResponse confirmCashfree(UUID buyerId, ConfirmGatewayPaymentRequest request) {
        String orderId = firstNonBlank(request.getGatewayOrderId(), request.getRazorpayOrderId());
        if (blank(orderId)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Cashfree order id is missing");
        }
        Payment payment = ownedPayment(buyerId, orderId);
        CashfreeClient.PaidOrder paid = cashfreeClient.requirePaid(orderId);
        markSuccess(payment, paid.paymentId());
        return toInitiateResponse(payment);
    }

    private PaymentResponse confirmPhonePe(UUID buyerId, ConfirmGatewayPaymentRequest request) {
        String orderId = firstNonBlank(request.getGatewayOrderId(), request.getRazorpayOrderId());
        if (blank(orderId)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "PhonePe order id is missing");
        }
        Payment payment = ownedPayment(buyerId, orderId);
        PhonePeClient.CompletedOrder paid = phonePeClient.requireCompleted(orderId);
        markSuccess(payment, paid.transactionId());
        return toInitiateResponse(payment);
    }

    private Payment ownedPayment(UUID buyerId, String gatewayOrderId) {
        Payment payment = paymentRepository.findByGatewayOrderId(gatewayOrderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Payment not found"));
        if (!payment.getBuyerId().equals(buyerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Payment does not belong to buyer");
        }
        return payment;
    }

    @Transactional
    public UUID acceptRazorpayWebhook(String rawBody, String headerSignature) {
        PaymentWebhookLog log = persistRazorpayWebhookLog(rawBody, headerSignature);
        if (!log.isSignatureValid()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid webhook signature");
        }
        return log.getId();
    }

    @Transactional
    public void processRazorpayWebhook(String rawBody, String headerSignature) {
        PaymentWebhookLog log = persistRazorpayWebhookLog(rawBody, headerSignature);
        if (!log.isSignatureValid()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid webhook signature");
        }
        applyRazorpayWebhook(rawBody, log);
    }

    @Transactional
    public void processRazorpayWebhookByLogId(UUID logId, String rawBody) {
        PaymentWebhookLog log = paymentWebhookLogRepository.findById(logId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Webhook log not found"));
        if (log.isProcessed() || !log.isSignatureValid()) {
            return;
        }
        applyRazorpayWebhook(rawBody, log);
    }

    private PaymentWebhookLog persistRazorpayWebhookLog(String rawBody, String headerSignature) {
        Map<String, Object> payload = parseJson(rawBody);
        boolean signatureValid = verifyRazorpayWebhook(rawBody, headerSignature, payload);
        PaymentWebhookLog log = PaymentWebhookLog.builder()
                .gateway(PaymentGateway.RAZORPAY.name())
                .payload(payload)
                .signatureValid(signatureValid)
                .processed(false)
                .build();
        return paymentWebhookLogRepository.save(log);
    }

    private void applyRazorpayWebhook(String rawBody, PaymentWebhookLog log) {
        Map<String, Object> payload = log.getPayload();
        if (payload == null) {
            payload = parseJson(rawBody);
        }

        if (payload.get("orderId") != null && payload.get("event") == null) {
            captureStubPayload(payload);
            log.setProcessed(true);
            paymentWebhookLogRepository.save(log);
            return;
        }

        String event = String.valueOf(payload.getOrDefault("event", ""));
        String gatewayOrderId = firstNonBlank(
                RazorpayMaps.nestedString(payload, "payload", "payment", "entity", "order_id"),
                RazorpayMaps.nestedString(payload, "payload", "order", "entity", "id"));
        String gatewayPaymentId = RazorpayMaps.nestedString(payload, "payload", "payment", "entity", "id");
        if (gatewayPaymentId == null) {
            gatewayPaymentId = RazorpayMaps.nestedString(payload, "payload", "refund", "entity", "payment_id");
        }

        switch (event) {
            case "payment.captured", "order.paid", "payment.authorized" -> {
                if (membershipService.completeOnlineFromGateway(gatewayOrderId, gatewayPaymentId)) {
                    break;
                }
                if (completeHireDriverSubscriptionFromGateway(gatewayOrderId, gatewayPaymentId)) {
                    break;
                }
                Payment payment = findPendingOrAny(gatewayOrderId);
                if (payment != null) {
                    markSuccess(payment, gatewayPaymentId);
                }
            }
            case "payment.failed" -> {
                Payment payment = findPendingOrAny(gatewayOrderId);
                if (payment != null && payment.getStatus() == PaymentStatus.PENDING) {
                    markFailed(payment, "Razorpay payment failed");
                }
            }
            case "refund.processed" -> {
                String gatewayRefundId = RazorpayMaps.nestedString(payload, "payload", "refund", "entity", "id");
                markRefundProcessed(gatewayRefundId, gatewayPaymentId);
            }
            default -> {
                // Ignore unused events so Razorpay does not retry.
            }
        }
        log.setProcessed(true);
        paymentWebhookLogRepository.save(log);
    }

    public java.util.List<java.util.Map<String, String>> configuredGateways() {
        java.util.List<java.util.Map<String, String>> rows = new java.util.ArrayList<>();
        if (paymentProperties.isRazorpayConfigured()) {
            rows.add(gatewayChoice(PaymentGateway.RAZORPAY, "Razorpay"));
        }
        if (paymentProperties.isCashfreeConfigured()) {
            rows.add(gatewayChoice(PaymentGateway.CASHFREE, "Cashfree"));
        }
        if (paymentProperties.isPhonePeConfigured()) {
            rows.add(gatewayChoice(PaymentGateway.PHONEPE, "PhonePe"));
        }
        return rows;
    }

    @Transactional
    public UUID acceptCashfreeWebhook(String rawBody, String timestamp, String signature) {
        PaymentWebhookLog log = persistCashfreeWebhookLog(rawBody, timestamp, signature);
        if (!log.isSignatureValid()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid webhook signature");
        }
        return log.getId();
    }

    @Transactional
    public void processCashfreeWebhook(String rawBody, String timestamp, String signature) {
        PaymentWebhookLog log = persistCashfreeWebhookLog(rawBody, timestamp, signature);
        if (!log.isSignatureValid()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid webhook signature");
        }
        applyCashfreeWebhook(log);
    }

    @Transactional
    public void processCashfreeWebhookByLogId(UUID logId, String rawBody, String timestamp, String signature) {
        PaymentWebhookLog log = paymentWebhookLogRepository.findById(logId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Webhook log not found"));
        if (log.isProcessed() || !log.isSignatureValid()) {
            return;
        }
        applyCashfreeWebhook(log);
    }

    private PaymentWebhookLog persistCashfreeWebhookLog(String rawBody, String timestamp, String signature) {
        Map<String, Object> payload = parseJson(rawBody);
        boolean signatureValid = CashfreeSignatures.verifyWebhook(
                rawBody, timestamp, signature, paymentProperties.getCashfreeClientSecret());
        PaymentWebhookLog log = PaymentWebhookLog.builder()
                .gateway(PaymentGateway.CASHFREE.name())
                .payload(payload)
                .signatureValid(signatureValid)
                .processed(false)
                .build();
        return paymentWebhookLogRepository.save(log);
    }

    private void applyCashfreeWebhook(PaymentWebhookLog log) {
        Map<String, Object> payload = log.getPayload();
        String type = String.valueOf(payload.getOrDefault("type", ""));
        String orderId = firstNonBlank(
                RazorpayMaps.nestedString(payload, "data", "order", "order_id"),
                RazorpayMaps.nestedString(payload, "data", "order", "orderId"));
        String paymentId = firstNonBlank(
                RazorpayMaps.nestedString(payload, "data", "payment", "cf_payment_id"),
                RazorpayMaps.nestedString(payload, "data", "payment", "cfPaymentId"));
        String orderStatus = RazorpayMaps.nestedString(payload, "data", "order", "order_status");
        if (type.contains("SUCCESS") || "PAID".equalsIgnoreCase(orderStatus)) {
            if (!membershipService.completeOnlineFromGateway(orderId, paymentId)
                    && !completeHireDriverSubscriptionFromGateway(orderId, paymentId)) {
                Payment payment = findPendingOrAny(orderId);
                if (payment != null) {
                    markSuccess(payment, paymentId);
                }
            }
        } else if (type.contains("FAILED")) {
            Payment payment = findPendingOrAny(orderId);
            if (payment != null && payment.getStatus() == PaymentStatus.PENDING) {
                markFailed(payment, "Cashfree payment failed");
            }
        }
        log.setProcessed(true);
        paymentWebhookLogRepository.save(log);
    }

    @Transactional
    public UUID acceptPhonePeWebhook(String rawBody, String authorization) {
        PaymentWebhookLog log = persistPhonePeWebhookLog(rawBody, authorization);
        if (!log.isSignatureValid()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid webhook signature");
        }
        return log.getId();
    }

    @Transactional
    public void processPhonePeWebhook(String rawBody, String authorization) {
        PaymentWebhookLog log = persistPhonePeWebhookLog(rawBody, authorization);
        if (!log.isSignatureValid()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Invalid webhook signature");
        }
        applyPhonePeWebhook(log);
    }

    @Transactional
    public void processPhonePeWebhookByLogId(UUID logId, String rawBody, String authorization) {
        PaymentWebhookLog log = paymentWebhookLogRepository.findById(logId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Webhook log not found"));
        if (log.isProcessed() || !log.isSignatureValid()) {
            return;
        }
        applyPhonePeWebhook(log);
    }

    private PaymentWebhookLog persistPhonePeWebhookLog(String rawBody, String authorization) {
        Map<String, Object> payload = parseJson(rawBody);
        boolean signatureValid = PhonePeSignatures.verifyWebhook(
                authorization,
                paymentProperties.getPhonepeWebhookUsername(),
                paymentProperties.getPhonepeWebhookPassword());
        if (!signatureValid && !paymentProperties.isPhonePeConfigured()
                && paymentProperties.isDevWebhookBypassEnabled()) {
            signatureValid = paymentProperties.getDevWebhookBypassSecret().equals(authorization);
        }
        PaymentWebhookLog log = PaymentWebhookLog.builder()
                .gateway(PaymentGateway.PHONEPE.name())
                .payload(payload)
                .signatureValid(signatureValid)
                .processed(false)
                .build();
        return paymentWebhookLogRepository.save(log);
    }

    private void applyPhonePeWebhook(PaymentWebhookLog log) {
        Map<String, Object> payload = log.getPayload();
        String event = String.valueOf(payload.getOrDefault("event", ""));
        String orderId = firstNonBlank(
                RazorpayMaps.nestedString(payload, "payload", "merchantOrderId"),
                payload.get("merchantOrderId") == null ? null : String.valueOf(payload.get("merchantOrderId")));
        String state = firstNonBlank(
                RazorpayMaps.nestedString(payload, "payload", "state"),
                payload.get("state") == null ? null : String.valueOf(payload.get("state")));
        String transactionId = RazorpayMaps.nestedString(payload, "payload", "paymentDetails", "0", "transactionId");
        if (event.contains("completed") || "COMPLETED".equalsIgnoreCase(state)) {
            if (!membershipService.completeOnlineFromGateway(orderId, transactionId)
                    && !completeHireDriverSubscriptionFromGateway(orderId, transactionId)) {
                Payment payment = findPendingOrAny(orderId);
                if (payment != null) {
                    markSuccess(payment, transactionId);
                }
            }
        } else if (event.contains("failed") || "FAILED".equalsIgnoreCase(state)) {
            Payment payment = findPendingOrAny(orderId);
            if (payment != null && payment.getStatus() == PaymentStatus.PENDING) {
                markFailed(payment, "PhonePe payment failed");
            }
        }
        log.setProcessed(true);
        paymentWebhookLogRepository.save(log);
    }

    public void replayWebhookLog(PaymentWebhookLog log) {
        if (log.isProcessed() || !log.isSignatureValid()) {
            return;
        }
        String rawBody;
        try {
            rawBody = objectMapper.writeValueAsString(log.getPayload());
        } catch (Exception ex) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Cannot serialize webhook payload");
        }
        if (PaymentGateway.RAZORPAY.name().equals(log.getGateway())) {
            processRazorpayWebhookByLogId(log.getId(), rawBody);
        } else if (PaymentGateway.CASHFREE.name().equals(log.getGateway())) {
            processCashfreeWebhookByLogId(log.getId(), rawBody, null, null);
        } else if (PaymentGateway.PHONEPE.name().equals(log.getGateway())) {
            processPhonePeWebhookByLogId(log.getId(), rawBody, null);
        }
    }

    @Transactional
    public RefundResponse initiateRefund(UUID buyerId, InitiateRefundRequest request) {
        Payment payment = paymentRepository.findFirstByOrderIdAndStatusOrderByCreatedAtDesc(
                        request.getOrderId(), PaymentStatus.SUCCESS)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Successful payment not found for order"));

        if (!payment.getBuyerId().equals(buyerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Payment does not belong to buyer");
        }

        return refundRepository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(
                        request.getOrderId(), List.of(RefundStatus.INITIATED, RefundStatus.PROCESSING, RefundStatus.REFUNDED))
                .map(this::toRefundResponse)
                .orElseGet(() -> createRefund(payment, request));
    }

    private RefundResponse createRefund(Payment payment, InitiateRefundRequest request) {
        BigDecimal amount = payment.getAmount();
        long paise = RazorpayMoney.toPaise(amount);
        RazorpayRefund gatewayRefund;
        if (payment.getGateway() == PaymentGateway.RAZORPAY && payment.getGatewayPaymentId() != null) {
            gatewayRefund = razorpayClient.refund(payment.getGatewayPaymentId(), paise, request.getReason());
        } else if (payment.getGateway() == PaymentGateway.CASHFREE && payment.getGatewayOrderId() != null) {
            String refundId = "rf" + payment.getId().toString().replace("-", "");
            String id = cashfreeClient.refund(payment.getGatewayOrderId(), amount, refundId, request.getReason());
            gatewayRefund = new RazorpayRefund(id, "pending", paise);
        } else if (payment.getGateway() == PaymentGateway.PHONEPE && payment.getGatewayOrderId() != null) {
            String refundId = "rf" + payment.getId().toString().replace("-", "");
            String id = phonePeClient.refund(payment.getGatewayOrderId(), paise, refundId);
            gatewayRefund = new RazorpayRefund(id, "pending", paise);
        } else {
            gatewayRefund = new RazorpayRefund("rfnd_dev_" + payment.getOrderId(), "processed", paise);
        }

        RefundStatus status = gatewayRefund.isProcessed() ? RefundStatus.REFUNDED : RefundStatus.PROCESSING;
        Refund refund = Refund.builder()
                .paymentId(payment.getId())
                .orderId(payment.getOrderId())
                .amount(amount)
                .reason(request.getReason())
                .status(status)
                .gatewayRefundId(gatewayRefund.id())
                .expectedByDate(addWorkingDays(LocalDate.now(), paymentProperties.getRefundWorkingDays()))
                .refundedAt(status == RefundStatus.REFUNDED ? Instant.now() : null)
                .build();
        return toRefundResponse(refundRepository.save(refund));
    }

    private RefundResponse toRefundResponse(Refund refund) {
        return RefundResponse.builder()
                .refundId(refund.getId())
                .paymentId(refund.getPaymentId())
                .orderId(refund.getOrderId())
                .amount(refund.getAmount())
                .status(refund.getStatus())
                .expectedByDate(refund.getExpectedByDate())
                .build();
    }

    private LocalDate addWorkingDays(LocalDate start, int workingDays) {
        LocalDate date = start;
        int added = 0;
        while (added < workingDays) {
            date = date.plusDays(1);
            if (date.getDayOfWeek().getValue() < 6) {
                added++;
            }
        }
        return date;
    }

    private PaymentResponse createPayment(UUID buyerId, InitiatePaymentRequest request, String idempotencyKey) {
        OrderClient.OrderSnapshot order = resolveOrder(buyerId, request);
        String buyerPhone = IndianMobilePhones.firstTenDigit(request.getBuyerPhone(), order.buyerPhone());
        String orderNumber = order.orderNumber();

        UUID paymentId = transactionTemplate.execute(status -> {
            validateOrderForPayment(order, request.getTownId(), buyerId);
            Payment existingPending = paymentRepository
                    .findFirstByOrderIdAndStatusOrderByCreatedAtDesc(request.getOrderId(), PaymentStatus.PENDING)
                    .orElse(null);
            BigDecimal chargeAmount = resolvePaymentChargeAmount(request, order);
            if (existingPending != null) {
                if (existingPending.getAmount() == null
                        || existingPending.getAmount().compareTo(chargeAmount) != 0) {
                    existingPending.setAmount(chargeAmount);
                    existingPending.setGatewayOrderId(null);
                    existingPending.setGatewaySession(null);
                }
                if (existingPending.getGateway() != request.getGateway()) {
                    requireConfigured(request.getGateway());
                    existingPending.setGateway(request.getGateway());
                    existingPending.setGatewayOrderId(null);
                    existingPending.setGatewaySession(null);
                }
                if (buyerPhone != null) {
                    existingPending.setBuyerPhone(buyerPhone);
                }
                if (orderNumber != null && !orderNumber.isBlank()) {
                    existingPending.setOrderNumber(orderNumber);
                }
                paymentRepository.save(existingPending);
                return existingPending.getId();
            }
            requireConfigured(request.getGateway());
            Payment payment = Payment.builder()
                    .orderId(request.getOrderId())
                    .orderNumber(orderNumber)
                    .townId(request.getTownId())
                    .buyerId(buyerId)
                    .amount(chargeAmount)
                    .gateway(request.getGateway())
                    .buyerPhone(buyerPhone)
                    .status(PaymentStatus.PENDING)
                    .idempotencyKey(idempotencyKey)
                    .build();
            return paymentRepository.save(payment).getId();
        });

        Payment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "Payment row missing"));
        if (needsGatewaySync(payment)) {
            ensureOrderGatewayCreated(payment.getId());
            payment = paymentRepository.findById(paymentId).orElse(payment);
        }
        return buildInitiateResponse(buyerId, payment, request);
    }

    private void ensureOrderGatewayCreated(UUID paymentId) {
        Payment payment = paymentRepository.findById(paymentId).orElse(null);
        PaymentGateway gateway = payment == null || payment.getGateway() == null
                ? PaymentGateway.RAZORPAY : payment.getGateway();
        if (!isConfigured(gateway)) {
            return;
        }
        // The buyer is waiting on this call. Create the gateway order here so checkout
        // comes back in the same response instead of a background queue plus client poll.
        razorpayGatewaySync.ensureOrderPaymentGateway(paymentId);
    }

    private boolean isConfigured(PaymentGateway gateway) {
        if (gateway == PaymentGateway.CASHFREE) {
            return paymentProperties.isCashfreeConfigured();
        }
        if (gateway == PaymentGateway.PHONEPE) {
            return paymentProperties.isPhonePeConfigured();
        }
        return paymentProperties.isRazorpayConfigured();
    }

    private void requireConfigured(PaymentGateway gateway) {
        if (gateway == PaymentGateway.CASHFREE && !paymentProperties.isCashfreeConfigured()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Cashfree is not configured");
        }
        if (gateway == PaymentGateway.PHONEPE && !paymentProperties.isPhonePeConfigured()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "PhonePe is not configured");
        }
    }

    private PaymentResponse buildInitiateResponse(
            UUID buyerId, Payment payment, InitiatePaymentRequest request) {
        OrderClient.OrderSnapshot order = resolveOrder(buyerId, request);
        return toInitiateResponse(payment, contactPhone(request, order), order.orderNumber());
    }

    private OrderClient.OrderSnapshot resolveOrder(UUID buyerId, InitiatePaymentRequest request) {
        if (request.getAmount() != null
                && request.getOrderStatus() != null
                && !request.getOrderStatus().isBlank()
                && request.getPaymentMethod() != null
                && !request.getPaymentMethod().isBlank()) {
            return new OrderClient.OrderSnapshot(
                    request.getOrderId(),
                    buyerId,
                    request.getTownId(),
                    request.getOrderNumber(),
                    request.getOrderStatus(),
                    "PENDING",
                    request.getPaymentMethod(),
                    request.getAmount(),
                    request.getBuyerPhone());
        }
        return orderClient.getOrder(request.getOrderId(), buyerId);
    }

    /** Glam/laundry partial prepay passes an explicit charge; grocery uses full order total from order-service. */
    private static BigDecimal resolvePaymentChargeAmount(
            InitiatePaymentRequest request, OrderClient.OrderSnapshot order) {
        if (request.getAmount() != null && request.getAmount().signum() > 0) {
            return request.getAmount().setScale(2, RoundingMode.HALF_UP);
        }
        return order.totalAmount();
    }

    private void validateOrderForPayment(OrderClient.OrderSnapshot order, UUID townId, UUID buyerId) {
        if (!order.buyerId().equals(buyerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Order does not belong to buyer");
        }
        if (!order.townId().equals(townId)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Town mismatch");
        }
        if (!"ONLINE".equals(order.paymentMethod())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Order is not an online payment order");
        }
        if ("WALLET_LOAD".equals(order.status())) {
            return;
        }
        if (!"PAYMENT_PENDING".equals(order.status()) && !"PAYMENT_FAILED".equals(order.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "Order is not awaiting payment");
        }
    }

    private PaymentResponse toInitiateResponse(Payment payment) {
        return toInitiateResponse(payment, null, null);
    }

    private PaymentResponse toInitiateResponse(Payment payment, String prefillContact) {
        return toInitiateResponse(payment, prefillContact, null);
    }

    private PaymentResponse toInitiateResponse(Payment payment, String prefillContact, String orderNumber) {
        boolean live = isConfigured(payment.getGateway() == null ? PaymentGateway.RAZORPAY : payment.getGateway());
        String upiIntent = live ? null : "upi://pay?pa=hyperlocalmart@razorpay&pn=KoyaKart&am="
                + payment.getAmount().toPlainString()
                + "&tn=Order-" + payment.getOrderId();
        String qrPayload = live ? null : "upi://pay?order=" + payment.getOrderId();
        return PaymentResponse.builder()
                .paymentId(payment.getId())
                .orderId(payment.getOrderId())
                .status(payment.getStatus())
                .gateway(payment.getGateway())
                .amount(payment.getAmount())
                .upiIntent(upiIntent)
                .qrPayload(qrPayload)
                .checkout(checkoutFor(payment, prefillContact, orderNumber))
                .build();
    }

    private GatewayCheckoutResponse checkoutFor(Payment payment, String prefillContact, String orderNumber) {
        if (payment.getGatewayOrderId() == null) {
            return null;
        }
        PaymentGateway gateway = payment.getGateway() == null ? PaymentGateway.RAZORPAY : payment.getGateway();
        return GatewayCheckoutResponse.builder()
                .gateway(gateway.name())
                .keyId(gateway == PaymentGateway.RAZORPAY && paymentProperties.isRazorpayConfigured()
                        ? paymentProperties.getRazorpayKeyId() : null)
                .gatewayOrderId(payment.getGatewayOrderId())
                .paymentSessionId(gateway == PaymentGateway.CASHFREE ? payment.getGatewaySession() : null)
                .redirectUrl(gateway == PaymentGateway.PHONEPE ? payment.getGatewaySession() : null)
                .mode(gateway == PaymentGateway.CASHFREE
                        ? (paymentProperties.isCashfreeSandbox() ? "sandbox" : "production")
                        : (paymentProperties.isPhonePeSandbox() ? "sandbox" : "production"))
                .amountPaise(RazorpayMoney.toPaise(payment.getAmount()))
                .currency(payment.getCurrency() == null ? "INR" : payment.getCurrency())
                .name(paymentProperties.getCheckoutName())
                .description("Order " + (orderNumber == null || orderNumber.isBlank() ? payment.getOrderId() : orderNumber))
                .prefillContact(prefillContact)
                .logoUrl(blankToNull(paymentProperties.getCheckoutLogoUrl()))
                .build();
    }

    private PaymentDetailResponse toDetail(Payment payment) {
        return PaymentDetailResponse.builder()
                .paymentId(payment.getId())
                .orderId(payment.getOrderId())
                .townId(payment.getTownId())
                .status(payment.getStatus())
                .gateway(payment.getGateway())
                .amount(payment.getAmount())
                .currency(payment.getCurrency())
                .gatewayPaymentId(payment.getGatewayPaymentId())
                .paidAt(payment.getPaidAt())
                .build();
    }

    private boolean completeHireDriverSubscriptionFromGateway(String gatewayOrderId, String gatewayPaymentId) {
        if (hireDriverClient.completeSubscriptionFromGateway(gatewayOrderId, gatewayPaymentId)) {
            Payment payment = findPendingOrAny(gatewayOrderId);
            if (payment != null) {
                markSuccess(payment, gatewayPaymentId);
            }
            return true;
        }
        return completeHireDriverAcceptRechargeFromGateway(gatewayOrderId, gatewayPaymentId);
    }

    private boolean completeHireDriverAcceptRechargeFromGateway(String gatewayOrderId, String gatewayPaymentId) {
        if (hireDriverClient.completeAcceptRechargeFromGateway(gatewayOrderId, gatewayPaymentId)) {
            Payment payment = findPendingOrAny(gatewayOrderId);
            if (payment != null) {
                markSuccess(payment, gatewayPaymentId);
            }
            return true;
        }
        return completeHireDriverSecurityDepositTopUpFromGateway(gatewayOrderId, gatewayPaymentId);
    }

    private boolean completeHireDriverSecurityDepositTopUpFromGateway(String gatewayOrderId, String gatewayPaymentId) {
        if (!hireDriverClient.completeSecurityDepositTopUpFromGateway(gatewayOrderId, gatewayPaymentId)) {
            return false;
        }
        Payment payment = findPendingOrAny(gatewayOrderId);
        if (payment != null) {
            markSuccess(payment, gatewayPaymentId);
        }
        return true;
    }

    private void markSuccess(Payment payment, String gatewayPaymentId) {
        if (payment.getStatus() == PaymentStatus.SUCCESS) {
            return;
        }
        payment.setStatus(PaymentStatus.SUCCESS);
        if (gatewayPaymentId != null && !gatewayPaymentId.isBlank()) {
            payment.setGatewayPaymentId(gatewayPaymentId);
        }
        payment.setPaidAt(Instant.now());
        paymentRepository.save(payment);
        paymentOrderNotificationService.notifyPaymentSuccess(payment);
        membershipService.completeBundledForOrder(payment.getOrderId(), gatewayPaymentId);
    }

    private void markFailed(Payment payment, String reason) {
        payment.setStatus(PaymentStatus.FAILED);
        paymentRepository.save(payment);
        paymentOrderNotificationService.notifyPaymentFailed(payment, reason);
    }

    private void captureStubPayload(Map<String, Object> payload) {
        UUID orderId = UUID.fromString(String.valueOf(payload.get("orderId")));
        String gatewayPaymentId = payload.get("gatewayPaymentId") != null
                ? String.valueOf(payload.get("gatewayPaymentId"))
                : "gw-" + UUID.randomUUID();
        Payment payment = paymentRepository.findFirstByOrderIdAndStatusOrderByCreatedAtDesc(orderId, PaymentStatus.PENDING)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Pending payment not found for order"));
        markSuccess(payment, gatewayPaymentId);
    }

    private boolean verifyRazorpayWebhook(String rawBody, String headerSignature, Map<String, Object> payload) {
        if (paymentProperties.isWebhookConfigured()) {
            return RazorpaySignatures.verifyWebhook(rawBody, headerSignature, paymentProperties.getRazorpayWebhookSecret());
        }
        if (paymentProperties.isRazorpayConfigured()) {
            return false;
        }
        if (!paymentProperties.isDevWebhookBypassEnabled()) {
            return false;
        }
        String signature = headerSignature;
        if (signature == null && payload.get("signature") != null) {
            signature = String.valueOf(payload.get("signature"));
        }
        return paymentProperties.getDevWebhookBypassSecret().equals(signature);
    }

    private void assertGatewayPaymentOk(String gatewayPaymentId, String expectedOrderId) {
        if (!paymentProperties.isRazorpayConfigured()) {
            return;
        }
        RazorpayPayment fetched = razorpayClient.fetchPayment(gatewayPaymentId);
        if (fetched.orderId() != null && !fetched.orderId().equals(expectedOrderId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Razorpay payment does not match order");
        }
        if (fetched.isFailed()) {
            throw new BusinessException(ErrorCode.CONFLICT, "Razorpay payment failed");
        }
        if (!fetched.isSuccessful()) {
            throw new BusinessException(ErrorCode.CONFLICT, "Razorpay payment is not captured yet");
        }
    }

    private Payment findPendingOrAny(String gatewayOrderId) {
        if (gatewayOrderId == null || gatewayOrderId.isBlank()) {
            return null;
        }
        return paymentRepository.findByGatewayOrderId(gatewayOrderId).orElse(null);
    }

    private void markRefundProcessed(String gatewayRefundId, String gatewayPaymentId) {
        Refund refund = null;
        if (gatewayRefundId != null && !gatewayRefundId.isBlank()) {
            refund = refundRepository.findByGatewayRefundId(gatewayRefundId).orElse(null);
        }
        if (refund == null && gatewayPaymentId != null && !gatewayPaymentId.isBlank()) {
            Payment payment = paymentRepository.findFirstByGatewayPaymentId(gatewayPaymentId).orElse(null);
            if (payment != null) {
                refund = refundRepository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(
                        payment.getOrderId(), List.of(RefundStatus.INITIATED, RefundStatus.PROCESSING))
                        .orElse(null);
            }
        }
        if (refund == null || refund.getStatus() == RefundStatus.REFUNDED) {
            return;
        }
        refund.setStatus(RefundStatus.REFUNDED);
        refund.setRefundedAt(Instant.now());
        refundRepository.save(refund);
    }

    private Map<String, Object> parseJson(String rawBody) {
        if (rawBody == null || rawBody.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Empty webhook body");
        }
        try {
            return objectMapper.readValue(rawBody, new TypeReference<Map<String, Object>>() {});
        } catch (Exception ex) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid webhook JSON");
        }
    }

    private static String contactPhone(InitiatePaymentRequest request, OrderClient.OrderSnapshot order) {
        if (request.getBuyerPhone() != null && !request.getBuyerPhone().isBlank()) {
            return request.getBuyerPhone();
        }
        return order.buyerPhone();
    }

    private static String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String value : values) {
            if (value != null && !value.isBlank() && !"null".equals(value)) {
                return value;
            }
        }
        return null;
    }

    private static java.util.Map<String, String> gatewayChoice(PaymentGateway gateway, String label) {
        java.util.Map<String, String> row = new java.util.LinkedHashMap<>();
        row.put("id", gateway.name());
        row.put("label", label);
        return row;
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
