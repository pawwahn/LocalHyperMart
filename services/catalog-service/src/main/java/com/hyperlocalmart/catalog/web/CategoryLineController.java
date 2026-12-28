package com.hyperlocalmart.catalog.web;

import com.hyperlocalmart.catalog.dto.request.CreateCategoryLineRequest;
import com.hyperlocalmart.catalog.dto.response.CategoryLineResponse;
import com.hyperlocalmart.catalog.security.AuthUserPrincipal;
import com.hyperlocalmart.catalog.security.PlatformAdminPrincipalAuth;
import com.hyperlocalmart.catalog.service.CategoryLineService;
import com.hyperlocalmart.common.api.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/catalog/category-lines")
@RequiredArgsConstructor
public class CategoryLineController {

    private final CategoryLineService categoryLineService;

    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, List<CategoryLineResponse>>>> listCategoryLines(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            HttpServletRequest httpRequest) {
        List<CategoryLineResponse> items = PlatformAdminPrincipalAuth.isPlatformStaff(principal)
                ? categoryLineService.listForAdmin()
                : categoryLineService.listActive();
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of("items", items)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<CategoryLineResponse>> createCategoryLine(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @Valid @RequestBody CreateCategoryLineRequest request,
            HttpServletRequest httpRequest) {
        PlatformAdminPrincipalAuth.requireWrite(principal);
        CategoryLineResponse created = categoryLineService.create(request, principal.getUserId());
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(httpRequest, created));
    }

    @PatchMapping("/{lineId}")
    public ResponseEntity<ApiResponse<CategoryLineResponse>> updateCategoryLine(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID lineId,
            @Valid @RequestBody CreateCategoryLineRequest request,
            HttpServletRequest httpRequest) {
        PlatformAdminPrincipalAuth.requireWrite(principal);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                categoryLineService.update(lineId, request, principal.getUserId())));
    }

    @DeleteMapping("/{lineId}")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> deleteCategoryLine(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID lineId,
            HttpServletRequest httpRequest) {
        PlatformAdminPrincipalAuth.requireWrite(principal);
        categoryLineService.delete(lineId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of("deleted", true)));
    }
}