package com.indoorpath.security;

import java.util.List;
import com.indoorpath.security.AdminAccess.*;
import com.indoorpath.web.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(ApiPaths.ADMIN)
class AdminController {
    static final String COOKIE = "indoorpath_admin";
    private static final String NAME = AdminAccess.NAME;
    record Status(boolean needsSetup) {}
    record Credentials(@NotNull @Pattern(regexp=NAME) String username, @NotBlank @Size(max=72) String password,
                       String captchaId, String captcha) {}
    record Setup(@NotBlank @Size(max=128) String code, @NotNull @Pattern(regexp=NAME) String username,
                 @NotBlank @Size(max=72) String password, String captchaId, String captcha) {}
    record NewUser(@NotNull @Pattern(regexp=NAME) String username,
                   @NotBlank @Size(max=72) String password, @NotNull Role role) {}
    record AccountBatch(@NotNull @Size(min=1,max=500) List<@Valid @NotNull Member> accounts, @NotNull Boolean enabled) {}
    record Access(@NotNull Role role, @NotNull Boolean enabled) {}
    record Password(@NotBlank @Size(max=72) String current, @NotBlank @Size(max=72) String next) {}

    private final AdminAccess access;
    private final LoginCaptcha captcha;
    private final boolean secure;

    AdminController(AdminAccess access, LoginCaptcha captcha, Environment env) {
        this.access = access;
        this.captcha = captcha;
        this.secure = !env.matchesProfiles("local & !prod");
    }

    private void cookie(HttpServletResponse response, String token) {
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(COOKIE, token).path(ApiPaths.ADMIN)
                .httpOnly(true).secure(secure).sameSite("Strict")
                .maxAge(token.isEmpty() ? 0 : AdminAccess.IDLE_TIMEOUT.toSeconds()).build().toString());
    }

    private ApiResponse<Identity> loggedIn(HttpServletResponse response, Login login) {
        if (login == null) throw new ApiException(ApiError.BAD_LOGIN);
        cookie(response, login.token());
        return ApiResponse.ok(login.identity());
    }

    @GetMapping("/auth/status")
    ApiResponse<Status> status() {
        return ApiResponse.ok(new Status(access.needsSetup()));
    }

    @GetMapping("/auth/captcha")
    ApiResponse<LoginCaptcha.Picture> captcha(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.ok(captcha.issue(LoginCaptcha.Audience.ADMIN, request.getRemoteAddr()));
    }

    @PostMapping(value="/auth/setup", consumes="application/json")
    ApiResponse<Identity> setup(@Valid @RequestBody Setup input, HttpServletResponse response) {
        captcha.verify(LoginCaptcha.Audience.ADMIN, input.captchaId(), input.captcha());
        return loggedIn(response, access.setup(input.code(), input.username(), input.password()));
    }

    @PostMapping(value="/auth/login", consumes="application/json")
    ApiResponse<Identity> login(@Valid @RequestBody Credentials input, HttpServletResponse response) {
        captcha.verify(LoginCaptcha.Audience.ADMIN, input.captchaId(), input.captcha());
        return loggedIn(response, access.login(input.username(), input.password()));
    }

    @GetMapping("/auth/me")
    ApiResponse<Identity> me(@AuthenticationPrincipal Identity identity) {
        return ApiResponse.ok(identity);
    }

    @PostMapping("/auth/refresh")
    ApiResponse<Identity> refresh(@CookieValue(COOKIE) String token, @AuthenticationPrincipal Identity identity,
                                  HttpServletResponse response) {
        return loggedIn(response, access.refresh(token, identity));
    }

    @PostMapping("/auth/logout")
    ApiResponse<Boolean> logout(@AuthenticationPrincipal Identity identity, HttpServletResponse response) {
        access.logout(identity);
        cookie(response, "");
        return ApiResponse.ok(true);
    }

    @PostMapping("/auth/password")
    ApiResponse<Boolean> password(@AuthenticationPrincipal Identity identity, @Valid @RequestBody Password input,
                                  HttpServletResponse response) {
        if (!access.password(identity.username(), input.current(), input.next())) throw new ApiException(ApiError.BAD_LOGIN);
        cookie(response, "");
        return ApiResponse.ok(true);
    }

    @GetMapping("/accounts")
    ApiResponse<List<User>> users() {
        return ApiResponse.ok(access.users());
    }

    @PostMapping("/accounts")
    ApiResponse<User> create(@AuthenticationPrincipal Identity identity, @Valid @RequestBody NewUser input) {
        return ApiResponse.ok(access.create(identity.username(), input.username(), input.password(), input.role()));
    }

    @PatchMapping("/accounts")
    ApiResponse<Integer> setEnabled(@AuthenticationPrincipal Identity identity, @Valid @RequestBody AccountBatch input) {
        access.setEnabled(identity.username(), input.accounts(), input.enabled());
        return ApiResponse.ok(input.accounts().size());
    }

    @PatchMapping("/accounts/{name}")
    ApiResponse<User> update(@AuthenticationPrincipal Identity identity, @PathVariable String name,
                             @Valid @RequestBody Access input) {
        return ApiResponse.ok(access.update(identity.username(), name, input.role(), input.enabled()));
    }
}
