-- End only sessions whose account is changing roles.
DELETE FROM admin_session
WHERE username IN (SELECT username FROM admin_account WHERE role_name = 'PUBLISHER');

INSERT INTO change_audit (request_id, actor_id, action_code, resource_key, revision, evidence_ref)
SELECT 'flyway-v8', 'system:flyway', 'UPDATE_USER', CONCAT('account:', username), 1, 'PUBLISHER -> EDITOR'
FROM admin_account WHERE role_name = 'PUBLISHER';

UPDATE admin_account SET role_name = 'EDITOR' WHERE role_name = 'PUBLISHER';

-- Narrow V5's unnamed check without depending on database-generated names.
ALTER TABLE admin_account ADD CONSTRAINT ck_admin_account_role
    CHECK (role_name IN ('ADMIN', 'EDITOR', 'VIEWER'));
