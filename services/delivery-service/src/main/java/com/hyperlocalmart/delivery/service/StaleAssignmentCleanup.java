package com.hyperlocalmart.delivery.service;

import com.hyperlocalmart.delivery.client.OrderClient;
import com.hyperlocalmart.delivery.entity.AssignmentStatus;
import com.hyperlocalmart.delivery.entity.DeliveryAssignment;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/** Hides open trips when order-service already cancelled the order. */
@Service
@RequiredArgsConstructor
public class StaleAssignmentCleanup {

    private static final Set<AssignmentStatus> OPEN =
            Set.of(AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS);

    @Lazy
    private final AssignmentService assignmentService;
    private final OrderClient orderClient;

    @Transactional
    public List<DeliveryAssignment> filterOpenTripsForLiveOrders(List<DeliveryAssignment> assignments) {
        if (assignments == null || assignments.isEmpty()) {
            return List.of();
        }
        Set<UUID> cancelledOrders = new HashSet<>();
        for (DeliveryAssignment row : assignments) {
            UUID orderId = row.getOrderId();
            if (orderId == null || cancelledOrders.contains(orderId)) {
                continue;
            }
            try {
                OrderClient.DeliveryOrderSnapshot snap = orderClient.getDeliveryOrder(orderId);
                if (snap != null && snap.status() != null && "CANCELLED".equalsIgnoreCase(snap.status())) {
                    cancelledOrders.add(orderId);
                }
            } catch (RuntimeException ignored) {
                // Keep assignment visible if order lookup fails.
            }
        }
        if (cancelledOrders.isEmpty()) {
            return assignments;
        }
        for (UUID orderId : cancelledOrders) {
            assignmentService.cancelActiveAssignmentsForOrder(orderId, "Order cancelled");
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

    public boolean orderIsCancelled(UUID orderId) {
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

    @Transactional
    public void closeOpenTripsIfOrderCancelled(UUID orderId, String reason) {
        if (orderId == null || !orderIsCancelled(orderId)) {
            return;
        }
        assignmentService.cancelActiveAssignmentsForOrder(orderId, reason == null ? "Order cancelled" : reason);
    }
}