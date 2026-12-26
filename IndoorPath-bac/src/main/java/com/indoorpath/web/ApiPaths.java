package com.indoorpath.web;

public final class ApiPaths {
    public static final String ASSISTANT = "/api/indoorpath/assistant";
    public static final String V1 = "/api/indoorpath/v1";
    public static final String HEALTH = V1 + "/health";
    public static final String PUBLIC = V1 + "/public";
    public static final String CAMPUS = V1 + "/campus";
    public static final String ADMIN = V1 + "/admin";
    public static final String PUBLICATIONS = ADMIN + "/publications";
    public static final String SURVEYS = V1 + "/surveys";

    private ApiPaths() {}
}
