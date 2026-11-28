package com.hyperlocalmart.media.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.common.security.PlatformAdminRoles;
import com.hyperlocalmart.media.config.MediaProperties;
import com.hyperlocalmart.media.dto.MediaContent;
import com.hyperlocalmart.media.dto.MediaUploadResponse;
import com.hyperlocalmart.media.entity.MediaFile;
import com.hyperlocalmart.media.repository.MediaFileRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Optional;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MediaService {

    private static final long MAX_BYTES = 5L * 1024 * 1024;
    private static final long MAX_REPORT_BYTES = 10L * 1024 * 1024;
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif"
    );
    private static final Set<String> REPORT_CONTENT_TYPES = Set.of(
            "image/jpeg",
            "image/png",
            "image/webp",
            "application/pdf"
    );
    private static final Map<String, String> EXTENSIONS = Map.of(
            "image/jpeg", "jpg",
            "image/png", "png",
            "image/webp", "webp",
            "image/gif", "gif",
            "application/pdf", "pdf"
    );

    private final MediaFileRepository mediaFileRepository;
    private final MediaProperties mediaProperties;

    @Transactional
    public MediaUploadResponse upload(MultipartFile file, String context, UUID userId) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "File is required");
        }
        if (!StringUtils.hasText(context)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Context is required");
        }

        String contextUpper = context.trim().toUpperCase(Locale.ROOT);
        boolean reportUpload = "DIAGNOSTICS_REPORT".equals(contextUpper);
        String contentType = normalizeContentType(file.getContentType());
        Set<String> allowed = reportUpload ? REPORT_CONTENT_TYPES : ALLOWED_CONTENT_TYPES;
        if (!allowed.contains(contentType)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, reportUpload
                    ? "Report files must be PDF, JPEG, or PNG"
                    : "Only jpeg, png, webp, and gif images are allowed");
        }
        long maxBytes = reportUpload ? MAX_REPORT_BYTES : MAX_BYTES;
        if (file.getSize() > maxBytes) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    reportUpload ? "Report file exceeds max size of 10MB" : "File exceeds max size of 5MB");
        }

        byte[] header;
        try (InputStream headerStream = file.getInputStream()) {
            header = ImageFileSignatures.readHeader(headerStream, 16);
        } catch (IOException e) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Could not read uploaded file");
        }
        if ("application/pdf".equals(contentType)) {
            if (header.length < 5 || header[0] != '%' || header[1] != 'P' || header[2] != 'D' || header[3] != 'F') {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "File content does not match a PDF");
            }
        } else if (!ImageFileSignatures.matchesDeclaredType(contentType, header)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "File content does not match a supported image type");
        }

        UUID id = UUID.randomUUID();
        String extension = EXTENSIONS.get(contentType);
        Path storageRoot = Path.of(mediaProperties.getStorageDir()).toAbsolutePath().normalize();
        Path target = storageRoot.resolve(id + "." + extension);

        try {
            Files.createDirectories(storageRoot);
            file.transferTo(target);
        } catch (IOException e) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Failed to store media file");
        }

        String publicUrl = "/api/v1/media/" + id + "/content";
        MediaFile mediaFile = MediaFile.builder()
                .id(id)
                .originalName(file.getOriginalFilename() != null ? file.getOriginalFilename() : id + "." + extension)
                .contentType(contentType)
                .sizeBytes(file.getSize())
                .storagePath(target.toString())
                .context(context.trim().toUpperCase(Locale.ROOT))
                .ownerUserId(userId)
                .publicUrl(publicUrl)
                .scanStatus("CLEAN")
                .build();

        mediaFileRepository.saveAndFlush(mediaFile);

        return new MediaUploadResponse(mediaFile.getId(), mediaFile.getPublicUrl(),
                mediaFile.getContentType(), mediaFile.getScanStatus());
    }

    @Transactional(readOnly = true)
    public MediaMeta meta(UUID id) {
        MediaFile mediaFile = mediaFileRepository.findById(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Media file not found"));
        return new MediaMeta(
                mediaFile.getId(),
                mediaFile.getOwnerUserId(),
                mediaFile.getContext(),
                mediaFile.getContentType());
    }

    /**
     * Deletes exactly one media row and its stored file. Other orders' photos are different ids.
     */
    @Transactional
    public void deleteOne(UUID id) {
        Optional<MediaFile> found = mediaFileRepository.findById(id);
        if (found.isEmpty()) {
            return;
        }
        MediaFile mediaFile = found.get();
        try {
            Files.deleteIfExists(Path.of(mediaFile.getStoragePath()));
        } catch (IOException e) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Failed to delete media file");
        }
        mediaFileRepository.delete(mediaFile);
    }

    @Transactional(readOnly = true)
    public MediaContent loadContent(UUID id) {
        return loadContent(id, null, null);
    }

    @Transactional(readOnly = true)
    public MediaContent loadContent(UUID id, UUID viewerUserId, java.util.Collection<String> viewerRoles) {
        MediaFile mediaFile = mediaFileRepository.findById(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Media file not found"));
        if ("HIRE_DRIVER_KYC".equalsIgnoreCase(mediaFile.getContext())) {
            boolean staff = viewerRoles != null && PlatformAdminRoles.isPlatformStaff(viewerRoles);
            boolean owner = viewerUserId != null && viewerUserId.equals(mediaFile.getOwnerUserId());
            if (!staff && !owner) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "KYC document access denied");
            }
        }
        try {
            byte[] bytes = Files.readAllBytes(Path.of(mediaFile.getStoragePath()));
            return new MediaContent(bytes, mediaFile.getContentType());
        } catch (IOException e) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Failed to read media file");
        }
    }

    private static String normalizeContentType(String contentType) {
        if (!StringUtils.hasText(contentType)) {
            return "";
        }
        String normalized = contentType.trim().toLowerCase(Locale.ROOT);
        int semicolon = normalized.indexOf(';');
        if (semicolon >= 0) {
            normalized = normalized.substring(0, semicolon).trim();
        }
        if ("image/jpg".equals(normalized)) {
            return "image/jpeg";
        }
        return normalized;
    }

    public record MediaMeta(UUID id, UUID ownerUserId, String context, String contentType) {
    }
}
