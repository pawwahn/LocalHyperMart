package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.client.DeliveryClient;
import com.hyperlocalmart.payment.client.OrderClient;
import com.hyperlocalmart.payment.client.TownClient;
import com.hyperlocalmart.payment.client.UserClient;
import com.hyperlocalmart.payment.client.VendorClient;
import com.hyperlocalmart.payment.dto.response.DeliverySettlementCandidateView;
import com.hyperlocalmart.payment.dto.response.SettlementCandidateView;
import com.hyperlocalmart.payment.dto.response.SubscriptionBillView;
import com.hyperlocalmart.payment.dto.response.TownDuesLineBreakdownResponse;
import com.hyperlocalmart.payment.entity.SettlementPayeeType;
import com.hyperlocalmart.payment.entity.VendorShopRiderPayment;
import com.hyperlocalmart.payment.repository.CodCloseDayLineItemRepository;
import com.hyperlocalmart.payment.repository.VendorShopRiderPaymentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.Collections;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Stream;

/**
 * Work that is owed but not yet a bill or payout: shop-held fee bills, unpaid shop goods,
 * unsent subscriptions, and hub or agent delivery fees.
 * Vendor lines come from order-service {@code SettlementCandidateService} — that registry must
 * cover every service vertical (grocery, laundry, glam, …), not bags alone.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OpenAccountsService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final LocalDate OPEN_START = LocalDate.of(2020, 1, 1);
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH);

    private final OrderClient orderClient;
    private final SettlementService settlementService;
    private final DeliverySettlementService deliverySettlementService;
    private final VendorClient vendorClient;
    private final DeliveryClient deliveryClient;
    private final TownClient townClient;
    private final CodCloseDayLineItemRepository closeLineRepository;
    private final HubCodCustodyService hubCodCustodyService;
    private final DriverHireTripFeeBillService driverHireTripFeeBillService;
    private final DriverHireSecurityDepositRefundService driverHireSecurityDepositRefundService;
    private final ServiceTechnicianSecurityDepositRefundService serviceTechnicianSecurityDepositRefundService;
    private final VendorShopRiderPaymentRepository vendorShopRiderPaymentRepository;
    private final UserClient userClient;
    private final ExecutorService workers = Executors.newFixedThreadPool(
            Math.min(16, Math.max(4, Runtime.getRuntime().availableProcessors())),
            runnable -> {
                Thread thread = new Thread(runnable, "open-accounts");
                thread.setDaemon(true);
                return thread;
            });

    private final Map<UUID, String> vendorNameCache = new HashMap<>();
    private final Map<UUID, String> vendorPhoneCache = new HashMap<>();
    private final Map<UUID, String> helperNameCache = new HashMap<>();
    private final Map<UUID, String> helperPhoneCache = new HashMap<>();
    private final Map<UUID, String> hubNameCache = new HashMap<>();

    /** Per scan() — bag keys and vendor-town lists are reused; settlement candidates cached across worker threads. */
    private List<OrderClient.BagKey> scanBagKeys;
    private boolean settlementBagKeysUnavailable;
    private List<OrderClient.VendorTown> scanVendorTowns;
    private final ConcurrentHashMap<String, SettlementCandidateView> scanCandidates = new ConcurrentHashMap<>();

    /** Limits which open-work lines are produced — avoids heavy scans when only payouts matter. */
    public enum OpenWorkScope {
        ALL,
        PAY_ONLY,
        RECEIVE_ONLY
    }

    public List<Line> scan(LocalDate from, LocalDate to) {
        return scan(from, to, null, OpenWorkScope.ALL);
    }

    public List<Line> scan(LocalDate from, LocalDate to, UUID townId) {
        return scan(from, to, townId, OpenWorkScope.ALL);
    }

    public List<Line> scan(LocalDate from, LocalDate to, UUID townId, OpenWorkScope scope) {
        LocalDate end = to == null ? LocalDate.now(IST) : to;
        LocalDate start = from == null ? indiaFinancialYearStart(end) : from;
        if (start.isBefore(OPEN_START)) {
            start = OPEN_START;
        }
        if (end.isBefore(start)) {
            LocalDate swap = start;
            start = end;
            end = swap;
        }
        vendorNameCache.clear();
        vendorPhoneCache.clear();
        helperNameCache.clear();
        helperPhoneCache.clear();
        hubNameCache.clear();
        scanBagKeys = null;
        settlementBagKeysUnavailable = false;
        scanVendorTowns = null;
        scanCandidates.clear();
        orderClient.beginReplay();
        deliveryClient.beginReplay();
        townClient.beginReplay();
        List<Line> out = new ArrayList<>();
        final LocalDate scanFrom = from;
        final LocalDate scanTo = to;
        final LocalDate scanStart = start;
        final LocalDate scanEnd = end;
        final UUID scanTownId = townId;
        long t0 = System.nanoTime();
        final OpenWorkScope workScope = scope == null ? OpenWorkScope.ALL : scope;
        try {
            List<Line> vendorLines = Collections.synchronizedList(new ArrayList<>());
            List<Line> hubLines = Collections.synchronizedList(new ArrayList<>());
            List<Line> codLines = Collections.synchronizedList(new ArrayList<>());
            List<Line> driverTripLines = Collections.synchronizedList(new ArrayList<>());
            List<Line> driverDepositLines = Collections.synchronizedList(new ArrayList<>());
            var vendor = java.util.concurrent.CompletableFuture.runAsync(() ->
                    scanVendors(vendorLines, scanFrom, scanTo, scanStart, scanEnd, scanTownId, workScope));
            var hubs = workScope != OpenWorkScope.RECEIVE_ONLY
                    ? java.util.concurrent.CompletableFuture.runAsync(() ->
                    scanHubsAndAgents(hubLines, scanStart, scanEnd, scanTownId))
                    : java.util.concurrent.CompletableFuture.completedFuture(null);
            var cod = workScope == OpenWorkScope.ALL || workScope == OpenWorkScope.RECEIVE_ONLY
                    ? java.util.concurrent.CompletableFuture.runAsync(() ->
                    scanDeliveredCodAccounts(codLines, scanStart, scanEnd, scanTownId))
                    : java.util.concurrent.CompletableFuture.completedFuture(null);
            var driverTrips = workScope != OpenWorkScope.PAY_ONLY
                    ? java.util.concurrent.CompletableFuture.runAsync(() -> {
                        try {
                            driverTripLines.addAll(
                                    driverHireTripFeeBillService.unbilledLines(scanStart, scanEnd, scanTownId));
                        } catch (RuntimeException ex) {
                            log.warn("Skipped driver hire trip fee scan: {}", ex.toString());
                        }
                    })
                    : java.util.concurrent.CompletableFuture.completedFuture(null);
            List<Line> technicianDepositLines = java.util.Collections.synchronizedList(new java.util.ArrayList<>());
            var driverDeposits = workScope != OpenWorkScope.RECEIVE_ONLY
                    ? java.util.concurrent.CompletableFuture.runAsync(() -> {
                        try {
                            driverDepositLines.addAll(
                                    driverHireSecurityDepositRefundService.openAccountLines(scanTownId));
                        } catch (RuntimeException ex) {
                            log.warn("Skipped driver security deposit refund scan: {}", ex.toString());
                        }
                    })
                    : java.util.concurrent.CompletableFuture.completedFuture(null);
            var technicianDeposits = workScope != OpenWorkScope.RECEIVE_ONLY
                    ? java.util.concurrent.CompletableFuture.runAsync(() -> {
                        try {
                            technicianDepositLines.addAll(
                                    serviceTechnicianSecurityDepositRefundService.openAccountLines(scanTownId));
                        } catch (RuntimeException ex) {
                            log.warn("Skipped technician security deposit refund scan: {}", ex.toString());
                        }
                    })
                    : java.util.concurrent.CompletableFuture.completedFuture(null);
            java.util.concurrent.CompletableFuture.allOf(vendor, hubs, cod, driverTrips, driverDeposits, technicianDeposits)
                    .join();
            out.addAll(vendorLines);
            out.addAll(hubLines);
            out.addAll(codLines);
            out.addAll(driverTripLines);
            out.addAll(driverDepositLines);
            out.addAll(technicianDepositLines);
            log.info(
                    "Open accounts scan {} ms · scope={} · vendorLines={} hubLines={} codLines={}",
                    (System.nanoTime() - t0) / 1_000_000,
                    workScope,
                    vendorLines.size(),
                    hubLines.size(),
                    codLines.size());
        } finally {
            orderClient.endReplay();
            deliveryClient.endReplay();
            townClient.endReplay();
        }
        return out;
    }

    private void scanVendors(
            List<Line> out,
            LocalDate requestedFrom,
            LocalDate requestedTo,
            LocalDate start,
            LocalDate end,
            UUID townFilter,
            OpenWorkScope scope) {
        List<OrderClient.BagKey> keys;
        try {
            keys = bagKeysForScan(start, end);
        } catch (RuntimeException ex) {
            log.warn("Could not list delivered bag keys: {}", ex.toString());
            keys = null;
        }
        if (keys == null) {
            scanVendorsOneByOne(out, requestedFrom, requestedTo, start, end, townFilter, scope);
            return;
        }
        Map<String, UUID> vendorByPair = new LinkedHashMap<>();
        Map<String, UUID> townByPair = new LinkedHashMap<>();
        Map<String, List<UUID>> idsByPair = new HashMap<>();
        List<UUID> allIds = new ArrayList<>();
        for (OrderClient.BagKey key : keys) {
            if (key == null || key.vendorId() == null || key.townId() == null || key.subOrderId() == null) {
                continue;
            }
            if (townFilter != null && !townFilter.equals(key.townId())) {
                continue;
            }
            String pair = key.vendorId() + "|" + key.townId();
            vendorByPair.putIfAbsent(pair, key.vendorId());
            townByPair.putIfAbsent(pair, key.townId());
            idsByPair.computeIfAbsent(pair, ignored -> new ArrayList<>()).add(key.subOrderId());
            allIds.add(key.subOrderId());
        }
        Set<UUID> settledIds;
        try {
            settledIds = settlementService.settledSubOrderIds(allIds);
        } catch (RuntimeException ex) {
            log.warn("Could not list settled bags, so every shop is checked: {}", ex.toString());
            settledIds = Set.of();
        }
        Set<UUID> settled = settledIds;
        Map<UUID, UUID> townIdByVendor = new LinkedHashMap<>();
        Set<UUID> vendorsWithOpenBags = new HashSet<>();
        List<Callable<List<Line>>> jobs = new ArrayList<>();
        for (Map.Entry<String, UUID> pair : vendorByPair.entrySet()) {
            UUID vendorId = pair.getValue();
            UUID townId = townByPair.get(pair.getKey());
            townIdByVendor.putIfAbsent(vendorId, townId);
            vendorsWithOpenBags.add(vendorId);
            UUID vendorTownId = townIdByVendor.get(vendorId);
            jobs.add(() -> {
                List<Line> local = new ArrayList<>();
                try {
                    appendVendor(local, townId, vendorId, start, end, scope);
                    if (scope != OpenWorkScope.PAY_ONLY && vendorTownId != null) {
                        appendUnsentSubscription(local, vendorTownId, vendorId, requestedFrom, requestedTo);
                    }
                } catch (RuntimeException ex) {
                    log.warn("Skipped open shop work for {}: {}", vendorId, ex.toString());
                }
                return local;
            });
        }
        out.addAll(runJobs(jobs));
    }

    /** Used when bag keys are not available. One shop at a time. */
    private void scanVendorsOneByOne(
            List<Line> out,
            LocalDate requestedFrom,
            LocalDate requestedTo,
            LocalDate start,
            LocalDate end,
            UUID townFilter,
            OpenWorkScope scope) {
        List<OrderClient.VendorTown> pairs;
        try {
            pairs = vendorTownsForScan(start, end);
        } catch (RuntimeException ex) {
            log.warn("Could not list shops with delivered bags: {}", ex.toString());
            return;
        }
        Set<UUID> subscriptionsDone = new HashSet<>();
        for (OrderClient.VendorTown pair : pairs) {
            if (pair == null || pair.vendorId() == null || pair.townId() == null) {
                continue;
            }
            if (townFilter != null && !townFilter.equals(pair.townId())) {
                continue;
            }
            try {
                appendVendor(out, pair.townId(), pair.vendorId(), start, end, scope);
            } catch (RuntimeException ex) {
                log.warn("Skipped open shop work for {}: {}", pair.vendorId(), ex.toString());
            }
            if (scope != OpenWorkScope.PAY_ONLY && subscriptionsDone.add(pair.vendorId())) {
                try {
                    appendUnsentSubscription(out, pair.townId(), pair.vendorId(), requestedFrom, requestedTo);
                } catch (RuntimeException ex) {
                    log.warn("Skipped subscription scan for {}: {}", pair.vendorId(), ex.toString());
                }
            }
        }
    }

    private List<Line> runJobs(List<Callable<List<Line>>> jobs) {
        if (jobs.isEmpty()) {
            return List.of();
        }
        try {
            List<Line> lines = new ArrayList<>();
            for (Future<List<Line>> future : workers.invokeAll(jobs)) {
                try {
                    lines.addAll(future.get());
                } catch (ExecutionException ex) {
                    log.warn("Open accounts job failed: {}", ex.getCause() == null ? ex.toString() : ex.getCause().toString());
                }
            }
            return lines;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            log.warn("Open accounts scan interrupted");
            return List.of();
        }
    }

    private void appendVendor(
            List<Line> out, UUID townId, UUID vendorId, LocalDate start, LocalDate end, OpenWorkScope scope) {
        OpenWorkScope workScope = scope == null ? OpenWorkScope.ALL : scope;
        SettlementCandidateView view = listCandidatesForScan(townId, vendorId, start, end);
        List<SettlementCandidateView.Item> items = view.getItems() == null ? List.of() : view.getItems();
        List<SettlementCandidateView.Item> goodsOpen = items.stream()
                .filter(item -> !item.isAlreadySettled())
                .toList();
        List<SettlementCandidateView.Item> riderPassOpen = items.stream()
                .filter(OpenAccountsService::eligibleRiderPassThroughPay)
                .filter(item -> !item.isRiderPassThroughSettled())
                .toList();
        List<SettlementCandidateView.Item> riderCodLedger = riderCodLedgerPending(vendorId, items);
        List<SettlementCandidateView.Item> hsOpen = goodsOpen.stream()
                .filter(OpenAccountsService::homeServiceBooking)
                .toList();
        if (!hsOpen.isEmpty()) {
            appendHomeServiceTechnician(out, townId, vendorId, hsOpen, start, end, workScope);
        }
        goodsOpen = goodsOpen.stream().filter(item -> !homeServiceBooking(item)).toList();
        if (goodsOpen.isEmpty() && riderPassOpen.isEmpty() && riderCodLedger.isEmpty()) {
            return;
        }
        List<SettlementCandidateView.Item> collect = goodsOpen.stream()
                .filter(item -> SettlementService.vendorHoldsBuyerCash(
                        item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation()))
                .toList();
        List<SettlementCandidateView.Item> pay = goodsOpen.stream()
                .filter(item -> !SettlementService.vendorHoldsBuyerCash(
                        item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation()))
                .toList();
        String shop = shopName(vendorId);
        if (workScope != OpenWorkScope.PAY_ONLY && !collect.isEmpty()) {
            VendorClient.CommercialTermsQuote quote = vendorClient.quoteCommercialTerms(
                    vendorId, start, end, orderLines(collect), false, true);
            BigDecimal commissionOnly = money(quote.commissionAmount());
            BigDecimal platform = platformFees(collect);
            BigDecimal parlour = parlourFees(collect);
            BigDecimal cod = codFees(collect);
            BigDecimal membership = membershipFees(collect);
            BigDecimal fee = commissionOnly.add(platform).add(parlour).add(cod).add(membership);
            if (fee.signum() > 0) {
                String extra = "";
                if (quote.appliedSlabLabel() != null && !quote.appliedSlabLabel().isBlank()) {
                    extra = quote.appliedSlabLabel().trim();
                }
                if (!extra.isBlank()) {
                    extra = extra + " · ";
                }
                extra = extra + "commission " + inr(commissionOnly);
                if (platform.signum() > 0) {
                    extra = extra + " · platform fee " + inr(platform);
                }
                extra = extra + " · " + cashNote(collect);
                String collectTitle = allDiagnosticsBookings(collect)
                        ? "Diagnostics booking — lab holds COD"
                        : "Shop holds the cash — bill commission + platform fee";
                out.add(line(townId, "VENDOR", vendorId, shop, "SEND_BILL",
                        collectTitle,
                        bagsDetail(collect, extra),
                        periodStart(collect, start), periodEnd(collect, end),
                        fee, collect.size(), firstOrder(collect), commissionOnly,
                        feePart(platform), feePart(cod), feePart(membership), null,
                        null, null, feePart(shopCodGoodsHeld(collect)), shopPhone(vendorId)));
            }
        }
        if (workScope != OpenWorkScope.RECEIVE_ONLY && !pay.isEmpty()) {
            BigDecimal claims = money(view.getPendingClaimChargebacks());
            List<SettlementCandidateView.Item> glamOnlinePay = pay.stream()
                    .filter(item -> item.getOnlineRemittanceAmount() != null
                            && item.getOnlineRemittanceAmount().signum() > 0)
                    .toList();
            List<SettlementCandidateView.Item> standardPay = pay.stream()
                    .filter(item -> item.getOnlineRemittanceAmount() == null
                            || item.getOnlineRemittanceAmount().signum() <= 0)
                    .toList();

            BigDecimal net = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            BigDecimal commission = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            if (!glamOnlinePay.isEmpty()) {
                VendorClient.CommercialTermsQuote glamQuote = vendorClient.quoteCommercialTerms(
                        vendorId, start, end, orderLines(glamOnlinePay), false, false);
                BigDecimal glamCommission = money(glamQuote.commissionAmount());
                commission = commission.add(glamCommission);
                BigDecimal remit = glamOnlinePay.stream()
                        .map(item -> money(item.getOnlineRemittanceAmount()))
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
                BigDecimal glamRetained = platformFees(glamOnlinePay)
                        .add(parlourFees(glamOnlinePay))
                        .add(codFees(glamOnlinePay))
                        .add(membershipFees(glamOnlinePay));
                net = net.add(remit.subtract(glamCommission).subtract(glamRetained).max(BigDecimal.ZERO));
            }
            if (!standardPay.isEmpty()) {
                VendorClient.CommercialTermsQuote quote = vendorClient.quoteCommercialTerms(
                        vendorId, start, end, orderLines(standardPay), false, false);
                commission = commission.add(money(quote.commissionAmount()));
                net = net.add(money(quote.suggestedNet()));
            }
            net = net.subtract(claims);
            if (net.signum() < 0) {
                net = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            }
            if (net.signum() > 0) {
                String extra;
                if (!glamOnlinePay.isEmpty() && standardPay.isEmpty()) {
                    extra = commission.signum() > 0
                            ? "online UPI with KoyaKart · commission " + inr(commission) + " · pay " + inr(net)
                            : "online UPI with KoyaKart · return to shop · pay " + inr(net);
                } else if (!glamOnlinePay.isEmpty()) {
                    extra = "online UPI return " + inr(glamOnlinePay.stream()
                            .map(item -> money(item.getOnlineRemittanceAmount()))
                            .reduce(BigDecimal.ZERO, BigDecimal::add))
                            + " · commission " + inr(commission)
                            + " · pay " + inr(net);
                } else {
                    extra = "commission " + inr(commission);
                }
                if (claims.signum() > 0) {
                    extra = extra + " · claim deduction " + inr(claims);
                }
                if (standardPay.isEmpty() && glamOnlinePay.isEmpty()) {
                    extra = extra + " · pay " + inr(net);
                } else if (!standardPay.isEmpty() && glamOnlinePay.isEmpty()) {
                    extra = extra + " · pay " + inr(net);
                }
                String payTitle = allDiagnosticsBookings(pay)
                        ? (commission.signum() > 0
                                ? "Diagnostics — pay lab (UPI) · commission cut from payout"
                                : "Diagnostics booking — pay lab (UPI)")
                        : "Pay the shop — commission already taken off";
                BigDecimal platformRetained = feePart(
                        platformFees(standardPay).add(platformFees(glamOnlinePay)));
                List<SettlementCandidateView.Item> upiPay =
                        pay.stream().filter(OpenAccountsService::isUpiPaidItem).toList();
                BigDecimal upiAppReceived = feePart(sumUpiBuyerPaid(upiPay));
                Integer upiOrderCount = upiPay.isEmpty() ? null : upiPay.size();
                out.add(line(townId, "VENDOR", vendorId, shop, "PAY",
                        payTitle,
                        bagsDetail(pay, extra),
                        periodStart(pay, start), periodEnd(pay, end),
                        net, pay.size(), firstOrder(pay), commission,
                        platformRetained, null, null, null, upiAppReceived, upiOrderCount, null,
                        shopPhone(vendorId)));
            }
        }
        if (workScope != OpenWorkScope.RECEIVE_ONLY && !riderPassOpen.isEmpty()) {
            BigDecimal riderTotal = riderPassOpen.stream()
                    .map(item -> money(item.getShopRiderPayAmount()))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            if (riderTotal.signum() > 0) {
                String extra = riderPassOpen.size() + " trip"
                        + (riderPassOpen.size() == 1 ? "" : "s")
                        + " · pass-through to shop for vendor agent · pay " + inr(riderTotal);
                out.add(line(
                        townId,
                        "VENDOR",
                        vendorId,
                        shop,
                        "PAY",
                        "Delivery partner pass-through — shop pays rider",
                        bagsDetail(riderPassOpen, extra),
                        periodStart(riderPassOpen, start),
                        periodEnd(riderPassOpen, end),
                        riderTotal,
                        riderPassOpen.size(),
                        "VENDOR_DELIVERY_PARTNER",
                        null));
            }
        }
        if (workScope != OpenWorkScope.RECEIVE_ONLY && !riderCodLedger.isEmpty()) {
            BigDecimal riderTotal = riderCodLedger.stream()
                    .map(item -> money(item.getShopRiderPayAmount()))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            if (riderTotal.signum() > 0) {
                String extra = riderCodLedger.size() + " COD trip"
                        + (riderCodLedger.size() == 1 ? "" : "s")
                        + " · shop pays rider from COD cash · no KoyaKart bank pay · "
                        + inr(riderTotal);
                out.add(line(
                        townId,
                        "VENDOR",
                        vendorId,
                        shop,
                        "INFO",
                        "Delivery partner — pay from shop COD (no KoyaKart pay)",
                        bagsDetail(riderCodLedger, extra),
                        periodStart(riderCodLedger, start),
                        periodEnd(riderCodLedger, end),
                        riderTotal,
                        riderCodLedger.size(),
                        "VENDOR_DELIVERY_PARTNER_COD",
                        null));
            }
        }
    }

    private List<SettlementCandidateView.Item> riderCodLedgerPending(
            UUID vendorId, List<SettlementCandidateView.Item> items) {
        List<SettlementCandidateView.Item> codTrips = items.stream()
                .filter(OpenAccountsService::eligibleCodRiderLedgerItem)
                .toList();
        if (codTrips.isEmpty()) {
            return List.of();
        }
        List<UUID> orderIds = codTrips.stream()
                .map(SettlementCandidateView.Item::getOrderId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        Set<UUID> paidToAgent = vendorShopRiderPaymentRepository.findByVendorIdAndOrderIdIn(vendorId, orderIds)
                .stream()
                .map(VendorShopRiderPayment::getOrderId)
                .collect(java.util.stream.Collectors.toSet());
        return codTrips.stream()
                .filter(item -> item.getOrderId() != null && !paidToAgent.contains(item.getOrderId()))
                .toList();
    }

    private static boolean eligibleCodRiderLedgerItem(SettlementCandidateView.Item item) {
        if (item == null || !item.isVendorAgentDelivery()) {
            return false;
        }
        if (!SettlementService.vendorHoldsBuyerCash(
                item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation())) {
            return false;
        }
        return money(item.getShopRiderPayAmount()).signum() > 0;
    }

    private static boolean eligibleRiderPassThroughPay(SettlementCandidateView.Item item) {
        if (item == null || !item.isVendorAgentDelivery()) {
            return false;
        }
        if (SettlementService.vendorHoldsBuyerCash(
                item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation())) {
            return false;
        }
        return money(item.getShopRiderPayAmount()).signum() > 0;
    }

    private void appendUnsentSubscription(
            List<Line> out, UUID townId, UUID vendorId, LocalDate from, LocalDate to) {
        String shop = shopName(vendorId);
        for (SubscriptionBillView bill : settlementService.listSubscriptionBills(vendorId)) {
            if (bill == null || !"NOT_SENT".equals(bill.getStatus()) || bill.getAmount() == null
                    || bill.getAmount().signum() <= 0) {
                continue;
            }
            if (from != null && bill.getPeriodEnd() != null && bill.getPeriodEnd().isBefore(from)) {
                continue;
            }
            if (to != null && bill.getPeriodStart() != null && bill.getPeriodStart().isAfter(to)) {
                continue;
            }
            String month = bill.getPeriodStart() == null
                    ? bill.getMonth()
                    : YearMonth.from(bill.getPeriodStart()).format(MONTH);
            out.add(line(townId, "VENDOR", vendorId, shop, "SEND_BILL",
                    "Monthly subscription — send the bill",
                    month + " · not billed yet · not commission",
                    bill.getPeriodStart(), bill.getPeriodEnd(),
                    money(bill.getAmount()), 1, null, null, null, null, null, null));
        }
    }

    private void scanHubsAndAgents(List<Line> out, LocalDate start, LocalDate end, UUID townFilter) {
        List<Object[]> hubs;
        try {
            hubs = closeLineRepository.distinctHubTowns();
        } catch (RuntimeException ex) {
            log.warn("Could not list hubs for open payouts: {}", ex.toString());
            return;
        }
        Set<String> agentsDone = new HashSet<>();
        for (Object[] row : hubs) {
            if (row == null || row.length < 2) {
                continue;
            }
            UUID townId = uuid(row[0]);
            UUID hubId = uuid(row[1]);
            if (townId == null || hubId == null) {
                continue;
            }
            if (townFilter != null && !townFilter.equals(townId)) {
                continue;
            }
            try {
                appendDeliveryPayee(out, townId, SettlementPayeeType.HUB, hubId, hubName(hubId), start, end);
            } catch (RuntimeException ex) {
                log.warn("Skipped open hub payout for {}: {}", hubId, ex.toString());
            }
            List<DeliveryClient.AgentSummary> agents = List.of();
            try {
                agents = deliveryClient.listHubAgents(hubId);
            } catch (RuntimeException ex) {
                log.warn("Could not list agents for hub {}: {}", hubId, ex.toString());
            }
            for (DeliveryClient.AgentSummary agent : agents) {
                if (agent == null || agent.agentId() == null) {
                    continue;
                }
                if (!agentsDone.add(townId + "|" + agent.agentId())) {
                    continue;
                }
                try {
                    appendDeliveryPayee(out, townId, SettlementPayeeType.AGENT, agent.agentId(),
                            agentName(agent), start, end);
                } catch (RuntimeException ex) {
                    log.warn("Skipped open agent payout for {}: {}", agent.agentId(), ex.toString());
                }
            }
        }
    }

    /**
     * Delivered COD that is not yet on a vendor settlement or hub remittance — independent of agent handover.
     */
    private void scanDeliveredCodAccounts(List<Line> out, LocalDate start, LocalDate end, UUID townFilter) {
        Set<UUID> townIds = new LinkedHashSet<>();
        if (townFilter != null) {
            townIds.add(townFilter);
        } else {
            try {
                for (OrderClient.VendorTown pair : vendorTownsForScan(start, end)) {
                    if (pair != null && pair.townId() != null) {
                        townIds.add(pair.townId());
                    }
                }
            } catch (RuntimeException ex) {
                log.warn("Could not list towns for delivered COD accounts: {}", ex.toString());
            }
            try {
                for (Object[] row : closeLineRepository.distinctHubTowns()) {
                    UUID townId = uuid(row[0]);
                    if (townId != null) {
                        townIds.add(townId);
                    }
                }
            } catch (RuntimeException ex) {
                log.warn("Could not list hub towns for delivered COD accounts: {}", ex.toString());
            }
        }
        if (townIds.isEmpty()) {
            return;
        }

        Set<UUID> deliveredBagSubOrders = deliveredBagSubOrderIds(start, end, townFilter);
        Map<String, VendorCodGap> vendorGaps = new LinkedHashMap<>();
        Map<String, HubCodGap> hubGaps = new LinkedHashMap<>();

        for (UUID townId : townIds) {
            OrderClient.CodDeliveredOrders delivered;
            try {
                delivered = orderClient.getCodDeliveredRange(townId, null, start, end, null);
            } catch (RuntimeException ex) {
                log.warn("Skipped delivered COD scan for town {}: {}", townId, ex.toString());
                continue;
            }
            List<OrderClient.CodDeliveredItem> items =
                    delivered.items() == null ? List.of() : delivered.items();
            if (items.isEmpty()) {
                continue;
            }
            List<UUID> orderIds = items.stream()
                    .map(OrderClient.CodDeliveredItem::orderId)
                    .filter(Objects::nonNull)
                    .toList();
            if (orderIds.isEmpty()) {
                continue;
            }
            Set<UUID> onCloseDay = new HashSet<>(closeLineRepository.findClosedOrderIds(orderIds));
            Set<UUID> withCompany = hubCodCustodyService.ordersAlreadyWithCompany(orderIds);
            List<OrderClient.CodCashBreakdown> breakdowns;
            try {
                breakdowns = orderClient.codCashBreakdown(orderIds);
            } catch (RuntimeException ex) {
                log.warn("Skipped COD breakdown for town {}: {}", townId, ex.toString());
                continue;
            }
            List<UUID> subOrderIds = breakdowns.stream()
                    .flatMap(b -> b.vendorAllocations() == null ? java.util.stream.Stream.empty()
                            : b.vendorAllocations().stream())
                    .map(OrderClient.VendorAllocation::subOrderId)
                    .filter(Objects::nonNull)
                    .toList();
            Set<UUID> settledSubOrders;
            try {
                settledSubOrders = settlementService.settledSubOrderIds(subOrderIds);
            } catch (RuntimeException ex) {
                settledSubOrders = Set.of();
            }

            for (OrderClient.CodCashBreakdown breakdown : breakdowns) {
                UUID orderId = breakdown.orderId();
                if (orderId == null || onCloseDay.contains(orderId) || withCompany.contains(orderId)) {
                    continue;
                }
                if ("HUB".equalsIgnoreCase(breakdown.custodianType())) {
                    UUID hubId = breakdown.hubId();
                    if (hubId == null || breakdown.collectAmount() == null
                            || breakdown.collectAmount().signum() <= 0) {
                        continue;
                    }
                    String key = townId + "|" + hubId;
                    hubGaps.computeIfAbsent(key, ignored -> new HubCodGap(townId, hubId))
                            .add(breakdown);
                    continue;
                }
                if (!"VENDOR".equalsIgnoreCase(breakdown.custodianType())) {
                    continue;
                }
                List<OrderClient.VendorAllocation> gapAllocations = gapAllocations(
                        breakdown, deliveredBagSubOrders, settledSubOrders);
                if (gapAllocations.isEmpty()) {
                    continue;
                }
                for (OrderClient.VendorAllocation allocation : gapAllocations) {
                    if (allocation.vendorId() == null) {
                        continue;
                    }
                    String key = townId + "|" + allocation.vendorId();
                    vendorGaps.computeIfAbsent(key, ignored -> new VendorCodGap(townId, allocation.vendorId()))
                            .add(breakdown, allocation);
                }
            }
        }

        for (VendorCodGap gap : vendorGaps.values()) {
            appendVendorCodGap(out, gap, start, end);
        }
        for (HubCodGap gap : hubGaps.values()) {
            appendHubCodGap(out, gap, start, end);
        }
    }

    private List<OrderClient.BagKey> bagKeysForScan(LocalDate start, LocalDate end) {
        if (settlementBagKeysUnavailable) {
            return null;
        }
        if (scanBagKeys != null) {
            return scanBagKeys;
        }
        List<OrderClient.BagKey> keys = orderClient.settlementBagKeys(start, end);
        if (keys == null) {
            settlementBagKeysUnavailable = true;
            return null;
        }
        scanBagKeys = keys;
        return scanBagKeys;
    }

    private List<OrderClient.VendorTown> vendorTownsForScan(LocalDate start, LocalDate end) {
        if (scanVendorTowns != null) {
            return scanVendorTowns;
        }
        scanVendorTowns = orderClient.deliveredVendorTowns(start, end);
        return scanVendorTowns;
    }

    private SettlementCandidateView listCandidatesForScan(
            UUID townId, UUID vendorId, LocalDate start, LocalDate end) {
        String key = townId + "|" + vendorId + "|" + start + "|" + end;
        return scanCandidates.computeIfAbsent(
                key, ignored -> settlementService.listCandidates(townId, vendorId, start, end));
    }

    private Set<UUID> deliveredBagSubOrderIds(LocalDate start, LocalDate end, UUID townFilter) {
        Set<UUID> ids = new HashSet<>();
        try {
            List<OrderClient.BagKey> keys = bagKeysForScan(start, end);
            if (keys == null) {
                return ids;
            }
            for (OrderClient.BagKey key : keys) {
                if (key != null && key.subOrderId() != null) {
                    if (townFilter != null && key.townId() != null && !townFilter.equals(key.townId())) {
                        continue;
                    }
                    ids.add(key.subOrderId());
                }
            }
        } catch (RuntimeException ex) {
            log.warn("Could not list delivered bag keys for COD accounts: {}", ex.toString());
        }
        return ids;
    }

    private static List<OrderClient.VendorAllocation> gapAllocations(
            OrderClient.CodCashBreakdown breakdown,
            Set<UUID> deliveredBagSubOrders,
            Set<UUID> settledSubOrders) {
        if (breakdown.vendorAllocations() == null || breakdown.vendorAllocations().isEmpty()) {
            return List.of();
        }
        List<OrderClient.VendorAllocation> out = new ArrayList<>();
        for (OrderClient.VendorAllocation allocation : breakdown.vendorAllocations()) {
            UUID subOrderId = allocation.subOrderId();
            if (subOrderId != null && settledSubOrders.contains(subOrderId)) {
                continue;
            }
            if (subOrderId != null && deliveredBagSubOrders.contains(subOrderId)) {
                continue;
            }
            out.add(allocation);
        }
        return out;
    }

    private void appendVendorCodGap(List<Line> out, VendorCodGap gap, LocalDate start, LocalDate end) {
        List<VendorClient.OrderLine> quoteLines = new ArrayList<>();
        BigDecimal feeShare = BigDecimal.ZERO;
        BigDecimal membership = BigDecimal.ZERO;
        Set<UUID> membershipOrders = new HashSet<>();
        List<String> orderNumbers = new ArrayList<>();
        for (VendorCodGap.OrderSlice slice : gap.slices()) {
            Instant when = slice.breakdown().deliveredAt() != null
                    ? slice.breakdown().deliveredAt()
                    : Instant.now();
            quoteLines.add(new VendorClient.OrderLine(
                    money(slice.allocation().goodsSubtotal()), when, null));
            feeShare = feeShare.add(money(slice.allocation().allocatedCash())
                    .subtract(money(slice.allocation().goodsSubtotal())).max(BigDecimal.ZERO));
            UUID orderId = slice.breakdown().orderId();
            if (orderId != null && membershipOrders.add(orderId)) {
                BigDecimal allocated = slice.breakdown().vendorAllocations() == null
                        ? BigDecimal.ZERO
                        : slice.breakdown().vendorAllocations().stream()
                        .map(OrderClient.VendorAllocation::allocatedCash)
                        .map(OpenAccountsService::money)
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
                membership = membership.add(
                        money(slice.breakdown().collectAmount()).subtract(allocated).max(BigDecimal.ZERO));
            }
            if (slice.breakdown().orderNumber() != null && !slice.breakdown().orderNumber().isBlank()) {
                orderNumbers.add(slice.breakdown().orderNumber().trim());
            }
        }
        VendorClient.CommercialTermsQuote quote;
        try {
            quote = vendorClient.quoteCommercialTerms(
                    gap.vendorId(), start, end, quoteLines, false, true);
        } catch (RuntimeException ex) {
            log.warn("Skipped COD gap quote for vendor {}: {}", gap.vendorId(), ex.toString());
            return;
        }
        BigDecimal commission = money(quote.totalFeeAmount());
        BigDecimal amount = commission.add(feeShare).add(membership);
        if (amount.signum() <= 0) {
            return;
        }
        String shop = shopName(gap.vendorId());
        String orders = orderNumbers.stream().distinct().limit(3).reduce((a, b) -> a + ", " + b).orElse("");
        long extra = orderNumbers.stream().distinct().count() - Math.min(3, orderNumbers.size());
        if (extra > 0) {
            orders = orders + " +" + extra;
        }
        String detail = gap.slices().size() + " delivered COD order"
                + (gap.slices().size() == 1 ? "" : "s")
                + " · commission " + inr(commission);
        if (feeShare.signum() > 0) {
            detail = detail + " · fees " + inr(feeShare);
        }
        if (membership.signum() > 0) {
            detail = detail + " · membership " + inr(membership);
        }
        if (!orders.isBlank()) {
            detail = detail + " · " + orders;
        }
        LocalDate periodFrom = gap.slices().stream()
                .map(s -> istDay(s.breakdown().deliveredAt()))
                .filter(Objects::nonNull)
                .min(LocalDate::compareTo)
                .orElse(start);
        LocalDate periodTo = periodEndThroughScan(gap.slices().stream()
                .map(s -> istDay(s.breakdown().deliveredAt()))
                .filter(Objects::nonNull)
                .max(LocalDate::compareTo)
                .orElse(null), end);
        out.add(line(gap.townId(), "VENDOR", gap.vendorId(), shop, "SEND_BILL",
                "Delivered COD — platform fees (not on settlement yet)",
                detail, periodFrom, periodTo, amount, gap.slices().size(),
                gap.slices().size() == 1 ? orderNumbers.get(0) : null, commission,
                feePart(feeShare.max(BigDecimal.ZERO)), null, feePart(membership), null));
    }

    private void appendHubCodGap(List<Line> out, HubCodGap gap, LocalDate start, LocalDate end) {
        BigDecimal amount = gap.breakdowns().stream()
                .map(OrderClient.CodCashBreakdown::collectAmount)
                .map(OpenAccountsService::money)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (amount.signum() <= 0) {
            return;
        }
        String name = hubName(gap.hubId());
        List<String> orderNumbers = gap.breakdowns().stream()
                .map(OrderClient.CodCashBreakdown::orderNumber)
                .filter(n -> n != null && !n.isBlank())
                .distinct()
                .limit(3)
                .toList();
        long extra = gap.breakdowns().stream()
                .map(OrderClient.CodCashBreakdown::orderNumber)
                .filter(n -> n != null && !n.isBlank())
                .distinct()
                .count() - orderNumbers.size();
        String orders = String.join(", ", orderNumbers);
        if (extra > 0) {
            orders = orders + " +" + extra;
        }
        String detail = gap.breakdowns().size() + " delivered COD order"
                + (gap.breakdowns().size() == 1 ? "" : "s")
                + " · buyer cash " + inr(amount);
        if (!orders.isBlank()) {
            detail = detail + " · " + orders;
        }
        LocalDate periodFrom = gap.breakdowns().stream()
                .map(b -> istDay(b.deliveredAt()))
                .filter(Objects::nonNull)
                .min(LocalDate::compareTo)
                .orElse(start);
        LocalDate periodTo = periodEndThroughScan(gap.breakdowns().stream()
                .map(b -> istDay(b.deliveredAt()))
                .filter(Objects::nonNull)
                .max(LocalDate::compareTo)
                .orElse(null), end);
        out.add(line(gap.townId(), "HUB", gap.hubId(), name, "SEND_BILL",
                "Delivered hub-route COD — not remitted to platform yet",
                detail, periodFrom, periodTo, amount, gap.breakdowns().size(),
                gap.breakdowns().size() == 1 && !orderNumbers.isEmpty() ? orderNumbers.get(0) : null, null));
    }

    private static final class VendorCodGap {
        private final UUID townId;
        private final UUID vendorId;
        private final List<OrderSlice> slices = new ArrayList<>();

        VendorCodGap(UUID townId, UUID vendorId) {
            this.townId = townId;
            this.vendorId = vendorId;
        }

        void add(OrderClient.CodCashBreakdown breakdown, OrderClient.VendorAllocation allocation) {
            slices.add(new OrderSlice(breakdown, allocation));
        }

        UUID townId() {
            return townId;
        }

        UUID vendorId() {
            return vendorId;
        }

        List<OrderSlice> slices() {
            return slices;
        }

        record OrderSlice(OrderClient.CodCashBreakdown breakdown, OrderClient.VendorAllocation allocation) {}
    }

    private static final class HubCodGap {
        private final UUID townId;
        private final UUID hubId;
        private final List<OrderClient.CodCashBreakdown> breakdowns = new ArrayList<>();

        HubCodGap(UUID townId, UUID hubId) {
            this.townId = townId;
            this.hubId = hubId;
        }

        void add(OrderClient.CodCashBreakdown breakdown) {
            breakdowns.add(breakdown);
        }

        UUID townId() {
            return townId;
        }

        UUID hubId() {
            return hubId;
        }

        List<OrderClient.CodCashBreakdown> breakdowns() {
            return breakdowns;
        }
    }

    private void appendDeliveryPayee(
            List<Line> out,
            UUID townId,
            SettlementPayeeType payeeType,
            UUID payeeId,
            String name,
            LocalDate start,
            LocalDate end) {
        DeliverySettlementCandidateView view =
                deliverySettlementService.listCandidates(townId, payeeType, payeeId, start, end);
        List<DeliverySettlementCandidateView.Item> open = view.getItems() == null
                ? List.of()
                : view.getItems().stream()
                .filter(item -> !item.isAlreadySettled())
                .filter(item -> item.getSkipReason() == null || item.getSkipReason().isBlank())
                .filter(item -> item.getAmount() != null && item.getAmount().signum() > 0)
                .toList();
        if (open.isEmpty()) {
            return;
        }
        BigDecimal amount = open.stream().map(DeliverySettlementCandidateView.Item::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        amount = money(amount);
        if (amount.signum() <= 0) {
            return;
        }
        boolean hub = payeeType == SettlementPayeeType.HUB;
        String orders = deliveryOrders(open);
        String bags = open.size() == 1 ? "1 order" : open.size() + " orders";
        String detail = bags + " · delivery fee " + inr(amount);
        if (!orders.isBlank()) {
            detail = detail + " · " + orders;
        }
        LocalDate periodFrom = open.stream().map(item -> istDay(item.getDeliveredAt())).filter(d -> d != null)
                .min(LocalDate::compareTo).orElse(start);
        LocalDate periodTo = periodEndThroughScan(
                open.stream().map(item -> istDay(item.getDeliveredAt())).filter(d -> d != null)
                        .max(LocalDate::compareTo).orElse(null),
                end);
        out.add(line(townId, hub ? "HUB" : "AGENT", payeeId, name, "PAY",
                hub ? "Hub delivery fees not paid yet" : "Delivery agent fees not paid yet",
                detail, periodFrom, periodTo, amount, open.size(),
                open.size() == 1 ? open.get(0).getOrderNumber() : null, null));
    }

    private void appendHomeServiceTechnician(
            List<Line> out,
            UUID townId,
            UUID technicianUserId,
            List<SettlementCandidateView.Item> hsOpen,
            LocalDate start,
            LocalDate end,
            OpenWorkScope workScope) {
        String helper = helperName(technicianUserId);
        List<SettlementCandidateView.Item> collect = hsOpen.stream()
                .filter(item -> SettlementService.vendorHoldsBuyerCash(
                        item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation()))
                .toList();
        List<SettlementCandidateView.Item> pay = hsOpen.stream()
                .filter(item -> !SettlementService.vendorHoldsBuyerCash(
                        item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation()))
                .toList();
        if (workScope != OpenWorkScope.PAY_ONLY && !collect.isEmpty()) {
            BigDecimal labourCommission = labourCommissions(collect);
            BigDecimal platform = platformFees(collect);
            BigDecimal cod = codFees(collect);
            BigDecimal fee = labourCommission.add(platform).add(cod);
            if (fee.signum() > 0) {
                String extra = labourCommission.signum() > 0
                        ? "commission " + inr(labourCommission) + " · platform + booking fee · " + cashNote(collect)
                        : "platform + booking fee · " + cashNote(collect);
                out.add(line(townId, "VENDOR", technicianUserId, helper, "SEND_BILL",
                        "InstaAssist / home service — helper held COD",
                        bagsDetail(collect, extra),
                        periodStart(collect, start), periodEnd(collect, end),
                        fee, collect.size(), firstOrder(collect), feePart(labourCommission),
                        feePart(platform), feePart(cod), null, null, null, null,
                        feePart(shopCodGoodsHeld(collect)), helperPhone(technicianUserId)));
            }
        }
        if (workScope != OpenWorkScope.RECEIVE_ONLY && !pay.isEmpty()) {
            BigDecimal net = pay.stream()
                    .map(item -> money(item.getOnlineRemittanceAmount()))
                    .filter(amount -> amount.signum() > 0)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            if (net.signum() > 0) {
                BigDecimal retained = platformFees(pay);
                List<SettlementCandidateView.Item> upiPay =
                        pay.stream().filter(OpenAccountsService::isUpiPaidItem).toList();
                BigDecimal upiAppReceived = feePart(sumUpiBuyerPaid(upiPay));
                Integer upiOrderCount = upiPay.isEmpty() ? null : upiPay.size();
                String extra = "buyer paid KoyaKart (UPI) · pay helper labour net"
                        + (retained.signum() > 0 ? " · KoyaKart keeps " + inr(retained) : "")
                        + " · pay " + inr(net);
                out.add(line(townId, "VENDOR", technicianUserId, helper, "PAY",
                        "Pay InstaAssist / home-service helper (UPI booking)",
                        bagsDetail(pay, extra),
                        periodStart(pay, start), periodEnd(pay, end),
                        net, pay.size(), firstOrder(pay), null,
                        feePart(retained), null, null, null, upiAppReceived, upiOrderCount, null,
                        helperPhone(technicianUserId)));
            }
        }
    }

    private String helperName(UUID userId) {
        if (userId == null) {
            return "InstaAssist helper";
        }
        String cached = helperNameCache.get(userId);
        if (cached != null) {
            return cached;
        }
        try {
            UserClient.UserProfileInternal profile = userClient.getById(userId);
            String name = Stream.of(profile.firstName(), profile.lastName())
                    .filter(s -> s != null && !s.isBlank())
                    .reduce((a, b) -> a + " " + b)
                    .orElse("")
                    .trim();
            String phone = profile.phone() == null ? "" : profile.phone().trim();
            if (!phone.isEmpty()) {
                helperPhoneCache.put(userId, phone);
            }
            if (!name.isEmpty()) {
                cached = name;
            } else if (!phone.isEmpty()) {
                cached = phone;
            } else {
                cached = "InstaAssist helper";
            }
        } catch (RuntimeException ex) {
            cached = "InstaAssist helper";
        }
        helperNameCache.put(userId, cached);
        return cached;
    }

    private String helperPhone(UUID userId) {
        if (userId == null) {
            return null;
        }
        helperName(userId);
        String phone = helperPhoneCache.get(userId);
        return phone == null || phone.isBlank() ? null : phone.trim();
    }

    private String shopName(UUID vendorId) {
        ensureShopCaches(vendorId);
        return vendorNameCache.getOrDefault(vendorId, "Vendor");
    }

    private String shopPhone(UUID vendorId) {
        ensureShopCaches(vendorId);
        String phone = vendorPhoneCache.get(vendorId);
        return phone == null || phone.isBlank() ? null : phone.trim();
    }

    private void ensureShopCaches(UUID vendorId) {
        if (vendorId == null) {
            return;
        }
        if (vendorNameCache.containsKey(vendorId)) {
            return;
        }
        String name = "Vendor";
        String phone = null;
        try {
            VendorClient.VendorShopContext context = vendorClient.getVendorShopContext(vendorId);
            if (context != null) {
                if (context.shopName() != null && !context.shopName().isBlank()) {
                    name = context.shopName().trim();
                }
                if (context.loginPhone() != null && !context.loginPhone().isBlank()) {
                    phone = context.loginPhone().trim();
                }
            }
        } catch (RuntimeException ex) {
            // fall through to display name
        }
        if ("Vendor".equals(name)) {
            try {
                String display = vendorClient.getVendorShopDisplayName(vendorId);
                if (display != null && !display.isBlank()) {
                    name = display.trim();
                }
            } catch (RuntimeException ignored) {
                // keep Vendor
            }
        }
        vendorNameCache.put(vendorId, name);
        if (phone != null) {
            vendorPhoneCache.put(vendorId, phone);
        }
    }

    private String hubName(UUID hubId) {
        if (hubId == null) {
            return "Hub";
        }
        String cached = hubNameCache.get(hubId);
        if (cached != null) {
            return cached;
        }
        try {
            String name = deliveryClient.getHubDisplayName(hubId);
            cached = name == null || name.isBlank() ? "Hub" : name;
        } catch (RuntimeException ex) {
            cached = "Hub";
        }
        hubNameCache.put(hubId, cached);
        return cached;
    }

    private static String agentName(DeliveryClient.AgentSummary agent) {
        if (agent.name() != null && !agent.name().isBlank()) {
            return agent.name().trim();
        }
        return "Delivery agent";
    }

    private static List<VendorClient.OrderLine> orderLines(List<SettlementCandidateView.Item> items) {
        List<VendorClient.OrderLine> lines = new ArrayList<>();
        for (SettlementCandidateView.Item item : items) {
            Instant when = item.getPlacedAt() != null ? item.getPlacedAt() : item.getDeliveredAt();
            if (when == null) {
                when = Instant.now();
            }
            lines.add(new VendorClient.OrderLine(
                    item.getSubtotal() == null ? BigDecimal.ZERO : item.getSubtotal(),
                    when,
                    com.hyperlocalmart.payment.settlement.SettlementPieceCount.forCandidateView(item)));
        }
        return lines;
    }

    private static BigDecimal platformFees(List<SettlementCandidateView.Item> items) {
        return items.stream()
                .map(item -> money(item.getPlatformFee()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal parlourFees(List<SettlementCandidateView.Item> items) {
        return items.stream()
                .map(item -> money(item.getParlourPaymentFee()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal codFees(List<SettlementCandidateView.Item> items) {
        return items.stream()
                .map(item -> money(item.getCodFee()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal labourCommissions(List<SettlementCandidateView.Item> items) {
        return items.stream()
                .map(item -> money(item.getLabourCommissionAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal membershipFees(List<SettlementCandidateView.Item> items) {
        return items.stream()
                .map(item -> money(item.getMembershipFee()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static String cashNote(List<SettlementCandidateView.Item> items) {
        boolean declared = items.stream().anyMatch(item -> "DECLARED_TO_VENDOR".equals(item.getCodCashLocation()));
        boolean confirmed = items.stream().anyMatch(item -> "WITH_VENDOR".equals(item.getCodCashLocation()));
        if (confirmed && declared) {
            return "cash with shop";
        }
        if (declared) {
            return "cash declared to shop";
        }
        if (confirmed) {
            return "cash with shop";
        }
        return "shop holds buyer cash";
    }

    private static String bagsDetail(List<SettlementCandidateView.Item> items, String extra) {
        BigDecimal gross = items.stream()
                .map(OpenAccountsService::rowGoodsOrRemittance)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        String bags = items.size() == 1 ? "1 bag" : items.size() + " bags";
        StringBuilder text = new StringBuilder(bags).append(" · goods ").append(inr(gross));
        if (extra != null && !extra.isBlank()) {
            text.append(" · ").append(extra);
        }
        String orders = orderNumbers(items);
        if (!orders.isBlank()) {
            text.append(" · ").append(orders);
        }
        return text.toString();
    }

    private static String orderNumbers(List<SettlementCandidateView.Item> items) {
        List<String> numbers = items.stream()
                .map(SettlementCandidateView.Item::getOrderNumber)
                .filter(number -> number != null && !number.isBlank())
                .distinct()
                .limit(3)
                .toList();
        long extra = items.stream()
                .map(SettlementCandidateView.Item::getOrderNumber)
                .filter(number -> number != null && !number.isBlank())
                .distinct()
                .count() - numbers.size();
        String joined = String.join(", ", numbers);
        if (extra > 0) {
            joined = joined + " +" + extra;
        }
        return joined;
    }

    private static String deliveryOrders(List<DeliverySettlementCandidateView.Item> items) {
        List<String> numbers = items.stream()
                .map(DeliverySettlementCandidateView.Item::getOrderNumber)
                .filter(number -> number != null && !number.isBlank())
                .distinct()
                .limit(3)
                .toList();
        long extra = items.stream()
                .map(DeliverySettlementCandidateView.Item::getOrderNumber)
                .filter(number -> number != null && !number.isBlank())
                .distinct()
                .count() - numbers.size();
        String joined = String.join(", ", numbers);
        if (extra > 0) {
            joined = joined + " +" + extra;
        }
        return joined;
    }

    private static String firstOrder(List<SettlementCandidateView.Item> items) {
        if (items.size() != 1) {
            return null;
        }
        String number = items.get(0).getOrderNumber();
        return number == null || number.isBlank() ? null : number;
    }

    private static LocalDate periodStart(List<SettlementCandidateView.Item> items, LocalDate fallback) {
        return items.stream()
                .map(item -> istDay(item.getDeliveredAt() != null ? item.getDeliveredAt() : item.getPlacedAt()))
                .filter(day -> day != null)
                .min(LocalDate::compareTo)
                .orElse(fallback);
    }

    /**
     * Open-work rows use the scan window end (usually today IST), like vendor Payouts date presets,
     * not only the latest bag delivery day in the bundle.
     */
    private static LocalDate periodEnd(List<SettlementCandidateView.Item> items, LocalDate scanEnd) {
        LocalDate latest = items.stream()
                .map(item -> istDay(item.getDeliveredAt() != null ? item.getDeliveredAt() : item.getPlacedAt()))
                .filter(day -> day != null)
                .max(LocalDate::compareTo)
                .orElse(null);
        return periodEndThroughScan(latest, scanEnd);
    }

    private static LocalDate periodEndThroughScan(LocalDate latestInItems, LocalDate scanEnd) {
        if (latestInItems == null) {
            return scanEnd;
        }
        if (scanEnd != null && scanEnd.isAfter(latestInItems)) {
            return scanEnd;
        }
        return latestInItems;
    }

    /** India FY start (Apr–Mar), same default window as vendor Payouts / Reports. */
    private static LocalDate indiaFinancialYearStart(LocalDate asOf) {
        int fyYear = asOf.getMonthValue() >= 4 ? asOf.getYear() : asOf.getYear() - 1;
        return LocalDate.of(fyYear, 4, 1);
    }

    private static LocalDate istDay(Instant instant) {
        return instant == null ? null : instant.atZone(IST).toLocalDate();
    }

    private static boolean allDiagnosticsBookings(List<SettlementCandidateView.Item> items) {
        if (items == null || items.isEmpty()) {
            return false;
        }
        return items.stream().allMatch(OpenAccountsService::diagnosticsBooking);
    }

    private static boolean diagnosticsBooking(SettlementCandidateView.Item item) {
        String orderNumber = item.getOrderNumber();
        return orderNumber != null && orderNumber.startsWith("DX");
    }

    private static boolean homeServiceBooking(SettlementCandidateView.Item item) {
        String orderNumber = item.getOrderNumber();
        return orderNumber != null && orderNumber.startsWith("HS");
    }

    private static BigDecimal money(BigDecimal raw) {
        if (raw == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return raw.setScale(2, RoundingMode.HALF_UP);
    }

    private static String inr(BigDecimal amount) {
        return "₹" + money(amount).toPlainString();
    }

    private static UUID uuid(Object raw) {
        if (raw == null) {
            return null;
        }
        if (raw instanceof UUID id) {
            return id;
        }
        String text = raw.toString().trim();
        if (text.isEmpty()) {
            return null;
        }
        return UUID.fromString(text);
    }

    private static BigDecimal feePart(BigDecimal value) {
        if (value == null || value.signum() <= 0) {
            return null;
        }
        return money(value);
    }

    private static boolean isUpiPaidItem(SettlementCandidateView.Item item) {
        if (item.getOnlineRemittanceAmount() != null && item.getOnlineRemittanceAmount().signum() > 0) {
            return true;
        }
        return item.getPaymentMethod() != null && "ONLINE".equalsIgnoreCase(item.getPaymentMethod());
    }

    /**
     * Glam hybrid UPI rows: {@code subtotal} and {@code onlineRemittanceAmount} both equal SUCCESS UPI held.
     */
    private static BigDecimal rowGoodsOrRemittance(SettlementCandidateView.Item item) {
        if (item.getOnlineRemittanceAmount() != null && item.getOnlineRemittanceAmount().signum() > 0) {
            return money(item.getOnlineRemittanceAmount());
        }
        return money(item.getSubtotal());
    }

    private static BigDecimal buyerUpiTotal(SettlementCandidateView.Item item) {
        if (homeServiceBooking(item)) {
            if (item.getBuyerPayableTotal() != null && item.getBuyerPayableTotal().signum() > 0) {
                return money(item.getBuyerPayableTotal());
            }
            if (item.getOnlineRemittanceAmount() != null && item.getOnlineRemittanceAmount().signum() > 0) {
                return money(item.getOnlineRemittanceAmount())
                        .add(money(item.getPlatformFee()))
                        .add(money(item.getCodFee()));
            }
        }
        if (item.getOnlineRemittanceAmount() != null && item.getOnlineRemittanceAmount().signum() > 0) {
            return money(item.getOnlineRemittanceAmount());
        }
        return money(item.getSubtotal())
                .add(money(item.getPlatformFee()))
                .add(money(item.getParlourPaymentFee()))
                .add(money(item.getMembershipFee()))
                .add(money(item.getCodFee()))
                .subtract(money(item.getStoreCreditApplied()))
                .max(BigDecimal.ZERO);
    }

    private static BigDecimal sumUpiBuyerPaid(List<SettlementCandidateView.Item> items) {
        return items.stream()
                .map(OpenAccountsService::buyerUpiTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** Goods subtotal on shop-held COD bags — cash the vendor already has. */
    private static BigDecimal shopCodGoodsHeld(List<SettlementCandidateView.Item> items) {
        return items.stream()
                .map(item -> money(item.getSubtotal()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static Line line(
            UUID townId,
            String party,
            UUID partyId,
            String partyName,
            String action,
            String what,
            String detail,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal amount,
            int itemCount,
            String reference,
            BigDecimal commission) {
        return line(townId, party, partyId, partyName, action, what, detail, periodStart, periodEnd, amount,
                itemCount, reference, commission, null, null, null, null, null, null, null);
    }

    private static Line line(
            UUID townId,
            String party,
            UUID partyId,
            String partyName,
            String action,
            String what,
            String detail,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal amount,
            int itemCount,
            String reference,
            BigDecimal commission,
            BigDecimal platformFee,
            BigDecimal codFee,
            BigDecimal membershipFee,
            BigDecimal penalty) {
        return line(townId, party, partyId, partyName, action, what, detail, periodStart, periodEnd, amount,
                itemCount, reference, commission, platformFee, codFee, membershipFee, penalty, null, null, null);
    }

    private static Line line(
            UUID townId,
            String party,
            UUID partyId,
            String partyName,
            String action,
            String what,
            String detail,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal amount,
            int itemCount,
            String reference,
            BigDecimal commission,
            BigDecimal platformFee,
            BigDecimal codFee,
            BigDecimal membershipFee,
            BigDecimal penalty,
            BigDecimal upiAppReceived,
            Integer upiOrderCount,
            BigDecimal shopCodCash) {
        return line(townId, party, partyId, partyName, action, what, detail, periodStart, periodEnd, amount,
                itemCount, reference, commission, platformFee, codFee, membershipFee, penalty, upiAppReceived,
                upiOrderCount, shopCodCash, null);
    }

    private static Line line(
            UUID townId,
            String party,
            UUID partyId,
            String partyName,
            String action,
            String what,
            String detail,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal amount,
            int itemCount,
            String reference,
            BigDecimal commission,
            BigDecimal platformFee,
            BigDecimal codFee,
            BigDecimal membershipFee,
            BigDecimal penalty,
            BigDecimal upiAppReceived,
            Integer upiOrderCount,
            BigDecimal shopCodCash,
            String partyPhone) {
        return new Line(townId, party, partyId, partyName, action, what, detail,
                periodStart, periodEnd, amount, itemCount, reference, commission,
                platformFee, codFee, membershipFee, penalty, upiAppReceived, upiOrderCount, shopCodCash, partyPhone);
    }

    public record Line(
            UUID townId,
            String party,
            UUID partyId,
            String partyName,
            String action,
            String what,
            String detail,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal amount,
            int itemCount,
            String reference,
            BigDecimal commission,
            BigDecimal platformFee,
            BigDecimal codFee,
            BigDecimal membershipFee,
            BigDecimal penalty,
            BigDecimal upiAppReceived,
            Integer upiOrderCount,
            BigDecimal shopCodCash,
            String partyPhone) {
    }

    public static Line driverSecurityDepositRefundLine(
            UUID townId,
            UUID driverUserId,
            String driverName,
            LocalDate day,
            BigDecimal amount,
            String refundRequestId,
            String detail) {
        return line(
                townId,
                "DRIVER",
                driverUserId,
                driverName,
                "PAY",
                "Driver security deposit refund",
                detail,
                day,
                day,
                amount,
                1,
                refundRequestId,
                null);
    }

    public static Line technicianSecurityDepositRefundLine(
            UUID townId,
            UUID technicianUserId,
            String technicianName,
            LocalDate day,
            BigDecimal amount,
            String refundRequestId,
            String detail) {
        return line(
                townId,
                "TECHNICIAN",
                technicianUserId,
                technicianName,
                "PAY",
                "Technician security deposit refund",
                detail,
                day,
                day,
                amount,
                1,
                refundRequestId,
                null);
    }

    public static Line driverHireTripFeeLine(
            UUID townId,
            UUID driverUserId,
            String driverName,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal amount,
            int tripCount,
            String reference,
            String detail) {
        return line(
                townId,
                "DRIVER",
                driverUserId,
                driverName,
                "SEND_BILL",
                "Hire driver trip fee — send bill",
                detail,
                periodStart,
                periodEnd,
                amount,
                tripCount,
                reference,
                null);
    }

    public TownDuesLineBreakdownResponse vendorLineBreakdown(
            UUID townId,
            UUID vendorId,
            String action,
            String reference,
            LocalDate start,
            LocalDate end) {
        SettlementCandidateView view = settlementService.listCandidates(townId, vendorId, start, end);
        List<SettlementCandidateView.Item> items = view.getItems() == null ? List.of() : view.getItems();
        List<SettlementCandidateView.Item> goodsOpen =
                items.stream().filter(item -> !item.isAlreadySettled()).toList();
        List<SettlementCandidateView.Item> riderPassOpen = items.stream()
                .filter(OpenAccountsService::eligibleRiderPassThroughPay)
                .filter(item -> !item.isRiderPassThroughSettled())
                .toList();
        List<SettlementCandidateView.Item> riderCodLedger = riderCodLedgerPending(vendorId, items);
        List<SettlementCandidateView.Item> hsOpen =
                goodsOpen.stream().filter(OpenAccountsService::homeServiceBooking).toList();
        if (!hsOpen.isEmpty()) {
            List<SettlementCandidateView.Item> collect = hsOpen.stream()
                    .filter(item -> SettlementService.vendorHoldsBuyerCash(
                            item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation()))
                    .toList();
            List<SettlementCandidateView.Item> pay = hsOpen.stream()
                    .filter(item -> !SettlementService.vendorHoldsBuyerCash(
                            item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation()))
                    .toList();
            if ("SEND_BILL".equalsIgnoreCase(action)) {
                return breakdownFromBags(collect);
            }
            if ("PAY".equalsIgnoreCase(action)) {
                return breakdownFromBags(pay);
            }
        }
        goodsOpen = goodsOpen.stream().filter(item -> !homeServiceBooking(item)).toList();
        if ("VENDOR_DELIVERY_PARTNER".equals(reference)) {
            return breakdownFromBags(riderPassOpen);
        }
        if ("VENDOR_DELIVERY_PARTNER_COD".equals(reference)) {
            return breakdownFromBags(riderCodLedger);
        }
        List<SettlementCandidateView.Item> collect = goodsOpen.stream()
                .filter(item -> SettlementService.vendorHoldsBuyerCash(
                        item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation()))
                .toList();
        List<SettlementCandidateView.Item> pay = goodsOpen.stream()
                .filter(item -> !SettlementService.vendorHoldsBuyerCash(
                        item.isVendorAgentDelivery(), item.getPaymentMethod(), item.getCodCashLocation()))
                .toList();
        if ("SEND_BILL".equalsIgnoreCase(action)) {
            return breakdownFromBags(collect);
        }
        if ("PAY".equalsIgnoreCase(action) || "INFO".equalsIgnoreCase(action)) {
            return breakdownFromBags(pay);
        }
        return TownDuesLineBreakdownResponse.builder()
                .summary("No open bags match this row.")
                .build();
    }

    public TownDuesLineBreakdownResponse deliveryLineBreakdown(
            UUID townId, SettlementPayeeType payeeType, UUID payeeId, LocalDate start, LocalDate end) {
        DeliverySettlementCandidateView view =
                deliverySettlementService.listCandidates(townId, payeeType, payeeId, start, end);
        List<DeliverySettlementCandidateView.Item> open = view.getItems() == null
                ? List.of()
                : view.getItems().stream()
                        .filter(item -> !item.isAlreadySettled())
                        .filter(item -> item.getSkipReason() == null || item.getSkipReason().isBlank())
                        .filter(item -> item.getAmount() != null && item.getAmount().signum() > 0)
                        .toList();
        if (open.isEmpty()) {
            return TownDuesLineBreakdownResponse.builder()
                    .summary("No delivery fee orders on this row.")
                    .build();
        }
        List<TownDuesLineBreakdownResponse.Item> mapped = open.stream()
                .map(OpenAccountsService::toDeliveryBreakdown)
                .toList();
        return TownDuesLineBreakdownResponse.builder()
                .summary(open.size() == 1 ? "1 delivery order" : open.size() + " delivery orders")
                .items(mapped)
                .build();
    }

    private static TownDuesLineBreakdownResponse breakdownFromBags(List<SettlementCandidateView.Item> bags) {
        if (bags == null || bags.isEmpty()) {
            return TownDuesLineBreakdownResponse.builder()
                    .summary("No bags on this row.")
                    .build();
        }
        List<TownDuesLineBreakdownResponse.Item> mapped =
                bags.stream().map(OpenAccountsService::toBagBreakdown).toList();
        return TownDuesLineBreakdownResponse.builder()
                .summary(bags.size() == 1 ? "1 bag / order" : bags.size() + " bags / orders")
                .items(mapped)
                .build();
    }

    private static TownDuesLineBreakdownResponse.Item toBagBreakdown(SettlementCandidateView.Item item) {
        return TownDuesLineBreakdownResponse.Item.builder()
                .orderNumber(item.getOrderNumber())
                .subOrderNumber(item.getSubOrderNumber())
                .paymentMethod(item.getPaymentMethod())
                .deliveredAt(item.getDeliveredAt())
                .goodsAmount(rowGoodsOrRemittance(item))
                .platformFee(feePart(item.getPlatformFee()))
                .codFee(feePart(item.getCodFee()))
                .membershipFee(feePart(item.getMembershipFee()))
                .parlourPaymentFee(feePart(item.getParlourPaymentFee()))
                .onlineRemittanceAmount(feePart(item.getOnlineRemittanceAmount()))
                .labourCommissionAmount(feePart(item.getLabourCommissionAmount()))
                .shopRiderPayAmount(feePart(item.getShopRiderPayAmount()))
                .buyerDeliveryFee(feePart(item.getBuyerDeliveryFee()))
                .build();
    }

    private static TownDuesLineBreakdownResponse.Item toDeliveryBreakdown(
            DeliverySettlementCandidateView.Item item) {
        return TownDuesLineBreakdownResponse.Item.builder()
                .orderNumber(item.getOrderNumber())
                .deliveredAt(item.getDeliveredAt())
                .deliveryPayoutAmount(money(item.getAmount()))
                .build();
    }
}
