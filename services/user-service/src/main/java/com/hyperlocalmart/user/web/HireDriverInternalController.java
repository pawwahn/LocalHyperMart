package com.hyperlocalmart.user.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.user.dto.request.ApplyHireDriverRatingAggregateRequest;
import com.hyperlocalmart.user.dto.request.HireDriverNoShowPenaltyRequest;
import com.hyperlocalmart.user.dto.request.HireDriverAcceptRechargePaidRequest;
import com.hyperlocalmart.user.dto.request.HireDriverSubscriptionPaidRequest;
import com.hyperlocalmart.user.dto.response.HireDriverAcceptRechargeLedgerRow;
import com.hyperlocalmart.user.dto.request.HireDriverSecurityDepositTopUpPaidRequest;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityDepositTopUpLedgerRow;
import com.hyperlocalmart.user.service.HireDriverAcceptRechargePurchaseService;
import com.hyperlocalmart.user.service.HireDriverSecurityDepositTopUpPurchaseService;
import com.hyperlocalmart.user.dto.response.HireDriverAcceptDutyEligibilityResponse;
import com.hyperlocalmart.user.dto.response.HireDriverNoShowPenaltyResponse;
import com.hyperlocalmart.user.dto.response.HireDriverBuyerAssignedCard;
import com.hyperlocalmart.user.dto.response.HireDriverPublicCard;
import com.hyperlocalmart.user.dto.response.HireDriverSubscriptionLedgerRow;
import com.hyperlocalmart.user.dto.request.HireDriverSecurityDepositRefundPaidRequest;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityDepositRefundView;
import com.hyperlocalmart.user.service.HireDriverSecurityDepositRefundService;
import com.hyperlocalmart.user.service.HireDriverSecurityService;
import com.hyperlocalmart.user.service.HireDriverService;
import com.hyperlocalmart.user.service.HireDriverSubscriptionService;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/internal/hire-drivers")
@RequiredArgsConstructor
public class HireDriverInternalController {

    private final HireDriverService hireDriverService;
    private final HireDriverSubscriptionService subscriptionService;
    private final HireDriverAcceptRechargePurchaseService acceptRechargePurchaseService;
    private final HireDriverSecurityDepositTopUpPurchaseService securityDepositTopUpPurchaseService;
    private final HireDriverSecurityService securityService;
    private final HireDriverSecurityDepositRefundService securityDepositRefundService;

    @GetMapping
    public ResponseEntity<ApiResponse<List<HireDriverPublicCard>>> bookable(
            @RequestParam UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate tripDate,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.bookableDrivers(townId, tripDate)));
    }

    @PostMapping("/{userId}/rating-aggregate")
    public ResponseEntity<ApiResponse<Void>> ratingAggregate(
            @PathVariable UUID userId,
            @Valid @RequestBody ApplyHireDriverRatingAggregateRequest request,
            HttpServletRequest httpRequest) {
        hireDriverService.applyRatingAggregate(userId, request);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, null));
    }

    @PostMapping("/cards")
    public ResponseEntity<ApiResponse<Map<UUID, HireDriverPublicCard>>> cards(
            @RequestBody List<UUID> userIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.publicCards(userIds)));
    }

    @PostMapping("/buyer-assigned-cards")
    public ResponseEntity<ApiResponse<Map<UUID, HireDriverBuyerAssignedCard>>> buyerAssignedCards(
            @RequestBody List<UUID> userIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.buyerAssignedCards(userIds)));
    }

    @PostMapping("/subscription/payment-success")
    public ResponseEntity<ApiResponse<Void>> subscriptionPaid(
            @Valid @RequestBody HireDriverSubscriptionPaidRequest request,
            HttpServletRequest httpRequest) {
        subscriptionService.applyPaymentSuccess(request);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, null));
    }

    @GetMapping("/subscription/ledger-paid")
    public ResponseEntity<ApiResponse<List<HireDriverSubscriptionLedgerRow>>> subscriptionLedgerPaid(
            @RequestParam Instant from,
            @RequestParam Instant to,
            @RequestParam(required = false) UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, subscriptionService.paidPurchasesForLedger(from, to, townId)));
    }

    @PostMapping("/subscription/gateway-paid")
    public ResponseEntity<ApiResponse<Boolean>> subscriptionGatewayPaid(
            @RequestParam String gatewayOrderId,
            @RequestParam(required = false) String gatewayPaymentId,
            HttpServletRequest httpRequest) {
        boolean handled = subscriptionService.completeOnlineFromGateway(gatewayOrderId, gatewayPaymentId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, handled));
    }

    @PostMapping("/accept-recharge/payment-success")
    public ResponseEntity<ApiResponse<Void>> acceptRechargePaid(
            @Valid @RequestBody HireDriverAcceptRechargePaidRequest request,
            HttpServletRequest httpRequest) {
        acceptRechargePurchaseService.applyPaymentSuccess(request);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, null));
    }

    @GetMapping("/accept-recharge/ledger-paid")
    public ResponseEntity<ApiResponse<List<HireDriverAcceptRechargeLedgerRow>>> acceptRechargeLedgerPaid(
            @RequestParam Instant from,
            @RequestParam Instant to,
            @RequestParam(required = false) UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, acceptRechargePurchaseService.paidPurchasesForLedger(from, to, townId)));
    }

    @PostMapping("/accept-recharge/gateway-paid")
    public ResponseEntity<ApiResponse<Boolean>> acceptRechargeGatewayPaid(
            @RequestParam String gatewayOrderId,
            @RequestParam(required = false) String gatewayPaymentId,
            HttpServletRequest httpRequest) {
        boolean handled = acceptRechargePurchaseService.completeOnlineFromGateway(gatewayOrderId, gatewayPaymentId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, handled));
    }

    @PostMapping("/security-deposit/top-up/payment-success")
    public ResponseEntity<ApiResponse<Void>> securityDepositTopUpPaid(
            @Valid @RequestBody HireDriverSecurityDepositTopUpPaidRequest request,
            HttpServletRequest httpRequest) {
        securityDepositTopUpPurchaseService.applyPaymentSuccess(request);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, null));
    }

    @GetMapping("/security-deposit/top-up/ledger-paid")
    public ResponseEntity<ApiResponse<List<HireDriverSecurityDepositTopUpLedgerRow>>> securityDepositTopUpLedgerPaid(
            @RequestParam Instant from,
            @RequestParam Instant to,
            @RequestParam(required = false) UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, securityDepositTopUpPurchaseService.paidPurchasesForLedger(from, to, townId)));
    }

    @PostMapping("/security-deposit/top-up/gateway-paid")
    public ResponseEntity<ApiResponse<Boolean>> securityDepositTopUpGatewayPaid(
            @RequestParam String gatewayOrderId,
            @RequestParam(required = false) String gatewayPaymentId,
            HttpServletRequest httpRequest) {
        boolean handled =
                securityDepositTopUpPurchaseService.completeOnlineFromGateway(gatewayOrderId, gatewayPaymentId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, handled));
    }

    @PostMapping("/{userId}/booking-blocks")
    public ResponseEntity<ApiResponse<Void>> blockBookingDates(
            @PathVariable UUID userId,
            @RequestParam UUID bookingOrderId,
            @RequestBody List<LocalDate> dates,
            HttpServletRequest httpRequest) {
        hireDriverService.blockBookingDates(userId, bookingOrderId, dates);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, null));
    }

    @DeleteMapping("/{userId}/booking-blocks")
    public ResponseEntity<ApiResponse<Void>> releaseBookingBlocks(
            @PathVariable UUID userId,
            @RequestParam UUID bookingOrderId,
            HttpServletRequest httpRequest) {
        hireDriverService.releaseBookingBlocks(userId, bookingOrderId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, null));
    }

    @GetMapping("/{userId}/accept-duty-eligibility")
    public ResponseEntity<ApiResponse<HireDriverAcceptDutyEligibilityResponse>> acceptDutyEligibility(
            @PathVariable UUID userId,
            @RequestParam UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, securityService.resolveAcceptDutyEligibility(userId, townId)));
    }

    @PostMapping("/no-show-penalty")
    public ResponseEntity<ApiResponse<HireDriverNoShowPenaltyResponse>> noShowPenalty(
            @Valid @RequestBody HireDriverNoShowPenaltyRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, securityService.applyNoShowPenalty(request)));
    }

    @GetMapping("/security-deposit/refund-requests")
    public ResponseEntity<ApiResponse<List<HireDriverSecurityDepositRefundView>>> securityDepositRefundRequests(
            @RequestParam(required = false) UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, securityDepositRefundService.listRequested(townId)));
    }

    @PostMapping("/security-deposit/refund-paid")
    public ResponseEntity<ApiResponse<HireDriverSecurityDepositRefundView>> securityDepositRefundPaid(
            @Valid @RequestBody HireDriverSecurityDepositRefundPaidRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, securityDepositRefundService.applyPaid(request)));
    }
}