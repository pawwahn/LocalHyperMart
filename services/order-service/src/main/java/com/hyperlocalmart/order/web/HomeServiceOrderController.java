package com.hyperlocalmart.order.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceHubAssignRequest;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceOtpRequest;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceOrderResponse;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceQuoteRequest;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceTechnicianStatsResponse;
import com.hyperlocalmart.order.dto.homeservice.PlaceHomeServiceOrderRequest;
import com.hyperlocalmart.order.dto.homeservice.RateHomeServiceOrderRequest;
import com.hyperlocalmart.order.dto.response.PaymentInfoResponse;
import com.hyperlocalmart.order.homeservice.HomeServiceCatalog;
import com.hyperlocalmart.order.security.AuthUserPrincipal;
import com.hyperlocalmart.order.security.HomeServiceAccess;
import com.hyperlocalmart.order.service.HomeServiceAssignVisitService;
import com.hyperlocalmart.order.service.HomeServiceOrderService;
import com.hyperlocalmart.order.service.HomeServiceTechnicianStatsService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/orders/home-services")
@RequiredArgsConstructor
public class HomeServiceOrderController {

    private final HomeServiceOrderService homeServiceOrderService;
    private final HomeServiceAssignVisitService assignVisitService;
    private final HomeServiceTechnicianStatsService technicianStatsService;

    @GetMapping("/catalog")
    public ResponseEntity<ApiResponse<List<HomeServiceCatalog.CategoryCard>>> catalog(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam UUID townId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, homeServiceOrderService.catalog(townId)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> place(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody PlaceHomeServiceOrderRequest request,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(httpRequest,
                homeServiceOrderService.place(principal.getUserId(), principal.getPhone(), request)));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<HomeServiceOrderResponse>>> myOrders(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam UUID townId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                homeServiceOrderService.buyerOrders(principal.getUserId(), townId)));
    }

    @GetMapping("/hub/searching")
    public ResponseEntity<ApiResponse<List<HomeServiceOrderResponse>>> hubSearching(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam UUID townId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireHubOrSuper(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, assignVisitService.hubSearching(townId)));
    }

    @GetMapping("/tech/invites")
    public ResponseEntity<ApiResponse<List<HomeServiceOrderResponse>>> techInvites(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.openInvites(principal.getUserId())));
    }

    @GetMapping("/tech/jobs")
    public ResponseEntity<ApiResponse<List<HomeServiceOrderResponse>>> techJobs(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.technicianJobs(principal.getUserId())));
    }

    @GetMapping("/tech/stats")
    public ResponseEntity<ApiResponse<HomeServiceTechnicianStatsResponse>> techStats(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                technicianStatsService.stats(principal.getUserId(), from, to)));
    }

    @GetMapping("/{orderId}")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> order(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                homeServiceOrderService.buyerOrder(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/payments/retry")
    public ResponseEntity<ApiResponse<PaymentInfoResponse>> retryPayment(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestParam(value = "gateway", required = false) String gateway,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, homeServiceOrderService.retryBookingPayment(
                principal.getUserId(), orderId, idempotencyKey, gateway)));
    }

    @PostMapping("/{orderId}/payments/sync")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> syncPayment(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                homeServiceOrderService.syncBookingPayment(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/rating")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> rate(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody RateHomeServiceOrderRequest request,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                homeServiceOrderService.rateBooking(principal.getUserId(), orderId, request)));
    }

    @PostMapping("/{orderId}/refund-no-technician-wallet")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> refundNoTechnicianWallet(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                homeServiceOrderService.refundNoTechnicianToWallet(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/realert-helpers")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> realertHelpers(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                homeServiceOrderService.buyerRealertHelpers(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/accept")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> accept(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.accept(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/decline")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> decline(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.decline(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/hub-assign")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> hubAssign(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody HomeServiceHubAssignRequest request,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireHubOrSuper(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.hubAssign(principal.getUserId(), orderId, request)));
    }

    @PostMapping("/{orderId}/en-route")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> enRoute(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.enRoute(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/otp/request-start")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> requestStartOtp(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.requestStartOtp(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/otp/request-complete")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> requestCompleteOtp(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.requestCompleteOtp(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/start")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> start(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody HomeServiceOtpRequest request,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.startWork(principal.getUserId(), orderId, request.getOtp())));
    }

    @PostMapping("/{orderId}/quote")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> submitQuote(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody HomeServiceQuoteRequest request,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.submitQuote(principal.getUserId(), orderId, request)));
    }

    @PostMapping("/{orderId}/quote/approve")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> approveQuote(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.approveQuote(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/quote/decline")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> declineQuote(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.declineQuote(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/complete")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> complete(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody HomeServiceOtpRequest request,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireTechnician(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.complete(principal.getUserId(), orderId, request.getOtp())));
    }

    @PostMapping("/{orderId}/cancel")
    public ResponseEntity<ApiResponse<HomeServiceOrderResponse>> cancel(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @RequestBody(required = false) Map<String, String> body,
            HttpServletRequest httpRequest) {
        HomeServiceAccess.requireBuyer(principal);
        String reason = body == null ? null : body.get("reason");
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                assignVisitService.cancel(principal.getUserId(), orderId, reason)));
    }
}
