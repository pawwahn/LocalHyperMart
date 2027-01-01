package com.hyperlocalmart.user.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.user.dto.request.HireDriverKycUpdateRequest;
import com.hyperlocalmart.user.dto.request.HireDriverRatesRequest;
import com.hyperlocalmart.user.dto.request.HireDriverRegisterOtpRequest;
import com.hyperlocalmart.user.dto.request.HireDriverRegisterOtpVerifyRequest;
import com.hyperlocalmart.user.dto.request.HireDriverRegisterRequest;
import com.hyperlocalmart.user.dto.response.HireDriverRegisterOtpVerifyResponse;
import com.hyperlocalmart.user.dto.request.HireDriverTownExpansionRequest;
import com.hyperlocalmart.user.dto.response.HireDriverTownRequestResponse;
import com.hyperlocalmart.user.service.HireDriverTownRequestService;
import com.hyperlocalmart.user.dto.request.HireDriverPerRideFeeAckRequest;
import com.hyperlocalmart.user.dto.request.HireDriverAcceptRechargePurchaseRequest;
import com.hyperlocalmart.user.dto.request.HireDriverSubscriptionPurchaseRequest;
import com.hyperlocalmart.user.dto.response.HireDriverAcceptRechargePurchaseResponse;
import com.hyperlocalmart.user.dto.request.HireDriverSecurityDepositTopUpPurchaseRequest;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityDepositTopUpPurchaseResponse;
import com.hyperlocalmart.user.service.HireDriverAcceptRechargePurchaseService;
import com.hyperlocalmart.user.service.HireDriverSecurityDepositTopUpPurchaseService;
import com.hyperlocalmart.user.dto.response.HireDriverProfileResponse;
import com.hyperlocalmart.user.dto.response.HireDriverSubscriptionHistoryItem;
import com.hyperlocalmart.user.dto.response.HireDriverSubscriptionPurchaseResponse;
import com.hyperlocalmart.user.dto.request.HireDriverSecurityDepositRefundRequestBody;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityDepositRefundView;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityLedgerItem;
import com.hyperlocalmart.user.service.HireDriverSecurityDepositRefundService;
import com.hyperlocalmart.user.service.HireDriverSecurityService;
import com.hyperlocalmart.user.service.HireDriverSubscriptionService;
import com.hyperlocalmart.user.security.AuthUserPrincipal;
import com.hyperlocalmart.user.security.HireDriverRoleAuth;
import com.hyperlocalmart.user.service.HireDriverService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class HireDriverController {

    private final HireDriverService hireDriverService;
    private final HireDriverSubscriptionService subscriptionService;
    private final HireDriverAcceptRechargePurchaseService acceptRechargePurchaseService;
    private final HireDriverSecurityDepositTopUpPurchaseService securityDepositTopUpPurchaseService;
    private final HireDriverTownRequestService townRequestService;
    private final HireDriverSecurityService securityService;
    private final HireDriverSecurityDepositRefundService securityDepositRefundService;

    @PostMapping("/api/v1/hire-drivers/town-requests")
    public ResponseEntity<ApiResponse<HireDriverTownRequestResponse>> townRequest(
            @Valid @RequestBody HireDriverTownExpansionRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponses.ok(httpRequest, townRequestService.submit(request)));
    }

    @PostMapping("/api/v1/hire-drivers/register-otp/request")
    public ResponseEntity<ApiResponse<Void>> requestRegisterOtp(
            @Valid @RequestBody HireDriverRegisterOtpRequest request,
            HttpServletRequest httpRequest) {
        hireDriverService.requestRegisterOtp(request.getPhone());
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, "OTP sent", null));
    }

    @PostMapping("/api/v1/hire-drivers/register-otp/verify")
    public ResponseEntity<ApiResponse<HireDriverRegisterOtpVerifyResponse>> verifyRegisterOtp(
            @Valid @RequestBody HireDriverRegisterOtpVerifyRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, hireDriverService.verifyRegisterOtp(request.getPhone(), request.getOtp())));
    }

    @PostMapping("/api/v1/hire-drivers/register")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> register(
            @Valid @RequestBody HireDriverRegisterRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponses.ok(httpRequest, hireDriverService.register(request)));
    }

    @GetMapping("/api/v1/hire-drivers/me")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> me(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.me(principal.getUserId())));
    }

    @PutMapping("/api/v1/hire-drivers/me/kyc")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> kyc(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody HireDriverKycUpdateRequest request,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest,
                hireDriverService.updateKyc(
                        principal.getUserId(),
                        request.getAadhaarMediaId(),
                        request.getDrivingLicenseMediaId())));
    }

    @PutMapping("/api/v1/hire-drivers/me/rates")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> rates(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody HireDriverRatesRequest request,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.updateRates(principal.getUserId(), request)));
    }

    @PutMapping("/api/v1/hire-drivers/me/online")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> online(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam boolean online,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.setOnline(principal.getUserId(), online)));
    }

    @PostMapping("/api/v1/hire-drivers/me/blocked-dates")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> blockDate(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.blockDate(principal.getUserId(), date)));
    }

    @DeleteMapping("/api/v1/hire-drivers/me/blocked-dates")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> unblockDate(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.unblockDate(principal.getUserId(), date)));
    }

    @PostMapping("/api/v1/hire-drivers/me/per-ride-fee/acknowledge")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> acknowledgePerRideFee(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody HireDriverPerRideFeeAckRequest request,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, hireDriverService.acknowledgePerRideFee(principal.getUserId(), request.getPlan())));
    }

    @PostMapping("/api/v1/hire-drivers/me/accept-recharge/purchase")
    public ResponseEntity<ApiResponse<HireDriverAcceptRechargePurchaseResponse>> purchaseAcceptRecharge(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody HireDriverAcceptRechargePurchaseRequest request,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(
                httpRequest, acceptRechargePurchaseService.startPurchase(principal.getUserId(), request)));
    }

    @PostMapping("/api/v1/hire-drivers/me/security-deposit/top-up/purchase")
    public ResponseEntity<ApiResponse<HireDriverSecurityDepositTopUpPurchaseResponse>> purchaseSecurityDepositTopUp(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody(required = false) HireDriverSecurityDepositTopUpPurchaseRequest request,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        HireDriverSecurityDepositTopUpPurchaseRequest body =
                request == null ? new HireDriverSecurityDepositTopUpPurchaseRequest() : request;
        if (body.getPaymentGateway() == null || body.getPaymentGateway().isBlank()) {
            body.setPaymentGateway("RAZORPAY");
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(
                httpRequest,
                securityDepositTopUpPurchaseService.startPurchase(principal.getUserId(), body)));
    }

    @GetMapping("/api/v1/hire-drivers/me/security-deposit/top-up/purchase/{purchaseId}")
    public ResponseEntity<ApiResponse<HireDriverSecurityDepositTopUpPurchaseResponse>> securityDepositTopUpPurchase(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID purchaseId,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest,
                securityDepositTopUpPurchaseService.getPurchase(principal.getUserId(), purchaseId)));
    }

    @GetMapping("/api/v1/hire-drivers/me/accept-recharge/purchase/{purchaseId}")
    public ResponseEntity<ApiResponse<HireDriverAcceptRechargePurchaseResponse>> acceptRechargePurchase(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID purchaseId,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, acceptRechargePurchaseService.getPurchase(principal.getUserId(), purchaseId)));
    }

    @PostMapping("/api/v1/hire-drivers/me/subscription/purchase")
    public ResponseEntity<ApiResponse<HireDriverSubscriptionPurchaseResponse>> purchaseSubscription(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody HireDriverSubscriptionPurchaseRequest request,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(
                httpRequest, subscriptionService.startPurchase(principal.getUserId(), request)));
    }

    @GetMapping("/api/v1/hire-drivers/me/subscription/purchase/{purchaseId}")
    public ResponseEntity<ApiResponse<HireDriverSubscriptionPurchaseResponse>> subscriptionPurchase(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID purchaseId,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, subscriptionService.getPurchase(principal.getUserId(), purchaseId)));
    }

    @GetMapping("/api/v1/hire-drivers/me/subscription/history")
    public ResponseEntity<ApiResponse<List<HireDriverSubscriptionHistoryItem>>> subscriptionHistory(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(defaultValue = "20") int limit,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, subscriptionService.listHistory(principal.getUserId(), limit)));
    }

    @GetMapping("/api/v1/hire-drivers/me/security-deposit/ledger")
    public ResponseEntity<ApiResponse<List<HireDriverSecurityLedgerItem>>> securityDepositLedger(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(defaultValue = "30") int limit,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, securityService.listSecurityLedger(principal.getUserId(), limit)));
    }

    @PostMapping("/api/v1/hire-drivers/me/security-deposit/refund-request")
    public ResponseEntity<ApiResponse<HireDriverSecurityDepositRefundView>> requestSecurityDepositRefund(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody(required = false) HireDriverSecurityDepositRefundRequestBody body,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(
                httpRequest, securityDepositRefundService.requestRefund(principal.getUserId(), body)));
    }

    @GetMapping("/api/v1/hire-drivers/me/security-deposit/refund-request")
    public ResponseEntity<ApiResponse<HireDriverSecurityDepositRefundView>> currentSecurityDepositRefund(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        HireDriverRoleAuth.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, securityDepositRefundService.currentForDriver(principal.getUserId())));
    }
}