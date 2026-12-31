package com.hyperlocalmart.user.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.user.dto.request.ApplyServiceTechnicianRatingAggregateRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianNoShowPenaltyRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianSecurityDepositCollectRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianSecurityDepositRefundPaidRequest;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianAvailableCard;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianNoShowPenaltyResponse;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianSecurityDepositRefundView;
import com.hyperlocalmart.user.service.ServiceTechnicianSecurityDepositRefundService;
import com.hyperlocalmart.user.service.ServiceTechnicianSecurityService;
import com.hyperlocalmart.user.service.ServiceTechnicianService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/internal/service-technicians")
@RequiredArgsConstructor
public class ServiceTechnicianInternalController {

    private final ServiceTechnicianService serviceTechnicianService;
    private final ServiceTechnicianSecurityService securityService;
    private final ServiceTechnicianSecurityDepositRefundService securityDepositRefundService;

    @GetMapping("/available")
    public ResponseEntity<ApiResponse<List<ServiceTechnicianAvailableCard>>> available(
            @RequestParam UUID townId,
            @RequestParam String skill,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, serviceTechnicianService.available(townId, skill)));
    }

    @GetMapping("/{userId}")
    public ResponseEntity<ApiResponse<ServiceTechnicianAvailableCard>> byUserId(
            @PathVariable UUID userId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, serviceTechnicianService.cardByUserId(userId)));
    }

    @PostMapping("/{userId}/rating-aggregate")
    public ResponseEntity<ApiResponse<Void>> ratingAggregate(
            @PathVariable UUID userId,
            @RequestBody ApplyServiceTechnicianRatingAggregateRequest request,
            HttpServletRequest httpRequest) {
        serviceTechnicianService.applyRatingAggregate(userId, request);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, null));
    }

    @PostMapping("/security-deposit/collect")
    public ResponseEntity<ApiResponse<Void>> securityDepositCollect(
            @Valid @RequestBody ServiceTechnicianSecurityDepositCollectRequest request,
            HttpServletRequest httpRequest) {
        securityService.creditDepositFromJoining(request);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, null));
    }

    @PostMapping("/security-deposit/no-show-penalty")
    public ResponseEntity<ApiResponse<ServiceTechnicianNoShowPenaltyResponse>> noShowPenalty(
            @Valid @RequestBody ServiceTechnicianNoShowPenaltyRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, securityService.applyNoShowPenalty(request)));
    }

    @GetMapping("/security-deposit/refund-requests")
    public ResponseEntity<ApiResponse<List<ServiceTechnicianSecurityDepositRefundView>>> securityDepositRefundRequests(
            @RequestParam(required = false) UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, securityDepositRefundService.listRequested(townId)));
    }

    @PostMapping("/security-deposit/refund-paid")
    public ResponseEntity<ApiResponse<ServiceTechnicianSecurityDepositRefundView>> securityDepositRefundPaid(
            @Valid @RequestBody ServiceTechnicianSecurityDepositRefundPaidRequest request,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(
                ApiResponses.ok(httpRequest, securityDepositRefundService.applyPaid(request)));
    }
}