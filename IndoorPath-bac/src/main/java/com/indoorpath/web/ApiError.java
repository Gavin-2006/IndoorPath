package com.indoorpath.web;

import java.util.Locale;
import org.springframework.http.HttpStatus;

public enum ApiError {
    INVALID_REQUEST(HttpStatus.BAD_REQUEST, "请检查请求参数。"),
    UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "请先登录，或重新登录后再试。"),
    BAD_LOGIN(HttpStatus.UNAUTHORIZED, "账号或密码不正确，请重新输入。"),
    CAPTCHA_INVALID(HttpStatus.BAD_REQUEST, "图形验证码不正确，请重新输入。"),
    CAPTCHA_EXPIRED(HttpStatus.BAD_REQUEST, "图形验证码已失效，请换一张。"),
    SETUP_CODE(HttpStatus.FORBIDDEN, "初始化码无效，请检查本机配置。"),
    PASSWORD_RULE(HttpStatus.BAD_REQUEST, "新密码至少 12 个字符，最多 72 字节，且不能与原密码相同。"),
    FORBIDDEN(HttpStatus.FORBIDDEN, "你没有权限执行这项操作。"),
    NOT_FOUND(HttpStatus.NOT_FOUND, "没有找到请求的内容。"),
    METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "请求方式不支持。"),
    NOT_ACCEPTABLE(HttpStatus.NOT_ACCEPTABLE, "暂不支持请求的响应格式。"),
    CONFLICT(HttpStatus.CONFLICT, "数据有变动，请刷新后再试。"),
    DRAFT_EXISTS(HttpStatus.CONFLICT, "已有草稿，请先发布或放弃这份草稿。"),
    INVALID_FLOOR(HttpStatus.CONFLICT, "请检查楼层顺序、楼层模型、默认起点和默认房间。一楼须保持开放。"),
    RESTRICTED_PASSAGE(HttpStatus.CONFLICT, "该通道未登记可用的换层点，不能开放。"),
    ROOM_CONFLICT(HttpStatus.CONFLICT, "这个楼层已有相同的房间号或地点编号。"),
    POINT_IN_USE(HttpStatus.CONFLICT, "请先改绑相关房门、设施、通道或默认起点。"),
    POINT_DISCONNECTED(HttpStatus.BAD_REQUEST, "请将新增导航点接入已有路线。"),
    INVALID_ANCHOR(HttpStatus.BAD_REQUEST, "请检查房间所在的分区和走廊连接点。"),
    PAYLOAD_TOO_LARGE(HttpStatus.CONTENT_TOO_LARGE, "提交的内容太大了。"),
    UNSUPPORTED_MEDIA_TYPE(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "提交的数据格式不支持。"),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "请求过于频繁，请稍后再试。"),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "服务出错了，请稍后再试。"),
    UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "服务暂时不可用，请稍后再试。");

    private final HttpStatus status;
    private final String message;

    ApiError(HttpStatus status, String message) {
        this.status = status;
        this.message = message;
    }

    public HttpStatus status() {
        return status;
    }

    public String code() {
        return name().toLowerCase(Locale.ROOT);
    }

    public String message() {
        return message;
    }

    static ApiError forStatus(int status) {
        for (ApiError error : values()) {
            if (error.status.value() == status) {
                return error;
            }
        }
        return status < 500 ? INVALID_REQUEST : INTERNAL_ERROR;
    }
}
