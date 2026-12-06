package com.hyperlocalmart.order.service;

import com.hyperlocalmart.common.api.PageResponse;
import com.hyperlocalmart.common.security.PlatformAdminRoles;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.order.client.DeliveryClient;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminBagItemCountHintResponse;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminAssignmentEventResponse;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminAssignmentHintResponse;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminAssignmentResponse;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminOrderDetailResponse;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminOrderSummaryResponse;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminSubOrderItemResponse;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminSubOrderResponse;
import com.hyperlocalmart.order.dto.response.AdminOrderResponses.AdminVendorAlertResponse;
import com.hyperlocalmart.order.entity.Order;
import com.hyperlocalmart.order.entity.OrderItem;
import com.hyperlocalmart.order.entity.OrderItemStatus;
import com.hyperlocalmart.order.entity.OrderStatus;
import com.hyperlocalmart.order.entity.PaymentMethod;
import com.hyperlocalmart.order.entity.VendorOrderAlert;
import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.entity.VendorSubOrderStatus;
import com.hyperlocalmart.order.repository.OrderRepository;
import com.hyperlocalmart.order.repository.VendorOrderAlertRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OrderAdminService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final OrderRepository orderRepository;
    private final DeliveryClient deliveryClient;
    private final VendorOrderAlertRepository vendorOrderAlertRepository;

    @Transactional(readOnly = true)
    public PageResponse<AdminOrderSummaryResponse> listAdminOrders(
            UUID actorUserId,
            List<String> roles,
            UUID townId,
            UUID buyerId,
            OrderStatus status,
            String q,
            int page,
            int size) {
        return listAdminOrders(actorUserId, roles, townId, buyerId, status, q, null, null, null, page, size);
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminOrderSummaryResponse> listAdminOrders(
            UUID actorUserId,
            List<String> roles,
            UUID townId,
            UUID buyerId,
            OrderStatus status,
            String q,
            LocalDate from,
            LocalDate to,
            String paymentMethod,
            int page,
            int size) {
        if (buyerId != null) {
            if (!PlatformAdminRoles.isPlatformStaff(roles)) {
                if (townId == null) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR, "townId is required");
                }
                validateTownAccess(actorUserId, roles, townId);
            } else if (townId != null) {
                validateTownAccess(actorUserId, roles, townId);
            }
        } else {
            if (townId == null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "townId is required");
            }
            validateTownAccess(actorUserId, roles, townId);
        }

        PageRequest pageable = PageRequest.of(page, Math.min(Math.max(size, 1), 50));
        String query = q == null ? null : q.trim();
        Page<Order> orders;
        if (from != null || to != null) {
            if (to != null && from != null && to.isBefore(from)) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid date range");
            }
            LocalDate startDay = from != null ? from : LocalDate.of(2020, 1, 1);
            LocalDate endDay = to != null ? to : LocalDate.now(IST);
            Instant start = startDay.atStartOfDay(IST).toInstant();
            Instant end = endDay.plusDays(1).atStartOfDay(IST).toInstant();
            PaymentMethod method = parsePaymentMethod(paymentMethod);
            orders = orderRepository.searchAdminByTownPlacedBetween(
                    townId, status, method, query == null ? "" : query, start, end, pageable);
        } else if (buyerId != null) {
            // Customer console: full buyer history (optional town scope). Status/q ignored here.
            orders = townId == null
                    ? orderRepository.findByBuyerIdOrderByCreatedAtDesc(buyerId, pageable)
                    : orderRepository.findByBuyerIdAndTownIdOrderByCreatedAtDesc(buyerId, townId, pageable);
        } else if ((query == null || query.isEmpty()) && status == null) {
            orders = orderRepository.findByTownIdOrderByCreatedAtDesc(townId, pageable);
        } else if (query == null || query.isEmpty()) {
            orders = orderRepository.findByTownIdAndStatusOrderByCreatedAtDesc(townId, status, pageable);
        } else {
            orders = orderRepository.searchAdminByTown(townId, status, query, pageable);
        }

        List<AdminOrderSummaryResponse> items = orders.getContent().stream()
                .map(this::toSummary)
                .toList();

        return PageResponse.<AdminOrderSummaryResponse>builder()
                .items(items)
                .page(orders.getNumber())
                .size(orders.getSize())
                .totalElements(orders.getTotalElements())
                .totalPages(orders.getTotalPages())
                .build();
    }

    @Transactional(readOnly = true)
    public AdminOrderDetailResponse getAdminOrder(UUID actorUserId, List<String> roles, UUID orderId, UUID townId) {
        validateTownAccess(actorUserId, roles, townId);

        Order order = orderRepository.findAdminDetailById(orderId)
                .filter(o -> o.getTownId().equals(townId))
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Order not found"));

        List<VendorSubOrder> bags = order.getVendorSubOrders() == null
                ? List.of()
                : order.getVendorSubOrders();
        Map<UUID, VendorOrderAlert> latestAlertBySub = latestAlertsBySubOrder(bags);
        List<AdminSubOrderResponse> subOrders = bags.stream()
                .map(sub -> toSubOrder(sub, latestAlertBySub.get(sub.getId())))
                .toList();

        List<AdminAssignmentResponse> assignments = deliveryClient.getAssignmentsForOrder(orderId).stream()
                .map(a -> AdminAssignmentResponse.builder()
                        .assignmentId(a.assignmentId())
                        .assignmentNumber(a.assignmentNumber())
                        .orderNumber(a.orderNumber())
                        .subOrderNumber(a.subOrderNumber())
                        .agentId(a.agentId())
                        .agentName(a.agentName())
                        .agentPhone(a.agentPhone())
                        .legType(a.legType())
                        .status(a.status())
                        .assignedAt(a.assignedAt())
                        .startedAt(a.startedAt())
                        .completedAt(a.completedAt())
                        .events(a.events() == null ? List.of() : a.events().stream()
                                .map(e -> AdminAssignmentEventResponse.builder()
                                        .eventId(e.eventId())
                                        .eventType(e.eventType())
                                        .createdAt(e.createdAt())
                                        .createdBy(e.createdBy())
                                        .metadata(e.metadata())
                                        .build())
                                .toList())
                        .build())
                .toList();

        return AdminOrderDetailResponse.builder()
                .orderId(order.getId())
                .orderNumber(order.getOrderNumber())
                .townId(order.getTownId())
                .buyerId(order.getBuyerId())
                .buyerPhone(order.getBuyerPhoneSnapshot())
                .recipientName(stringFromAddress(order.getDeliveryAddressSnapshot(), "recipientName"))
                .deliveryAddress(formatAddress(order.getDeliveryAddressSnapshot()))
                .status(order.getStatus())
                .paymentMethod(order.getPaymentMethod())
                .paymentStatus(order.getPaymentStatus())
                .itemsSubtotal(order.getItemsSubtotal())
                .deliveryFee(order.getDeliveryFee())
                .membershipDeliveryWaived(order.getMembershipDeliveryWaived())
                .membershipFee(order.getMembershipFee())
                .membershipSlab(order.getMembershipSlab())
                .platformFee(order.getPlatformFee())
                .codFee(order.getCodFee())
                .storeCreditApplied(order.getStoreCreditApplied())
                .promoDiscount(order.getPromoDiscount())
                .promoCode(order.getPromoCode())
                .totalAmount(OrderService.buyerPayableTotal(order))
                .placedAt(order.getPlacedAt())
                .deliveredAt(order.getDeliveredAt())
                .cancelledAt(order.getCancelledAt())
                .cancelReason(order.getCancelReason())
                .subOrders(subOrders)
                .assignments(assignments)
                .vendorAgentDelivery(order.isVendorAgentDelivery())
                .build();
    }

    private static String stringFromAddress(Map<String, Object> address, String key) {
        if (address == null || address.get(key) == null) {
            return null;
        }
        String value = String.valueOf(address.get(key)).trim();
        return value.isEmpty() || "null".equalsIgnoreCase(value) ? null : value;
    }

    private static String formatAddress(Map<String, Object> address) {
        if (address == null || address.isEmpty()) {
            return null;
        }
        List<String> parts = new ArrayList<>();
        for (String key : List.of("line1", "line2", "landmark", "pincode")) {
            String value = stringFromAddress(address, key);
            if (value != null) {
                parts.add(value);
            }
        }
        return parts.isEmpty() ? null : String.join(", ", parts);
    }

    private static PaymentMethod parsePaymentMethod(String paymentMethod) {
        if (paymentMethod == null || paymentMethod.isBlank()) {
            return null;
        }
        try {
            return PaymentMethod.valueOf(paymentMethod.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unknown payment method");
        }
    }

    private void validateTownAccess(UUID actorUserId, List<String> roles, UUID townId) {
        if (PlatformAdminRoles.isPlatformStaff(roles)) {
            return;
        }
        if (!roles.contains("HUB_ADMIN")) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Hub admin or app admin role required");
        }
        DeliveryClient.HubAdminContext context = deliveryClient.getHubAdminContext(actorUserId);
        if (!context.townId().equals(townId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Order town does not match hub scope");
        }
    }

    private AdminOrderSummaryResponse toSummary(Order order) {
        List<VendorSubOrder> allSubs = order.getVendorSubOrders() == null
                ? List.of()
                : order.getVendorSubOrders();
        List<VendorSubOrder> activeSubs = allSubs.stream()
                .filter(sub -> !sub.getStatus().isClosed())
                .toList();
        int rejectedSubOrderCount = (int) allSubs.stream()
                .filter(sub -> sub.getStatus() == VendorSubOrderStatus.VENDOR_REJECTED)
                .count();
        int buyerCancelledSubOrderCount = (int) allSubs.stream()
                .filter(sub -> sub.getStatus() == VendorSubOrderStatus.BUYER_CANCELLED)
                .count();
        int readySubOrderCount = (int) activeSubs.stream()
                .filter(sub -> sub.getStatus() == VendorSubOrderStatus.READY_FOR_PICKUP)
                .count();
        int atHubFromStatus = (int) activeSubs.stream()
                .filter(sub -> sub.getStatus() == VendorSubOrderStatus.DELIVERED)
                .count();
        List<DeliveryClient.OrderAssignment> assignments = order.getStatus() == OrderStatus.PLACED
                ? deliveryClient.getAssignmentsForOrder(order.getId())
                : List.of();
        int atHubSubOrderCount = atHubFromStatus;
        if (order.getStatus() == OrderStatus.PLACED && atHubFromStatus < activeSubs.size() && !activeSubs.isEmpty()) {
            var activeNumbers = activeSubs.stream()
                    .map(VendorSubOrder::getSubOrderNumber)
                    .filter(n -> n != null && !n.isBlank())
                    .collect(java.util.stream.Collectors.toSet());
            long completedPickups = assignments.stream()
                    .filter(a -> "PICKUP".equalsIgnoreCase(a.legType())
                            && "COMPLETED".equalsIgnoreCase(a.status())
                            && a.subOrderNumber() != null
                            && activeNumbers.contains(a.subOrderNumber()))
                    .count();
            atHubSubOrderCount = (int) Math.max(atHubFromStatus, Math.min(completedPickups, activeSubs.size()));
            readySubOrderCount = Math.max(0, readySubOrderCount - Math.min(readySubOrderCount, atHubSubOrderCount));
        }
        List<AdminAssignmentHintResponse> assignmentHints = assignments.stream()
                .map(a -> AdminAssignmentHintResponse.builder()
                        .legType(a.legType())
                        .status(a.status())
                        .subOrderNumber(a.subOrderNumber())
                        .build())
                .toList();
        List<VendorSubOrder> sortedActive = activeSubs.stream()
                .sorted(java.util.Comparator.comparing(
                        VendorSubOrder::getSubOrderNumber,
                        java.util.Comparator.nullsLast(String::compareTo)))
                .toList();
        List<AdminBagItemCountHintResponse> bagItemCounts = new java.util.ArrayList<>();
        for (int i = 0; i < sortedActive.size(); i++) {
            bagItemCounts.add(toBagItemCountHint(sortedActive.get(i), i + 1));
        }
        return AdminOrderSummaryResponse.builder()
                .orderId(order.getId())
                .orderNumber(order.getOrderNumber())
                .townId(order.getTownId())
                .buyerId(order.getBuyerId())
                .buyerPhone(order.getBuyerPhoneSnapshot())
                .status(order.getStatus())
                .paymentMethod(order.getPaymentMethod())
                .paymentStatus(order.getPaymentStatus())
                .totalAmount(OrderService.buyerPayableTotal(order))
                .placedAt(order.getPlacedAt())
                .subOrderCount(activeSubs.size())
                .rejectedSubOrderCount(rejectedSubOrderCount)
                .buyerCancelledSubOrderCount(buyerCancelledSubOrderCount)
                .readySubOrderCount(readySubOrderCount)
                .atHubSubOrderCount(atHubSubOrderCount)
                .assignments(assignmentHints)
                .vendorAgentDelivery(order.isVendorAgentDelivery())
                .bagItemCounts(bagItemCounts)
                .build();
    }

    private AdminBagItemCountHintResponse toBagItemCountHint(VendorSubOrder subOrder, int bagIndex) {
        List<OrderItem> items = subOrder.getItems() == null ? List.of() : subOrder.getItems();
        int itemCount = items.stream().filter(OrderItem::isActiveLine).mapToInt(OrderItem::getQuantity).sum();
        return AdminBagItemCountHintResponse.builder()
                .bagIndex(bagIndex)
                .itemCount(itemCount)
                .build();
    }

    private Map<UUID, VendorOrderAlert> latestAlertsBySubOrder(List<VendorSubOrder> subs) {
        if (subs == null || subs.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = subs.stream().map(VendorSubOrder::getId).toList();
        Map<UUID, VendorOrderAlert> latest = new HashMap<>();
        for (VendorOrderAlert alert : vendorOrderAlertRepository.findByVendorSubOrderIdInOrderByCreatedAtDesc(ids)) {
            latest.putIfAbsent(alert.getVendorSubOrderId(), alert);
        }
        return latest;
    }

    private AdminSubOrderResponse toSubOrder(VendorSubOrder subOrder, VendorOrderAlert alert) {
        // Full picture: cancelled lines stay visible, but bag counts are active units only.
        List<OrderItem> items = subOrder.getItems() == null ? List.of() : subOrder.getItems();
        int itemCount = items.stream().filter(OrderItem::isActiveLine).mapToInt(OrderItem::getQuantity).sum();
        int cancelledItemCount = items.stream()
                .filter(item -> !item.isActiveLine())
                .mapToInt(OrderItem::getQuantity)
                .sum();
        String shopName = items.isEmpty() ? "Shop" : items.getFirst().getShopNameSnapshot();
        List<AdminSubOrderItemResponse> itemResponses = items.stream()
                .map(item -> AdminSubOrderItemResponse.builder()
                        .name(item.getItemNameSnapshot())
                        .unitCode(item.getUnitCodeSnapshot())
                        .quantity(item.getQuantity())
                        .lineTotal(item.getLineTotal())
                        .status(item.getStatus() == null ? OrderItemStatus.ACTIVE.name() : item.getStatus().name())
                        .build())
                .toList();
        AdminVendorAlertResponse vendorAlert = alert == null ? null : AdminVendorAlertResponse.builder()
                .alertId(alert.getId())
                .status(alert.getStatus() == null ? null : alert.getStatus().name())
                .message(alert.getMessage())
                .createdAt(alert.getCreatedAt())
                .acknowledgedAt(alert.getAcknowledgedAt())
                .build();
        return AdminSubOrderResponse.builder()
                .subOrderId(subOrder.getId())
                .subOrderNumber(subOrder.getSubOrderNumber())
                .vendorId(subOrder.getVendorId())
                .shopId(subOrder.getShopId())
                .shopName(shopName != null && !shopName.isBlank() ? shopName : "Shop")
                .status(subOrder.getStatus())
                .subtotal(subOrder.getSubtotal())
                .readyForPickupAt(subOrder.getReadyForPickupAt())
                .itemCount(itemCount)
                .cancelledItemCount(cancelledItemCount)
                .items(itemResponses)
                .vendorAlert(vendorAlert)
                .build();
    }
}
