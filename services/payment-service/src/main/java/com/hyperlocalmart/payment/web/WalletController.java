package com.hyperlocalmart.payment.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.payment.dto.request.WalletLoadRequest;
import com.hyperlocalmart.payment.dto.response.PaymentResponse;
import com.hyperlocalmart.payment.dto.response.WalletBalanceResponse;
import com.hyperlocalmart.payment.dto.response.WalletLoadListResponse;
import com.hyperlocalmart.payment.dto.response.WalletTransactionListResponse;
import com.hyperlocalmart.payment.security.AuthUserPrincipal;
import com.hyperlocalmart.payment.service.BuyerWalletLoadService;
import com.hyperlocalmart.payment.service.WalletService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payments/wallet")
@RequiredArgsConstructor
public class WalletController {

    private final WalletService walletService;
    private final BuyerWalletLoadService buyerWalletLoadService;

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<WalletBalanceResponse>> myBalance(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, walletService.getBalance(principal.getUserId())));
    }

    @PostMapping("/load")
    public ResponseEntity<ApiResponse<PaymentResponse>> load(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody WalletLoadRequest request,
            HttpServletRequest httpRequest) {
        PaymentResponse payment = buyerWalletLoadService.initiate(
                principal.getUserId(),
                request.getTownId(),
                request.getAmount(),
                request.getGateway(),
                idempotencyKey);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(httpRequest, payment));
    }

    @GetMapping("/me/loads")
    public ResponseEntity<ApiResponse<WalletLoadListResponse>> myLoads(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam UUID townId,
            @RequestParam(defaultValue = "40") int limit,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                buyerWalletLoadService.listForBuyer(principal.getUserId(), townId, limit)));
    }

    @GetMapping("/me/transactions")
    public ResponseEntity<ApiResponse<WalletTransactionListResponse>> myTransactions(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(defaultValue = "40") int limit,
            @RequestParam(defaultValue = "0") int offset,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                walletService.listTransactions(principal.getUserId(), limit, offset)));
    }
}
