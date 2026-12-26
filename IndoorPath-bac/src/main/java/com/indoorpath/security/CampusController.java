package com.indoorpath.security;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import com.indoorpath.web.ApiPaths;
import com.indoorpath.web.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(ApiPaths.CAMPUS)
class CampusController {
    record Credentials(@NotNull @Pattern(regexp = CampusAccess.ID) String number,
                       @NotBlank @Size(max = 72) String password, String captchaId, String captcha) {}
    record FirstPassword(@NotNull @Pattern(regexp = CampusAccess.ID) String number,
                         @NotNull @Pattern(regexp = "[0-9a-f]{64}") String challenge,
                         @NotBlank @Size(max = 72) String password) {}

    private final CampusAccess access;
    private final LoginCaptcha captcha;

    CampusController(CampusAccess access, LoginCaptcha captcha) {
        this.access = access;
        this.captcha = captcha;
    }

    @GetMapping("/captcha")
    ApiResponse<LoginCaptcha.Picture> captcha(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.ok(captcha.issue(LoginCaptcha.Audience.CAMPUS, request.getRemoteAddr()));
    }

    @PostMapping(value = "/login", consumes = "application/json")
    ApiResponse<CampusAccess.LoginResult> login(@Valid @RequestBody Credentials input) {
        captcha.verify(LoginCaptcha.Audience.CAMPUS, input.captchaId(), input.captcha());
        var result = access.login(input.number(), input.password());
        if (result == null) throw new ApiException(ApiError.BAD_LOGIN);
        return ApiResponse.ok(result);
    }

    @PostMapping(value = "/first-password", consumes = "application/json")
    ApiResponse<CampusAccess.Unlocked> firstPassword(@Valid @RequestBody FirstPassword input) {
        return ApiResponse.ok(access.firstPassword(input.number(), input.challenge(), input.password()));
    }
}
