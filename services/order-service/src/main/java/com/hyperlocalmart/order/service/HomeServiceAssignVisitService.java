package com.hyperlocalmart.order.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.order.client.NotificationClient;
import com.hyperlocalmart.order.client.ServiceTechnicianClient;
import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.homeservice.HomeServiceSettlementMoney;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceHubAssignRequest;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceOrderResponse;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceQuoteRequest;
import com.hyperlocalmart.order.entity.HomeServiceInvite;
import com.hyperlocalmart.order.entity.HomeServiceOrder;
import com.hyperlocalmart.order.entity.HomeServiceQuoteLine;
import com.hyperlocalmart.order.homeservice.HomeServiceCatalog;
import com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus;
import com.hyperlocalmart.order.homeservice.HomeServiceOrderWorkflow;
import com.hyperlocalmart.order.homeservice.HomeServicePaymentMethod;
import com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus;
import com.hyperlocalmart.order.entity.HomeServiceOtp;
import com.hyperlocalmart.order.homeservice.HomeServiceOtpPurpose;
import com.hyperlocalmart.order.homeservice.HomeServiceOtpService;
import com.hyperlocalmart.order.homeservice.HomeServicePricingKind;
import com.hyperlocalmart.order.repository.HomeServiceInviteRepository;
import com.hyperlocalmart.order.repository.HomeServiceOrderRepository;
import com.hyperlocalmart.order.repository.HomeServiceQuoteLineRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Assign ring + visit/quote/complete for home-service jobs.
 */
@Slf4j
@Service
public class HomeServiceAssignVisitService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter SLOT_FMT =
            DateTimeFormatter.ofPattern("EEE d MMM, h:mm a").withZone(IST);
    private static final int MAX_RING_ROUNDS = 5;
    private static final int BUYER_REALERT_COOLDOWN_SECONDS = 60;
    private static final String INVITE_PENDING = "PENDING";
    private static final String INVITE_NOTIFIED = "NOTIFIED";

    private static final List<HomeServiceOrderStatus> TECH_BUSY_STATUSES = List.of(
            HomeServiceOrderStatus.ASSIGNED,
            HomeServiceOrderStatus.EN_ROUTE,
            HomeServiceOrderStatus.STARTED,
            HomeServiceOrderStatus.QUOTE_PENDING,
            HomeServiceOrderStatus.BALANCE_DUE,
            HomeServiceOrderStatus.IN_PROGRESS,
            HomeServiceOrderStatus.REVISIT);

    private final HomeServiceOrderRepository orderRepository;
    private final HomeServiceInviteRepository inviteRepository;
    private final HomeServiceQuoteLineRepository quoteLineRepository;
    private final ServiceTechnicianClient technicianClient;
    private final NotificationClient notificationClient;
    private final TownClient townClient;
    private final HomeServiceOrderService homeServiceOrderService;
    private final HomeServiceCatalog homeServiceCatalog;
    private final HomeServiceOtpService otpService;

    public HomeServiceAssignVisitService(
            HomeServiceOrderRepository orderRepository,
            HomeServiceInviteRepository inviteRepository,
            HomeServiceQuoteLineRepository quoteLineRepository,
            ServiceTechnicianClient technicianClient,
            NotificationClient notificationClient,
            TownClient townClient,
            @Lazy HomeServiceOrderService homeServiceOrderService,
            HomeServiceCatalog homeServiceCatalog,
            HomeServiceOtpService otpService) {
        this.orderRepository = orderRepository;
        this.inviteRepository = inviteRepository;
        this.quoteLineRepository = quoteLineRepository;
        this.technicianClient = technicianClient;
        this.notificationClient = notificationClient;
        this.townClient = townClient;
        this.homeServiceOrderService = homeServiceOrderService;
        this.homeServiceCatalog = homeServiceCatalog;
        this.otpService = otpService;
    }

    @Transactional
    public void startSearch(UUID orderId) {
        HomeServiceOrder order = orderRepository.findById(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.SEARCHING) {
            return;
        }
        ringRound(order, 1);
    }

    @Transactional
    public HomeServiceOrderResponse accept(UUID technicianUserId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findById(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.SEARCHING) {
            throw new BusinessException(ErrorCode.CONFLICT, "This job is no longer open");
        }
        rejectBuyerAsInstaAssistHelper(order, technicianUserId);
        HomeServiceInvite invite = inviteRepository
                .findByOrderIdAndTechnicianUserIdAndInviteStatus(orderId, technicianUserId, "PENDING")
                .orElseThrow(() -> new BusinessException(ErrorCode.FORBIDDEN, "No open invite for you"));
        if (invite.getExpiresAt() != null && invite.getExpiresAt().isBefore(Instant.now())) {
            invite.setInviteStatus("EXPIRED");
            invite.setRespondedAt(Instant.now());
            inviteRepository.save(invite);
            throw new BusinessException(ErrorCode.CONFLICT, "Invite expired");
        }
        invite.setInviteStatus("ACCEPTED");
        invite.setRespondedAt(Instant.now());
        inviteRepository.save(invite);
        for (HomeServiceInvite other : inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId)) {
            if ("PENDING".equals(other.getInviteStatus()) && !other.getId().equals(invite.getId())) {
                other.setInviteStatus("MISSED");
                other.setRespondedAt(Instant.now());
                inviteRepository.save(other);
            }
        }
        assignTechnician(order, technicianUserId, null);
        return homeServiceOrderService.orderView(order.getId());
    }

    @Transactional
    public HomeServiceOrderResponse decline(UUID technicianUserId, UUID orderId) {
        HomeServiceInvite invite = inviteRepository
                .findByOrderIdAndTechnicianUserIdAndInviteStatus(orderId, technicianUserId, "PENDING")
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Invite not found"));
        invite.setInviteStatus("DECLINED");
        invite.setRespondedAt(Instant.now());
        inviteRepository.save(invite);
        HomeServiceOrder order = orderRepository.findById(orderId).orElseThrow();
        if (order.getStatus() == HomeServiceOrderStatus.SEARCHING && !hasOpenInvite(orderId)) {
            int nextRound = currentRound(orderId) + 1;
            ringRound(order, nextRound);
        }
        return homeServiceOrderService.orderView(orderId);
    }

    @Transactional(readOnly = true)
    public List<HomeServiceOrderResponse> hubSearching(UUID townId) {
        if (townId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "townId is required");
        }
        return orderRepository.findByTownIdAndStatusOrderBySlotStartAsc(townId, HomeServiceOrderStatus.SEARCHING)
                .stream()
                .map(o -> homeServiceOrderService.buyerOrder(o.getBuyerId(), o.getId()))
                .toList();
    }

    @Transactional
    public HomeServiceOrderResponse buyerRealertHelpers(UUID buyerId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.SEARCHING) {
            throw new BusinessException(ErrorCode.CONFLICT, "Helpers can only be alerted while we are finding a technician");
        }
        Instant now = Instant.now();
        Instant lastInvited = inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId).stream()
                .map(HomeServiceInvite::getInvitedAt)
                .filter(at -> at != null)
                .max(Instant::compareTo)
                .orElse(null);
        if (lastInvited != null
                && lastInvited.isAfter(now.minusSeconds(BUYER_REALERT_COOLDOWN_SECONDS))) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Please wait about a minute before alerting helpers again");
        }
        expireOpenInvites(orderId, now);
        int round = currentRound(orderId) + 1;
        ringRound(order, round, true);
        homeServiceOrderService.evaluateSearchExhaustion(orderId);
        return homeServiceOrderService.buyerOrder(buyerId, orderId);
    }

    @Transactional
    public void expireIgnoredInvites() {
        Instant now = Instant.now();
        List<HomeServiceInvite> expired = inviteRepository.findByInviteStatusInAndExpiresAtBefore(
                List.of(INVITE_PENDING, INVITE_NOTIFIED), now);
        for (HomeServiceInvite invite : expired) {
            invite.setInviteStatus("EXPIRED");
            invite.setRespondedAt(now);
            inviteRepository.save(invite);
        }
        for (HomeServiceOrder order : orderRepository.findByStatus(HomeServiceOrderStatus.SEARCHING)) {
            if (hasOpenInvite(order.getId())) {
                continue;
            }
            ringRound(order, currentRound(order.getId()) + 1);
        }
    }

    @Transactional
    public HomeServiceOrderResponse hubAssign(UUID actorId, UUID orderId, HomeServiceHubAssignRequest request) {
        HomeServiceOrder order = orderRepository.findById(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.SEARCHING
                && order.getStatus() != HomeServiceOrderStatus.ASSIGNED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Cannot assign from status " + order.getStatus());
        }
        for (HomeServiceInvite invite : inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId)) {
            if ("PENDING".equals(invite.getInviteStatus())) {
                invite.setInviteStatus("MISSED");
                invite.setRespondedAt(Instant.now());
                inviteRepository.save(invite);
            }
        }
        String label = blank(request.getTechnicianDisplayName()) != null
                ? request.getTechnicianDisplayName().trim()
                : "Technician";
        if (order.getStatus() == HomeServiceOrderStatus.SEARCHING) {
            assignTechnician(order, request.getTechnicianUserId(), label);
        } else {
            order.setTechnicianUserId(request.getTechnicianUserId());
            order.setTechnicianDisplayName(label);
            ServiceTechnicianClient.TechnicianCard tech = technicianClient.byUserId(request.getTechnicianUserId());
            if (tech != null && blank(tech.phone()) != null) {
                order.setTechnicianPhone(tech.phone().trim());
            }
            order.setUpdatedBy(actorId);
            orderRepository.save(order);
            notifyBuyer(order);
        }
        return homeServiceOrderService.buyerOrder(order.getBuyerId(), order.getId());
    }

    @Transactional(readOnly = true)
    public List<HomeServiceOrderResponse> openInvites(UUID technicianUserId) {
        return inviteRepository
                .findByTechnicianUserIdAndInviteStatusInOrderByInvitedAtDesc(
                        technicianUserId, List.of(INVITE_PENDING, INVITE_NOTIFIED))
                .stream()
                .map(invite -> {
                    HomeServiceOrder order = orderRepository.findById(invite.getOrderId()).orElse(null);
                    if (order == null || order.getStatus() != HomeServiceOrderStatus.SEARCHING) {
                        return null;
                    }
                    if (isBuyerAsInstaAssistHelper(order, technicianUserId)) {
                        return null;
                    }
                    if (invite.getExpiresAt() != null && invite.getExpiresAt().isBefore(Instant.now())) {
                        return null;
                    }
                    boolean canAccept = INVITE_PENDING.equals(invite.getInviteStatus());
                    return homeServiceOrderService.technicianInviteView(
                            order.getId(), invite.getExpiresAt(), canAccept);
                })
                .filter(view -> view != null)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<HomeServiceOrderResponse> technicianJobs(UUID technicianUserId) {
        return orderRepository
                .findByTechnicianUserIdAndStatusInOrderBySlotStartAsc(
                        technicianUserId,
                        List.of(
                                HomeServiceOrderStatus.ASSIGNED,
                                HomeServiceOrderStatus.EN_ROUTE,
                                HomeServiceOrderStatus.STARTED,
                                HomeServiceOrderStatus.QUOTE_PENDING,
                                HomeServiceOrderStatus.BALANCE_DUE,
                                HomeServiceOrderStatus.IN_PROGRESS,
                                HomeServiceOrderStatus.REVISIT))
                .stream()
                .map(o -> homeServiceOrderService.orderView(o.getId()))
                .toList();
    }

    @Transactional
    public HomeServiceOrderResponse enRoute(UUID technicianUserId, UUID orderId) {
        HomeServiceOrder order = requireAssignedTech(orderId, technicianUserId);
        if (order.getStatus() != HomeServiceOrderStatus.ASSIGNED) {
            throw new BusinessException(ErrorCode.CONFLICT, "You can only go en route after accept");
        }
        order.setStatus(HomeServiceOrderWorkflow.afterEnRoute(order.getStatus()));
        order.setEnRouteAt(Instant.now());
        order.setUpdatedBy(technicianUserId);
        orderRepository.save(order);
        notifyBuyer(order);
        return homeServiceOrderService.orderView(order.getId());
    }

    @Transactional
    public HomeServiceOrderResponse requestStartOtp(UUID buyerId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.ASSIGNED
                && order.getStatus() != HomeServiceOrderStatus.EN_ROUTE) {
            throw new BusinessException(ErrorCode.CONFLICT, "Start code is available once your helper is assigned");
        }
        if (order.getTechnicianUserId() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "No helper assigned yet");
        }
        HomeServiceOtp record = otpService.issue(orderId, HomeServiceOtpPurpose.START);
        notificationClient.notifyHomeServiceOtpRequest(
                order.getTownId(),
                order.getId(),
                order.getTechnicianUserId(),
                order.getTechnicianPhone(),
                order.getOrderNumber(),
                "start");
        notificationClient.notifyHomeServiceVisitStartOtp(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getContactPhone(),
                order.getOrderNumber(),
                record.getOtpCode());
        return homeServiceOrderService.buyerOrder(buyerId, orderId);
    }

    @Transactional
    public HomeServiceOrderResponse requestCompleteOtp(UUID buyerId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.IN_PROGRESS
                && order.getStatus() != HomeServiceOrderStatus.STARTED
                && order.getStatus() != HomeServiceOrderStatus.QUOTE_PENDING
                && order.getStatus() != HomeServiceOrderStatus.BALANCE_DUE) {
            throw new BusinessException(ErrorCode.CONFLICT, "End code is available once the visit has started");
        }
        if (order.getTechnicianUserId() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "No helper assigned");
        }
        HomeServiceOtp record = otpService.issue(orderId, HomeServiceOtpPurpose.COMPLETE);
        notificationClient.notifyHomeServiceOtpRequest(
                order.getTownId(),
                order.getId(),
                order.getTechnicianUserId(),
                order.getTechnicianPhone(),
                order.getOrderNumber(),
                "end");
        notificationClient.notifyHomeServiceVisitEndOtp(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getContactPhone(),
                order.getOrderNumber(),
                record.getOtpCode());
        return homeServiceOrderService.buyerOrder(buyerId, orderId);
    }

    @Transactional
    public HomeServiceOrderResponse startWork(UUID technicianUserId, UUID orderId, String otp) {
        HomeServiceOrder order = requireAssignedTech(orderId, technicianUserId);
        if (order.getStatus() != HomeServiceOrderStatus.EN_ROUTE
                && order.getStatus() != HomeServiceOrderStatus.ASSIGNED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Cannot start work in this state");
        }
        otpService.verify(orderId, otp, HomeServiceOtpPurpose.START);
        order.setStatus(HomeServiceOrderWorkflow.afterStart(order.getStatus(), order.getPricingKind()));
        order.setStartedAt(Instant.now());
        order.setUpdatedBy(technicianUserId);
        orderRepository.save(order);
        notifyBuyer(order);
        return homeServiceOrderService.orderView(order.getId());
    }

    @Transactional
    public HomeServiceOrderResponse complete(UUID technicianUserId, UUID orderId, String otp) {
        HomeServiceOrder order = requireAssignedTech(orderId, technicianUserId);
        otpService.verify(orderId, otp, HomeServiceOtpPurpose.COMPLETE);
        order.setStatus(HomeServiceOrderWorkflow.afterComplete(order.getStatus()));
        order.setCompletedAt(Instant.now());
        order.setWarrantyUntil(LocalDate.now(IST).plusDays(Math.max(order.getWarrantyDays(), 0)));
        if (order.getPaymentMethod() == HomeServicePaymentMethod.COD) {
            order.setPaymentStatus(HomeServicePaymentStatus.COD_COLLECTED);
            order.setAmountCollected(order.buyerPayableSnapshot());
        } else if (HomeServiceSettlementMoney.instaAssistVisitCashAtDoor(order)) {
            order.setPaymentStatus(HomeServicePaymentStatus.COD_COLLECTED);
            order.setAmountCollected(order.buyerPayableSnapshot());
        } else if (order.getPaymentStatus() != HomeServicePaymentStatus.PAID) {
            if (order.getStatus() == HomeServiceOrderStatus.COMPLETED
                    && order.getPaymentMethod() == HomeServicePaymentMethod.ONLINE) {
                // keep as-is; Accounts uses settlement money
            }
        }
        order.setUpdatedBy(technicianUserId);
        orderRepository.save(order);
        notifyBuyer(order);
        return homeServiceOrderService.orderView(order.getId());
    }

    @Transactional
    public HomeServiceOrderResponse submitQuote(UUID technicianUserId, UUID orderId, HomeServiceQuoteRequest request) {
        HomeServiceOrder order = requireAssignedTech(orderId, technicianUserId);
        if (order.getPricingKind() != HomeServicePricingKind.VISIT_THEN_QUOTE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This job is fixed price — no quote needed");
        }
        quoteLineRepository.deleteByOrderId(orderId);
        BigDecimal labour = BigDecimal.ZERO;
        BigDecimal parts = BigDecimal.ZERO;
        Instant now = Instant.now();
        for (HomeServiceQuoteRequest.Line line : request.getLines()) {
            HomeServiceCatalog.RateCardLine card = homeServiceCatalog.requireRateCardLine(
                    order.getTownId(), order.getSubJobCode(), line.getCode());
            String type = card.kind();
            if (!"LABOUR".equals(type) && !"PARTS".equals(type)) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Quote line type must be LABOUR or PARTS");
            }
            BigDecimal amount = line.isCustomerSupplied()
                    ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                    : money(card.price());
            String description = card.name();
            quoteLineRepository.save(HomeServiceQuoteLine.builder()
                    .orderId(orderId)
                    .lineType(type)
                    .code(blank(line.getCode()))
                    .description(description)
                    .amount(amount)
                    .customerSupplied(line.isCustomerSupplied())
                    .createdAt(now)
                    .build());
            if ("LABOUR".equals(type)) {
                labour = labour.add(amount);
            } else if (!line.isCustomerSupplied()) {
                parts = parts.add(amount);
            }
        }
        order.setLabourAmount(labour);
        order.setPartsAmount(parts);
        order.setStatus(HomeServiceOrderWorkflow.afterQuoteSubmitted(order.getStatus()));
        order.setUpdatedBy(technicianUserId);
        orderRepository.save(order);
        notifyBuyer(order);
        return homeServiceOrderService.orderView(order.getId());
    }

    @Transactional
    public HomeServiceOrderResponse approveQuote(UUID buyerId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        boolean balanceDue = order.getPaymentMethod() == HomeServicePaymentMethod.ONLINE
                && order.buyerPayableSnapshot().compareTo(money(order.getAmountCollected())) > 0;
        order.setStatus(HomeServiceOrderWorkflow.afterQuoteApproved(order.getStatus(), balanceDue));
        if (balanceDue) {
            order.setPaymentStatus(HomeServicePaymentStatus.PARTIALLY_PAID);
        }
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        return homeServiceOrderService.buyerOrder(buyerId, orderId);
    }

    @Transactional
    public HomeServiceOrderResponse declineQuote(UUID buyerId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        // Visit-only: clear labour/parts; visit fee remains.
        order.setLabourAmount(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
        order.setPartsAmount(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
        quoteLineRepository.deleteByOrderId(orderId);
        order.setStatus(HomeServiceOrderWorkflow.afterQuoteDeclined(order.getStatus()));
        order.setCompletedAt(Instant.now());
        order.setWarrantyUntil(LocalDate.now(IST).plusDays(Math.max(order.getWarrantyDays(), 0)));
        if (order.getPaymentMethod() == HomeServicePaymentMethod.COD) {
            order.setPaymentStatus(HomeServicePaymentStatus.COD_COLLECTED);
            order.setAmountCollected(order.buyerPayableSnapshot());
        }
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        return homeServiceOrderService.buyerOrder(buyerId, orderId);
    }

    @Transactional
    public HomeServiceOrderResponse cancel(UUID buyerId, UUID orderId, String reason) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.isFreeCancelBeforeTravel()
                && (order.getStatus() == HomeServiceOrderStatus.EN_ROUTE
                || order.getStatus() == HomeServiceOrderStatus.ASSIGNED
                || order.getStatus() == HomeServiceOrderStatus.SEARCHING
                || order.getStatus() == HomeServiceOrderStatus.AWAITING_PAYMENT)) {
            // free cancel before travel allowed by town toggle
        }
        order.setStatus(HomeServiceOrderWorkflow.afterCancel(order.getStatus()));
        order.setCancelledAt(Instant.now());
        String cancelReason = blank(reason) == null ? "Cancelled by buyer" : reason.trim();
        order.setCancelReason(cancelReason);
        BigDecimal refunded = homeServiceOrderService.refundCapturedOnlinePayment(order, cancelReason);
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        notifyBuyer(order);
        if (refunded.compareTo(BigDecimal.ZERO) > 0) {
            notificationClient.notifyRefundInitiated(
                    order.getTownId(),
                    order.getId(),
                    order.getBuyerId(),
                    order.getContactPhone(),
                    order.getOrderNumber(),
                    refunded,
                    5);
        }
        return homeServiceOrderService.buyerOrder(buyerId, orderId);
    }

    private void ringRound(HomeServiceOrder order, int roundNo) {
        ringRound(order, roundNo, false);
    }

    private void ringRound(HomeServiceOrder order, int roundNo, boolean buyerInitiated) {
        if (!buyerInitiated && roundNo > MAX_RING_ROUNDS) {
            log.info("HS order {} stayed SEARCHING after {} ring rounds — hub must assign",
                    order.getOrderNumber(), MAX_RING_ROUNDS);
            homeServiceOrderService.evaluateSearchExhaustion(order.getId());
            return;
        }
        List<ServiceTechnicianClient.TechnicianCard> techs =
                technicianClient.available(order.getTownId(), order.getSkillCode());
        Set<UUID> declined = declinedTechnicianIds(order.getId());
        List<ServiceTechnicianClient.TechnicianCard> remaining = techs.stream()
                .filter(t -> t.userId() != null && !declined.contains(t.userId()))
                .filter(t -> !isBuyerAsInstaAssistHelper(order, t.userId()))
                .filter(t -> !hasActiveInviteForTechnician(order.getId(), t.userId()))
                .toList();
        if (remaining.isEmpty()) {
            log.info("No remaining technicians for HS order {} skill {}", order.getOrderNumber(), order.getSkillCode());
            homeServiceOrderService.evaluateSearchExhaustion(order.getId());
            return;
        }
        int minutes = townClient.getHomeServicesSettings(order.getTownId()).inviteRingMinutes();
        Instant now = Instant.now();
        Instant expires = now.plus(Math.max(1, minutes), ChronoUnit.MINUTES);
        String slot = slotLabel(order);
        String gross = money(HomeServiceSettlementMoney.labourGross(order)).toPlainString();
        String commissionPct = money(order.getLabourCommissionPercent()).toPlainString();
        String net = money(HomeServiceSettlementMoney.technicianLabourNet(order)).toPlainString();
        for (ServiceTechnicianClient.TechnicianCard tech : remaining) {
            boolean busyOnDay = technicianBusyOnSlotDay(tech.userId(), order);
            String status = busyOnDay ? INVITE_NOTIFIED : INVITE_PENDING;
            inviteRepository.save(HomeServiceInvite.builder()
                    .orderId(order.getId())
                    .technicianUserId(tech.userId())
                    .inviteStatus(status)
                    .roundNo(roundNo)
                    .invitedAt(now)
                    .expiresAt(expires)
                    .build());
            notificationClient.notifyHomeServiceInvite(
                    order.getTownId(),
                    order.getId(),
                    tech.userId(),
                    tech.phone(),
                    order.getOrderNumber(),
                    order.getSubJobName(),
                    slot,
                    gross,
                    commissionPct,
                    net);
        }
        homeServiceOrderService.evaluateSearchExhaustion(order.getId());
    }

    private boolean hasActiveInviteForTechnician(UUID orderId, UUID technicianUserId) {
        Instant now = Instant.now();
        for (String status : List.of(INVITE_PENDING, INVITE_NOTIFIED)) {
            Optional<HomeServiceInvite> open = inviteRepository.findByOrderIdAndTechnicianUserIdAndInviteStatus(
                    orderId, technicianUserId, status);
            if (open.isPresent() && inviteStillOpen(open.get(), now)) {
                return true;
            }
        }
        return false;
    }

    private static boolean inviteStillOpen(HomeServiceInvite invite, Instant now) {
        return invite.getExpiresAt() == null || invite.getExpiresAt().isAfter(now);
    }

    private boolean technicianBusyOnSlotDay(UUID technicianUserId, HomeServiceOrder order) {
        if (order.getSlotStart() == null) {
            return false;
        }
        LocalDate slotDay = order.getSlotStart().atZone(IST).toLocalDate();
        return orderRepository.findByTechnicianUserIdAndStatusInOrderBySlotStartAsc(
                        technicianUserId, TECH_BUSY_STATUSES)
                .stream()
                .filter(other -> !other.getId().equals(order.getId()))
                .filter(other -> other.getSlotStart() != null)
                .anyMatch(other ->
                        other.getSlotStart().atZone(IST).toLocalDate().equals(slotDay));
    }

    private void expireOpenInvites(UUID orderId, Instant now) {
        for (HomeServiceInvite invite : inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId)) {
            String status = invite.getInviteStatus();
            if ((INVITE_PENDING.equals(status) || INVITE_NOTIFIED.equals(status))
                    && inviteStillOpen(invite, now)) {
                invite.setInviteStatus("EXPIRED");
                invite.setRespondedAt(now);
                inviteRepository.save(invite);
            }
        }
    }

    private boolean hasOpenInvite(UUID orderId) {
        return inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId).stream()
                .anyMatch(i -> "PENDING".equals(i.getInviteStatus())
                        && (i.getExpiresAt() == null || i.getExpiresAt().isAfter(Instant.now())));
    }

    private int currentRound(UUID orderId) {
        return inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId).stream()
                .mapToInt(HomeServiceInvite::getRoundNo)
                .max()
                .orElse(0);
    }

    private Set<UUID> declinedTechnicianIds(UUID orderId) {
        Set<UUID> declined = new HashSet<>();
        for (HomeServiceInvite invite : inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId)) {
            if ("DECLINED".equals(invite.getInviteStatus())) {
                declined.add(invite.getTechnicianUserId());
            }
        }
        return declined;
    }

    private static String slotLabel(HomeServiceOrder order) {
        if (order.getSlotStart() == null) {
            return "See app for slot";
        }
        String start = SLOT_FMT.format(order.getSlotStart());
        if (order.getSlotEnd() == null) {
            return start;
        }
        return start + " – " + SLOT_FMT.format(order.getSlotEnd());
    }

    private void assignTechnician(HomeServiceOrder order, UUID technicianUserId, String displayName) {
        rejectBuyerAsInstaAssistHelper(order, technicianUserId);
        ServiceTechnicianClient.TechnicianCard tech = technicianClient.byUserId(technicianUserId);
        order.setStatus(HomeServiceOrderWorkflow.afterAssign(order.getStatus()));
        order.setTechnicianUserId(technicianUserId);
        if (blank(displayName) != null) {
            order.setTechnicianDisplayName(displayName.trim());
        } else if (tech != null && blank(tech.displayName()) != null) {
            order.setTechnicianDisplayName(tech.displayName().trim());
        } else {
            order.setTechnicianDisplayName("Technician");
        }
        if (tech != null && blank(tech.phone()) != null) {
            order.setTechnicianPhone(tech.phone().trim());
        }
        order.setAssignedAt(Instant.now());
        order.setUpdatedBy(technicianUserId);
        orderRepository.save(order);
        notifyBuyer(order);
    }

    private HomeServiceOrder requireAssignedTech(UUID orderId, UUID technicianUserId) {
        HomeServiceOrder order = orderRepository.findById(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (!technicianUserId.equals(order.getTechnicianUserId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "You are not the assigned technician");
        }
        return order;
    }

    private void notifyBuyer(HomeServiceOrder order) {
        notificationClient.notifyHomeServiceStatus(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getContactPhone(),
                order.getOrderNumber(),
                order.getStatus().label(),
                order.getSubJobName());
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private static String blank(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim();
    }

    private static boolean isInstaAssistOrder(HomeServiceOrder order) {
        if (order == null) {
            return false;
        }
        return "INSTA_ASSIST".equalsIgnoreCase(order.getSkillCode())
                || "INSTA_ASSIST".equalsIgnoreCase(order.getCategoryCode());
    }

    private static boolean isBuyerAsInstaAssistHelper(HomeServiceOrder order, UUID technicianUserId) {
        return isInstaAssistOrder(order)
                && order.getBuyerId() != null
                && technicianUserId != null
                && order.getBuyerId().equals(technicianUserId);
    }

    private static void rejectBuyerAsInstaAssistHelper(HomeServiceOrder order, UUID technicianUserId) {
        if (isBuyerAsInstaAssistHelper(order, technicianUserId)) {
            throw new BusinessException(
                    ErrorCode.FORBIDDEN,
                    "The person who booked cannot be the InstaAssist helper for this visit");
        }
    }
}
