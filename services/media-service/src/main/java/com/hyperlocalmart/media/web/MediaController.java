package com.hyperlocalmart.media.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.media.dto.MediaContent;
import com.hyperlocalmart.media.dto.MediaUploadResponse;
import com.hyperlocalmart.media.security.AuthUserPrincipal;
import com.hyperlocalmart.common.security.PlatformAdminRoles;
import com.hyperlocalmart.media.service.MediaService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/v1/media")
@RequiredArgsConstructor
public class MediaController {

    private final MediaService mediaService;

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<MediaUploadResponse>> upload(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "context", defaultValue = "CATALOG_PRODUCT") String context,
            HttpServletRequest httpRequest) {
        requireUploader(principal, context);
        if (principal.getRoles().contains("BUYER")
                && !principal.getRoles().contains("HIRE_DRIVER")
                && !principal.getRoles().contains("VENDOR")
                && !PlatformAdminRoles.isPlatformStaff(principal.getRoles())
                && !"LAUNDRY_ITEM".equalsIgnoreCase(context)
                && !"BEAUTY_REFERENCE".equalsIgnoreCase(context)
                && !"BEAUTY_WORK".equalsIgnoreCase(context)
                && !"HIRE_DRIVER_KYC".equalsIgnoreCase(context)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Customers can upload laundry or beauty reference photos only");
        }
        if ("HIRE_DRIVER_KYC".equalsIgnoreCase(context)
                && !principal.getRoles().contains("HIRE_DRIVER")
                && !PlatformAdminRoles.isPlatformStaff(principal.getRoles())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Hire-driver KYC upload requires driver account");
        }
        MediaUploadResponse uploaded = mediaService.upload(file, context, principal.getUserId());
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponses.ok(httpRequest, uploaded));
    }

    @GetMapping("/{id}/content")
    public ResponseEntity<byte[]> content(
            @PathVariable UUID id,
            @AuthenticationPrincipal AuthUserPrincipal principal) {
        UUID viewerId = principal == null ? null : principal.getUserId();
        java.util.List<String> roles = principal == null ? null : principal.getRoles();
        MediaContent media = mediaService.loadContent(id, viewerId, roles);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(media.contentType()))
                .cacheControl(CacheControl.maxAge(7, TimeUnit.DAYS).cachePublic())
                .body(media.bytes());
    }

    private void requireUploader(AuthUserPrincipal principal, String context) {
        if (principal == null || principal.getRoles() == null) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Authentication required");
        }
        boolean staff = PlatformAdminRoles.isPlatformStaff(principal.getRoles())
                || principal.getRoles().contains("VENDOR");
        String ctx = context == null ? "" : context;
        boolean buyerUpload = ("LAUNDRY_ITEM".equalsIgnoreCase(ctx) || "BEAUTY_REFERENCE".equalsIgnoreCase(ctx))
                && principal.getRoles().contains("BUYER");
        boolean hireDriverKyc = "HIRE_DRIVER_KYC".equalsIgnoreCase(ctx)
                && principal.getRoles().contains("HIRE_DRIVER");
        if (!staff && !buyerUpload && !hireDriverKyc) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Not allowed to upload this file");
        }
    }
}
