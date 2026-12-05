package com.hyperlocalmart.delivery.service;

import com.hyperlocalmart.delivery.client.OrderClient;
import com.hyperlocalmart.delivery.dto.response.VendorDirectCompletedTripResponse;
import com.hyperlocalmart.delivery.dto.response.VendorSubOrderCompletionTimeResponse;
import com.hyperlocalmart.delivery.dto.response.VendorSubOrderVendorDirectTimingResponse;
import com.hyperlocalmart.delivery.entity.AssignmentLegType;
import com.hyperlocalmart.delivery.entity.AssignmentStatus;
import com.hyperlocalmart.delivery.entity.DeliveryAssignment;
import com.hyperlocalmart.delivery.repository.DeliveryAssignmentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class VendorAgentTripQueryService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final DeliveryAssignmentRepository deliveryAssignmentRepository;
    private final OrderClient orderClient;

    @Transactional
    public List<VendorDirectCompletedTripResponse> listCompletedVendorDirect(
            UUID agentId, UUID vendorId, LocalDate from, LocalDate to) {
        Instant start = from.atStartOfDay(IST).toInstant();
        Instant end = to.plusDays(1).atStartOfDay(IST).toInstant();
        List<DeliveryAssignment> rows = vendorId == null
                ? deliveryAssignmentRepository.findCompletedVendorDirectByAgentBetween(agentId, start, end)
                : deliveryAssignmentRepository.findCompletedVendorDirectByVendorBetween(vendorId, agentId, start, end);
        return rows.stream().map(this::toTrip).toList();
    }

    @Transactional(readOnly = true)
    public List<VendorSubOrderCompletionTimeResponse> resolveVendorDirectCompletionTimes(
            Collection<UUID> vendorSubOrderIds) {
        if (vendorSubOrderIds == null || vendorSubOrderIds.isEmpty()) {
            return List.of();
        }
        List<UUID> ids = vendorSubOrderIds.stream().distinct().toList();
        List<DeliveryAssignment> assignments = deliveryAssignmentRepository.findByVendorSubOrderIdInAndLegTypeAndStatus(
                ids, AssignmentLegType.VENDOR_DIRECT, AssignmentStatus.COMPLETED);
        Map<UUID, Instant> best = new HashMap<>();
        for (DeliveryAssignment assignment : assignments) {
            if (assignment.getVendorSubOrderId() == null) {
                continue;
            }
            Instant completedAt = assignment.getCompletedAt();
            if (completedAt == null) {
                continue;
            }
            best.merge(assignment.getVendorSubOrderId(), completedAt,
                    (a, b) -> Comparator.<Instant>naturalOrder().compare(a, b) <= 0 ? a : b);
        }
        List<VendorSubOrderCompletionTimeResponse> out = new ArrayList<>();
        for (UUID id : ids) {
            Instant at = best.get(id);
            if (at != null) {
                out.add(new VendorSubOrderCompletionTimeResponse(id, at));
            }
        }
        return out;
    }

    @Transactional(readOnly = true)
    public List<VendorSubOrderVendorDirectTimingResponse> resolveVendorDirectTimings(
            Collection<UUID> vendorSubOrderIds) {
        if (vendorSubOrderIds == null || vendorSubOrderIds.isEmpty()) {
            return List.of();
        }
        List<UUID> ids = vendorSubOrderIds.stream().distinct().toList();
        List<DeliveryAssignment> assignments = deliveryAssignmentRepository.findByVendorSubOrderIdInAndLegType(
                ids, AssignmentLegType.VENDOR_DIRECT);
        Map<UUID, Instant> assignedAt = new HashMap<>();
        Map<UUID, Instant> completedAt = new HashMap<>();
        for (DeliveryAssignment assignment : assignments) {
            UUID subId = assignment.getVendorSubOrderId();
            if (subId == null) {
                continue;
            }
            if (assignment.getAssignedAt() != null) {
                assignedAt.merge(subId, assignment.getAssignedAt(),
                        (a, b) -> Comparator.<Instant>naturalOrder().compare(a, b) <= 0 ? a : b);
            }
            if (assignment.getStatus() == AssignmentStatus.COMPLETED && assignment.getCompletedAt() != null) {
                completedAt.merge(subId, assignment.getCompletedAt(),
                        (a, b) -> Comparator.<Instant>naturalOrder().compare(a, b) <= 0 ? a : b);
            }
        }
        List<VendorSubOrderVendorDirectTimingResponse> out = new ArrayList<>();
        for (UUID id : ids) {
            Instant assigned = assignedAt.get(id);
            Instant completed = completedAt.get(id);
            if (assigned != null || completed != null) {
                out.add(new VendorSubOrderVendorDirectTimingResponse(id, assigned, completed));
            }
        }
        return out;
    }

    private VendorDirectCompletedTripResponse toTrip(DeliveryAssignment assignment) {
        UUID vendorId = resolveVendorId(assignment);
        return VendorDirectCompletedTripResponse.builder()
                .orderId(assignment.getOrderId())
                .vendorSubOrderId(assignment.getVendorSubOrderId())
                .orderNumber(assignment.getOrderNumber())
                .vendorId(vendorId)
                .shopName(assignment.getSourceShopName())
                .shopPhone(assignment.getSourceShopPhone())
                .completedAt(assignment.getCompletedAt())
                .build();
    }

    private UUID resolveVendorId(DeliveryAssignment assignment) {
        if (assignment.getVendorId() != null) {
            return assignment.getVendorId();
        }
        if (assignment.getVendorSubOrderId() == null) {
            return null;
        }
        try {
            UUID fromOrder = orderClient.getSubOrder(assignment.getVendorSubOrderId()).vendorId();
            if (fromOrder != null) {
                assignment.setVendorId(fromOrder);
                deliveryAssignmentRepository.save(assignment);
            }
            return fromOrder;
        } catch (RuntimeException ex) {
            log.warn("Could not resolve vendor for assignment {}: {}", assignment.getId(), ex.getMessage());
            return null;
        }
    }
}