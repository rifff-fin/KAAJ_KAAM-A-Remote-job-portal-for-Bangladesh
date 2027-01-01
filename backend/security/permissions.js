'use strict';
/**
 * Role-based access control. Routes ask for a permission, never for a role, so
 * the whole policy is this one table.
 */
const COMMON = ['profile:edit-own', 'feed:post', 'message:send', 'meeting:schedule', 'review:create', 'report:create'];

const ROLE_PERMISSIONS = {
  buyer: [...COMMON, 'job:create', 'job:manage-own', 'order:create', 'order:pay', 'deposit:create'],
  seller: [...COMMON, 'gig:create', 'gig:manage-own', 'proposal:create', 'order:deliver', 'withdrawal:create', 'deposit:create'],
  admin: [
    ...COMMON,
    'admin:access', 'users:read', 'users:suspend', 'sessions:revoke-any', 'content:moderate',
    'reports:read', 'audit:read', 'integrity:read', 'keys:read', 'keys:rotate', 'inspector:use'
  ]
};

function can(role, permission) {
  return Boolean(ROLE_PERMISSIONS[role] && ROLE_PERMISSIONS[role].includes(permission));
}

module.exports = { ROLE_PERMISSIONS, can };
