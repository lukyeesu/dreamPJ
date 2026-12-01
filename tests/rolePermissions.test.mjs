import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRolePermissions } from '../src/utils/rolePermissions.js';

const MATRIX = {
  admin: {
    allowed_pages: ['Calendar', 'Plans', 'Checklists', 'Finance', 'Quotations', 'Inventory', 'Locations', 'Artists', 'Customers', 'Staff', 'Analytics', 'Settings'],
    can_edit_pricing: true,
    can_delete_project: true,
    can_borrow_tools: true,
    can_manage_users: true
  },
  technician: {
    allowed_pages: ['Calendar', 'Plans', 'Checklists', 'Inventory', 'Locations', 'Artists'],
    can_edit_pricing: false,
    can_delete_project: false,
    can_borrow_tools: true,
    can_manage_users: false
  },
  accountant: {
    allowed_pages: ['Calendar', 'Plans', 'Finance', 'Quotations', 'Customers', 'Analytics'],
    can_edit_pricing: true,
    can_delete_project: false,
    can_borrow_tools: false,
    can_manage_users: false
  },
  dev: {
    allowed_pages: ['Calendar', 'Plans', 'Checklists', 'Finance', 'Quotations', 'Inventory', 'Locations', 'Artists', 'Customers', 'Staff', 'Analytics', 'Settings'],
    can_edit_pricing: true,
    can_delete_project: true,
    can_borrow_tools: true,
    can_manage_users: true
  },
  viewer_only: {
    allowed_pages: ['Calendar', 'Plans', 'Quotations', 'Inventory'],
    can_edit_pricing: false,
    can_delete_project: false,
    can_borrow_tools: false,
    can_manage_users: false
  }
};

test('resolveRolePermissions — fail-closed when userProfile is missing', () => {
  const perms = resolveRolePermissions(null, MATRIX);
  assert.equal(perms.isAdmin, false);
  assert.equal(perms.canEditPricing, false);
  assert.equal(perms.canDeleteProject, false);
  assert.equal(perms.canBorrowTools, false);
  assert.equal(perms.canManageUsers, false);
  assert.equal(perms.canManageCash, false);
});

test('resolveRolePermissions — admin gets all permissions regardless of matrix', () => {
  const perms = resolveRolePermissions({ role: 'admin' }, null);
  assert.equal(perms.isAdmin, true);
  assert.equal(perms.canEditPricing, true);
  assert.equal(perms.canDeleteProject, true);
  assert.equal(perms.canBorrowTools, true);
  assert.equal(perms.canManageUsers, true);
  assert.equal(perms.canManageCash, true);
});

test('resolveRolePermissions — custom role dev with all flags matches admin capabilities', () => {
  const perms = resolveRolePermissions({ role: 'dev' }, MATRIX);
  assert.equal(perms.isAdmin, false);
  assert.equal(perms.canEditPricing, true);
  assert.equal(perms.canDeleteProject, true);
  assert.equal(perms.canBorrowTools, true);
  assert.equal(perms.canManageUsers, true);
  assert.equal(perms.canManageCash, true);
});

test('resolveRolePermissions — case-insensitive role matching in permissionMatrix', () => {
  const perms = resolveRolePermissions({ role: 'DEV' }, MATRIX);
  assert.equal(perms.canDeleteProject, true);
  assert.equal(perms.canEditPricing, true);
  assert.equal(perms.canBorrowTools, true);
});

test('resolveRolePermissions — technician can borrow tools but cannot delete projects, edit pricing, or manage cash', () => {
  const perms = resolveRolePermissions({ role: 'technician' }, MATRIX);
  assert.equal(perms.canBorrowTools, true);
  assert.equal(perms.canDeleteProject, false);
  assert.equal(perms.canEditPricing, false);
  assert.equal(perms.canManageUsers, false);
  assert.equal(perms.canManageCash, false);
});

test('resolveRolePermissions — accountant can edit pricing and manage cash, but cannot delete projects or borrow tools', () => {
  const perms = resolveRolePermissions({ role: 'accountant' }, MATRIX);
  assert.equal(perms.canEditPricing, true);
  assert.equal(perms.canManageCash, true);
  assert.equal(perms.canDeleteProject, false);
  assert.equal(perms.canBorrowTools, false);
  assert.equal(perms.canManageUsers, false);
});

test('resolveRolePermissions — restricted custom role viewer_only has all action permissions denied', () => {
  const perms = resolveRolePermissions({ role: 'viewer_only' }, MATRIX);
  assert.equal(perms.canEditPricing, false);
  assert.equal(perms.canDeleteProject, false);
  assert.equal(perms.canBorrowTools, false);
  assert.equal(perms.canManageUsers, false);
  assert.equal(perms.canManageCash, false);
});
