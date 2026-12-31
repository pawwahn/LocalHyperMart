package com.hyperlocalmart.order.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.dto.request.DeliverOrderRequest;
import com.hyperlocalmart.order.dto.request.PaymentCallbackRequest;
import com.hyperlocalmart.order.dto.response.CashHolderContextResponse;
import com.hyperlocalmart.order.dto.response.CodCashBreakdownResponse;
import com.hyperlocalmart.order.dto.response.CodDeliveredResponse;
import com.hyperlocalmart.order.dto.response.DeliveredVendorTown;
import com.hyperlocalmart.order.dto.response.HubOrderStatsResponse;
import com.hyperlocalmart.order.dto.response.HubTownDailyReportStatsResponse;
import com.hyperlocalmart.order.dto.response.HubTownPaymentMixResponse;
import com.hyperlocalmart.order.dto.response.HubTownQualityReportResponse;
import com.hyperlocalmart.order.dto.response.HubTownReportStatsResponse;
import com.hyperlocalmart.order.dto.response.OrderDeliveryInfoResponse;
import com.hyperlocalmart.order.dto.response.OrderDeliveryManifestResponse;
import com.hyperlocalmart.order.dto.response.OrderInternalSnapshotResponse;
import com.hyperlocalmart.order.dto.response.SettlementBagKey;
import com.hyperlocalmart.order.dto.response.SettlementCandidateResponse;
import com.hyperlocalmart.order.dto.response.SubOrderInternalSnapshotResponse;
import com.hyperlocalmart.order.dto.response.SubOrderPickupManifestResponse;
import com.hyperlocalmart.order.service.CodDeliveredService;
import com.hyperlocalmart.order.service.DeliveryCompleteOrderService;
import com.hyperlocalmart.order.service.VendorAgentPayEligibilityService;
import com.hyperlocalmart.order.dto.response.PlatformFinanceAccrualResponse;
import com.hyperlocalmart.order.service.HubOrderStatsService;
import com.hyperlocalmart.order.service.PlatformFinanceAccrualService;
import com.hyperlocalmart.order.service.OrderCashHolderContextService;
import com.hyperlocalmart.order.service.OrderHistorySuggestionService;
import com.hyperlocalmart.order.dto.laundry.AgentLaundryTripCompleteRequest;
import com.hyperlocalmart.order.service.LaundryOrderService;
import com.hyperlocalmart.order.service.DriverHireOrderService;
import com.hyperlocalmart.order.service.HomeServiceAssignVisitService;
import com.hyperlocalmart.order.service.OrderService;
import com.hyperlocalmart.order.service.SettlementCandidateService;
import com.hyperlocalmart.order.service.ShopRiderPayQueryService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class OrderInternalController {

    private final OrderService orderService;
    private final HubOrderStatsService hubOrderStatsService;
    private final PlatformFinanceAccrualService platformFinanceAccrualService;
    private final SettlementCandidateService settlementCandidateService;
    private final CodDeliveredService codDeliveredService;
    private final OrderCashHolderContextService orderCashHolderContextService;
    private final OrderHistorySuggestionService orderHistorySuggestionService;
    private final DeliveryCompleteOrderService deliveryCompleteOrderService;
    private final VendorAgentPayEligibilityService vendorAgentPayEligibilityService;
    private final ShopRiderPayQueryService shopRiderPayQueryService;
    private final LaundryOrderService laundryOrderService;
    private final DriverHireOrderService driverHireOrderService;
    private final HomeServiceAssignVisitService homeServiceAssignVisitService;

    @GetMapping("/api/v1/internal/buyers/{buyerId}/has-delivered-order")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> buyerHasDeliveredOrder(
            @PathVariable UUID buyerId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "hasDelivered", orderService.buyerHasDeliveredOrder(buyerId))));
    }

    @GetMapping("/api/v1/internal/driver-hire/drivers/{driverUserId}/assignment-open")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> driverHireAssignmentOpen(
            @PathVariable UUID driverUserId,
            HttpServletRequest httpRequest) {
        boolean open = !driverHireOrderService.driverTrips(driverUserId).isEmpty();
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of("open", open)));
    }

    @GetMapping("/api/v1/internal/home-services/technicians/{technicianUserId}/job-open")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> homeServiceTechnicianJobOpen(
            @PathVariable UUID technicianUserId,
            HttpServletRequest httpRequest) {
        boolean open = !homeServiceAssignVisitService.technicianJobs(technicianUserId).isEmpty();
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of("open", open)));
    }

    @GetMapping("/api/v1/internal/buyers/{buyerId}/recent-listing-ids")
    public ResponseEntity<ApiResponse<List<UUID>>> recentListingIds(
            @PathVariable UUID buyerId,
            @RequestParam UUID townId,
            @RequestParam(defaultValue = "12") int limit,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                orderHistorySuggestionService.recentListingIds(buyerId, townId, limit)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/top-listings")
    public ResponseEntity<ApiResponse<Map<String, List<UUID>>>> townTopListings(
            @PathVariable UUID townId,
            @RequestParam(defaultValue = "24") int limit,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, Map.of("listingIds", orderHistorySuggestionService.townTopListingIds(townId, limit))));
    }

    @GetMapping("/api/v1/internal/orders/{orderId}")
    public ResponseEntity<ApiResponse<OrderInternalSnapshotResponse>> getOrderSnapshot(
            @PathVariable UUID orderId,
            @RequestParam UUID buyerId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, orderService.getOrderSnapshot(orderId, buyerId)));
    }

    @GetMapping("/api/v1/internal/orders/resolve")
    public ResponseEntity<ApiResponse<OrderInternalSnapshotResponse>> resolveOrder(
            @RequestParam("q") String query,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, orderService.resolveForInternalLookup(query)));
    }

    @GetMapping("/api/v1/internal/orders/sub-orders/{subOrderId}")
    public ResponseEntity<ApiResponse<SubOrderInternalSnapshotResponse>> getSubOrderSnapshot(
            @PathVariable UUID subOrderId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, orderService.getSubOrderSnapshot(subOrderId)));
    }

    @GetMapping("/api/v1/internal/orders/sub-orders/{subOrderId}/pickup-manifest")
    public ResponseEntity<ApiResponse<SubOrderPickupManifestResponse>> getPickupManifest(
            @PathVariable UUID subOrderId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, orderService.getPickupManifest(subOrderId)));
    }

    @GetMapping("/api/v1/internal/orders/{orderId}/delivery-info")
    public ResponseEntity<ApiResponse<OrderDeliveryInfoResponse>> getDeliveryInfo(
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, orderService.getDeliveryInfo(orderId)));
    }

    @GetMapping("/api/v1/internal/orders/{orderId}/delivery-manifest")
    public ResponseEntity<ApiResponse<OrderDeliveryManifestResponse>> getDeliveryManifest(
            @PathVariable UUID orderId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, orderService.getDeliveryManifest(orderId)));
    }

    @GetMapping("/api/v1/internal/orders/sub-orders/{subOrderId}/delivery-manifest")
    public ResponseEntity<ApiResponse<OrderDeliveryManifestResponse>> getSubOrderDeliveryManifest(
            @PathVariable UUID subOrderId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, orderService.getSubOrderDeliveryManifest(subOrderId)));
    }

    @PostMapping("/api/v1/internal/orders/{orderId}/delivered")
    public ResponseEntity<Void> markDelivered(
            @PathVariable UUID orderId,
            @Valid @RequestBody DeliverOrderRequest request) {
        orderService.markDelivered(orderId, request);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/v1/internal/laundry-orders/{orderId}/agent-trip-complete")
    public ResponseEntity<Void> completeLaundryAgentTrip(
            @PathVariable UUID orderId,
            @Valid @RequestBody AgentLaundryTripCompleteRequest request) {
        laundryOrderService.completeAgentTrip(orderId, request.getAgentUserId(), request.getTripKind());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/v1/internal/laundry-orders/{orderId}/agent-collect")
    public ResponseEntity<ApiResponse<com.hyperlocalmart.order.dto.laundry.LaundryAgentCollectResponse>> laundryAgentCollect(
            @PathVariable UUID orderId,
            @RequestParam(defaultValue = "DROP_TO_CUSTOMER") String tripKind,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, laundryOrderService.agentCollectForTrip(orderId, tripKind)));
    }

    @PostMapping("/api/v1/internal/laundry-orders/{orderId}/agent-cash")
    public ResponseEntity<Void> recordLaundryAgentCash(
            @PathVariable UUID orderId,
            @Valid @RequestBody com.hyperlocalmart.order.dto.laundry.AgentLaundryCashRequest request) {
        laundryOrderService.recordAgentCashCollection(orderId, request);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/v1/internal/orders/{orderId}/payment-success")
    public ResponseEntity<Void> paymentSuccess(
            @PathVariable UUID orderId,
            @Valid @RequestBody PaymentCallbackRequest request) {
        orderService.markPaymentSuccess(orderId, request);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/v1/internal/orders/{orderId}/payment-failed")
    public ResponseEntity<Void> paymentFailed(
            @PathVariable UUID orderId,
            @Valid @RequestBody PaymentCallbackRequest request) {
        orderService.markPaymentFailed(orderId, request);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/v1/internal/towns/{townId}/hub-order-stats")
    public ResponseEntity<ApiResponse<HubOrderStatsResponse>> getHubOrderStats(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hubOrderStatsService.getHubOrderStats(townId)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/hub-report-stats")
    public ResponseEntity<ApiResponse<HubTownReportStatsResponse>> getHubReportStats(
            @PathVariable UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                hubOrderStatsService.getTownReportStats(townId, from, to)));
    }

    @GetMapping("/api/v1/internal/finance/accrual")
    public ResponseEntity<ApiResponse<PlatformFinanceAccrualResponse>> financeAccrual(
            @RequestParam(required = false) UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                platformFinanceAccrualService.accrual(townId, from, to)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/hub-report-daily")
    public ResponseEntity<ApiResponse<HubTownDailyReportStatsResponse>> getHubDailyReportStats(
            @PathVariable UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                hubOrderStatsService.getTownDailyReportStats(townId, from, to)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/hub-report-payment-mix")
    public ResponseEntity<ApiResponse<HubTownPaymentMixResponse>> getHubPaymentMix(
            @PathVariable UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                hubOrderStatsService.getTownPaymentMix(townId, from, to)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/hub-report-quality")
    public ResponseEntity<ApiResponse<HubTownQualityReportResponse>> getHubQualityReport(
            @PathVariable UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                hubOrderStatsService.getTownQualityReport(townId, from, to)));
    }

    @GetMapping("/api/v1/internal/orders/settlement-candidates/bag-keys")
    public ResponseEntity<ApiResponse<List<SettlementBagKey>>> settlementBagKeys(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                settlementCandidateService.listBagKeys(from, to)));
    }

    @GetMapping("/api/v1/internal/orders/settlement-candidates/vendor-towns")
    public ResponseEntity<ApiResponse<List<DeliveredVendorTown>>> deliveredVendorTowns(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                settlementCandidateService.listDeliveredVendorTowns(from, to)));
    }

    @GetMapping("/api/v1/internal/orders/settlement-candidates")
    public ResponseEntity<ApiResponse<SettlementCandidateResponse>> getSettlementCandidates(
            @RequestParam UUID vendorId,
            @RequestParam UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                settlementCandidateService.listCandidates(vendorId, townId, from, to)));
    }

    @PostMapping("/api/v1/internal/orders/settlement-candidates/resolve")
    public ResponseEntity<ApiResponse<List<SettlementCandidateResponse.Item>>> resolveSettlementSubOrders(
            @RequestParam UUID vendorId,
            @RequestBody List<UUID> subOrderIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                settlementCandidateService.resolveSubOrders(vendorId, subOrderIds)));
    }

    @PostMapping("/api/v1/internal/orders/shop-rider-pay/by-orders")
    public ResponseEntity<ApiResponse<java.util.Map<UUID, java.math.BigDecimal>>> shopRiderPayByOrders(
            @RequestParam UUID vendorId,
            @RequestBody List<UUID> orderIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                shopRiderPayQueryService.amountByOrderForVendor(vendorId, orderIds)));
    }

    @PostMapping("/api/v1/internal/orders/shop-rider-pay/economics-by-orders")
    public ResponseEntity<ApiResponse<java.util.Map<UUID, ShopRiderPayQueryService.ShopRiderEconomics>>> shopRiderEconomicsByOrders(
            @RequestParam UUID vendorId,
            @RequestBody List<UUID> orderIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                shopRiderPayQueryService.economicsByOrderForVendor(vendorId, orderIds)));
    }

    /**
     * COD orders delivered on the given IST calendar day.
     * Optional agentId filters by LAST_MILE assignment when delivery data is available;
     * otherwise returns town-level COD delivered (Gate A limitation).
     */
    @GetMapping("/api/v1/internal/orders/cod-delivered")
    public ResponseEntity<ApiResponse<CodDeliveredResponse>> listCodDelivered(
            @RequestParam UUID townId,
            @RequestParam(required = false) UUID agentId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                codDeliveredService.list(townId, agentId, date)));
    }

    @GetMapping("/api/v1/internal/orders/cod-delivered/range")
    public ResponseEntity<ApiResponse<CodDeliveredResponse>> listCodDeliveredRange(
            @RequestParam UUID townId,
            @RequestParam(required = false) UUID agentId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) Boolean vendorAgentDelivery,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                codDeliveredService.listRange(townId, agentId, from, to, vendorAgentDelivery)));
    }

    @GetMapping("/api/v1/internal/orders/delivery-complete")
    public ResponseEntity<ApiResponse<List<DeliveryCompleteOrderService.CompleteOrder>>> listDeliveryComplete(
            @RequestParam UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                deliveryCompleteOrderService.listDelivered(townId, from, to)));
    }

    @PostMapping("/api/v1/internal/orders/delivery-complete/resolve")
    public ResponseEntity<ApiResponse<List<DeliveryCompleteOrderService.CompleteOrder>>> resolveDeliveryComplete(
            @RequestBody List<UUID> orderIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, deliveryCompleteOrderService.resolveDelivered(orderIds)));
    }

    @PostMapping("/api/v1/internal/orders/vendor-agent-pay/resolve")
    public ResponseEntity<ApiResponse<List<VendorAgentPayEligibilityService.TripRef>>> resolveVendorAgentPayTrips(
            @RequestBody List<VendorAgentPayEligibilityService.TripRef> trips,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, vendorAgentPayEligibilityService.resolvePayable(trips)));
    }

    @PostMapping("/api/v1/internal/orders/cod-delivered/resolve")
    public ResponseEntity<ApiResponse<List<CodDeliveredResponse.Item>>> resolveCodDelivered(
            @RequestBody List<UUID> orderIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, codDeliveredService.resolve(orderIds)));
    }

    @PostMapping("/api/v1/internal/orders/cod-cash/breakdown")
    public ResponseEntity<ApiResponse<List<CodCashBreakdownResponse>>> codCashBreakdown(
            @RequestBody List<UUID> orderIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, codDeliveredService.breakdown(orderIds)));
    }

    @PostMapping("/api/v1/internal/orders/cash-holder-context")
    public ResponseEntity<ApiResponse<List<CashHolderContextResponse>>> cashHolderContext(
            @RequestBody List<UUID> orderIds,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, orderCashHolderContextService.resolve(orderIds)));
    }
}
