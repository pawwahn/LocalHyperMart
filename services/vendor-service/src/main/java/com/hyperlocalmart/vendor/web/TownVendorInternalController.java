package com.hyperlocalmart.vendor.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.vendor.repository.VendorRepository;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class TownVendorInternalController {

    private final VendorRepository vendorRepository;

    @GetMapping("/api/v1/internal/towns/{townId}/vendors/count")
    public ResponseEntity<ApiResponse<Map<String, Long>>> countVendorsInTown(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        long count = vendorRepository.countByTownId(townId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of("count", count)));
    }
}