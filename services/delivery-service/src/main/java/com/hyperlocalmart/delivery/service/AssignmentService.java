package com.hyperlocalmart.delivery.service;

import com.hyperlocalmart.common.api.PageResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.delivery.client.NotificationClient;
import com.hyperlocalmart.delivery.client.OrderClient;
import com.hyperlocalmart.delivery.client.VendorClient;
import com.hyperlocalmart.delivery.dto.request.ReassignAssignmentRequest;
import com.hyperlocalmart.delivery.dto.request.AssignLastMileRequest;
import com.hyperlocalmart.delivery.dto.request.AssignPickupRequest;
import com.hyperlocalmart.delivery.dto.request.BuyerRejectedRequest;
import com.hyperlocalmart.delivery.dto.request.DeliverRequest;
import com.hyperlocalmart.delivery.dto.request.AssignLaundryTripRequest;
import com.hyperlocalmart.delivery.dto.request.PickedFromVendorRequest;
import com.hyperlocalmart.delivery.dto.response.AdminAgentAssignmentPage;
import com.hyperlocalmart.delivery.dto.response.BuyerDeliveryOtpResponse;
import com.hyperlocalmart.delivery.dto.response.AssignmentResponse;
import com.hyperlocalmart.delivery.dto.response.DeliveryEventResponse;
import com.hyperlocalmart.delivery.dto.response.DeliveryManifestLineResponse;
import com.hyperlocalmart.delivery.dto.response.DeliveryManifestResponse;
import com.hyperlocalmart.delivery.dto.response.PickupManifestLineResponse;
import com.hyperlocalmart.delivery.dto.response.PickupManifestResponse;
import com.hyperlocalmart.delivery.entity.*;
import com.hyperlocalmart.delivery.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AssignmentService {

    private static final String HUB_ADMIN_ACTIVE = "ACTIVE";
    private static final String READY_FOR_PICKUP = "READY_FOR_PICKUP";
    private static final String DELIVERY_BY_VENDOR_AGENT = "DELIVERY_BY_VENDOR_AGENT";
    private static final String ORDER_PLACED = "PLACED";
    private static final List<AssignmentStatus> ACTIVE_STATUSES =
            List.of(AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS);

    private final HubAdminRepository hubAdminRepository;
    private final DeliveryHubRepository deliveryHubRepository;
    private final DeliveryAgentRepository deliveryAgentRepository;
    private final AgentHubLinkRepository agentHubLinkRepository;
    private final AgentVendorLinkRepository agentVendorLinkRepository;
    private final DeliveryAssignmentRepository deliveryAssignmentRepository;
    private final DeliveryEventRepository deliveryEventRepository;
    private final OrderClient orderClient;
    private final VendorClient vendorClient;
    private final DeliveryOtpService deliveryOtpService;
    private final NotificationClient notificationClient;

    @Transactional
    public AssignmentResponse assignPickup(UUID hubAdminUserId, AssignPickupRequest request) {
        HubAdmin hubAdmin = resolveActiveHubAdmin(hubAdminUserId);
        DeliveryAgent agent = resolveActiveAgentLinkedToHub(request.getAgentId(), hubAdmin.getHubId());

        OrderClient.SubOrderSnapshot subOrder = orderClient.getSubOrder(request.getVendorSubOrderId());
        if (DELIVERY_BY_VENDOR_AGENT.equals(subOrder.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "Sub-order is delivered by vendor's agent");
        }
        if (!READY_FOR_PICKUP.equals(subOrder.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "Sub-order is not ready for pickup");
        }
        if (deliveryAssignmentRepository.existsByVendorSubOrderIdAndLegTypeAndStatusIn(
                request.getVendorSubOrderId(), AssignmentLegType.PICKUP, ACTIVE_STATUSES)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Active pickup assignment already exists for sub-order");
        }

        DeliveryHub hub = deliveryHubRepository.findById(hubAdmin.getHubId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Hub not found"));
        if (!hub.getTownId().equals(subOrder.townId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Sub-order does not belong to hub town");
        }

        DeliveryAssignment assignment = DeliveryAssignment.builder()
                .assignmentNumber(AssignmentNumberFormatter.pickup(subOrder.subOrderNumber()))
                .orderNumber(subOrder.orderNumber())
                .subOrderNumber(subOrder.subOrderNumber())
                .orderId(subOrder.orderId())
                .vendorSubOrderId(subOrder.subOrderId())
                .townId(subOrder.townId())
                .hubId(hubAdmin.getHubId())
                .agentId(agent.getId())
                .legType(AssignmentLegType.PICKUP)
                .status(AssignmentStatus.ASSIGNED)
                .assignedBy(hubAdminUserId)
                .assignedAt(Instant.now())
                .build();
        assignment.setCreatedBy(hubAdminUserId);
        assignment.setUpdatedBy(hubAdminUserId);
        deliveryAssignmentRepository.save(assignment);

        logEvent(assignment.getId(), "PICKUP_ASSIGNED", hubAdminUserId, Map.of(
                "vendorSubOrderId", subOrder.subOrderId().toString(),
                "agentId", agent.getId().toString()
        ));

        notifyAgentAssignment(assignment, "Hub pickup", subOrder.shopName());

        return toResponse(assignment);
    }

    @Transactional
    public AssignmentResponse assignVendorDirect(
            OrderClient.SubOrderSnapshot subOrder, UUID vendorId, UUID agentId, UUID assignedBy) {
        DeliveryAgent agent = resolveActiveVendorAgent(agentId, vendorId);
        if (deliveryAssignmentRepository.existsByVendorSubOrderIdAndLegTypeAndStatusIn(
                subOrder.subOrderId(), AssignmentLegType.VENDOR_DIRECT, ACTIVE_STATUSES)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Active vendor-direct assignment already exists");
        }
        OrderClient.DeliveryOrderSnapshot orderCheck = orderClient.getDeliveryOrder(subOrder.orderId());
        if (!ORDER_PLACED.equals(orderCheck.status())) {
            if ("PAYMENT_PENDING".equals(orderCheck.status()) && "ONLINE".equalsIgnoreCase(orderCheck.paymentMethod())) {
                throw new BusinessException(ErrorCode.CONFLICT,
                        "Buyer has not completed online payment. They must pay in the app before delivery is assigned.");
            }
            throw new BusinessException(ErrorCode.CONFLICT, "Order is not ready for shop delivery");
        }

        String shopPhone = null;
        try {
            shopPhone = vendorClient.getShop(subOrder.shopId()).phone();
        } catch (RuntimeException ex) {
            log.warn("Could not load shop phone for vendor-direct assign: {}", ex.getMessage());
        }
        DeliveryAssignment assignment = DeliveryAssignment.builder()
                .assignmentNumber(AssignmentNumberFormatter.vendorDirect(subOrder.subOrderNumber()))
                .orderNumber(subOrder.orderNumber())
                .subOrderNumber(subOrder.subOrderNumber())
                .orderId(subOrder.orderId())
                .vendorSubOrderId(subOrder.subOrderId())
                .vendorId(vendorId)
                .townId(subOrder.townId())
                .hubId(null)
                .sourceShopName(subOrder.shopName())
                .sourceShopPhone(shopPhone)
                .agentId(agent.getId())
                .legType(AssignmentLegType.VENDOR_DIRECT)
                .status(AssignmentStatus.ASSIGNED)
                .assignedBy(assignedBy)
                .assignedAt(Instant.now())
                .build();
        assignment.setCreatedBy(assignedBy);
        assignment.setUpdatedBy(assignedBy);
        deliveryAssignmentRepository.save(assignment);

        logEvent(assignment.getId(), "VENDOR_DIRECT_ASSIGNED", assignedBy, Map.of(
                "vendorSubOrderId", subOrder.subOrderId().toString(),
                "agentId", agent.getId().toString()
        ));

        notifyAgentAssignment(assignment, "Shop delivery", subOrder.shopName());

        return toResponse(assignment);
    }

    @Transactional
    public AssignmentResponse assignLaundryTrip(AssignLaundryTripRequest request) {
        enrichLaundryCollectFromOrder(request);
        DeliveryAgent agent = resolveActiveVendorAgent(request.getAgentId(), request.getVendorId());
        List<DeliveryAssignment> active = deliveryAssignmentRepository.findByOrderIdAndLegTypeAndStatusIn(
                request.getLaundryOrderId(), AssignmentLegType.LAUNDRY_TRIP, ACTIVE_STATUSES);

        DeliveryAssignment assignment;
        if (!active.isEmpty()) {
            assignment = active.get(0);
            for (int i = 1; i < active.size(); i++) {
                cancelLaundryTripAssignment(active.get(i), request.getAssignedBy());
            }
            applyLaundryTripSnapshot(assignment, request, agent);
            deliveryAssignmentRepository.save(assignment);
        } else {
            assignment = DeliveryAssignment.builder()
                    .assignmentNumber(AssignmentNumberFormatter.laundry(
                            request.getOrderNumber(), request.getTripKind()))
                    .orderNumber(request.getOrderNumber())
                    .orderId(request.getLaundryOrderId())
                    .townId(request.getTownId())
                    .hubId(null)
                    .agentId(agent.getId())
                    .legType(AssignmentLegType.LAUNDRY_TRIP)
                    .status(AssignmentStatus.ASSIGNED)
                    .assignedBy(request.getAssignedBy())
                    .assignedAt(Instant.now())
                    .sourceShopName(request.getShopName())
                    .destinationName(request.getContactName())
                    .destinationPhone(request.getContactPhone())
                    .destinationAddress(request.getAddressText())
                    .laundryTripKind(request.getTripKind())
                    .tripPaymentMethod(request.getPaymentMethod())
                    .tripCollectCash(request.getCollectCashAmount())
                    .build();
            assignment.setCreatedBy(request.getAssignedBy());
            assignment.setUpdatedBy(request.getAssignedBy());
            deliveryAssignmentRepository.save(assignment);
        }

        if ("DROP_TO_CUSTOMER".equalsIgnoreCase(request.getTripKind())) {
            deliveryOtpService.issueOtp(request.getLaundryOrderId());
        }

        logEvent(assignment.getId(), "LAUNDRY_TRIP_ASSIGNED", request.getAssignedBy(), Map.of(
                "laundryOrderId", request.getLaundryOrderId().toString(),
                "tripKind", request.getTripKind(),
                "shopName", request.getShopName() == null ? "" : request.getShopName()));

        return toResponse(assignment);
    }

    private void applyLaundryTripSnapshot(
            DeliveryAssignment assignment, AssignLaundryTripRequest request, DeliveryAgent agent) {
        assignment.setAgentId(agent.getId());
        assignment.setStatus(AssignmentStatus.ASSIGNED);
        assignment.setAssignedBy(request.getAssignedBy());
        assignment.setAssignedAt(Instant.now());
        assignment.setCompletedAt(null);
        assignment.setSourceShopName(request.getShopName());
        assignment.setDestinationName(request.getContactName());
        assignment.setDestinationPhone(request.getContactPhone());
        assignment.setDestinationAddress(request.getAddressText());
        assignment.setLaundryTripKind(request.getTripKind());
        assignment.setTripPaymentMethod(request.getPaymentMethod());
        assignment.setTripCollectCash(request.getCollectCashAmount());
        assignment.setUpdatedBy(request.getAssignedBy());
    }

    private void enrichLaundryCollectFromOrder(AssignLaundryTripRequest request) {
        if (request.getCollectCashAmount() != null && request.getCollectCashAmount().signum() > 0) {
            return;
        }
        try {
            OrderClient.LaundryAgentCollect snap = orderClient.getLaundryAgentCollect(
                    request.getLaundryOrderId(), request.getTripKind());
            request.setPaymentMethod(snap.paymentMethod());
            request.setCollectCashAmount(snap.collectCashAmount());
        } catch (RuntimeException ex) {
            log.warn("Could not enrich laundry collect for {}: {}",
                    request.getLaundryOrderId(), ex.getMessage());
        }
    }

    private static boolean needsLaundryCollectEnrich(DeliveryAssignment assignment) {
        String kind = assignment.getLaundryTripKind();
        if (!"DROP_TO_CUSTOMER".equalsIgnoreCase(kind) && !"PICKUP_FROM_CUSTOMER".equalsIgnoreCase(kind)) {
            return false;
        }
        java.math.BigDecimal stored = assignment.getTripCollectCash();
        if (stored != null && stored.signum() > 0) {
            return false;
        }
        String pm = assignment.getTripPaymentMethod();
        if (pm != null && !pm.isBlank()) {
            String key = pm.trim().toUpperCase();
            if (!"CASH".equals(key) && !"COD".equals(key)) {
                return false;
            }
        }
        return true;
    }

    private void cancelLaundryTripAssignment(DeliveryAssignment open, UUID actorId) {
        open.setAssignmentNumber(AssignmentNumberFormatter.releasedUnique(open.getAssignmentNumber(), open.getId()));
        open.setStatus(AssignmentStatus.CANCELLED);
        open.setCompletedAt(Instant.now());
        open.setUpdatedBy(actorId);
        deliveryAssignmentRepository.save(open);
    }

    @Transactional
    public int cancelActiveAssignmentsForOrder(UUID orderId, String reason) {
        if (orderId == null) {
            return 0;
        }
        List<DeliveryAssignment> assignments =
                deliveryAssignmentRepository.findByOrderIdOrderByAssignedAtDesc(orderId);
        int cancelled = 0;
        for (DeliveryAssignment assignment : assignments) {
            if (!ACTIVE_STATUSES.contains(assignment.getStatus())) {
                continue;
            }
            assignment.setAssignmentNumber(
                    AssignmentNumberFormatter.releasedUnique(assignment.getAssignmentNumber(), assignment.getId()));
            assignment.setStatus(AssignmentStatus.CANCELLED);
            assignment.setCompletedAt(Instant.now());
            assignment.setUpdatedBy(null);
            deliveryAssignmentRepository.save(assignment);
            logEvent(assignment.getId(), "ASSIGNMENT_CANCELLED", null, Map.of(
                    "reason", reason == null ? "" : reason));
            cancelled++;
        }
        return cancelled;
    }

    @Transactional
    public AssignmentResponse assignLastMile(UUID hubAdminUserId, AssignLastMileRequest request) {
        HubAdmin hubAdmin = resolveActiveHubAdmin(hubAdminUserId);
        DeliveryAgent agent = resolveActiveAgentLinkedToHub(request.getAgentId(), hubAdmin.getHubId());

        OrderClient.DeliveryOrderSnapshot order = orderClient.getDeliveryOrder(request.getOrderId());
        if (order.vendorAgentDelivery()) {
            throw new BusinessException(ErrorCode.CONFLICT, "Order is delivered by vendor's agent");
        }
        if (!ORDER_PLACED.equals(order.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "Order is not ready for last-mile delivery");
        }
        if (order.stillPacking()) {
            throw new BusinessException(ErrorCode.CONFLICT,
                    "A shop is still packing. Send the order home after every bag is ready or cancelled.");
        }
        if (deliveryAssignmentRepository.existsByOrderIdAndLegTypeAndStatusIn(
                request.getOrderId(), AssignmentLegType.LAST_MILE, ACTIVE_STATUSES)) {
            throw new BusinessException(ErrorCode.CONFLICT, "Active last-mile assignment already exists for order");
        }

        DeliveryHub hub = deliveryHubRepository.findById(hubAdmin.getHubId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Hub not found"));
        if (!hub.getTownId().equals(order.townId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Order does not belong to hub town");
        }

        DeliveryAssignment assignment = DeliveryAssignment.builder()
                .assignmentNumber(AssignmentNumberFormatter.lastMile(order.orderNumber()))
                .orderNumber(order.orderNumber())
                .orderId(request.getOrderId())
                .townId(hub.getTownId())
                .hubId(hubAdmin.getHubId())
                .agentId(agent.getId())
                .legType(AssignmentLegType.LAST_MILE)
                .status(AssignmentStatus.ASSIGNED)
                .assignedBy(hubAdminUserId)
                .assignedAt(Instant.now())
                .build();
        assignment.setCreatedBy(hubAdminUserId);
        assignment.setUpdatedBy(hubAdminUserId);
        deliveryAssignmentRepository.save(assignment);

        logEvent(assignment.getId(), "LAST_MILE_ASSIGNED", hubAdminUserId, Map.of(
                "orderId", request.getOrderId().toString(),
                "agentId", agent.getId().toString()
        ));

        notifyAgentAssignment(assignment, "Last-mile delivery", "");

        return toResponse(assignment);
    }

    @Transactional
    public AssignmentResponse reassign(UUID hubAdminUserId, UUID assignmentId, ReassignAssignmentRequest request) {
        HubAdmin hubAdmin = resolveActiveHubAdmin(hubAdminUserId);

        DeliveryAssignment assignment = deliveryAssignmentRepository.findById(assignmentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Assignment not found"));

        if (!assignment.getHubId().equals(hubAdmin.getHubId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Assignment does not belong to your hub");
        }
        if (assignment.getStatus() != AssignmentStatus.ASSIGNED
                && assignment.getStatus() != AssignmentStatus.IN_PROGRESS) {
            throw new BusinessException(ErrorCode.CONFLICT, "Only active assignments can be reassigned");
        }
        if (assignment.getAgentId().equals(request.getNewAgentId())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "New agent must differ from current agent");
        }

        DeliveryAgent newAgent = resolveActiveAgentLinkedToHub(request.getNewAgentId(), hubAdmin.getHubId());
        UUID previousAgentId = assignment.getAgentId();
        String previousAgentName = deliveryAgentRepository.findById(previousAgentId)
                .map(DeliveryAgent::getName)
                .orElse("Previous boy");

        assignment.setAgentId(newAgent.getId());
        assignment.setAssignedBy(hubAdminUserId);
        assignment.setAssignedAt(Instant.now());
        assignment.setUpdatedBy(hubAdminUserId);
        deliveryAssignmentRepository.save(assignment);

        Map<String, Object> reassignMeta = new HashMap<>();
        reassignMeta.put("previousAgentId", previousAgentId.toString());
        reassignMeta.put("previousAgentName", previousAgentName);
        reassignMeta.put("newAgentId", newAgent.getId().toString());
        reassignMeta.put("newAgentName", newAgent.getName());
        reassignMeta.put("reason", request.getReason());
        logEvent(assignment.getId(), "REASSIGNED", hubAdminUserId, reassignMeta);

        notifyAgentAssignment(assignment, "Reassigned delivery", "");

        return toResponse(assignment);
    }

    private void notifyAgentAssignment(DeliveryAssignment assignment, String legLabel, String shopName) {
        if (assignment.getAgentId() == null) {
            return;
        }
        DeliveryAgent agent = deliveryAgentRepository.findById(assignment.getAgentId()).orElse(null);
        if (agent == null || agent.getUserId() == null) {
            return;
        }
        try {
            notificationClient.notifyAgentAssignment(
                    assignment.getTownId(),
                    assignment.getOrderId(),
                    agent.getUserId(),
                    agent.getPhone(),
                    assignment.getOrderNumber(),
                    assignment.getSubOrderNumber(),
                    shopName,
                    legLabel,
                    assignment.getVendorSubOrderId());
        } catch (RuntimeException ex) {
            log.warn("Agent assignment notification failed: {}", ex.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public List<AssignmentResponse> listAgentAssignments(UUID agentUserId, AssignmentStatus status) {
        DeliveryAgent agent = deliveryAgentRepository.findByUserId(agentUserId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found"));

        List<DeliveryAssignment> assignments = status == null
                ? deliveryAssignmentRepository.findByAgentIdOrderByAssignedAtDesc(agent.getId())
                : deliveryAssignmentRepository.findByAgentIdAndStatusOrderByAssignedAtDesc(agent.getId(), status);

        return toResponseList(assignments);
    }

    @Transactional(readOnly = true)
    public PageResponse<AssignmentResponse> listAgentAssignmentsPaged(
            UUID agentUserId, String scope, int page, int size) {
        DeliveryAgent agent = deliveryAgentRepository.findByUserId(agentUserId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found"));

        Page<DeliveryAssignment> assignments;
        PageRequest pageable = PageRequest.of(page, size);
        String normalizedScope = scope == null ? "active" : scope.toLowerCase();
        if ("completed".equals(normalizedScope)) {
            assignments = deliveryAssignmentRepository.findByAgentIdAndStatusOrderByAssignedAtDesc(
                    agent.getId(), AssignmentStatus.COMPLETED, pageable);
        } else if ("all".equals(normalizedScope)) {
            assignments = deliveryAssignmentRepository.findByAgentIdOrderByAssignedAtDesc(agent.getId(), pageable);
        } else {
            assignments = deliveryAssignmentRepository.findByAgentIdAndStatusInOrderByAssignedAtDesc(
                    agent.getId(), Set.of(AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS), pageable);
        }

        List<DeliveryAssignment> visible = assignments.getContent();
        if (!"completed".equals(normalizedScope) && !"all".equals(normalizedScope)) {
            visible = filterOpenTripsForLiveOrders(visible);
        }

        List<AssignmentResponse> items = toResponseList(visible);
        return PageResponse.<AssignmentResponse>builder()
                .items(items)
                .page(assignments.getNumber())
                .size(assignments.getSize())
                .totalElements(assignments.getTotalElements())
                .totalPages(assignments.getTotalPages())
                .build();
    }

    @Transactional(readOnly = true)
    public AdminAgentAssignmentPage listAssignmentsForAdmin(
            UUID agentId, Instant from, Instant to, int page, int size) {
        if (!deliveryAgentRepository.existsById(agentId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Agent not found");
        }
        int safeSize = Math.min(Math.max(size, 1), 50);
        int safePage = Math.max(page, 0);
        PageRequest pageable = PageRequest.of(safePage, safeSize);
        Instant start = from == null ? Instant.EPOCH : from;
        Instant end = to == null ? Instant.now().plusSeconds(1) : to;
        Page<DeliveryAssignment> assignments =
                deliveryAssignmentRepository
                        .findByAgentIdAndAssignedAtGreaterThanEqualAndAssignedAtLessThanOrderByAssignedAtDesc(
                                agentId, start, end, pageable);
        List<AssignmentResponse> items = assignments.getContent().stream().map(this::toAdminRow).toList();
        long completedPickups = deliveryAssignmentRepository
                .countCompletedByAgentIdAndLegTypeBetween(agentId, AssignmentLegType.PICKUP, start, end);
        long completedHome = deliveryAssignmentRepository
                .countCompletedByAgentIdAndLegTypeBetween(agentId, AssignmentLegType.LAST_MILE, start, end)
                + deliveryAssignmentRepository
                        .countCompletedByAgentIdAndLegTypeBetween(agentId, AssignmentLegType.VENDOR_DIRECT, start, end);
        return AdminAgentAssignmentPage.builder()
                .items(items)
                .page(assignments.getNumber())
                .size(assignments.getSize())
                .totalElements(assignments.getTotalElements())
                .totalPages(assignments.getTotalPages())
                .completedPickups(completedPickups)
                .completedHomeDeliveries(completedHome)
                .build();
    }

    private AssignmentResponse toAdminRow(DeliveryAssignment assignment) {
        return AssignmentResponse.builder()
                .assignmentId(assignment.getId())
                .assignmentNumber(assignment.getAssignmentNumber())
                .orderId(assignment.getOrderId())
                .orderNumber(assignment.getOrderNumber())
                .vendorSubOrderId(assignment.getVendorSubOrderId())
                .subOrderNumber(assignment.getSubOrderNumber())
                .townId(assignment.getTownId())
                .hubId(assignment.getHubId())
                .agentId(assignment.getAgentId())
                .legType(assignment.getLegType())
                .status(assignment.getStatus())
                .assignedBy(assignment.getAssignedBy())
                .assignedAt(assignment.getAssignedAt())
                .completedAt(assignment.getCompletedAt())
                .events(List.of())
                .build();
    }

    @Transactional(readOnly = true)
    public PickupManifestResponse getPickupManifest(UUID agentUserId, UUID assignmentId) {
        DeliveryAgent agent = deliveryAgentRepository.findByUserId(agentUserId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found"));

        DeliveryAssignment assignment = deliveryAssignmentRepository.findById(assignmentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Assignment not found"));

        if (!assignment.getAgentId().equals(agent.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Assignment does not belong to agent");
        }
        if (assignment.getLegType() != AssignmentLegType.PICKUP
                && assignment.getLegType() != AssignmentLegType.VENDOR_DIRECT) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Pickup manifest is only for shop pickup trips");
        }
        if (assignment.getVendorSubOrderId() == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Sub-order not linked to assignment");
        }

        OrderClient.PickupManifest manifest = orderClient.getPickupManifest(assignment.getVendorSubOrderId());
        String shopAddress = null;
        String shopPhone = null;
        if (manifest.shopId() != null) {
            try {
                VendorClient.ShopSnapshot shop = vendorClient.getShop(manifest.shopId());
                shopAddress = formatShopAddress(shop.address(), shop.pincode());
                shopPhone = shop.phone();
            } catch (RuntimeException ignored) {
                // Keep pickup usable even if vendor-service is briefly down.
            }
        }
        return PickupManifestResponse.builder()
                .assignmentId(assignment.getId())
                .subOrderId(manifest.subOrderId())
                .subOrderNumber(manifest.subOrderNumber())
                .orderNumber(manifest.orderNumber())
                .shopId(manifest.shopId())
                .shopName(manifest.shopName())
                .shopAddress(shopAddress)
                .shopPhone(shopPhone)
                .subtotal(manifest.subtotal())
                .totalItemCount(manifest.totalItemCount())
                .items(manifest.items().stream()
                        .map(line -> PickupManifestLineResponse.builder()
                                .name(line.name())
                                .quantity(line.quantity())
                                .unitCode(line.unitCode())
                                .lineTotal(line.lineTotal())
                                .build())
                        .toList())
                .build();
    }

    @Transactional(readOnly = true)
    public DeliveryManifestResponse getDeliveryManifest(UUID agentUserId, UUID assignmentId) {
        DeliveryAgent agent = deliveryAgentRepository.findByUserId(agentUserId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found"));

        DeliveryAssignment assignment = deliveryAssignmentRepository.findById(assignmentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Assignment not found"));

        if (!assignment.getAgentId().equals(agent.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Assignment does not belong to agent");
        }
        if (assignment.getLegType() != AssignmentLegType.LAST_MILE
                && assignment.getLegType() != AssignmentLegType.VENDOR_DIRECT) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Delivery manifest is only for home delivery trips");
        }

        OrderClient.DeliveryManifest manifest =
                assignment.getLegType() == AssignmentLegType.VENDOR_DIRECT
                        ? loadVendorDirectDeliveryManifest(assignment)
                        : orderClient.getDeliveryManifest(assignment.getOrderId());
        return DeliveryManifestResponse.builder()
                .assignmentId(assignment.getId())
                .orderId(manifest.orderId())
                .orderNumber(manifest.orderNumber())
                .paymentMethod(manifest.paymentMethod())
                .collectCashAmount(manifest.collectCashAmount())
                .subtotal(manifest.subtotal())
                .totalItemCount(manifest.totalItemCount())
                .buyerOrderItemCount(manifest.buyerOrderItemCount())
                .items(manifest.items().stream()
                        .map(line -> DeliveryManifestLineResponse.builder()
                                .shopName(line.shopName())
                                .name(line.name())
                                .quantity(line.quantity())
                                .unitCode(line.unitCode())
                                .lineTotal(line.lineTotal())
                                .build())
                        .toList())
                .build();
    }

    private OrderClient.DeliveryManifest loadVendorDirectDeliveryManifest(DeliveryAssignment assignment) {
        if (assignment.getVendorSubOrderId() == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Sub-order not linked to assignment");
        }
        return orderClient.getSubOrderDeliveryManifest(assignment.getVendorSubOrderId());
    }

    @Transactional
    public AssignmentResponse markPickedFromVendor(UUID agentUserId, UUID assignmentId, PickedFromVendorRequest request) {
        DeliveryAgent agent = deliveryAgentRepository.findByUserId(agentUserId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found"));

        DeliveryAssignment assignment = deliveryAssignmentRepository.findById(assignmentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Assignment not found"));

        if (!assignment.getAgentId().equals(agent.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Assignment does not belong to agent");
        }
        if (assignment.getLegType() != AssignmentLegType.PICKUP
                && assignment.getLegType() != AssignmentLegType.VENDOR_DIRECT
                && assignment.getLegType() != AssignmentLegType.LAUNDRY_TRIP) {
            throw new BusinessException(ErrorCode.CONFLICT, "Assignment is not a shop pickup leg");
        }
        if (assignment.getStatus() != AssignmentStatus.ASSIGNED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Assignment is not in ASSIGNED status");
        }

        assignment.setStatus(AssignmentStatus.IN_PROGRESS);
        assignment.setUpdatedBy(agentUserId);
        deliveryAssignmentRepository.save(assignment);

        Map<String, Object> metadata = new HashMap<>();
        if (request != null && request.getNote() != null && !request.getNote().isBlank()) {
            metadata.put("note", request.getNote());
        }
        String eventType = switch (assignment.getLegType()) {
            case VENDOR_DIRECT -> "VENDOR_DIRECT_PICKED_FROM_SHOP";
            case LAUNDRY_TRIP -> "LAUNDRY_TRIP_STARTED";
            default -> "PICKED_FROM_VENDOR";
        };
        logEvent(assignment.getId(), eventType, agentUserId, metadata);

        if (assignment.getLegType() == AssignmentLegType.LAUNDRY_TRIP
                && "PICKUP_FROM_CUSTOMER".equalsIgnoreCase(assignment.getLaundryTripKind())) {
            if (isLaundryCashTrip(assignment)) {
                String outcome = request == null ? null : request.getCashCollectionOutcome();
                if (outcome == null || outcome.isBlank()) {
                    throw new BusinessException(ErrorCode.CONFLICT, "Select whether cash was collected");
                }
                orderClient.recordLaundryAgentCash(
                        assignment.getOrderId(), agentUserId, "PICKUP_FROM_CUSTOMER", outcome);
            } else if (request != null
                    && request.getCashCollectionOutcome() != null
                    && !request.getCashCollectionOutcome().isBlank()) {
                orderClient.recordLaundryAgentCash(
                        assignment.getOrderId(),
                        agentUserId,
                        "PICKUP_FROM_CUSTOMER",
                        request.getCashCollectionOutcome());
            }
        }

        return toResponse(assignment);
    }

    @Transactional
    public AssignmentResponse markAtHub(UUID hubAdminUserId, UUID vendorSubOrderId) {
        resolveActiveHubAdmin(hubAdminUserId);

        DeliveryAssignment assignment = deliveryAssignmentRepository
                .findByVendorSubOrderIdAndLegTypeAndStatus(
                        vendorSubOrderId, AssignmentLegType.PICKUP, AssignmentStatus.IN_PROGRESS)
                .orElse(null);
        if (assignment == null) {
            assignment = deliveryAssignmentRepository
                    .findByVendorSubOrderIdAndLegTypeAndStatus(
                            vendorSubOrderId, AssignmentLegType.PICKUP, AssignmentStatus.COMPLETED)
                    .orElseThrow(() -> new BusinessException(
                            ErrorCode.NOT_FOUND, "In-progress pickup assignment not found"));
            return toResponse(assignment);
        }

        assignment.setStatus(AssignmentStatus.COMPLETED);
        assignment.setCompletedAt(Instant.now());
        assignment.setUpdatedBy(hubAdminUserId);
        deliveryAssignmentRepository.save(assignment);

        logEvent(assignment.getId(), "BROUGHT_TO_HUB", hubAdminUserId, Map.of(
                "vendorSubOrderId", vendorSubOrderId.toString()
        ));

        return toResponse(assignment);
    }

    /** Fire-and-forget after the bag-at-hub write commits. Never block hub confirm. */
    public void notifyBagArrivedAtHub(UUID orderId) {
        if (orderId == null) {
            return;
        }
        Thread.ofVirtual().start(() -> {
            try {
                OrderClient.DeliveryOrderSnapshot order = orderClient.getDeliveryOrder(orderId);
                notificationClient.notifyOrderAtHub(
                        order.townId(), order.orderId(), order.buyerId(), order.buyerPhone(), order.orderNumber());
            } catch (RuntimeException ex) {
                log.warn("At-hub notify failed for order {}: {}", orderId, ex.getMessage());
            }
        });
    }

    @Transactional
    public AssignmentResponse markPickedFromHub(UUID agentUserId, UUID assignmentId) {
        DeliveryAssignment assignment = loadAgentLastMileAssignment(agentUserId, assignmentId);
        if (assignment.getStatus() != AssignmentStatus.ASSIGNED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Assignment is not in ASSIGNED status");
        }

        assignment.setStatus(AssignmentStatus.IN_PROGRESS);
        assignment.setUpdatedBy(agentUserId);
        deliveryAssignmentRepository.save(assignment);
        logEvent(assignment.getId(), "PICKED_FROM_HUB", agentUserId, Map.of());

        return toResponse(assignment);
    }

    @Transactional
    public AssignmentResponse requestDeliveryOtp(UUID agentUserId, UUID assignmentId) {
        DeliveryAssignment assignment = loadAgentHomeDeliveryAssignment(agentUserId, assignmentId);
        if (assignment.getStatus() != AssignmentStatus.IN_PROGRESS) {
            throw new BusinessException(ErrorCode.CONFLICT, "Assignment is not on the way to customer");
        }
        if (assignment.getLegType() != AssignmentLegType.LAST_MILE
                && assignment.getLegType() != AssignmentLegType.VENDOR_DIRECT) {
            throw new BusinessException(ErrorCode.CONFLICT, "Delivery OTP is only for shop / hub home delivery");
        }

        OrderClient.DeliveryOrderSnapshot order = orderClient.getDeliveryOrder(assignment.getOrderId());
        String otp = deliveryOtpService.issueOtp(assignment.getOrderId());
        notificationClient.notifyOutForDelivery(
                order.townId(),
                order.orderId(),
                order.buyerId(),
                order.buyerPhone(),
                order.orderNumber(),
                otp);

        logEvent(assignment.getId(), "DELIVERY_OTP_REQUESTED", agentUserId, Map.of(
                "orderId", assignment.getOrderId().toString()));

        return toResponse(assignment);
    }

    @Transactional
    public AssignmentResponse deliver(UUID agentUserId, UUID assignmentId, DeliverRequest request) {
        DeliveryAssignment assignment = loadAgentHomeDeliveryAssignment(agentUserId, assignmentId);
        if (assignment.getStatus() != AssignmentStatus.IN_PROGRESS) {
            throw new BusinessException(ErrorCode.CONFLICT, "Assignment is not in progress");
        }

        if (assignment.getLegType() != AssignmentLegType.LAUNDRY_TRIP) {
            OrderClient.DeliveryOrderSnapshot order = orderClient.getDeliveryOrder(assignment.getOrderId());
            if (order.status() != null && "CANCELLED".equalsIgnoreCase(order.status())) {
                cancelActiveAssignmentsForOrder(assignment.getOrderId(), "Order cancelled");
                throw new BusinessException(ErrorCode.CONFLICT, "This order was cancelled — no delivery needed");
            }
            if ("PAYMENT_PENDING".equals(order.status()) && "ONLINE".equalsIgnoreCase(order.paymentMethod())) {
                throw new BusinessException(ErrorCode.CONFLICT,
                        "Buyer has not completed online payment. Ask them to pay in the app before you finish delivery.");
            }
        }

        if (assignment.getLegType() == AssignmentLegType.LAUNDRY_TRIP
                && "PICKUP_FROM_CUSTOMER".equalsIgnoreCase(assignment.getLaundryTripKind())) {
            // Shop pickup leg — no buyer OTP.
        } else {
            deliveryOtpService.verifyOtp(assignment.getOrderId(), request.getOtp());
        }

        assignment.setStatus(AssignmentStatus.COMPLETED);
        assignment.setCompletedAt(Instant.now());
        assignment.setUpdatedBy(agentUserId);
        backfillVendorIdIfMissing(assignment);
        deliveryAssignmentRepository.save(assignment);

        Map<String, Object> metadata = new HashMap<>();
        if (request.getRecipientName() != null) {
            metadata.put("recipientName", request.getRecipientName());
        }
        if (request.getDeliveryPhotoMediaId() != null) {
            metadata.put("deliveryPhotoMediaId", request.getDeliveryPhotoMediaId());
        }
        logEvent(assignment.getId(), "DELIVERED", agentUserId, metadata);

        if (assignment.getLegType() == AssignmentLegType.LAUNDRY_TRIP) {
            String tripKind = assignment.getLaundryTripKind();
            boolean laundryCash = isLaundryCashTrip(assignment);
            String cashOutcome = request.getCashCollectionOutcome();
            if (laundryCash && "DROP_TO_CUSTOMER".equalsIgnoreCase(tripKind)) {
                OrderClient.LaundryAgentCollect snap = orderClient.getLaundryAgentCollect(
                        assignment.getOrderId(), tripKind);
                boolean cashStillDue = snap.collectCashAmount() != null && snap.collectCashAmount().signum() > 0;
                if (cashStillDue) {
                    if (cashOutcome == null || cashOutcome.isBlank()) {
                        throw new BusinessException(ErrorCode.CONFLICT, "Select cash collected before finishing delivery");
                    }
                    orderClient.recordLaundryAgentCash(
                            assignment.getOrderId(), agentUserId, "DROP_TO_CUSTOMER", cashOutcome);
                }
            } else if (cashOutcome != null && !cashOutcome.isBlank() && "PICKUP_FROM_CUSTOMER".equalsIgnoreCase(tripKind)) {
                orderClient.recordLaundryAgentCash(
                        assignment.getOrderId(), agentUserId, "PICKUP_FROM_CUSTOMER", cashOutcome);
            }
            orderClient.completeLaundryAgentTrip(
                    assignment.getOrderId(),
                    agentUserId,
                    tripKind);
        } else {
            UUID bagId = assignment.getLegType() == AssignmentLegType.VENDOR_DIRECT
                    ? assignment.getVendorSubOrderId()
                    : null;
            orderClient.markDelivered(assignment.getOrderId(), agentUserId, request.getRecipientName(), bagId);
        }
        return toResponse(assignment);
    }

    @Transactional
    public AssignmentResponse buyerRejected(UUID agentUserId, UUID assignmentId, BuyerRejectedRequest request) {
        DeliveryAssignment assignment = loadAgentLastMileAssignment(agentUserId, assignmentId);
        if (assignment.getStatus() != AssignmentStatus.IN_PROGRESS
                && assignment.getStatus() != AssignmentStatus.ASSIGNED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Assignment cannot be marked as buyer rejected");
        }

        assignment.setStatus(AssignmentStatus.CANCELLED);
        assignment.setCompletedAt(Instant.now());
        assignment.setUpdatedBy(agentUserId);
        deliveryAssignmentRepository.save(assignment);

        logEvent(assignment.getId(), "BUYER_REJECTED", agentUserId, Map.of("reason", request.getReason()));

        try {
            OrderClient.DeliveryOrderSnapshot order = orderClient.getDeliveryOrder(assignment.getOrderId());
            notificationClient.notifyBuyerRejected(
                    order.townId(),
                    order.orderId(),
                    order.buyerId(),
                    order.buyerPhone(),
                    order.orderNumber(),
                    request.getReason());
        } catch (RuntimeException ex) {
            // Non-blocking: rejection still recorded if notify fails.
        }

        return toResponse(assignment);
    }

    @Transactional(readOnly = true)
    public BuyerDeliveryOtpResponse getBuyerDeliveryOtp(UUID buyerUserId, UUID orderId) {
        OrderClient.DeliveryOrderSnapshot order = orderClient.getDeliveryOrder(orderId);
        if (order.buyerId() == null || !order.buyerId().equals(buyerUserId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Not your order");
        }
        String otp = deliveryOtpService.buyerDisplayCode(orderId).orElse(null);
        return BuyerDeliveryOtpResponse.builder().otp(otp).build();
    }

    @Transactional
    public String overrideOtp(UUID hubAdminUserId, UUID orderId, String reason) {
        resolveActiveHubAdmin(hubAdminUserId);
        OrderClient.DeliveryOrderSnapshot order = orderClient.getDeliveryOrder(orderId);
        String otp = deliveryOtpService.overrideOtp(orderId, hubAdminUserId, reason);
        deliveryAssignmentRepository.findByOrderIdOrderByAssignedAtDesc(orderId).stream()
                .filter(a -> a.getLegType() == AssignmentLegType.LAST_MILE)
                .filter(a -> a.getStatus() == AssignmentStatus.ASSIGNED || a.getStatus() == AssignmentStatus.IN_PROGRESS)
                .findFirst()
                .ifPresent(a -> logEvent(a.getId(), "OTP_OVERRIDE", hubAdminUserId,
                        Map.of("reason", reason == null ? "" : reason)));
        notificationClient.notifyOutForDelivery(
                order.townId(), order.orderId(), order.buyerId(), order.buyerPhone(),
                order.orderNumber(), otp);
        return otp;
    }

    private DeliveryAssignment loadAgentHomeDeliveryAssignment(UUID agentUserId, UUID assignmentId) {
        DeliveryAgent agent = deliveryAgentRepository.findByUserId(agentUserId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found"));

        DeliveryAssignment assignment = deliveryAssignmentRepository.findById(assignmentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Assignment not found"));

        if (!assignment.getAgentId().equals(agent.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Assignment does not belong to agent");
        }
        if (assignment.getLegType() != AssignmentLegType.LAST_MILE
                && assignment.getLegType() != AssignmentLegType.VENDOR_DIRECT
                && assignment.getLegType() != AssignmentLegType.LAUNDRY_TRIP) {
            throw new BusinessException(ErrorCode.CONFLICT, "Assignment is not a home delivery leg");
        }
        return assignment;
    }

    private DeliveryAssignment loadAgentLastMileAssignment(UUID agentUserId, UUID assignmentId) {
        DeliveryAssignment assignment = loadAgentHomeDeliveryAssignment(agentUserId, assignmentId);
        if (assignment.getLegType() != AssignmentLegType.LAST_MILE) {
            throw new BusinessException(ErrorCode.CONFLICT, "Assignment is not a last-mile leg");
        }
        return assignment;
    }

    private DeliveryAgent resolveActiveVendorAgent(UUID agentId, UUID vendorId) {
        DeliveryAgent agent = deliveryAgentRepository.findById(agentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found"));
        if (agent.getStatus() != AgentStatus.ACTIVE || agent.getAgentType() != AgentType.VENDOR) {
            throw new BusinessException(ErrorCode.CONFLICT, "Delivery agent is not active");
        }
        if (!agentVendorLinkRepository.existsByAgentIdAndVendorIdAndActiveTrue(agentId, vendorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Agent is not linked to this shop");
        }
        return agent;
    }

    private void backfillVendorIdIfMissing(DeliveryAssignment assignment) {
        if (assignment.getVendorId() != null || assignment.getVendorSubOrderId() == null) {
            return;
        }
        try {
            UUID vendorId = orderClient.getSubOrder(assignment.getVendorSubOrderId()).vendorId();
            if (vendorId != null) {
                assignment.setVendorId(vendorId);
            }
        } catch (RuntimeException ex) {
            log.warn("Could not backfill vendor on assignment {}: {}", assignment.getId(), ex.getMessage());
        }
    }

    private HubAdmin resolveActiveHubAdmin(UUID hubAdminUserId) {
        return hubAdminRepository.findByUserIdAndStatus(hubAdminUserId, HUB_ADMIN_ACTIVE)
                .orElseThrow(() -> new BusinessException(ErrorCode.FORBIDDEN, "Active hub admin not found"));
    }

    private DeliveryAgent resolveActiveAgentLinkedToHub(UUID agentId, UUID hubId) {
        DeliveryAgent agent = deliveryAgentRepository.findById(agentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Delivery agent not found"));
        if (agent.getStatus() != AgentStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.CONFLICT, "Delivery agent is not active");
        }
        if (!agentHubLinkRepository.existsByAgentIdAndHubIdAndActiveTrue(agentId, hubId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Agent is not linked to hub");
        }
        return agent;
    }

    List<DeliveryAssignment> filterOpenTripsForLiveOrders(List<DeliveryAssignment> assignments) {
        if (assignments == null || assignments.isEmpty()) {
            return List.of();
        }
        Set<UUID> cancelledOrders = new HashSet<>();
        for (DeliveryAssignment row : assignments) {
            UUID orderId = row.getOrderId();
            if (orderId == null || cancelledOrders.contains(orderId)) {
                continue;
            }
            if (orderIsCancelled(orderId)) {
                cancelledOrders.add(orderId);
            }
        }
        if (cancelledOrders.isEmpty()) {
            return assignments;
        }
        List<DeliveryAssignment> kept = new ArrayList<>();
        for (DeliveryAssignment row : assignments) {
            if (row.getOrderId() != null && cancelledOrders.contains(row.getOrderId())) {
                continue;
            }
            kept.add(row);
        }
        return kept;
    }

    private boolean orderIsCancelled(UUID orderId) {
        if (orderId == null) {
            return false;
        }
        try {
            OrderClient.DeliveryOrderSnapshot snap = orderClient.getDeliveryOrder(orderId);
            return snap != null && snap.status() != null && "CANCELLED".equalsIgnoreCase(snap.status());
        } catch (RuntimeException ex) {
            return false;
        }
    }

    private void logEvent(UUID assignmentId, String eventType, UUID createdBy, Map<String, Object> metadata) {
        DeliveryEvent event = DeliveryEvent.builder()
                .assignmentId(assignmentId)
                .eventType(eventType)
                .metadata(metadata == null || metadata.isEmpty() ? null : metadata)
                .createdBy(createdBy)
                .build();
        deliveryEventRepository.save(event);
    }

    private List<AssignmentResponse> toResponseList(List<DeliveryAssignment> assignments) {
        Map<UUID, List<DeliveryEventResponse>> eventsByAssignment = loadEventResponses(assignments.stream()
                .map(DeliveryAssignment::getId)
                .toList());
        Map<UUID, OrderClient.DeliveryOrderSnapshot> deliveryByOrder = new HashMap<>();
        for (DeliveryAssignment assignment : assignments) {
            if (assignment.getLegType() != AssignmentLegType.LAST_MILE
                    && assignment.getLegType() != AssignmentLegType.VENDOR_DIRECT) {
                continue;
            }
            deliveryByOrder.computeIfAbsent(assignment.getOrderId(), orderId -> {
                try {
                    return orderClient.getDeliveryOrder(orderId);
                } catch (RuntimeException ex) {
                    return null;
                }
            });
        }
        return assignments.stream()
                .map(a -> toResponse(
                        a,
                        eventsByAssignment.getOrDefault(a.getId(), List.of()),
                        deliveryByOrder.get(a.getOrderId())))
                .toList();
    }

    private AssignmentResponse toResponse(DeliveryAssignment assignment) {
        List<DeliveryEventResponse> events = loadEventResponses(List.of(assignment.getId()))
                .getOrDefault(assignment.getId(), List.of());
        OrderClient.DeliveryOrderSnapshot delivery = null;
        if (assignment.getLegType() == AssignmentLegType.LAST_MILE
                || assignment.getLegType() == AssignmentLegType.VENDOR_DIRECT) {
            try {
                delivery = orderClient.getDeliveryOrder(assignment.getOrderId());
            } catch (RuntimeException ignored) {
                // Leave destination blank if order-service is unavailable.
            }
        }
        return toResponse(assignment, events, delivery);
    }

    private AssignmentResponse toResponse(
            DeliveryAssignment assignment,
            List<DeliveryEventResponse> events,
            OrderClient.DeliveryOrderSnapshot delivery) {
        String destinationLabel = null;
        String destinationName = null;
        String destinationPhone = null;
        String destinationAddress = null;
        String paymentMethod = null;
        java.math.BigDecimal collectCash = null;
        String orderStatus = null;
        String laundryPaymentStatus = null;
        String sourceShopName = null;
        String laundryTripKind = null;
        if (assignment.getLegType() == AssignmentLegType.LAUNDRY_TRIP) {
            destinationName = assignment.getDestinationName();
            destinationPhone = assignment.getDestinationPhone();
            destinationAddress = assignment.getDestinationAddress();
            destinationLabel = assignment.getSourceShopName();
            sourceShopName = assignment.getSourceShopName();
            laundryTripKind = assignment.getLaundryTripKind();
            paymentMethod = assignment.getTripPaymentMethod();
            collectCash = assignment.getTripCollectCash();
            try {
                OrderClient.LaundryAgentCollect snap = orderClient.getLaundryAgentCollect(
                        assignment.getOrderId(), assignment.getLaundryTripKind());
                paymentMethod = snap.paymentMethod();
                collectCash = snap.collectCashAmount();
                if (snap.laundryStatus() != null && !snap.laundryStatus().isBlank()) {
                    orderStatus = snap.laundryStatus();
                }
                laundryPaymentStatus = snap.paymentStatus();
            } catch (RuntimeException ex) {
                log.warn("Could not load laundry snapshot for {}: {}",
                        assignment.getOrderId(), ex.getMessage());
            }
        } else if (assignment.getLegType() == AssignmentLegType.VENDOR_DIRECT) {
            sourceShopName = assignment.getSourceShopName();
            if ((sourceShopName == null || sourceShopName.isBlank()) && assignment.getVendorSubOrderId() != null) {
                try {
                    sourceShopName = orderClient.getSubOrder(assignment.getVendorSubOrderId()).shopName();
                } catch (RuntimeException ignored) {
                }
            }
            if (delivery != null) {
                destinationLabel = delivery.addressLabel();
                destinationName = delivery.recipientName();
                destinationPhone = firstNonBlank(delivery.recipientPhone(), delivery.buyerPhone());
                destinationAddress = formatBuyerAddress(
                        delivery.addressLine1(),
                        delivery.addressLine2(),
                        delivery.landmark(),
                        delivery.pincode());
                paymentMethod = delivery.paymentMethod();
                collectCash = delivery.collectCashAmount();
                orderStatus = delivery.status();
            }
        } else if (assignment.getLegType() == AssignmentLegType.LAST_MILE && delivery != null) {
            destinationLabel = delivery.addressLabel();
            destinationName = delivery.recipientName();
            destinationPhone = firstNonBlank(delivery.recipientPhone(), delivery.buyerPhone());
            destinationAddress = formatBuyerAddress(
                    delivery.addressLine1(),
                    delivery.addressLine2(),
                    delivery.landmark(),
                    delivery.pincode());
            paymentMethod = delivery.paymentMethod();
            collectCash = delivery.collectCashAmount();
            orderStatus = delivery.status();
        }
        return AssignmentResponse.builder()
                .assignmentId(assignment.getId())
                .assignmentNumber(assignment.getAssignmentNumber())
                .orderId(assignment.getOrderId())
                .orderNumber(assignment.getOrderNumber())
                .vendorSubOrderId(assignment.getVendorSubOrderId())
                .subOrderNumber(assignment.getSubOrderNumber())
                .townId(assignment.getTownId())
                .hubId(assignment.getHubId())
                .vendorId(assignment.getVendorId())
                .agentId(assignment.getAgentId())
                .legType(assignment.getLegType())
                .status(assignment.getStatus())
                .assignedBy(assignment.getAssignedBy())
                .assignedAt(assignment.getAssignedAt())
                .startedAt(deriveStartedAt(events))
                .completedAt(assignment.getCompletedAt())
                .events(events)
                .destinationLabel(destinationLabel)
                .destinationName(destinationName)
                .destinationPhone(destinationPhone)
                .destinationAddress(destinationAddress)
                .sourceShopName(sourceShopName)
                .sourceShopPhone(assignment.getSourceShopPhone())
                .laundryTripKind(laundryTripKind)
                .paymentMethod(paymentMethod)
                .collectCashAmount(collectCash)
                .orderStatus(orderStatus)
                .laundryPaymentStatus(laundryPaymentStatus)
                .build();
    }

    private static String formatShopAddress(String address, String pincode) {
        String line = address == null ? "" : address.trim();
        String pin = pincode == null ? "" : pincode.trim();
        if (line.isEmpty() && pin.isEmpty()) {
            return null;
        }
        if (line.isEmpty()) {
            return pin;
        }
        if (pin.isEmpty()) {
            return line;
        }
        return line + ", " + pin;
    }

    private static String formatBuyerAddress(String line1, String line2, String landmark, String pincode) {
        StringBuilder sb = new StringBuilder();
        appendPart(sb, line1);
        appendPart(sb, line2);
        if (landmark != null && !landmark.isBlank()) {
            appendPart(sb, "Near " + landmark.trim());
        }
        appendPart(sb, pincode);
        return sb.isEmpty() ? null : sb.toString();
    }

    private static void appendPart(StringBuilder sb, String part) {
        if (part == null || part.isBlank()) {
            return;
        }
        if (!sb.isEmpty()) {
            sb.append(", ");
        }
        sb.append(part.trim());
    }

    private static String firstNonBlank(String primary, String fallback) {
        if (primary != null && !primary.isBlank()) {
            return primary.trim();
        }
        if (fallback != null && !fallback.isBlank()) {
            return fallback.trim();
        }
        return null;
    }

    private static boolean isLaundryCashTrip(DeliveryAssignment assignment) {
        if (assignment.getLegType() != AssignmentLegType.LAUNDRY_TRIP) {
            return false;
        }
        String pm = assignment.getTripPaymentMethod();
        if (pm == null || pm.isBlank()) {
            return false;
        }
        String key = pm.trim().toUpperCase();
        return "CASH".equals(key) || "COD".equals(key);
    }

    private Map<UUID, List<DeliveryEventResponse>> loadEventResponses(List<UUID> assignmentIds) {
        if (assignmentIds == null || assignmentIds.isEmpty()) {
            return Map.of();
        }
        return deliveryEventRepository.findByAssignmentIdInOrderByCreatedAtAsc(assignmentIds).stream()
                .collect(Collectors.groupingBy(
                        DeliveryEvent::getAssignmentId,
                        Collectors.mapping(this::toEventResponse, Collectors.toList())));
    }

    private DeliveryEventResponse toEventResponse(DeliveryEvent event) {
        return DeliveryEventResponse.builder()
                .eventId(event.getId())
                .eventType(event.getEventType())
                .createdAt(event.getCreatedAt())
                .createdBy(event.getCreatedBy())
                .metadata(event.getMetadata())
                .build();
    }

    private Instant deriveStartedAt(List<DeliveryEventResponse> events) {
        return events.stream()
                .filter(e -> e.getEventType() != null && e.getEventType().startsWith("PICKED_"))
                .map(DeliveryEventResponse::getCreatedAt)
                .findFirst()
                .orElse(null);
    }
}
