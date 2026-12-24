package com.hyperlocalmart.user.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.dto.request.CreateServiceTechnicianAdminRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianApprovalRequest;
import com.hyperlocalmart.user.dto.request.UpdateServiceTechnicianAdminRequest;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianProfileResponse;
import com.hyperlocalmart.user.security.AuthUserPrincipal;
import com.hyperlocalmart.user.security.ServiceTechnicianAdminAuth;
import com.hyperlocalmart.user.service.ServiceTechnicianService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/service-technicians")
@RequiredArgsConstructor
public class ServiceTechnicianAdminController {

    private final ServiceTechnicianService serviceTechnicianService;

    @PostMapping
    public ResponseEntity<ApiResponse<ServiceTechnicianProfileResponse>> create(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody CreateServiceTechnicianAdminRequest request,
            HttpServletRequest httpRequest) {
        ServiceTechnicianAdminAuth.requireSuperOrHubAdmin(principal == null ? null : principal.getRoles());
        UUID actorId = requireActor(principal);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(
                httpRequest, serviceTechnicianService.adminCreate(actorId, request)));
    }

    @PatchMapping("/{id}")
    public ResponseEntity<ApiResponse<ServiceTechnicianProfileResponse>> update(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateServiceTechnicianAdminRequest request,
            HttpServletRequest httpRequest) {
        ServiceTechnicianAdminAuth.requireSuperAdmin(principal == null ? null : principal.getRoles());
        UUID actorId = requireActor(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, serviceTechnicianService.adminUpdate(id, actorId, request)));
    }

    @PatchMapping("/{id}/approval")
    public ResponseEntity<ApiResponse<ServiceTechnicianProfileResponse>> approval(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody ServiceTechnicianApprovalRequest request,
            HttpServletRequest httpRequest) {
        ServiceTechnicianAdminAuth.requireSuperOrHubAdmin(principal == null ? null : principal.getRoles());
        UUID actorId = requireActor(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest,
                serviceTechnicianService.moderateApproval(
                        id, actorId, principal == null ? List.of() : principal.getRoles(), request)));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<ServiceTechnicianProfileResponse>>> list(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(required = false) UUID townId,
            HttpServletRequest httpRequest) {
        ServiceTechnicianAdminAuth.requireSuperOrHubAdmin(principal == null ? null : principal.getRoles());
        UUID actorId = principal == null ? null : principal.getUserId();
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest,
                serviceTechnicianService.adminList(
                        townId, actorId, principal == null ? List.of() : principal.getRoles())));
    }

    private static UUID requireActor(AuthUserPrincipal principal) {
        if (principal == null || principal.getUserId() == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Login required");
        }
        return principal.getUserId();
    }
}