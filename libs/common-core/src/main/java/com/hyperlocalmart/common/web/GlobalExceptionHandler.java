package com.hyperlocalmart.common.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.api.FieldErrorDetail;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.InvalidDataAccessResourceUsageException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.ResourceAccessException;

import java.time.Instant;
import java.util.List;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ApiResponse<Void>> handleBusiness(BusinessException ex, HttpServletRequest request) {
        return ResponseEntity.status(ex.getHttpStatus()).body(errorBody(ex.getErrorCode().name(), ex.getMessage(), request, null));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<List<FieldErrorDetail>>> handleValidation(
            MethodArgumentNotValidException ex, HttpServletRequest request) {
        List<FieldErrorDetail> errors = ex.getBindingResult().getFieldErrors().stream()
                .map(this::toFieldError)
                .toList();
        String message = errors.isEmpty()
                ? ErrorCode.VALIDATION_ERROR.getDefaultMessage()
                : errors.getFirst().getMessage();
        ApiResponse<List<FieldErrorDetail>> body = ApiResponse.<List<FieldErrorDetail>>builder()
                .success(false)
                .message(message)
                .data(errors)
                .timestamp(Instant.now())
                .correlationId(CorrelationIdFilter.getCorrelationId(request))
                .build();
        return ResponseEntity.badRequest().body(body);
    }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<ApiResponse<Void>> handleDataAccess(DataAccessException ex, HttpServletRequest request) {
        if (ex instanceof InvalidDataAccessResourceUsageException resourceEx) {
            return handleInvalidSql(resourceEx, request);
        }
        String raw = ex.getMostSpecificCause() != null ? ex.getMostSpecificCause().getMessage() : ex.getMessage();
        String message = ErrorCode.INTERNAL_ERROR.getDefaultMessage();
        if (raw != null) {
            String lower = raw.toLowerCase();
            if (lower.contains("hotel_photo_media_ids")) {
                message =
                        "Hotel photos need DB migration V34 — restart vendor-service (port 8083) so Flyway runs, then refresh";
            }
        }
        org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class)
                .error("Data access error on {} {}: {}", request.getMethod(), request.getRequestURI(), raw, ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(errorBody(ErrorCode.INTERNAL_ERROR.name(), message, request, null));
    }

    private ResponseEntity<ApiResponse<Void>> handleInvalidSql(
            InvalidDataAccessResourceUsageException ex, HttpServletRequest request) {
        String raw = ex.getMostSpecificCause() != null ? ex.getMostSpecificCause().getMessage() : ex.getMessage();
        String message = ErrorCode.INTERNAL_ERROR.getDefaultMessage();
        if (raw != null) {
            String lower = raw.toLowerCase();
            if (lower.contains("food_menu_categories") || lower.contains("food_menu_items")) {
                message = "Food menu tables missing — restart catalog-service with -Rebuild (Flyway V22+) or run start-dev -Rebuild";
            } else if (lower.contains("hotel_photo_media_ids")) {
                message =
                        "Hotel photos need DB migration V34 — restart vendor-service (port 8083) so Flyway runs, then refresh";
            } else if (lower.contains("work_photo_media_ids")) {
                message = "Glam work photos need migration V24 — restart vendor-service (port 8083), then refresh";
            } else if (lower.contains("wallet_applied_amount") && lower.contains("driver_hire_orders")) {
                message =
                        "Driver hire orders need DB migration V56 — restart order-service so Flyway runs, then refresh";
            } else if (lower.contains("driver_hire_order_ratings")) {
                message =
                        "Driver hire ratings need DB migration V60 — restart order-service so Flyway runs, then refresh";
            } else if (lower.contains("gross_collected_amount")
                    && lower.contains("hire_driver_security_deposit_refund")) {
                message =
                        "Driver security refund needs DB migration V42 — restart user-service so Flyway runs, then refresh";
            } else if (lower.contains("does not exist")) {
                message = "Database schema is out of date — restart affected services (Flyway migrations) or run the latest DB migrations";
            }
        }
        org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class)
                .error("SQL resource error on {} {}: {}", request.getMethod(), request.getRequestURI(), raw, ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(errorBody(ErrorCode.INTERNAL_ERROR.name(), message, request, null));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiResponse<Void>> handleDataIntegrity(
            DataIntegrityViolationException ex, HttpServletRequest request) {
        String raw = ex.getMostSpecificCause() != null ? ex.getMostSpecificCause().getMessage() : ex.getMessage();
        String message = "Could not save — check for duplicates or values that are too long";
        if (raw != null) {
            String lower = raw.toLowerCase();
            if (lower.contains("ux_categories_name_lower")) {
                message = "A category with this name already exists";
            } else if (lower.contains("towns_name_state_key") || lower.contains("(name, state)")) {
                message = "A town with this name already exists in this state";
            } else if (lower.contains("towns_town_code_state_code_key") || lower.contains("(town_code, state_code)")) {
                message = "Town code already exists for this state";
            } else if (lower.contains("uq_vendor_commercial_terms_open")
                    || lower.contains("vendor_commercial_terms")) {
                message = "Could not switch fee model — try again, or pick a Starts from date after the current plan";
            } else if (lower.contains("settlement_line_items") && lower.contains("order_id")) {
                message = "Could not save payout line — refresh and try again";
            } else if (lower.contains("uq_settlement_line_sub_order")
                    || lower.contains("settlement_line_items") && lower.contains("sub_order")) {
                message = "One or more orders are already on another payout";
            } else if (lower.contains("value too long") || lower.contains("22001")) {
                message = "A value is too long (town code and state code max 10 characters)";
            }
        }
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(errorBody(ErrorCode.CONFLICT.name(), message, request, null));
    }

    @ExceptionHandler(ResourceAccessException.class)
    public ResponseEntity<ApiResponse<Void>> handleResourceAccess(
            ResourceAccessException ex, HttpServletRequest request) {
        String detail = ex.getMessage() != null ? ex.getMessage() : "Upstream service unavailable";
        String message = detail.contains("timed out") || detail.contains("Timeout")
                ? "Upstream service timed out — try Refresh or restart order-service if Payouts stay empty"
                : "Could not reach a required service — try again shortly";
        org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class)
                .warn("Upstream I/O on {} {}: {}", request.getMethod(), request.getRequestURI(), detail);
        return ResponseEntity.status(HttpStatus.GATEWAY_TIMEOUT)
                .body(errorBody(ErrorCode.INTERNAL_ERROR.name(), message, request, null));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Void>> handleUnreadableJson(
            HttpMessageNotReadableException ex, HttpServletRequest request) {
        org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class)
                .warn("Unreadable JSON on {} {}: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
        return ResponseEntity.badRequest()
                .body(errorBody(ErrorCode.VALIDATION_ERROR.name(), "Invalid request body", request, null));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiResponse<Void>> handleIllegalArgument(
            IllegalArgumentException ex, HttpServletRequest request) {
        String raw = ex.getMessage() != null ? ex.getMessage() : ex.toString();
        String message = raw.toLowerCase().contains("vendorservicefor") || raw.toLowerCase().contains("service_for")
                ? "Vendor profile has an invalid lab/audience value — pick Private Lab or Hospital Lab and save again"
                : ErrorCode.INTERNAL_ERROR.getDefaultMessage();
        org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class)
                .error("Illegal argument on {} {}: {}", request.getMethod(), request.getRequestURI(), raw, ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(errorBody(ErrorCode.INTERNAL_ERROR.name(), message, request, null));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleGeneric(Exception ex, HttpServletRequest request) {
        org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class)
                .error("Unhandled error on {} {}: {}", request.getMethod(), request.getRequestURI(), ex.toString(), ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(errorBody(ErrorCode.INTERNAL_ERROR.name(), ErrorCode.INTERNAL_ERROR.getDefaultMessage(), request, null));
    }

    private FieldErrorDetail toFieldError(FieldError fieldError) {
        return FieldErrorDetail.builder()
                .field(fieldError.getField())
                .message(fieldError.getDefaultMessage())
                .build();
    }

    private ApiResponse<Void> errorBody(String errorCode, String message, HttpServletRequest request, Object data) {
        return ApiResponse.<Void>builder()
                .success(false)
                .message(message)
                .data(null)
                .timestamp(Instant.now())
                .correlationId(CorrelationIdFilter.getCorrelationId(request))
                .build();
    }
}
