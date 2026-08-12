// lib/audit.js
const { supabase } = require('./supabase');

// Every real moderator action (grant/revoke role, resolve report, approve/
// reject rights review, apply restriction, etc.) must call this. Failures
// here are logged but never block the underlying action — an audit write
// failing shouldn't leave a mod stuck unable to moderate — but they are
// logged loudly since a missing audit entry is itself a problem worth
// noticing.
async function logModAction({ actor, action, resourceType, resourceId, reason, detail }) {
  const { error } = await supabase.from('moderator_audit_log').insert({
    actor_username: actor,
    action,
    resource_type: resourceType,
    resource_id: resourceId || null,
    reason: reason || null,
    detail: detail || {},
  });
  if (error) {
    console.error('[audit] FAILED TO WRITE AUDIT LOG:', error.message, {
      actor, action, resourceType, resourceId,
    });
  }
}

module.exports = { logModAction };
