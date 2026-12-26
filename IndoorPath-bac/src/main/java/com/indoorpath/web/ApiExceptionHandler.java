package com.indoorpath.web;

import java.util.List;
import java.util.Objects;

import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.TypeMismatchException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ApiExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiResponse<Void>> validation(MethodArgumentNotValidException exception) {
        List<ApiResponse.Violation> violations = exception.getFieldErrors().stream()
                .map(ApiExceptionHandler::violation).distinct().limit(20).toList();
        return ResponseEntity.badRequest().body(ApiResponse.failure(ApiError.INVALID_REQUEST, violations));
    }

    private static ApiResponse.Violation violation(FieldError field) {
        // Map keys and rejected values can contain private input. Only report the top-level field.
        String name = field.getField().split("[.\\[]", 2)[0];
        String message = switch (Objects.toString(field.getCode(), "")) {
            case "NotNull", "NotEmpty", "NotBlank" -> "请填写这一项。";
            case "Min", "Max", "Positive", "PositiveOrZero" -> "数值超出范围。";
            case "Size" -> "长度或数量超出范围。";
            default -> "格式不正确。";
        };
        return new ApiResponse.Violation(name, message);
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiResponse<Void>> handle(Exception exception) {
        if (exception instanceof ErrorResponse webError) {
            HttpStatusCode status = webError.getStatusCode();
            HttpHeaders headers = new HttpHeaders();
            headers.putAll(webError.getHeaders());
            headers.setContentType(MediaType.APPLICATION_JSON);
            return new ResponseEntity<>(ApiResponse.failure(ApiError.forStatus(status.value())), headers, status);
        }
        ApiError error = switch (exception) {
            case ApiException known -> known.error();
            case HttpMessageNotReadableException ignored -> ApiError.INVALID_REQUEST;
            case TypeMismatchException ignored -> ApiError.INVALID_REQUEST;
            case ConstraintViolationException ignored -> ApiError.INVALID_REQUEST;
            case AccessDeniedException ignored -> ApiError.FORBIDDEN;
            case DuplicateKeyException ignored -> ApiError.CONFLICT;
            case DataAccessResourceFailureException ignored -> ApiError.UNAVAILABLE;
            default -> ApiError.INTERNAL_ERROR;
        };
        if (error.status().is5xxServerError()) {
            log.error("requestId={} exception={}", RequestTraceFilter.currentId(), exception.getClass().getName());
        }
        return ResponseEntity.status(error.status()).body(ApiResponse.failure(error));
    }
}
