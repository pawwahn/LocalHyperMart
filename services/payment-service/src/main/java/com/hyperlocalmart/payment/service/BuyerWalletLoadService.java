package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.client.TownClient;
import com.hyperlocalmart.payment.dto.request.InitiatePaymentRequest;
import com.hyperlocalmart.payment.dto.request.WalletCreditRequest;
import com.hyperlocalmart.payment.dto.response.PaymentResponse;
import com.hyperlocalmart.payment.dto.response.WalletLoadListResponse;
import com.hyperlocalmart.payment.dto.response.WalletLoadSummaryResponse;
import com.hyperlocalmart.payment.entity.BuyerWalletLoadRequest;
import com.hyperlocalmart.payment.entity.Payment;
import com.hyperlocalmart.payment.entity.PaymentGateway;
import com.hyperlocalmart.payment.repository.BuyerWalletLoadRequestRepository;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class BuyerWalletLoadService {

    private static final BigDecimal MIN = new BigDecimal("50");
    private static final BigDecimal MAX = new BigDecimal("10000");

    private final BuyerWalletLoadRequestRepository loadRepository;
    private final PaymentService paymentService;
    private final WalletService walletService;
    private final TownClient townClient;

    public BuyerWalletLoadService(
            BuyerWalletLoadRequestRepository loadRepository,
            @Lazy PaymentService paymentService,
            WalletService walletService,
            TownClient townClient) {
        this.loadRepository = loadRepository;
        this.paymentService = paymentService;
        this.walletService = walletService;
        this.townClient = townClient;
    }

    public static String orderNumberFor(UUID loadId) {
        if (loadId == null) {
            return "";
        }
        String raw = loadId.toString().replace("-", "");
        int end = Math.min(8, raw.length());
        return "WL" + raw.substring(0, end).toUpperCase();
    }

    @Transactional
    public PaymentResponse initiate(
            UUID userId, UUID townId, BigDecimal amount, PaymentGateway gateway, String idempotencyKey) {
        if (!townClient.buyerWalletTopUpEnabled()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Adding money to wallet is turned off");
        }
        if (townId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Choose your town first");
        }
        BigDecimal loadAmount = amount == null ? BigDecimal.ZERO : amount.setScale(2, RoundingMode.HALF_UP);
        if (loadAmount.compareTo(MIN) < 0 || loadAmount.compareTo(MAX) > 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Add between ₹50 and ₹10,000 at a time");
        }
        String key = idempotencyKey == null || idempotencyKey.isBlank()
                ? "wallet-load-" + UUID.randomUUID()
                : idempotencyKey;
        BuyerWalletLoadRequest load = loadRepository.save(BuyerWalletLoadRequest.builder()
                .userId(userId)
                .townId(townId)
                .amount(loadAmount)
                .status("PENDING")
                .build());
        InitiatePaymentRequest request = new InitiatePaymentRequest();
        request.setOrderId(load.getId());
        request.setTownId(townId);
        request.setGateway(gateway == null ? PaymentGateway.RAZORPAY : gateway);
        request.setAmount(loadAmount);
        request.setOrderNumber(orderNumberFor(load.getId()));
        request.setOrderStatus("WALLET_LOAD");
        request.setPaymentMethod("ONLINE");
        PaymentResponse payment = paymentService.initiate(userId, request, key);
        load.setPaymentId(payment.getPaymentId());
        loadRepository.save(load);
        return payment;
    }

  /** @return true when payment was a wallet load (handled here, skip order-service). */
    @Transactional
    public boolean completeLoadOnPaymentSuccess(Payment payment) {
        if (payment == null || payment.getOrderId() == null) {
            return false;
        }
        BuyerWalletLoadRequest load = loadRepository.findById(payment.getOrderId()).orElse(null);
        if (load == null) {
            return false;
        }
        if (!load.getUserId().equals(payment.getBuyerId())) {
            return true;
        }
        if ("CREDITED".equals(load.getStatus())) {
            return true;
        }
        WalletCreditRequest credit = new WalletCreditRequest();
        credit.setUserId(load.getUserId());
        credit.setAmount(load.getAmount());
        credit.setReferenceType("WALLET_LOAD");
        credit.setReferenceId(load.getId());
        credit.setOrderId(load.getId());
        credit.setNote("Wallet top-up");
        walletService.credit(credit);
        load.setStatus("CREDITED");
        load.setCreditedAt(Instant.now());
        load.setPaymentId(payment.getId());
        loadRepository.save(load);
        return true;
    }

    @Transactional
    public boolean markLoadFailed(Payment payment) {
        if (payment == null || payment.getOrderId() == null) {
            return false;
        }
        BuyerWalletLoadRequest load = loadRepository.findById(payment.getOrderId()).orElse(null);
        if (load == null) {
            return false;
        }
        if (!"CREDITED".equals(load.getStatus())) {
            load.setStatus("FAILED");
            loadRepository.save(load);
        }
        return true;
    }

    public boolean isWalletLoadOrder(UUID orderId) {
        return orderId != null && loadRepository.findById(orderId).isPresent();
    }

    @Transactional(readOnly = true)
    public WalletLoadListResponse listForBuyer(UUID userId, UUID townId, int limit) {
        if (userId == null || townId == null) {
            return WalletLoadListResponse.builder().items(List.of()).build();
        }
        int capped = Math.min(Math.max(limit, 1), 80);
        List<BuyerWalletLoadRequest> rows = loadRepository.findByUserIdAndTownIdOrderByCreatedAtDesc(
                userId, townId, PageRequest.of(0, capped));
        List<WalletLoadSummaryResponse> items = rows.stream()
                .map(load -> WalletLoadSummaryResponse.builder()
                        .id(load.getId())
                        .orderNumber(orderNumberFor(load.getId()))
                        .amount(load.getAmount())
                        .status(load.getStatus())
                        .createdAt(load.getCreatedAt())
                        .creditedAt(load.getCreditedAt())
                        .build())
                .toList();
        return WalletLoadListResponse.builder().items(items).build();
    }
}