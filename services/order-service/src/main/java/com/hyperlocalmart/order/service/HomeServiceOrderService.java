package com.hyperlocalmart.order.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.common.util.IndianMobilePhones;
import com.hyperlocalmart.order.client.AddressClient;
import com.hyperlocalmart.order.client.NotificationClient;
import com.hyperlocalmart.order.client.PaymentClient;
import com.hyperlocalmart.order.client.ServiceTechnicianClient;
import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceOrderResponse;
import com.hyperlocalmart.order.dto.homeservice.PlaceHomeServiceOrderRequest;
import com.hyperlocalmart.order.dto.homeservice.RateHomeServiceOrderRequest;
import com.hyperlocalmart.order.dto.response.OrderInternalSnapshotResponse;
import com.hyperlocalmart.order.dto.response.PaymentInfoResponse;
import com.hyperlocalmart.order.entity.HomeServiceDaySeq;
import com.hyperlocalmart.order.entity.HomeServiceOrder;
import com.hyperlocalmart.order.entity.HomeServiceOrderRating;
import com.hyperlocalmart.order.entity.OrderStatus;
import com.hyperlocalmart.order.entity.PaymentMethod;
import com.hyperlocalmart.order.entity.PaymentStatus;
import com.hyperlocalmart.order.homeservice.HomeServiceBookedVia;
import com.hyperlocalmart.order.homeservice.HomeServiceCatalog;
import com.hyperlocalmart.order.homeservice.HomeServiceOrderStatus;
import com.hyperlocalmart.order.homeservice.HomeServiceSettlementMoney;
import com.hyperlocalmart.order.homeservice.HomeServiceOrderWorkflow;
import com.hyperlocalmart.order.homeservice.HomeServicePaymentMethod;
import com.hyperlocalmart.order.entity.HomeServiceOtp;
import com.hyperlocalmart.order.homeservice.HomeServiceOtpPurpose;
import com.hyperlocalmart.order.homeservice.HomeServiceOtpService;
import com.hyperlocalmart.order.homeservice.HomeServicePaymentStatus;
import com.hyperlocalmart.order.entity.HomeServiceInvite;
import com.hyperlocalmart.order.repository.HomeServiceDaySeqRepository;
import com.hyperlocalmart.order.repository.HomeServiceInviteRepository;
import com.hyperlocalmart.order.repository.HomeServiceOrderRatingRepository;
import com.hyperlocalmart.order.repository.HomeServiceOrderRepository;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.StringJoiner;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class HomeServiceOrderService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final int BUYER_REALERT_COOLDOWN_SECONDS = 60;
    private static final int SEARCH_INVITE_ROUND_LIMIT = 5;
    private static final String HOME_SERVICE_NO_TECH_WALLET_REFUND = "HOME_SERVICE_BOOKING_REFUND";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern PINCODE = Pattern.compile("\\b(\\d{6})\\b");
    private static final Pattern LANDMARK = Pattern.compile("(?i)\\bNear\\s+(.+?)(?=\\s+\\d{6}\\b|$)");

    private final HomeServiceOrderRepository orderRepository;
    private final HomeServiceInviteRepository inviteRepository;
    private final HomeServiceDaySeqRepository daySeqRepository;
    private final TownClient townClient;
    private final AddressClient addressClient;
    private final PaymentClient paymentClient;
    private final NotificationClient notificationClient;
    private final TransactionTemplate transactionTemplate;
    private final HomeServiceAssignVisitService assignVisitService;
    private final HomeServiceCatalog homeServiceCatalog;
    private final HomeServiceOtpService homeServiceOtpService;
    private final ServiceTechnicianClient technicianClient;
    private final HomeServiceOrderRatingRepository ratingRepository;

    public HomeServiceOrderService(
            HomeServiceOrderRepository orderRepository,
            HomeServiceInviteRepository inviteRepository,
            HomeServiceDaySeqRepository daySeqRepository,
            TownClient townClient,
            AddressClient addressClient,
            PaymentClient paymentClient,
            NotificationClient notificationClient,
            TransactionTemplate transactionTemplate,
            @Lazy HomeServiceAssignVisitService assignVisitService,
            HomeServiceCatalog homeServiceCatalog,
            HomeServiceOtpService homeServiceOtpService,
            ServiceTechnicianClient technicianClient,
            HomeServiceOrderRatingRepository ratingRepository) {
        this.orderRepository = orderRepository;
        this.inviteRepository = inviteRepository;
        this.daySeqRepository = daySeqRepository;
        this.townClient = townClient;
        this.addressClient = addressClient;
        this.paymentClient = paymentClient;
        this.notificationClient = notificationClient;
        this.transactionTemplate = transactionTemplate;
        this.assignVisitService = assignVisitService;
        this.homeServiceCatalog = homeServiceCatalog;
        this.homeServiceOtpService = homeServiceOtpService;
        this.technicianClient = technicianClient;
        this.ratingRepository = ratingRepository;
    }

    @Transactional(readOnly = true)
    public List<HomeServiceCatalog.CategoryCard> catalog(UUID townId) {
        requireTownEnabled(townId);
        return homeServiceCatalog.buyerCategories(townId);
    }

    public HomeServiceOrderResponse place(UUID buyerId, String buyerPhone, PlaceHomeServiceOrderRequest request) {
        TownClient.HomeServicesSettings settings = townClient.getHomeServicesSettings(request.getTownId());
        if (!settings.enabled()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Home services are not available in this town");
        }
        HomeServicePaymentMethod paymentMethod = parsePayment(request.getPaymentMethod());
        if (paymentMethod == HomeServicePaymentMethod.COD) {
            if (!settings.codEnabled()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "COD is not available for home services in this town");
            }
        } else if (!settings.upiEnabled()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Online payment is not available for home services in this town");
        }
        if (paymentMethod == HomeServicePaymentMethod.ONLINE
                && !Boolean.TRUE.equals(request.getNoTechnicianRefundToWalletAck())) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Confirm that your payment will be credited to wallet if no technician accepts");
        }

        HomeServiceCatalog.BookingPrice priced = homeServiceCatalog.priceBooking(
                request.getTownId(), request.getSubJobCode(), request.getOptionCodes());
        HomeServiceCatalog.SubJob job = priced.job();
        request.setQuestionnaireJson(priced.questionnaireJson());
        if (request.getSlotStart() == null || request.getSlotEnd() == null
                || !request.getSlotEnd().isAfter(request.getSlotStart())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Choose a valid visit slot");
        }
        Instant now = Instant.now();
        if (!request.getSlotEnd().isAfter(now)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "That visit window has ended — pick a future time");
        }

        Map<String, Object> address = addressClient.getAddressSnapshot(
                request.getAddressId(), buyerId, request.getTownId());
        String contactPhone = IndianMobilePhones.firstTenDigit(
                request.getContactPhone(),
                String.valueOf(address.get("recipientPhone")),
                buyerPhone);

        BigDecimal visitOrFixed = money(priced.visitOrFixed());
        BigDecimal platformFee = money(settings.platformFeeFlat());
        boolean instaAssist = "INSTA_ASSIST".equalsIgnoreCase(job.categoryCode())
                || "INSTA_ASSIST".equalsIgnoreCase(job.skillCode());
        BigDecimal bookingFee = instaAssist
                ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                : money(settings.bookingFeeFlat());
        BigDecimal buyerCommissionPercent = instaAssist
                ? money(settings.instaAssistBuyerCommissionPercent())
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal buyerCommissionAmount = com.hyperlocalmart.order.money.RupeeCommissionRounding.percentOf(
                visitOrFixed, buyerCommissionPercent);
        BigDecimal labourCommissionPercent = instaAssist
                ? money(settings.instaAssistLabourCommissionPercent())
                : money(settings.labourCommissionPercent());
        BigDecimal codFee = paymentMethod == HomeServicePaymentMethod.COD
                ? money(settings.codSurchargeAmount())
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal total = visitOrFixed.add(platformFee).add(bookingFee).add(buyerCommissionAmount).add(codFee)
                .setScale(2, RoundingMode.HALF_UP);

        boolean walletRefundIfNoTech = paymentMethod == HomeServicePaymentMethod.ONLINE
                && Boolean.TRUE.equals(request.getNoTechnicianRefundToWalletAck());
        HomeServiceOrder order = transactionTemplate.execute(status -> persistPlaced(
                buyerId, request, paymentMethod, job, address, contactPhone,
                visitOrFixed, platformFee, bookingFee, buyerCommissionPercent, buyerCommissionAmount,
                labourCommissionPercent, codFee, settings.freeCancelBeforeTravel(), priced.priceSource(),
                walletRefundIfNoTech));
        if (order == null) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not save booking");
        }

        boolean useWallet = request.getUseWallet() == null || request.getUseWallet();
        if (paymentMethod == HomeServicePaymentMethod.ONLINE) {
            applyWalletTowardBooking(order, buyerId, useWallet);
            orderRepository.save(order);
        }

        HomeServiceOrderResponse response = toResponse(order);
        if (paymentMethod == HomeServicePaymentMethod.COD) {
            assignVisitService.startSearch(order.getId());
            HomeServiceOrder latest = orderRepository.findById(order.getId()).orElse(order);
            notifyBuyer(latest);
            return toResponse(latest);
        }

        BigDecimal dueOnline = bookingDueOnline(order);
        if (dueOnline.compareTo(BigDecimal.ZERO) <= 0) {
            markOnlinePaid(order.getId(), buyerId, BigDecimal.ZERO);
            return toResponse(orderRepository.findByIdAndBuyerId(order.getId(), buyerId).orElseThrow());
        }

        String payPhone = IndianMobilePhones.firstTenDigit(contactPhone, buyerPhone);
        if (payPhone == null) {
            abandonUnpaid(order.getId(), buyerId);
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "A 10-digit mobile number is required for UPI");
        }
        try {
            PaymentInfoResponse payment = paymentClient.initiatePayment(
                    buyerId,
                    order.getId(),
                    order.getTownId(),
                    gateway(request.getPaymentGateway()),
                    order.getId() + "-hs-pay",
                    payPhone,
                    dueOnline,
                    order.getOrderNumber(),
                    "PAYMENT_PENDING",
                    "ONLINE");
            response.setPayment(payment);
            return response;
        } catch (RuntimeException ex) {
            abandonUnpaid(order.getId(), buyerId);
            throw ex;
        }
    }

    @Transactional
    public void markOnlinePaid(UUID orderId, UUID buyerId, BigDecimal amount) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.AWAITING_PAYMENT
                && order.getStatus() != HomeServiceOrderStatus.BALANCE_DUE) {
            return;
        }
        BigDecimal expected = requiredOnlineBeforeDispatch(order);
        BigDecimal wallet = walletAppliedOnOrder(order);
        BigDecimal captured = amount == null ? BigDecimal.ZERO : money(amount);
        BigDecimal paidTotal = captured.add(wallet);
        if (paidTotal.compareTo(expected) < 0) {
            order.setPaymentStatus(HomeServicePaymentStatus.PARTIALLY_PAID);
            order.setAmountCollected(paidTotal);
            order.setUpdatedBy(buyerId);
            orderRepository.save(order);
            return;
        }
        order.setPaymentStatus(HomeServicePaymentStatus.PAID);
        order.setAmountCollected(paidTotal);
        HomeServiceOrderStatus next = HomeServiceOrderWorkflow.afterPaymentSuccess(order.getStatus());
        order.setStatus(next);
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        if (next == HomeServiceOrderStatus.SEARCHING) {
            assignVisitService.startSearch(order.getId());
        }
        notifyBuyer(order);
    }

    @Transactional
    public void markOnlineFailed(UUID orderId, UUID buyerId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.AWAITING_PAYMENT) {
            return;
        }
        refundWalletIfApplied(order, buyerId, "Online payment failed");
        order.setPaymentStatus(HomeServicePaymentStatus.FAILED);
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        notificationClient.notifyPaymentFailed(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getContactPhone(),
                order.getOrderNumber());
    }

    @Transactional
    public PaymentInfoResponse retryBookingPayment(UUID buyerId, UUID orderId, String idempotencyKey, String gateway) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.AWAITING_PAYMENT
                && order.getStatus() != HomeServiceOrderStatus.BALANCE_DUE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This booking is not waiting for payment");
        }
        String key = idempotencyKey == null || idempotencyKey.isBlank()
                ? order.getId() + "-hs-retry"
                : idempotencyKey;
        String payPhone = IndianMobilePhones.firstTenDigit(order.getContactPhone());
        if (payPhone == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "A 10-digit mobile number is required for UPI");
        }
        BigDecimal due = bookingDueOnline(order);
        if (due.compareTo(BigDecimal.ZERO) <= 0) {
            markOnlinePaid(orderId, buyerId, BigDecimal.ZERO);
            throw new BusinessException(ErrorCode.CONFLICT, "Booking is already covered");
        }
        applyWalletTowardBooking(order, buyerId, true);
        orderRepository.save(order);
        due = bookingDueOnline(order);
        return paymentClient.initiatePayment(
                buyerId,
                order.getId(),
                order.getTownId(),
                gateway(gateway),
                key,
                payPhone,
                due,
                order.getOrderNumber(),
                "PAYMENT_PENDING",
                "ONLINE");
    }

    @Transactional
    public HomeServiceOrderResponse syncBookingPayment(UUID buyerId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.AWAITING_PAYMENT
                && order.getStatus() != HomeServiceOrderStatus.BALANCE_DUE) {
            return toResponse(order);
        }
        paymentClient.reconcileOrderFromGateway(buyerId, orderId);
        BigDecimal captured = paymentClient.sumSuccessfulPaymentsForOrder(orderId);
        if (captured == null) {
            captured = BigDecimal.ZERO;
        }
        BigDecimal wallet = walletAppliedOnOrder(order);
        BigDecimal paidTotal = captured.add(wallet);
        BigDecimal expected = requiredOnlineBeforeDispatch(order);
        if (paidTotal.compareTo(expected) < 0) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Payment not completed yet. Pay the booking amount, or try again in a moment if you just paid.");
        }
        markOnlinePaid(orderId, buyerId, captured);
        return toResponse(orderRepository.findByIdAndBuyerId(orderId, buyerId).orElseThrow());
    }

    @Transactional(readOnly = true)
    public List<HomeServiceOrderResponse> buyerOrders(UUID buyerId, UUID townId) {
        List<HomeServiceOrder> orders = orderRepository.findByBuyerIdAndTownIdOrderByPlacedAtDesc(buyerId, townId);
        Map<UUID, HomeServiceOrderRating> ratingsByOrder = loadRatingsForOrders(orders);
        return orders.stream()
                .map(order -> enrichBuyerRating(
                        enrichNoTechnicianRefund(
                                enrichBuyerRealert(toResponse(order), order), order),
                        order,
                        ratingsByOrder.get(order.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public HomeServiceOrderResponse buyerOrder(UUID buyerId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        HomeServiceOrderRating rating = ratingRepository.findByOrderId(orderId).orElse(null);
        return enrichBuyerRating(
                enrichNoTechnicianRefund(enrichBuyerRealert(toResponse(order), order), order),
                order,
                rating);
    }

    @Transactional
    public HomeServiceOrderResponse rateBooking(UUID buyerId, UUID orderId, RateHomeServiceOrderRequest request) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        if (order.getStatus() != HomeServiceOrderStatus.COMPLETED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Rate your visit after the job is completed");
        }
        if (order.getTechnicianUserId() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "No helper was assigned on this booking");
        }
        Optional<HomeServiceOrderRating> existing = ratingRepository.findByOrderId(orderId);
        if (existing.isPresent()) {
            return enrichBuyerRating(
                    enrichBuyerRealert(toResponse(order), order), order, existing.get());
        }
        int stars = request.getStars() == null ? 0 : request.getStars();
        if (stars < 1 || stars > 5) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Choose 1 to 5 stars");
        }
        String comment = request.getComment() == null ? null : request.getComment().trim();
        if (comment != null && comment.length() > 400) {
            comment = comment.substring(0, 400);
        }
        HomeServiceOrderRating saved = ratingRepository.save(HomeServiceOrderRating.builder()
                .orderId(order.getId())
                .buyerId(buyerId)
                .technicianUserId(order.getTechnicianUserId())
                .categoryCode(order.getCategoryCode())
                .townId(order.getTownId())
                .stars((short) stars)
                .comment(comment == null || comment.isBlank() ? null : comment)
                .build());
        syncTechnicianRatingAggregate(order.getTechnicianUserId());
        return enrichBuyerRating(enrichBuyerRealert(toResponse(order), order), order, saved);
    }

    @Transactional
    public HomeServiceOrderResponse buyerRealertHelpers(UUID buyerId, UUID orderId) {
        return assignVisitService.buyerRealertHelpers(buyerId, orderId);
    }

    @Transactional
    public HomeServiceOrderResponse refundNoTechnicianToWallet(UUID buyerId, UUID orderId) {
        HomeServiceOrder order = orderRepository.findByIdAndBuyerId(orderId, buyerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found"));
        creditNoTechnicianWalletRefund(order, buyerId, true);
        return buyerOrder(buyerId, orderId);
    }

    @Transactional
    public void evaluateSearchExhaustion(UUID orderId) {
        HomeServiceOrder order = orderRepository.findById(orderId).orElse(null);
        if (order == null || order.getStatus() != HomeServiceOrderStatus.SEARCHING) {
            return;
        }
        if (order.getTechnicianUserId() != null) {
            return;
        }
        if (order.isSearchExhausted()) {
            return;
        }
        int round = maxInviteRound(orderId);
        if (round < SEARCH_INVITE_ROUND_LIMIT) {
            return;
        }
        if (hasOpenInvite(orderId)) {
            return;
        }
        order.setSearchExhausted(true);
        order.setUpdatedBy(order.getBuyerId());
        orderRepository.save(order);
        if (order.isNoTechnicianRefundToWallet()
                && order.getPaymentMethod() == HomeServicePaymentMethod.ONLINE
                && order.getPaymentStatus() == HomeServicePaymentStatus.PAID
                && !order.isNoTechnicianRefundCredited()) {
            creditNoTechnicianWalletRefund(order, order.getBuyerId(), false);
        }
    }

    @Transactional(readOnly = true)
    public HomeServiceOrderResponse orderView(UUID orderId) {
        return toResponse(orderRepository.findById(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Booking not found")));
    }

    /** Invite card: work, slot, area, and net pay. Full address and phone stay hidden until accept. */
    @Transactional(readOnly = true)
    public HomeServiceOrderResponse technicianInviteView(UUID orderId, Instant inviteExpiresAt) {
        return technicianInviteView(orderId, inviteExpiresAt, true);
    }

    @Transactional(readOnly = true)
    public HomeServiceOrderResponse technicianInviteView(
            UUID orderId, Instant inviteExpiresAt, boolean inviteAcceptAllowed) {
        HomeServiceOrderResponse view = orderView(orderId);
        view.setAddressText(null);
        view.setContactName(null);
        view.setContactPhone(null);
        view.setInviteExpiresAt(inviteExpiresAt);
        view.setInviteAcceptAllowed(inviteAcceptAllowed);
        return view;
    }

    private Map<UUID, HomeServiceOrderRating> loadRatingsForOrders(List<HomeServiceOrder> orders) {
        if (orders == null || orders.isEmpty()) {
            return Map.of();
        }
        List<UUID> orderIds = orders.stream().map(HomeServiceOrder::getId).toList();
        Map<UUID, HomeServiceOrderRating> out = new HashMap<>();
        for (HomeServiceOrderRating row : ratingRepository.findByOrderIdIn(orderIds)) {
            out.put(row.getOrderId(), row);
        }
        return out;
    }

    private HomeServiceOrderResponse enrichBuyerRating(
            HomeServiceOrderResponse response,
            HomeServiceOrder order,
            HomeServiceOrderRating rating) {
        boolean completed = order.getStatus() == HomeServiceOrderStatus.COMPLETED;
        boolean hasRating = rating != null;
        response.setMyRatingStars(hasRating ? (int) rating.getStars() : null);
        response.setMyRatingComment(hasRating ? rating.getComment() : null);
        response.setCanRateBooking(
                completed && order.getTechnicianUserId() != null && !hasRating);
        return response;
    }

    private void syncTechnicianRatingAggregate(UUID technicianUserId) {
        List<HomeServiceOrderRating> rows =
                ratingRepository.findByTechnicianUserIdOrderByCreatedAtDesc(technicianUserId);
        if (rows.isEmpty()) {
            return;
        }
        int count = rows.size();
        int starSum = rows.stream().mapToInt(HomeServiceOrderRating::getStars).sum();
        BigDecimal avg = BigDecimal.valueOf(starSum)
                .divide(BigDecimal.valueOf(count), 2, RoundingMode.HALF_UP);
        technicianClient.applyRatingAggregate(technicianUserId, avg, count);
    }

    private HomeServiceOrderResponse enrichNoTechnicianRefund(
            HomeServiceOrderResponse response, HomeServiceOrder order) {
        response.setNoTechnicianRefundToWallet(order.isNoTechnicianRefundToWallet());
        response.setSearchExhausted(order.isSearchExhausted());
        response.setNoTechnicianRefundCredited(order.isNoTechnicianRefundCredited());
        boolean canRefund = order.isSearchExhausted()
                && order.isNoTechnicianRefundToWallet()
                && !order.isNoTechnicianRefundCredited()
                && order.getTechnicianUserId() == null
                && order.getStatus() == HomeServiceOrderStatus.SEARCHING
                && order.getPaymentMethod() == HomeServicePaymentMethod.ONLINE
                && order.getPaymentStatus() == HomeServicePaymentStatus.PAID;
        response.setCanRefundNoTechnicianToWallet(canRefund);
        return response;
    }

    private HomeServiceOrderResponse enrichBuyerRealert(HomeServiceOrderResponse response, HomeServiceOrder order) {
        if (order.getStatus() != HomeServiceOrderStatus.SEARCHING || order.isSearchExhausted()) {
            response.setCanRealertHelpers(false);
            response.setRealertHelpersAvailableAt(null);
            return response;
        }
        Instant now = Instant.now();
        Instant lastInvited = inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(order.getId()).stream()
                .map(HomeServiceInvite::getInvitedAt)
                .filter(at -> at != null)
                .max(Instant::compareTo)
                .orElse(null);
        if (lastInvited == null) {
            response.setCanRealertHelpers(true);
            response.setRealertHelpersAvailableAt(null);
            return response;
        }
        Instant availableAt = lastInvited.plusSeconds(BUYER_REALERT_COOLDOWN_SECONDS);
        if (availableAt.isAfter(now)) {
            response.setCanRealertHelpers(false);
            response.setRealertHelpersAvailableAt(availableAt);
        } else {
            response.setCanRealertHelpers(true);
            response.setRealertHelpersAvailableAt(null);
        }
        return response;
    }

    @Transactional(readOnly = true)
    public Optional<OrderInternalSnapshotResponse> paymentOrderSnapshot(UUID orderId, UUID buyerId) {
        return orderRepository.findByIdAndBuyerId(orderId, buyerId).map(order -> OrderInternalSnapshotResponse.builder()
                .orderId(order.getId())
                .buyerId(order.getBuyerId())
                .townId(order.getTownId())
                .orderNumber(order.getOrderNumber())
                .status(order.getStatus() == HomeServiceOrderStatus.AWAITING_PAYMENT
                        || order.getStatus() == HomeServiceOrderStatus.BALANCE_DUE
                        ? OrderStatus.PAYMENT_PENDING
                        : OrderStatus.PLACED)
                .paymentStatus(mapPaymentStatus(order.getPaymentStatus()))
                .paymentMethod(order.getPaymentMethod() == HomeServicePaymentMethod.COD
                        ? PaymentMethod.COD
                        : PaymentMethod.ONLINE)
                .totalAmount(order.buyerPayableSnapshot())
                .buyerPhone(order.getContactPhone())
                .build());
    }

    @Transactional(readOnly = true)
    public Optional<OrderInternalSnapshotResponse> internalLookupSnapshot(UUID orderId) {
        return orderRepository.findById(orderId).map(this::internalSnapshot);
    }

    @Transactional(readOnly = true)
    public Optional<OrderInternalSnapshotResponse> internalLookupSnapshotByNumber(String orderNumber) {
        if (orderNumber == null || orderNumber.isBlank()) {
            return Optional.empty();
        }
        return orderRepository.findByOrderNumber(orderNumber.trim()).map(this::internalSnapshot);
    }

    private OrderInternalSnapshotResponse internalSnapshot(HomeServiceOrder order) {
        return OrderInternalSnapshotResponse.builder()
                .orderId(order.getId())
                .buyerId(order.getBuyerId())
                .townId(order.getTownId())
                .orderNumber(order.getOrderNumber())
                .status(order.getStatus() == HomeServiceOrderStatus.AWAITING_PAYMENT
                        || order.getStatus() == HomeServiceOrderStatus.BALANCE_DUE
                        ? OrderStatus.PAYMENT_PENDING
                        : OrderStatus.PLACED)
                .paymentStatus(mapPaymentStatus(order.getPaymentStatus()))
                .paymentMethod(order.getPaymentMethod() == HomeServicePaymentMethod.COD
                        ? PaymentMethod.COD
                        : PaymentMethod.ONLINE)
                .totalAmount(order.buyerPayableSnapshot())
                .buyerPhone(order.getContactPhone())
                .build();
    }

    private HomeServiceOrder persistPlaced(
            UUID buyerId,
            PlaceHomeServiceOrderRequest request,
            HomeServicePaymentMethod paymentMethod,
            HomeServiceCatalog.SubJob job,
            Map<String, Object> address,
            String contactPhone,
            BigDecimal visitOrFixed,
            BigDecimal platformFee,
            BigDecimal bookingFee,
            BigDecimal buyerCommissionPercent,
            BigDecimal buyerCommissionAmount,
            BigDecimal labourCommissionPercent,
            BigDecimal codFee,
            boolean freeCancelBeforeTravel,
            String priceSource,
            boolean noTechnicianRefundToWallet) {
        Instant now = Instant.now();
        HomeServiceOrderStatus status = paymentMethod == HomeServicePaymentMethod.ONLINE
                ? HomeServiceOrderStatus.AWAITING_PAYMENT
                : HomeServiceOrderStatus.SEARCHING;
        HomeServicePaymentStatus paymentStatus = paymentMethod == HomeServicePaymentMethod.COD
                ? HomeServicePaymentStatus.COD_PENDING
                : HomeServicePaymentStatus.PENDING;

        HomeServiceOrder order = HomeServiceOrder.builder()
                .orderNumber(nextNumber(LocalDate.now(IST)))
                .townId(request.getTownId())
                .buyerId(buyerId)
                .categoryCode(job.categoryCode())
                .subJobCode(job.code())
                .subJobName(job.name())
                .pricingKind(job.pricingKind())
                .skillCode(job.skillCode())
                .status(status)
                .paymentMethod(paymentMethod)
                .paymentStatus(paymentStatus)
                .visitOrFixedAmount(visitOrFixed)
                .labourAmount(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .partsAmount(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .platformFeeAmount(platformFee)
                .bookingFeeAmount(bookingFee)
                .buyerCommissionPercent(buyerCommissionPercent)
                .buyerCommissionAmount(buyerCommissionAmount)
                .labourCommissionPercent(labourCommissionPercent)
                .codFee(codFee)
                .amountCollected(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .priceSource(priceSource == null || priceSource.isBlank() ? "APP_DEFAULT" : priceSource)
                .addressId(request.getAddressId())
                .addressText(formatAddress(address))
                .contactName(stringOrNull(address.get("recipientName")))
                .contactPhone(contactPhone)
                .slotStart(request.getSlotStart())
                .slotEnd(request.getSlotEnd())
                .questionnaireJson(blankToNull(request.getQuestionnaireJson()))
                .buyerWorkNote(blankToNull(request.getBuyerWorkNote()))
                .bookedVia(HomeServiceBookedVia.BUYER_APP)
                .freeCancelBeforeTravel(freeCancelBeforeTravel)
                .noTechnicianRefundToWallet(noTechnicianRefundToWallet)
                .placedAt(now)
                .build();
        order.setCreatedBy(buyerId);
        order.setUpdatedBy(buyerId);
        return orderRepository.save(order);
    }

    private void abandonUnpaid(UUID orderId, UUID buyerId) {
        transactionTemplate.executeWithoutResult(status -> {
            HomeServiceOrder order = orderRepository.findById(orderId).orElse(null);
            if (order == null || order.getStatus() != HomeServiceOrderStatus.AWAITING_PAYMENT) {
                return;
            }
            refundWalletIfApplied(order, buyerId, "Online payment did not start");
            order.setStatus(HomeServiceOrderStatus.CANCELLED);
            order.setCancelledAt(Instant.now());
            order.setCancelReason("Online payment did not start");
            order.setUpdatedBy(buyerId);
            orderRepository.save(order);
        });
    }

    private void applyWalletTowardBooking(HomeServiceOrder order, UUID buyerId, boolean useWallet) {
        if (!useWallet) {
            return;
        }
        BigDecimal payable = requiredOnlineBeforeDispatch(order);
        if (payable.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        BigDecimal already = walletAppliedOnOrder(order);
        BigDecimal remaining = payable.subtract(already).max(BigDecimal.ZERO);
        if (remaining.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        BigDecimal balance = paymentClient.getWalletBalance(buyerId);
        if (balance == null || balance.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        BigDecimal apply = balance.min(remaining).setScale(2, RoundingMode.HALF_UP);
        if (apply.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        paymentClient.debitWallet(
                buyerId,
                apply,
                "HOME_SERVICE_BOOKING",
                order.getId(),
                order.getId(),
                "Home service booking " + order.getOrderNumber());
        order.setWalletAppliedAmount(already.add(apply).setScale(2, RoundingMode.HALF_UP));
    }

    private void refundWalletIfApplied(HomeServiceOrder order, UUID buyerId, String reason) {
        BigDecimal applied = walletAppliedOnOrder(order);
        if (applied.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        paymentClient.creditWallet(
                buyerId,
                applied,
                "HOME_SERVICE_BOOKING_REFUND",
                order.getId(),
                order.getId(),
                null,
                reason + " — " + order.getOrderNumber());
        order.setWalletAppliedAmount(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
    }

    private static BigDecimal walletAppliedOnOrder(HomeServiceOrder order) {
        if (order.getWalletAppliedAmount() == null) {
            return BigDecimal.ZERO;
        }
        return order.getWalletAppliedAmount().max(BigDecimal.ZERO);
    }

    private BigDecimal bookingDueOnline(HomeServiceOrder order) {
        return requiredOnlineBeforeDispatch(order)
                .subtract(walletAppliedOnOrder(order))
                .max(BigDecimal.ZERO)
                .setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal requiredOnlineBeforeDispatch(HomeServiceOrder order) {
        return HomeServiceSettlementMoney.onlineAmountDueBeforeWallet(order);
    }

    private void requireTownEnabled(UUID townId) {
        if (!townClient.getHomeServicesSettings(townId).enabled()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Home services are not available in this town");
        }
    }

    private HomeServiceOrderResponse toResponse(HomeServiceOrder order) {
        HomeServiceOtp startOtp = homeServiceOtpService.openOtp(order.getId(), HomeServiceOtpPurpose.START);
        HomeServiceOtp completeOtp = homeServiceOtpService.openOtp(order.getId(), HomeServiceOtpPurpose.COMPLETE);
        HomeServiceOrderResponse response = HomeServiceOrderResponse.builder()
                .id(order.getId())
                .orderNumber(order.getOrderNumber())
                .townId(order.getTownId())
                .categoryCode(order.getCategoryCode())
                .categoryName(categoryName(order.getCategoryCode()))
                .subJobCode(order.getSubJobCode())
                .subJobName(order.getSubJobName())
                .pricingKind(order.getPricingKind().name())
                .skillCode(order.getSkillCode())
                .durationMinutes(durationMinutes(order))
                .workItems(workItems(order))
                .buyerWorkNote(order.getBuyerWorkNote())
                .status(order.getStatus().name())
                .statusLabel(order.getStatus().label())
                .paymentMethod(order.getPaymentMethod().name())
                .paymentStatus(order.getPaymentStatus().name())
                .visitOrFixedAmount(money(order.getVisitOrFixedAmount()))
                .labourAmount(money(order.getLabourAmount()))
                .partsAmount(money(order.getPartsAmount()))
                .platformFeeAmount(money(order.getPlatformFeeAmount()))
                .bookingFeeAmount(money(order.getBookingFeeAmount()))
                .buyerCommissionPercent(money(order.getBuyerCommissionPercent()))
                .buyerCommissionAmount(money(order.getBuyerCommissionAmount()))
                .codFee(money(order.getCodFee()))
                .amountCollected(money(order.getAmountCollected()))
                .buyerPayable(order.buyerPayableSnapshot())
                .walletAppliedAmount(walletAppliedOnOrder(order))
                .onlineAmountDue(bookingDueOnline(order))
                .visitCashAtDoor(HomeServiceSettlementMoney.instaAssistVisitCashAtDoor(order))
                .cashDueAtVisit(HomeServiceSettlementMoney.cashDueAtVisit(order))
                .labourCommissionPercent(money(order.getLabourCommissionPercent()))
                .labourCommissionAmount(HomeServiceSettlementMoney.commissionAmount(order))
                .technicianLabourNet(HomeServiceSettlementMoney.technicianLabourNet(order))
                .addressText(order.getAddressText())
                .areaText(areaText(order.getAddressText()))
                .contactName(order.getContactName())
                .contactPhone(order.getContactPhone())
                .slotStart(order.getSlotStart())
                .slotEnd(order.getSlotEnd())
                .technicianUserId(order.getTechnicianUserId())
                .technicianDisplayName(order.getTechnicianDisplayName())
                .technicianPhone(null)
                .freeCancelBeforeTravel(order.isFreeCancelBeforeTravel())
                .placedAt(order.getPlacedAt())
                .assignedAt(order.getAssignedAt())
                .enRouteAt(order.getEnRouteAt())
                .startedAt(order.getStartedAt())
                .completedAt(order.getCompletedAt())
                .cancelledAt(order.getCancelledAt())
                .cancelReason(order.getCancelReason())
                .startOtpRequested(startOtp != null)
                .completeOtpRequested(completeOtp != null)
                .startOtpRequestedAt(startOtp == null ? null : startOtp.getCreatedAt())
                .completeOtpRequestedAt(completeOtp == null ? null : completeOtp.getCreatedAt())
                .timeline(buildTimeline(order))
                .build();
        enrichTechnicianFromProfile(response, order);
        return response;
    }

    private void enrichTechnicianFromProfile(HomeServiceOrderResponse response, HomeServiceOrder order) {
        String stored = order.getTechnicianPhone();
        if (stored != null && !stored.isBlank()) {
            response.setTechnicianPhone(stored.trim());
        }
        UUID technicianUserId = order.getTechnicianUserId();
        if (technicianUserId == null) {
            return;
        }
        ServiceTechnicianClient.TechnicianCard tech = technicianClient.byUserId(technicianUserId);
        if (tech == null) {
            return;
        }
        if ((response.getTechnicianPhone() == null || response.getTechnicianPhone().isBlank())
                && tech.phone() != null
                && !tech.phone().isBlank()) {
            response.setTechnicianPhone(tech.phone().trim());
        }
        if (tech.displayRating() != null) {
            response.setTechnicianDisplayRating(tech.displayRating());
            response.setTechnicianRatingCount(tech.ratingCount());
        }
    }

    private List<HomeServiceOrderResponse.TimelineItem> buildTimeline(HomeServiceOrder order) {
        List<HomeServiceOrderResponse.TimelineItem> items = new ArrayList<>();
        addTimeline(items, "PLACED", "Booked", order.getPlacedAt());
        addTimeline(items, "ASSIGNED", "Helper assigned", order.getAssignedAt());
        addTimeline(items, "EN_ROUTE", "On the way", order.getEnRouteAt());
        addTimeline(items, "STARTED", "Work started", order.getStartedAt());
        addTimeline(items, "COMPLETED", "Completed", order.getCompletedAt());
        if (order.getStatus() == HomeServiceOrderStatus.CANCELLED) {
            addTimeline(items, "CANCELLED", "Cancelled", order.getCancelledAt());
        }
        return items;
    }

    private static void addTimeline(
            List<HomeServiceOrderResponse.TimelineItem> items,
            String code,
            String label,
            Instant at) {
        if (at == null) {
            return;
        }
        items.add(HomeServiceOrderResponse.TimelineItem.builder()
                .code(code)
                .label(label)
                .at(at)
                .build());
    }

    private void creditNoTechnicianWalletRefund(HomeServiceOrder order, UUID buyerId, boolean requireSearchExhausted) {
        if (order.isNoTechnicianRefundCredited()) {
            return;
        }
        if (!order.isNoTechnicianRefundToWallet()) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "This booking was not placed with wallet refund if no technician accepts");
        }
        if (order.getTechnicianUserId() != null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Cannot refund after a technician is assigned");
        }
        if (requireSearchExhausted && !order.isSearchExhausted()) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Wait until helper search rounds finish, or alert helpers again");
        }
        if (order.getStatus() != HomeServiceOrderStatus.SEARCHING) {
            throw new BusinessException(ErrorCode.CONFLICT, "Refund is not available in this state");
        }
        if (order.getPaymentMethod() != HomeServicePaymentMethod.ONLINE
                || order.getPaymentStatus() != HomeServicePaymentStatus.PAID) {
            throw new BusinessException(ErrorCode.CONFLICT, "No paid online amount to refund");
        }
        BigDecimal credit = money(order.getAmountCollected());
        if (credit.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.CONFLICT, "No paid amount to refund");
        }
        paymentClient.creditWallet(
                buyerId,
                credit,
                HOME_SERVICE_NO_TECH_WALLET_REFUND,
                order.getId(),
                order.getId(),
                null,
                "No technician accepted — " + order.getOrderNumber());
        order.setNoTechnicianRefundCredited(true);
        order.setPaymentStatus(HomeServicePaymentStatus.REFUNDED);
        order.setStatus(HomeServiceOrderStatus.CANCELLED);
        order.setCancelledAt(Instant.now());
        order.setCancelReason("No technician accepted — credited to wallet");
        order.setUpdatedBy(buyerId);
        orderRepository.save(order);
        notificationClient.notifyRefundInitiated(
                order.getTownId(),
                order.getId(),
                order.getBuyerId(),
                order.getContactPhone(),
                order.getOrderNumber(),
                credit,
                1);
        notifyBuyer(order);
    }

    private int maxInviteRound(UUID orderId) {
        return inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId).stream()
                .mapToInt(HomeServiceInvite::getRoundNo)
                .max()
                .orElse(0);
    }

    private boolean hasOpenInvite(UUID orderId) {
        Instant now = Instant.now();
        return inviteRepository.findByOrderIdOrderByRoundNoAscInvitedAtAsc(orderId).stream()
                .anyMatch(i -> "PENDING".equals(i.getInviteStatus())
                        && (i.getExpiresAt() == null || i.getExpiresAt().isAfter(now)));
    }

    /**
     * Full UPI refund when a captured payment exists. Unpaid / COD cancels collect nothing.
     * Home-service refunds go back to the original payment, not the shop wallet.
     */
    public BigDecimal refundCapturedOnlinePayment(HomeServiceOrder order, String reason) {
        if (order.getPaymentMethod() != HomeServicePaymentMethod.ONLINE) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (order.getPaymentStatus() == HomeServicePaymentStatus.REFUNDED) {
            return money(order.getAmountCollected());
        }
        BigDecimal captured = paymentClient.sumSuccessfulPaymentsForOrder(order.getId());
        if (captured == null) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not check the online payment. Try again in a moment.");
        }
        if (captured.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        BigDecimal refunded;
        try {
            refunded = paymentClient.refundSuccessfulPaymentIfAny(
                    order.getId(),
                    order.getBuyerId(),
                    reason == null || reason.isBlank() ? "Home service booking cancelled" : reason.trim());
        } catch (RuntimeException ex) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not refund the online payment. Try again in a moment.");
        }
        if (refunded == null || refunded.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not refund the online payment. Try again in a moment.");
        }
        order.setPaymentStatus(HomeServicePaymentStatus.REFUNDED);
        if (order.getAmountCollected() == null || order.getAmountCollected().compareTo(BigDecimal.ZERO) <= 0) {
            order.setAmountCollected(money(refunded));
        }
        return money(refunded);
    }

    private String nextNumber(LocalDate day) {
        HomeServiceDaySeq seq = daySeqRepository.lockDay(day).orElseGet(() -> {
            HomeServiceDaySeq created = new HomeServiceDaySeq();
            created.setDay(day);
            created.setNextVal(1);
            return daySeqRepository.save(created);
        });
        int n = seq.getNextVal();
        seq.setNextVal(n + 1);
        daySeqRepository.save(seq);
        String ddMMyy = String.format("%02d%02d%02d", day.getDayOfMonth(), day.getMonthValue(), day.getYear() % 100);
        return "HS" + ddMMyy + String.format("%04d", n);
    }

    private static HomeServicePaymentMethod parsePayment(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Payment method is required");
        }
        String normalized = raw.trim().toUpperCase();
        if ("UPI".equals(normalized) || "ONLINE".equals(normalized)) {
            return HomeServicePaymentMethod.ONLINE;
        }
        if ("COD".equals(normalized)) {
            return HomeServicePaymentMethod.COD;
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Payment method must be UPI or COD");
    }

    private static PaymentStatus mapPaymentStatus(HomeServicePaymentStatus status) {
        return switch (status) {
            case PAID, COD_COLLECTED -> PaymentStatus.PAID;
            case FAILED -> PaymentStatus.FAILED;
            case REFUNDED -> PaymentStatus.REFUNDED;
            default -> PaymentStatus.PENDING;
        };
    }

    private static String gateway(String raw) {
        return raw == null || raw.isBlank() ? "RAZORPAY" : raw.trim().toUpperCase();
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private static String formatAddress(Map<String, Object> address) {
        StringJoiner joiner = new StringJoiner(" ");
        for (String key : List.of("line1", "line2")) {
            String part = stringOrEmpty(address.get(key));
            if (!part.isEmpty()) {
                joiner.add(part);
            }
        }
        String landmark = stringOrEmpty(address.get("landmark"));
        if (!landmark.isEmpty()) {
            joiner.add("Near " + landmark);
        }
        String pincode = stringOrEmpty(address.get("pincode"));
        if (!pincode.isEmpty()) {
            joiner.add(pincode);
        }
        String text = joiner.toString().trim();
        if (text.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Address is incomplete");
        }
        return text.length() > 500 ? text.substring(0, 500) : text;
    }

    private static String stringOrEmpty(Object raw) {
        if (raw == null) {
            return "";
        }
        String value = String.valueOf(raw).trim();
        return "null".equalsIgnoreCase(value) ? "" : value;
    }

    private static String stringOrNull(Object raw) {
        String value = stringOrEmpty(raw);
        return value.isEmpty() ? null : value;
    }

    private static String blankToNull(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim();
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

    private static String categoryName(String code) {
        if (code == null || code.isBlank()) {
            return "Home service";
        }
        return switch (code.trim().toUpperCase(Locale.ROOT)) {
            case "INSTA_ASSIST" -> "InstaAssist";
            case "AC" -> "AC";
            case "REFRIGERATOR" -> "Refrigerator";
            case "WASHING_MACHINE" -> "Washing machine";
            case "TV" -> "TV";
            default -> code.trim();
        };
    }

    private Integer durationMinutes(HomeServiceOrder order) {
        Integer catalogMinutes = homeServiceCatalog.resolved(order.getTownId())
                .find(order.getSubJobCode())
                .map(HomeServiceCatalog.SubJob::durationMinutes)
                .filter(minutes -> minutes > 0)
                .orElse(null);
        if (catalogMinutes != null) {
            return catalogMinutes;
        }
        if (order.getSlotStart() == null || order.getSlotEnd() == null) {
            return null;
        }
        long minutes = Duration.between(order.getSlotStart(), order.getSlotEnd()).toMinutes();
        return minutes > 0 ? (int) minutes : null;
    }

    private static List<String> workItems(HomeServiceOrder order) {
        List<String> items = new ArrayList<>();
        String json = order.getQuestionnaireJson();
        if (json == null || json.isBlank()) {
            return items;
        }
        try {
            JsonNode options = JSON.readTree(json).path("options");
            if (options.isArray()) {
                for (JsonNode option : options) {
                    String name = option.path("name").asText("").trim();
                    if (!name.isEmpty()) {
                        items.add(name);
                    }
                }
            }
        } catch (Exception ignored) {
            /* keep the job card usable even if an old snapshot is malformed */
        }
        String note = order.getBuyerWorkNote();
        if (note != null && !note.isBlank()) {
            items.add(note.trim());
        }
        return items;
    }

    static String areaText(String addressText) {
        if (addressText == null || addressText.isBlank()) {
            return "Town area";
        }
        String text = addressText.trim();
        Matcher pin = PINCODE.matcher(text);
        String pincode = pin.find() ? pin.group(1) : "";
        Matcher landmark = LANDMARK.matcher(text);
        String near = landmark.find() ? landmark.group(1).trim() : "";
        if (near.regionMatches(true, 0, "Near ", 0, 5)) {
            near = near.substring(5).trim();
        }
        if (!near.isEmpty() && !pincode.isEmpty()) {
            return "Near " + near + " · " + pincode;
        }
        if (!near.isEmpty()) {
            return "Near " + near;
        }
        if (!pincode.isEmpty()) {
            return "Pincode " + pincode;
        }
        return "Town area";
    }
}
