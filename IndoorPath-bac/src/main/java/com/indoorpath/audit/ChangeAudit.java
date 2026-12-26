package com.indoorpath.audit;

import com.indoorpath.web.RequestTraceFilter;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;

@Component
@Validated
public class ChangeAudit {

    public enum Action { ADD_BUILDING, RENAME_BUILDING, LIST_BUILDING, HIDE_BUILDING, PUBLISH, ROLLBACK, DRAFT, DISCARD, ADD_ROOM, EDIT_ROOM, DELETE_ROOM,
        SAVE_OBJECT, DELETE_OBJECT, ADD_FLOOR, EDIT_FLOOR, DELETE_FLOOR, FLOOR_MODEL, PASSAGE, TEMP_CLOSE, TEMP_OPEN, KNOWLEDGE_SAVE, KNOWLEDGE_DELETE, ROAM_SAVE, CONNECTOR, ADD_CONNECTOR }

    private final JdbcClient jdbc;

    public ChangeAudit(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // Join the caller's transaction. An aborted change must not leave a successful audit entry.
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(Action action, @NotBlank @Size(max = 160) String resourceKey,
                       @Positive long revision, @NotBlank @Size(max = 160) String evidenceRef) {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Missing verified actor");
        }
        String subject;
        if (authentication instanceof JwtAuthenticationToken jwt) subject = jwt.getToken().getSubject();
        else if (authentication.getPrincipal() instanceof com.indoorpath.security.AdminAccess.Identity admin)
            subject = "admin:" + admin.username();
        else throw new AccessDeniedException("Missing verified actor");
        jdbc.sql("""
                INSERT INTO change_audit (request_id, actor_id, action_code, resource_key, revision, evidence_ref)
                VALUES (:request, :actor, :action, :resource, :revision, :evidence)
                """)
                .param("request", RequestTraceFilter.currentId())
                .param("actor", subject)
                .param("action", action.name())
                .param("resource", resourceKey)
                .param("revision", revision)
                .param("evidence", evidenceRef)
                .update();
    }
}
