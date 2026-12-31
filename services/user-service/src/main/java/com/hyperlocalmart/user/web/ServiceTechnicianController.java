package com.hyperlocalmart.user.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianApplyRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianOnlineRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianRegisterOtpRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianRegisterOtpVerifyRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianSecurityDepositRefundRequestBody;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianProfileResponse;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianRegisterOtpVerifyResponse;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianSecurityDepositRefundView;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianSecurityLedgerItem;
import com.hyperlocalmart.user.security.AuthUserPrincipal;
import com.hyperlocalmart.user.security.ServiceTechnicianRoleAuth;
import com.hyperlocalmart.user.service.ServiceTechnicianSecurityDepositRefundService;
import com.hyperlocalmart.user.service.ServiceTechnicianSecurityService;
import com.hyperlocalmart.user.service.ServiceTechnicianService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/service-technicians")
@RequiredArgsConstructor
public class ServiceTechnicianController {

    private final ServiceTechnicianService serviceTechnicianService;
    private final ServiceTechnicianSecurityService securityService;
    private final ServiceTechnicianSecurityDepositRefundService securityDepositRefundService;

    @PostMapping("/register-otp/request")
    public ResponseEntity<ApiResponse<Void>> requestRegisterOtp(
            @Valid @RequestBody ServiceTechnicianRegisterOtpRequest request,
            HttpServletRequest httpRequest) {
        serviceTechnicianService.requestRegisterOtp(request.getPhone());
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, "OTP sent", null));
    }

    @PostMapping("/register-otp/verify")
    public ResponseEntity<ApiResponse<ServiceTechnicianRegisterOtpVerifyResponse>> verifyRegisterOtp(
            @Valid @RequestBody ServiceTechnicianRegisterOtpVerifyRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest,
                serviceTechnicianService.verifyRegisterOtp(request.getPhone(), request.getOtp())));
    }

    @PostMapping("/apply")
    public ResponseEntity<ApiResponse<ServiceTechnicianProfileResponse>> apply(
            @Valid @RequestBody ServiceTechnicianApplyRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                ApiResponses.ok(httpRequest, serviceTechnicianService.apply(request)));
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<ServiceTechnicianProfileResponse>> me(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        ServiceTechnicianRoleAuth.requireServiceTechnician(principal);
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, serviceTechnicianService.me(principal.getUserId())));
    }

    @PatchMapping("/me/online")
    public ResponseEntity<ApiResponse<ServiceTechnicianProfileResponse>> online(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody ServiceTechnicianOnlineRequest request,
            HttpServletRequest httpRequest) {
        ServiceTechnicianRoleAuth.requireServiceTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest,
                serviceTechnicianService.setOnline(principal.getUserId(), Boolean.TRUE.equals(request.getOnline()))));
    }

    @GetMapping("/me/security-deposit/ledger")
    public ResponseEntity<ApiResponse<List<ServiceTechnicianSecurityLedgerItem>>> securityDepositLedger(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(defaultValue = "30") int limit,
            HttpServletRequest httpRequest) {
        ServiceTechnicianRoleAuth.requireServiceTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, securityService.listSecurityLedger(principal.getUserId(), limit)));
    }

    @GetMapping("/me/security-deposit/refund-preview")
    public ResponseEntity<ApiResponse<ServiceTechnicianSecurityDepositRefundView>> securityDepositRefundPreview(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        ServiceTechnicianRoleAuth.requireServiceTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, securityDepositRefundService.previewRefund(principal.getUserId())));
    }

    @PostMapping("/me/security-deposit/refund-request")
    public ResponseEntity<ApiResponse<ServiceTechnicianSecurityDepositRefundView>> requestSecurityDepositRefund(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody(required = false) ServiceTechnicianSecurityDepositRefundRequestBody body,
            HttpServletRequest httpRequest) {
        ServiceTechnicianRoleAuth.requireServiceTechnician(principal);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(
                httpRequest, securityDepositRefundService.requestRefund(principal.getUserId(), body)));
    }

    @GetMapping("/me/security-deposit/refund-request")
    public ResponseEntity<ApiResponse<ServiceTechnicianSecurityDepositRefundView>> currentSecurityDepositRefund(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        ServiceTechnicianRoleAuth.requireServiceTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, securityDepositRefundService.currentForTechnician(principal.getUserId())));
    }
}