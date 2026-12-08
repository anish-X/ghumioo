import "server-only";

// Phase 5C.1R retires bilateral access, including in the loopback demo.
// Migration 011 and its restricted records are preserved for audit.
export function negotiationEnabled() {
  return false;
}
