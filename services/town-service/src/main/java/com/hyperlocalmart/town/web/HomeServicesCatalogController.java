package com.hyperlocalmart.town.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.town.service.HomeServicesCatalogService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class HomeServicesCatalogController {

    private final HomeServicesCatalogService catalogService;

    @GetMapping("/api/v1/admin/home-services/catalog")
    public ResponseEntity<ApiResponse<Map<String, Object>>> appCatalog(HttpServletRequest request) {
        AdminAuth.requirePlatformStaff(request);
        return ResponseEntity.ok(ApiResponses.ok(request, catalogService.appCatalog()));
    }

    @PutMapping("/api/v1/admin/home-services/catalog")
    public ResponseEntity<ApiResponse<Map<String, Object>>> saveAppCatalog(
            @RequestBody SaveRequest body,
            HttpServletRequest request) {
        AdminAuth.requirePlatformWrite(request);
        return ResponseEntity.ok(ApiResponses.ok(
                request, catalogService.saveAppCatalog(body.items(), AdminAuth.requireUserId(request))));
    }

    @PostMapping("/api/v1/admin/home-services/catalog/categories")
    public ResponseEntity<ApiResponse<Map<String, Object>>> addCategory(
            @RequestBody AddCategoryRequest body,
            HttpServletRequest request) {
        AdminAuth.requirePlatformWrite(request);
        return ResponseEntity.ok(ApiResponses.ok(
                request,
                catalogService.addCategory(body.getName(), body.getSkillCode(), AdminAuth.requireUserId(request))));
    }

    @PostMapping("/api/v1/admin/home-services/catalog/jobs")
    public ResponseEntity<ApiResponse<Map<String, Object>>> addJob(
            @RequestBody AddJobRequest body,
            HttpServletRequest request) {
        AdminAuth.requirePlatformWrite(request);
        return ResponseEntity.ok(ApiResponses.ok(
                request,
                catalogService.addJob(
                        body.getCategoryCode(),
                        body.getName(),
                        body.getPrice(),
                        body.getDurationMinutes(),
                        AdminAuth.requireUserId(request))));
    }

    @PostMapping("/api/v1/admin/home-services/catalog/jobs/{jobCode}/options")
    public ResponseEntity<ApiResponse<Map<String, Object>>> addOption(
            @PathVariable String jobCode,
            @RequestBody AddOptionRequest body,
            HttpServletRequest request) {
        AdminAuth.requirePlatformWrite(request);
        return ResponseEntity.ok(ApiResponses.ok(
                request,
                catalogService.addOption(jobCode, body.getName(), body.getPrice(), AdminAuth.requireUserId(request))));
    }

    @PostMapping("/api/v1/admin/home-services/catalog/jobs/{jobCode}/rate-card")
    public ResponseEntity<ApiResponse<Map<String, Object>>> addRateLine(
            @PathVariable String jobCode,
            @RequestBody AddRateLineRequest body,
            HttpServletRequest request) {
        AdminAuth.requirePlatformWrite(request);
        return ResponseEntity.ok(ApiResponses.ok(
                request,
                catalogService.addRateLine(
                        jobCode, body.getName(), body.getPrice(), body.getKind(), AdminAuth.requireUserId(request))));
    }

    @DeleteMapping("/api/v1/admin/home-services/catalog/rows/{code}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteRow(
            @PathVariable String code,
            HttpServletRequest request) {
        AdminAuth.requirePlatformWrite(request);
        return ResponseEntity.ok(ApiResponses.ok(
                request, catalogService.deleteRow(code, AdminAuth.requireUserId(request))));
    }

    @GetMapping("/api/v1/admin/home-services/towns/{townId}/catalog")
    public ResponseEntity<ApiResponse<Map<String, Object>>> townCatalog(
            @PathVariable UUID townId,
            HttpServletRequest request) {
        AdminAuth.requirePlatformStaff(request);
        return ResponseEntity.ok(ApiResponses.ok(request, catalogService.townCatalog(townId)));
    }

    @PutMapping("/api/v1/admin/home-services/towns/{townId}/catalog")
    public ResponseEntity<ApiResponse<Map<String, Object>>> saveTownCatalog(
            @PathVariable UUID townId,
            @RequestBody SaveRequest body,
            HttpServletRequest request) {
        AdminAuth.requirePlatformWrite(request);
        return ResponseEntity.ok(ApiResponses.ok(
                request,
                catalogService.saveTownOverrides(townId, body.items(), AdminAuth.requireUserId(request))));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/home-services/catalog")
    public ResponseEntity<ApiResponse<Map<String, Object>>> internalCatalog(
            @PathVariable UUID townId,
            HttpServletRequest request) {
        return ResponseEntity.ok(ApiResponses.ok(request, catalogService.resolvedBuyerCatalog(townId)));
    }

    @Data
    public static class SaveRequest {
        private List<Item> items = new ArrayList<>();

        List<HomeServicesCatalogService.PriceItem> items() {
            List<HomeServicesCatalogService.PriceItem> out = new ArrayList<>();
            if (items == null) {
                return out;
            }
            for (Item item : items) {
                if (item == null) {
                    continue;
                }
                out.add(new HomeServicesCatalogService.PriceItem(
                        item.getCode(), item.getPrice(), item.getEnabled(), item.isInherit()));
            }
            return out;
        }
    }

    @Data
    public static class Item {
        private String code;
        private BigDecimal price;
        private Boolean enabled;
        private boolean inherit;
    }

    @Data
    public static class AddCategoryRequest {
        private String name;
        private String skillCode;
    }

    @Data
    public static class AddJobRequest {
        private String categoryCode;
        private String name;
        private BigDecimal price;
        private Integer durationMinutes;
    }

    @Data
    public static class AddOptionRequest {
        private String name;
        private BigDecimal price;
    }

    @Data
    public static class AddRateLineRequest {
        private String name;
        private BigDecimal price;
        private String kind;
    }
}
