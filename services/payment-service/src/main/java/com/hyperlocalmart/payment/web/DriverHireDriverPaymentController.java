package com.hyperlocalmart.payment.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.payment.dto.request.SubscriptionPaymentRequest;
import com.hyperlocalmart.payment.dto.response.DriverHirePerRideFeeResponse;
import com.hyperlocalmart.payment.dto.response.SettlementResponse;
import com.hyperlocalmart.payment.security.AuthUserPrincipal;
import com.hyperlocalmart.payment.service.DriverHirePerRideFeeService;
import com.hyperlocalmart.payment.service.SettlementService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestBody;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payments/driver-hire/me")
@RequiredArgsConstructor
public class DriverHireDriverPaymentController {

    private final DriverHirePerRideFeeService driverHirePerRideFeeService;
    private final SettlementService settlementService;

    @GetMapping("/trip-fees")
    public ResponseEntity<ApiResponse<List<DriverHirePerRideFeeResponse>>> myTripFees(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(defaultValue = "50") int limit,
            HttpServletRequest httpRequest) {
        requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHirePerRideFeeService.listForDriver(principal.getUserId(), limit)));
    }

    /** Open Koyakart trip-fee bills sent to this driver (pay or awaiting confirmation). */
    @GetMapping("/bills")
    public ResponseEntity<ApiResponse<Map<String, List<SettlementResponse>>>> myBills(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "items", settlementService.pendingDriverBills(principal.getUserId()))));
    }

    /** Trip-fee bills Koyakart has confirmed as paid by this driver. */
    @GetMapping({"/paid-bills", "/bills/history"})
    public ResponseEntity<ApiResponse<Map<String, List<SettlementResponse>>>> myBillPaymentHistory(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "items", settlementService.paidDriverTripFeeBills(principal.getUserId()))));
    }

    @PostMapping("/bills/{settlementId}/pay")
    public ResponseEntity<ApiResponse<SettlementResponse>> payBill(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID settlementId,
            @Valid @RequestBody SubscriptionPaymentRequest request,
            HttpServletRequest httpRequest) {
        requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                settlementService.submitDriverBillPayment(
                        principal.getUserId(), principal.getUserId(), settlementId, request)));
    }

    private static void requireHireDriver(AuthUserPrincipal principal) {
        if (principal == null || principal.getRoles() == null || !principal.getRoles().contains("HIRE_DRIVER")) {
            throw new org.springframework.security.access.AccessDeniedException("Hire driver role required");
        }
    }
}