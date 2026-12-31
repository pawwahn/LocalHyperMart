package com.hyperlocalmart.order.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.dto.driverhire.*;
import com.hyperlocalmart.order.security.AuthUserPrincipal;
import com.hyperlocalmart.order.security.DriverHireAccess;
import com.hyperlocalmart.order.service.DriverHireDriverStatsService;
import com.hyperlocalmart.order.service.DriverHireOrderService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/orders/driver-hire")
@RequiredArgsConstructor
public class DriverHireOrderController {

    private final DriverHireOrderService driverHireOrderService;
    private final DriverHireDriverStatsService driverHireDriverStatsService;

    @GetMapping("/drivers")
    public ResponseEntity<ApiResponse<DriverHireAvailableDriversResponse>> drivers(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam UUID townId,
            @RequestParam Instant tripStartAt,
            @RequestParam(required = false) Boolean haltingRequired,
            @RequestParam(required = false) Double latitude,
            @RequestParam(required = false) Double longitude,
            @RequestParam(required = false) java.math.BigDecimal searchRadiusKm,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest,
                driverHireOrderService.availableDrivers(
                        townId, tripStartAt, haltingRequired, latitude, longitude, searchRadiusKm)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> place(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody PlaceDriverHireOrderRequest request,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponses.ok(httpRequest, driverHireOrderService.place(
                        principal.getUserId(), principal.getPhone(), request)));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<DriverHireOrderResponse>>> myBookings(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam UUID townId,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.buyerOrders(principal.getUserId(), townId)));
    }

    @GetMapping("/{orderId}")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> booking(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.buyerOrder(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/invite-more")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> inviteMore(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody DriverHireInviteMoreRequest request,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.inviteMore(principal.getUserId(), orderId, request)));
    }

    @PostMapping("/{orderId}/payments/retry")
    public ResponseEntity<ApiResponse<com.hyperlocalmart.order.dto.response.PaymentInfoResponse>> retryPayment(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestParam(value = "gateway", required = false) String gateway,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, driverHireOrderService.retryBookingPayment(
                principal.getUserId(), orderId, idempotencyKey, gateway)));
    }

    @PostMapping("/{orderId}/payments/sync")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> syncPayment(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.syncBookingPayment(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/rate")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> rate(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody RateDriverHireOrderRequest request,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.rateDriver(principal.getUserId(), orderId, request)));
    }

    @PostMapping("/{orderId}/refund")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> refund(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireBuyer(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.refundBookingFee(principal.getUserId(), orderId)));
    }

    @GetMapping("/driver/stats")
    public ResponseEntity<ApiResponse<DriverHireDriverStatsResponse>> driverStats(
                    @AuthenticationPrincipal AuthUserPrincipal principal,
                    HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireDriverStatsService.stats(principal.getUserId())));
    }

    @GetMapping("/driver/invites")
    public ResponseEntity<ApiResponse<List<DriverHireOrderResponse>>> driverInvites(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.driverOpenInvites(principal.getUserId())));
    }

    @GetMapping("/driver/trips")
    public ResponseEntity<ApiResponse<List<DriverHireOrderResponse>>> driverTrips(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.driverTrips(principal.getUserId())));
    }

    @GetMapping("/driver/trips/history")
    public ResponseEntity<ApiResponse<List<DriverHireOrderResponse>>> driverTripHistory(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(defaultValue = "50") int limit,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate to,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.driverTripHistory(principal.getUserId(), limit, from, to)));
    }

    @GetMapping("/driver/trips/earnings-summary")
    public ResponseEntity<ApiResponse<DriverHireDriverEarningsSummaryResponse>> driverEarningsSummary(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate to,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.driverEarningsSummary(principal.getUserId(), from, to)));
    }

    @GetMapping("/driver/trips/{orderId}")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> driverTrip(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.driverTrip(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/accept")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> accept(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody(required = false) DriverHireAcceptRequest request,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        boolean ack = request != null && request.isNoShowPenaltyAcknowledged();
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.accept(principal.getUserId(), orderId, ack)));
    }

    @PostMapping("/{orderId}/reject")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> reject(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.reject(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/trip/request-otp")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> requestTripOtp(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.requestTripStart(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/trip/start")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> startTrip(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody DriverHireTripOtpRequest request,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.verifyTripStart(
                        principal.getUserId(), orderId, request.getOtp())));
    }

    @PostMapping("/{orderId}/trip/request-complete-otp")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> requestTripCompleteOtp(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.requestTripComplete(principal.getUserId(), orderId)));
    }

    @PostMapping("/{orderId}/trip/complete")
    public ResponseEntity<ApiResponse<DriverHireOrderResponse>> completeTrip(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID orderId,
            @Valid @RequestBody DriverHireTripOtpRequest request,
            HttpServletRequest httpRequest) {
        DriverHireAccess.requireHireDriver(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverHireOrderService.completeTrip(
                        principal.getUserId(), orderId, request.getOtp())));
    }
}