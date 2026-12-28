import { useSelector } from 'react-redux';

/**
 * Returns true when the authenticated user has an ADMIN or MANAGER role.
 * Used to expose admin-only UI (e.g. attendee management) while the backend
 * remains the source of truth for RBAC (canViewAttendees / canManageAttendees).
 *
 * @returns {boolean} true for admin/manager roles.
 */
export const useIsAdminOrManager = () => {
  const roleName = useSelector(
    (state) => state.auth.user?.data?.user?.roleName
  );
  const normalized = String(roleName ?? '').toLowerCase();
  return normalized === 'admin' || normalized === 'manager';
};
