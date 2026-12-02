/**
 * Rigid Pro Soft - Settings RolePermissions Management (role-permissions.js)
 * --------------------------------------------------------------------------------------
 * API Endpoints:
 *   GET  {ApiBaseUrl}/api/Role/GetAllRoles (fallback: /api/Role/GetAll)
 *   GET  {ApiBaseUrl}/api/SecurityManu/GetAllSecurityManus
 *   GET  {ApiBaseUrl}/api/SecurityRolePermission/GetAllByRoleId/{roleId}
 *   POST {ApiBaseUrl}/api/SecurityRolePermission
 *   PUT  {ApiBaseUrl}/api/SecurityRolePermission
 */

$(function () {
    'use strict';

    const $container = $('#rolePermissionsPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_ROLES_URL = `${apiBaseUrl}/api/Role/GetAllRoles`;
    const GET_ALL_ROLES_FALLBACK_URL = `${apiBaseUrl}/api/Role/GetAll`;
    const GET_ALL_SECURITY_MANUS_URL = `${apiBaseUrl}/api/SecurityManu/GetAllSecurityManus`;
    const GET_PERMISSIONS_BY_ROLE_URL = `${apiBaseUrl}/api/SecurityRolePermission/GetAllByRoleId`;
    const BASE_ROLE_PERMISSION_URL = `${apiBaseUrl}/api/SecurityRolePermission`;

    const $selectedRoleId = $('#selectedRoleId');
    const $roleSearchInput = $('#roleSearchInput');
    const $clearRoleSearchBtn = $('#clearRoleSearchBtn');
    const $roleDropdown = $('#roleSearchDropdown');
    const $selectedRoleBadgeWrap = $('#selectedRoleBadgeWrap');
    const $selectedRoleBadgeText = $('#selectedRoleBadgeText');

    const $table = $('#rolePermissionsTable');
    const $tableBody = $('#rolePermissionsTableBody');
    const $selectRoleState = $('#tableSelectRoleState');
    const $loadingState = $('#tableLoadingState');
    const $errorState = $('#tableErrorState');
    const $emptyState = $('#tableEmptyState');
    const $errorMessageText = $('#errorMessageText');
    const $btnRetry = $('#btnRetryPermissions');
    const $form = $('#rolePermissionsForm');
    const $footer = $('#rolePermissionsFooter');
    const $modeHint = $('#rolePermissionsModeHint');
    const $btnSave = $('#btnSaveRolePermissions');
    const $btnSaveText = $('#btnSaveRolePermissionsText');
    const $btnUpdate = $('#btnUpdateRolePermissions');
    const $btnUpdateText = $('#btnUpdateRolePermissionsText');
    const $selectAllWrap = $('#selectAllPermissionsWrap');
    const $chkSelectAll = $('#chkSelectAllPermissions');

    const $toast = $('#dashToast');
    const $toastMessage = $('#dashToastMessage');
    let toastTimeout = null;

    let rolesList = [];
    let currentRole = null;
    let hasExistingPermissions = false;
    let pagePermissions = { isInsert: false, isModify: false };
    let allMenus = [];
    let currentPermsByMenuId = {};
    const expandedParentIds = new Set();

    function getAuthToken() {
        let token = localStorage.getItem('token') || '';
        if (!token) {
            const match = document.cookie.match(/(?:^|;\s*)(?:zamzam_token|rigidpro_token|token)=([^;]*)/);
            if (match) token = decodeURIComponent(match[1]);
        }
        return token;
    }

    function getAuthHeaders() {
        const headers = { 'Accept': 'application/json' };
        const token = getAuthToken();
        if (token) headers['Authorization'] = `Bearer ${token}`;
        return headers;
    }

    function escapeHtml(text) {
        if (text === null || text === undefined) return '';
        return String(text)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    function sanitizeIconClass(iconClass) {
        if (!iconClass || typeof iconClass !== 'string') return 'bi bi-menu-button-wide';
        const cleaned = iconClass.replace(/[^a-zA-Z0-9\s\-_]/g, '').trim();
        return cleaned || 'bi bi-menu-button-wide';
    }

    function showToast(message, isSuccess = true) {
        if (!$toast.length) return;
        if (toastTimeout) clearTimeout(toastTimeout);
        $toastMessage.text(message);
        $toast.find('.dash-toast-icon').attr('class', isSuccess ? 'bi bi-check-circle-fill text-success dash-toast-icon' : 'bi bi-exclamation-triangle-fill text-danger dash-toast-icon');
        $toast.addClass('show');
        toastTimeout = setTimeout(() => $toast.removeClass('show'), 3200);
    }

    function resolvePagePermissions() {
        if (!window.ZamZamPermissions) return;
        window.ZamZamPermissions.resolvePagePermissions({
            controller: 'Settings',
            action: 'RolePermissions',
            apiBaseUrl: apiBaseUrl,
            onChange: function (perms) {
                pagePermissions = {
                    isInsert: Boolean(perms && perms.isInsert),
                    isModify: Boolean(perms && perms.isModify)
                };
                updateActionButtons();
            }
        });
    }

    function updateActionButtons() {
        if (!currentRole) {
            $btnSave.addClass('d-none').removeClass('d-inline-flex');
            $btnUpdate.addClass('d-none').removeClass('d-inline-flex');
            return;
        }
        if (hasExistingPermissions) {
            $btnSave.addClass('d-none').removeClass('d-inline-flex');
            if (pagePermissions.isModify) {
                $btnUpdate.removeClass('d-none').addClass('d-inline-flex');
            } else {
                $btnUpdate.addClass('d-none').removeClass('d-inline-flex');
            }
            $modeHint.text('Updating existing permissions for this role.');
        } else {
            $btnUpdate.addClass('d-none').removeClass('d-inline-flex');
            if (pagePermissions.isInsert) {
                $btnSave.removeClass('d-none').addClass('d-inline-flex');
            } else {
                $btnSave.addClass('d-none').removeClass('d-inline-flex');
            }
            $modeHint.text('Creating initial permission matrix for this role.');
        }
    }

    function setViewState(state, errMsg) {
        $table.addClass('d-none');
        $selectRoleState.addClass('d-none');
        $loadingState.addClass('d-none');
        $errorState.addClass('d-none');
        $emptyState.addClass('d-none');
        $footer.addClass('d-none');
        $selectAllWrap.addClass('d-none');

        if (state === 'select-role') $selectRoleState.removeClass('d-none');
        else if (state === 'loading') $loadingState.removeClass('d-none');
        else if (state === 'empty') $emptyState.removeClass('d-none');
        else if (state === 'error') {
            $errorMessageText.text(errMsg || 'Unable to load permissions.');
            $errorState.removeClass('d-none');
        } else if (state === 'table') {
            $table.removeClass('d-none');
            $footer.removeClass('d-none');
            $selectAllWrap.removeClass('d-none');
        }
    }

    function extractItems(res) {
        const data = res?.data ?? res;
        if (Array.isArray(data)) return data;
        if (Array.isArray(data?.items)) return data.items;
        return [];
    }

    function loadRoles() {
        $.ajax({
            url: GET_ALL_ROLES_URL,
            type: 'GET',
            dataType: 'json',
            headers: getAuthHeaders(),
            cache: false,
            success: function (res) {
                rolesList = extractItems(res);
                if (!rolesList.length) loadRolesFallback();
            },
            error: loadRolesFallback
        });
    }

    function loadRolesFallback() {
        $.ajax({
            url: GET_ALL_ROLES_FALLBACK_URL,
            type: 'GET',
            dataType: 'json',
            headers: getAuthHeaders(),
            cache: false,
            success: function (res) {
                rolesList = extractItems(res);
            }
        });
    }

    function renderRoleDropdown(query) {
        const q = (query || '').trim().toLowerCase();
        const filtered = rolesList.filter(r => (r.name || '').toLowerCase().includes(q));
        $roleDropdown.empty();

        if (!filtered.length) {
            $roleDropdown.append('<li class="px-3 py-2 small text-muted">No roles found</li>');
        } else {
            filtered.forEach(r => {
                const isSelected = currentRole && currentRole.id === r.id ? 'selected' : '';
                const $li = $(`<li class="role-option ${isSelected}"><span>${escapeHtml(r.name)}</span></li>`);
                $li.on('mousedown', function (e) {
                    e.preventDefault();
                    selectRole(r);
                    $roleDropdown.removeClass('show');
                });
                $roleDropdown.append($li);
            });
        }
        $roleDropdown.addClass('show');
    }

    function selectRole(role) {
        currentRole = role;
        $selectedRoleId.val(role.id);
        $roleSearchInput.val(role.name);
        $clearRoleSearchBtn.show();
        $selectedRoleBadgeText.text(role.name);
        $selectedRoleBadgeWrap.removeClass('d-none').addClass('d-flex');
        loadRolePermissionsMatrix(role.id);
    }

    $roleSearchInput.on('focus', () => renderRoleDropdown($roleSearchInput.val()));
    $roleSearchInput.on('input', function () {
        $clearRoleSearchBtn.toggle(Boolean($(this).val()));
        renderRoleDropdown($(this).val());
    });
    $roleSearchInput.on('blur', () => setTimeout(() => $roleDropdown.removeClass('show'), 150));

    $clearRoleSearchBtn.on('click', function () {
        currentRole = null;
        $selectedRoleId.val('');
        $roleSearchInput.val('');
        $clearRoleSearchBtn.hide();
        $selectedRoleBadgeWrap.addClass('d-none').removeClass('d-flex');
        setViewState('select-role');
    });

    function loadRolePermissionsMatrix(roleId) {
        setViewState('loading');

        const menusReq = $.ajax({
            url: GET_ALL_SECURITY_MANUS_URL,
            type: 'GET',
            dataType: 'json',
            headers: getAuthHeaders(),
            cache: false
        });

        const permsReq = $.ajax({
            url: `${GET_PERMISSIONS_BY_ROLE_URL}/${roleId}`,
            type: 'GET',
            dataType: 'json',
            headers: getAuthHeaders(),
            cache: false
        });

        $.when(menusReq, permsReq)
            .done(function (menusResult, permsResult) {
                allMenus = extractItems(menusResult[0]);
                const perms = extractItems(permsResult[0]);

                hasExistingPermissions = perms.length > 0;
                currentPermsByMenuId = {};
                perms.forEach(p => {
                    if (p && p.securityManuId != null) {
                        currentPermsByMenuId[p.securityManuId] = p;
                    }
                });

                if (!allMenus.length) {
                    setViewState('empty');
                    return;
                }

                // Expand all parent menus by default
                allMenus.filter(m => m.parentManuId == null).forEach(m => expandedParentIds.add(m.id));
                renderMatrix();
                updateActionButtons();
                setViewState('table');
            })
            .fail(function (xhr) {
                if (xhr.status === 401) { window.location.href = '/Account/Login'; return; }
                setViewState('error', xhr.responseJSON?.message || 'Failed to load permissions.');
            });
    }

    function renderMatrix() {
        $tableBody.empty();
        const parents = allMenus.filter(m => m.parentManuId == null).sort((a, b) => (a.sort || 0) - (b.sort || 0));

        parents.forEach(parent => {
            const children = allMenus.filter(c => c.parentManuId === parent.id).sort((a, b) => (a.sort || 0) - (b.sort || 0));
            const isExpanded = expandedParentIds.has(parent.id);
            const pPerm = currentPermsByMenuId[parent.id] || {};
            const expandBtn = children.length > 0
                ? `<button type="button" class="btn-expand-parent me-2" data-parent-id="${parent.id}"><i class="bi bi-chevron-${isExpanded ? 'down' : 'right'}"></i></button>`
                : `<span class="me-4"></span>`;

            $tableBody.append(`
                <tr class="roleperm-parent-row" data-menu-id="${parent.id}" data-perm-id="${pPerm.id || 0}">
                    <td>
                        <div class="d-flex align-items-center">
                            ${expandBtn}
                            <i class="${sanitizeIconClass(parent.icon)} text-primary me-2"></i>
                            <span>${escapeHtml(parent.manuName)}</span>
                        </div>
                    </td>
                    ${renderCheckboxCells(parent.id, pPerm)}
                </tr>
            `);

            children.forEach(child => {
                const cPerm = currentPermsByMenuId[child.id] || {};
                const hiddenCls = isExpanded ? '' : 'd-none';
                $tableBody.append(`
                    <tr class="roleperm-child-row ${hiddenCls}" data-parent-id="${parent.id}" data-menu-id="${child.id}" data-perm-id="${cPerm.id || 0}">
                        <td>
                            <div class="roleperm-child-indent">
                                <i class="${sanitizeIconClass(child.icon)} text-secondary"></i>
                                <span>${escapeHtml(child.manuName)}</span>
                            </div>
                        </td>
                        ${renderCheckboxCells(child.id, cPerm)}
                    </tr>
                `);
            });
        });

        syncSelectAllCheckbox();
    }

    function renderCheckboxCells(menuId, perm) {
        const fields = ['isView', 'isInsert', 'isModify', 'isDelete', 'isReport'];
        return fields.map(f => {
            const checked = perm[f] === true ? 'checked' : '';
            return `<td class="text-center"><input type="checkbox" class="form-check-input perm-chk" data-menu-id="${menuId}" data-field="${f}" ${checked} /></td>`;
        }).join('');
    }

    $tableBody.on('click', '.btn-expand-parent', function () {
        const parentId = Number($(this).data('parent-id'));
        if (expandedParentIds.has(parentId)) expandedParentIds.delete(parentId);
        else expandedParentIds.add(parentId);
        const isExpanded = expandedParentIds.has(parentId);
        $(this).find('i').attr('class', `bi bi-chevron-${isExpanded ? 'down' : 'right'}`);
        $tableBody.find(`tr[data-parent-id="${parentId}"]`).toggleClass('d-none', !isExpanded);
    });

    function syncSelectAllCheckbox() {
        const total = $tableBody.find('.perm-chk').length;
        const checked = $tableBody.find('.perm-chk:checked').length;
        $chkSelectAll.prop('checked', total > 0 && total === checked);
    }

    $chkSelectAll.on('change', function () {
        const checked = $(this).is(':checked');
        $tableBody.find('.perm-chk').prop('checked', checked);
    });

    $tableBody.on('change', '.perm-chk', syncSelectAllCheckbox);
    $btnRetry.on('click', () => { if (currentRole) loadRolePermissionsMatrix(currentRole.id); });

    $form.on('submit', function (e) {
        e.preventDefault();
        if (!currentRole) return;

        const permissionsPayload = [];
        $tableBody.find('tr[data-menu-id]').each(function () {
            const $row = $(this);
            const menuId = Number($row.data('menu-id'));
            const permId = Number($row.data('perm-id')) || 0;
            permissionsPayload.push({
                id: permId,
                roleId: currentRole.id,
                securityManuId: menuId,
                isView: $row.find('input[data-field="isView"]').is(':checked'),
                isInsert: $row.find('input[data-field="isInsert"]').is(':checked'),
                isModify: $row.find('input[data-field="isModify"]').is(':checked'),
                isDelete: $row.find('input[data-field="isDelete"]').is(':checked'),
                isReport: $row.find('input[data-field="isReport"]').is(':checked')
            });
        });

        const isUpdate = hasExistingPermissions;
        const $activeBtn = isUpdate ? $btnUpdate : $btnSave;
        const $activeText = isUpdate ? $btnUpdateText : $btnSaveText;
        const originalText = $activeText.text();

        $activeBtn.prop('disabled', true);
        $activeText.text('Saving...');

        $.ajax({
            url: BASE_ROLE_PERMISSION_URL,
            type: isUpdate ? 'PUT' : 'POST',
            contentType: 'application/json',
            headers: getAuthHeaders(),
            data: JSON.stringify({ roleId: currentRole.id, permissions: permissionsPayload }),
            success: function (res) {
                if (res && res.succeeded === false) {
                    showToast(res.message || 'Failed to save permissions.', false);
                    return;
                }
                showToast(res?.message || 'Role permissions saved successfully.');
                loadRolePermissionsMatrix(currentRole.id);
            },
            error: function (xhr) {
                showToast(xhr.responseJSON?.message || 'Failed to save permissions.', false);
            },
            complete: function () {
                $activeBtn.prop('disabled', false);
                $activeText.text(originalText);
            }
        });
    });

    resolvePagePermissions();
    loadRoles();
});
