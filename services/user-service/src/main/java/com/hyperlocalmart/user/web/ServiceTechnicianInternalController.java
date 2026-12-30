package com.hyperlocalmart.user.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianAvailableCard;
import com.hyperlocalmart.user.service.ServiceTechnicianService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import com.hyperlocalmart.user.dto.request.ApplyServiceTechnicianRatingAggregateRequest;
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
}