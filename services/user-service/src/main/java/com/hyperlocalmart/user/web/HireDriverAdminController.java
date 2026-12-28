package com.hyperlocalmart.user.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.security.PlatformAdminAuth;
import com.hyperlocalmart.user.dto.request.HireDriverModerationRequest;
import com.hyperlocalmart.user.dto.response.HireDriverProfileResponse;
import com.hyperlocalmart.user.dto.response.HireDriverTownRequestResponse;
import com.hyperlocalmart.user.security.AuthUserPrincipal;
import com.hyperlocalmart.user.service.HireDriverService;
import com.hyperlocalmart.user.service.HireDriverTownRequestService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/hire-drivers")
@RequiredArgsConstructor
public class HireDriverAdminController {

    private final HireDriverService hireDriverService;
    private final HireDriverTownRequestService townRequestService;

    @GetMapping("/town-requests")
    public ResponseEntity<ApiResponse<List<HireDriverTownRequestResponse>>> townRequests(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(required = false) String status,
            HttpServletRequest httpRequest) {
        PlatformAdminAuth.requireStaff(principal == null ? null : principal.getRoles());
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townRequestService.adminList(status)));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<HireDriverProfileResponse>>> list(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam(required = false) UUID townId,
            @RequestParam(required = false) String approvalStatus,
            HttpServletRequest httpRequest) {
        PlatformAdminAuth.requireStaff(principal == null ? null : principal.getRoles());
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, hireDriverService.adminList(townId, approvalStatus)));
    }

    @PostMapping("/{profileId}/moderate")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> moderate(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID profileId,
            @Valid @RequestBody HireDriverModerationRequest request,
            HttpServletRequest httpRequest) {
        PlatformAdminAuth.requireWrite(principal == null ? null : principal.getRoles());
        if (principal == null) {
            throw new com.hyperlocalmart.common.exception.BusinessException(
                    com.hyperlocalmart.common.exception.ErrorCode.UNAUTHORIZED, "Login required");
        }
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, hireDriverService.moderate(profileId, principal.getUserId(), request)));
    }

    @PostMapping("/{profileId}/deactivate")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> deactivate(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID profileId,
            HttpServletRequest httpRequest) {
        PlatformAdminAuth.requireWrite(principal == null ? null : principal.getRoles());
        requirePrincipal(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, hireDriverService.adminDeactivateAccount(profileId, principal.getUserId())));
    }

    @PostMapping("/{profileId}/activate")
    public ResponseEntity<ApiResponse<HireDriverProfileResponse>> activate(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID profileId,
            HttpServletRequest httpRequest) {
        PlatformAdminAuth.requireWrite(principal == null ? null : principal.getRoles());
        requirePrincipal(principal);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, hireDriverService.adminActivateAccount(profileId, principal.getUserId())));
    }

    @DeleteMapping("/{profileId}")
    public ResponseEntity<ApiResponse<Void>> delete(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID profileId,
            HttpServletRequest httpRequest) {
        PlatformAdminAuth.requireWrite(principal == null ? null : principal.getRoles());
        requirePrincipal(principal);
        hireDriverService.adminDeleteDriver(profileId, principal.getUserId());
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, "Driver removed", null));
    }

    private static void requirePrincipal(AuthUserPrincipal principal) {
        if (principal == null) {
            throw new com.hyperlocalmart.common.exception.BusinessException(
                    com.hyperlocalmart.common.exception.ErrorCode.UNAUTHORIZED, "Login required");
        }
    }
}