export const ROLES = ['admin', 'editor', 'reviewer', 'reader'] as const;
export type Role = (typeof ROLES)[number];
export type Permission = 'read' | 'edit' | 'comment' | 'approve' | 'manage';

const MATRIX: Record<Role, readonly Permission[]> = {
  admin: ['read', 'edit', 'comment', 'approve', 'manage'],
  editor: ['read', 'edit', 'comment'],
  reviewer: ['read', 'comment', 'approve'],
  reader: ['read'],
};

export const can = (role: Role | null | undefined, permission: Permission): boolean =>
  role != null && Object.hasOwn(MATRIX, role) && MATRIX[role].includes(permission);
