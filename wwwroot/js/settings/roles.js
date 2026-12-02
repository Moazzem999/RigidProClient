/**
 * Rigid Pro Soft - Settings Roles Management (roles.js)
 * ------------------------------------------------------------------------
 * API Endpoints:
 *   GET    {ApiBaseUrl}/api/Role/GetAll?SearchTerm={term}&PageNumber={page}&PageSize={size}
 *   POST   {ApiBaseUrl}/api/Role
 *   PUT    {ApiBaseUrl}/api/Role
 *   DELETE {ApiBaseUrl}/api/Role/{id}
 */

$(function () {
    'use strict';

    const $container = $('#rolesPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_URL = `${apiBaseUrl}/api/Role/GetAll`;
    const BASE_ROLE_URL = `${apiBaseUrl}/api/Role`;

    const $table = $('#rolesTable');
    const $tableBody = $('#rolesTableBody');
    const $emptyState = $('#tableEmptyState');
    const $loadingState = $('#tableLoadingState');
    const $noResultsState = $('#tableNoResultsState');
    const $errorState = $('#tableErrorState');
    const $errorMessageText = $('#errorMessageText');
    const $tableCountSummary = $('#tableCountSummary');
    const $paginationNav = $('#rolesPaginationNav');
    const $paginationUl = $('#rolesPaginationUl');

    const $searchInput = $('#searchRoleInput');
    const $searchClearBtn = $('#searchClearBtn');
    const $btnSearchSubmit = $('#btnSearchSubmit');
    const $pageSizeFilter = $('#filterPageSize');
    const $btnResetFilters = $('#btnResetFilters');
    const $btnRetry = $('#btnRetryRoles');

    const createModalInstance = $('#createRoleModal').length ? new bootstrap.Modal($('#createRoleModal')[0]) : null;
    const editModalInstance = $('#editRoleModal').length ? new bootstrap.Modal($('#editRoleModal')[0]) : null;
    const viewModalInstance = $('#viewRoleModal').length ? new bootstrap.Modal($('#viewRoleModal')[0]) : null;
    const deleteModalInstance = $('#deleteRoleModal').length ? new bootstrap.Modal($('#deleteRoleModal')[0]) : null;

    const $btnOpenCreate = $('#btnOpenCreateRoleModal');
    const $createForm = $('#createRoleForm');
    const $createAlert = $('#createRoleAlert');
    const $createName = $('#createRoleName');
    const $createDescription = $('#createRoleDescription');
    const $btnSubmitCreate = $('#btnSubmitCreateRole');
    const $btnSubmitCreateText = $('#btnSubmitCreateText');

    const $editForm = $('#editRoleForm');
    const $editAlert = $('#editRoleAlert');
    const $editId = $('#editRoleId');
    const $editName = $('#editRoleName');
    const $editDescription = $('#editRoleDescription');
    const $btnSubmitEdit = $('#btnSubmitEditRole');
    const $btnSubmitEditText = $('#btnSubmitEditText');

    const $btnConfirmDelete = $('#btnConfirmDeleteRole');
    const $btnConfirmDeleteText = $('#btnConfirmDeleteText');

    const $toast = $('#dashToast');
    const $toastMessage = $('#dashToastMessage');
    let toastTimeout = null;

    let currentPageNumber = 1;
    let currentPageSize = 10;
    let currentSearchTerm = '';
    let searchDebounceTimer = null;
    let allFetchedRoles = [];
    let currentTotalCount = 0;
    let currentTotalPages = 1;
    let isFetching = false;
    let pendingDeleteRoleId = null;
    let rolePermissions = { isInsert: false, isModify: false, isDelete: false };

    function getAuthToken() {
        let token = localStorage.getItem('token') || '';
        if (!token) {
            const match = document.cookie.match(/(?:^|;\s*)(?:rigidpro_token|token)=([^;]*)/);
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

    function showToast(message, isSuccess = true) {
        if (!$toast.length) return;
        if (toastTimeout) clearTimeout(toastTimeout);
        $toastMessage.text(message);
        $toast.find('.dash-toast-icon').attr('class', isSuccess ? 'bi bi-check-circle-fill text-success dash-toast-icon' : 'bi bi-exclamation-triangle-fill text-danger dash-toast-icon');
        $toast.addClass('show');
        toastTimeout = setTimeout(() => $toast.removeClass('show'), 3200);
    }

    function resolvePermissions() {
        if (!window.RigidProPermissions) return;
        window.RigidProPermissions.resolvePagePermissions({
            controller: 'Settings',
            action: 'Roles',
            apiBaseUrl: apiBaseUrl,
            onChange: function (perms) {
                rolePermissions = {
                    isInsert: Boolean(perms && perms.isInsert),
                    isModify: Boolean(perms && perms.isModify),
                    isDelete: Boolean(perms && perms.isDelete)
                };
                window.RigidProPermissions.toggleButtonVisibility('#btnOpenCreateRoleModal', rolePermissions.isInsert);
                if (allFetchedRoles.length > 0) renderTable(allFetchedRoles);
            }
        });
    }

    function setViewState(state, errMsg) {
        $table.addClass('d-none');
        $loadingState.addClass('d-none');
        $emptyState.addClass('d-none');
        $noResultsState.addClass('d-none');
        $errorState.addClass('d-none');

        if (state === 'loading') $loadingState.removeClass('d-none');
        else if (state === 'table') $table.removeClass('d-none');
        else if (state === 'empty') $emptyState.removeClass('d-none');
        else if (state === 'no-results') $noResultsState.removeClass('d-none');
        else if (state === 'error') {
            $errorMessageText.text(errMsg || 'Unable to load roles.');
            $errorState.removeClass('d-none');
        }
    }

    function updateFilterResetVisibility() {
        $searchClearBtn.toggle(Boolean($searchInput.val()));
    }

    function fetchRoles() {
        if (isFetching) return;
        isFetching = true;
        setViewState('loading');
        updateFilterResetVisibility();

        const params = new URLSearchParams({
            PageNumber: currentPageNumber,
            PageSize: currentPageSize
        });
        if (currentSearchTerm) params.set('SearchTerm', currentSearchTerm);

        $.ajax({
            url: `${GET_ALL_URL}?${params.toString()}`,
            type: 'GET',
            dataType: 'json',
            headers: getAuthHeaders(),
            cache: false,
            timeout: 15000,
            success: function (res) {
                isFetching = false;
                if (res && res.succeeded === false) {
                    setViewState('error', res.message || 'Failed to load roles.');
                    return;
                }

                const data = res?.data ?? res;
                const items = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
                allFetchedRoles = items;
                currentTotalCount = data?.totalCount ?? items.length;
                currentTotalPages = data?.totalPages ?? Math.max(1, Math.ceil(currentTotalCount / currentPageSize));

                if (items.length === 0) {
                    setViewState(currentSearchTerm ? 'no-results' : 'empty');
                    $tableCountSummary.text('Showing 0 to 0 of 0 entries');
                    $paginationUl.empty();
                    return;
                }

                renderTable(items);
                renderPagination();
                setViewState('table');
            },
            error: function (xhr) {
                isFetching = false;
                if (xhr.status === 401) { window.location.href = '/Account/Login'; return; }
                setViewState('error', xhr.responseJSON?.message || 'Unable to connect to the server.');
            }
        });
    }

    function renderTable(items) {
        $tableBody.empty();
        items.forEach(item => {
            const id = item.id ?? 0;
            const name = escapeHtml(item.name || '');
            const descHtml = (item.description && item.description.trim())
                ? escapeHtml(item.description.trim())
                : '<span class="text-muted fst-italic">No description</span>';

            let actionHtml = `
                <button type="button" class="btn-action-icon btn-action-view js-view-role" data-id="${id}" title="View Details">
                    <i class="bi bi-eye"></i>
                </button>`;
            if (rolePermissions.isModify) {
                actionHtml += `
                <button type="button" class="btn-action-icon btn-action-edit js-edit-role" data-id="${id}" title="Edit Role">
                    <i class="bi bi-pencil-square"></i>
                </button>`;
            }
            if (rolePermissions.isDelete) {
                actionHtml += `
                <button type="button" class="btn-action-icon btn-action-delete js-delete-role" data-id="${id}" title="Delete Role">
                    <i class="bi bi-trash3"></i>
                </button>`;
            }

            $tableBody.append(`
                <tr>
                    <td><span class="role-id-pill">#${id}</span></td>
                    <td>
                        <div class="role-name-badge">
                            <span class="role-name-icon"><i class="bi bi-shield-lock-fill"></i></span>
                            <span>${name}</span>
                        </div>
                    </td>
                    <td class="text-secondary">${descHtml}</td>
                    <td class="text-end">
                        <div class="d-inline-flex align-items-center gap-2">${actionHtml}</div>
                    </td>
                </tr>
            `);
        });

        const start = (currentPageNumber - 1) * currentPageSize + 1;
        const end = Math.min(currentPageNumber * currentPageSize, currentTotalCount);
        $tableCountSummary.text(`Showing ${start} to ${end} of ${currentTotalCount} entries`);
    }

    function renderPagination() {
        $paginationUl.empty();
        $paginationNav.removeClass('d-none');

        const totalPages = Math.max(1, currentTotalPages);
        const prevDisabled = currentPageNumber <= 1 ? 'disabled' : '';
        $paginationUl.append(`<li class="page-item ${prevDisabled}"><button type="button" class="page-link" data-page="${currentPageNumber - 1}" ${prevDisabled ? 'disabled' : ''}><i class="bi bi-chevron-left"></i></button></li>`);

        for (let p = 1; p <= totalPages; p++) {
            const active = p === currentPageNumber ? 'active' : '';
            $paginationUl.append(`<li class="page-item ${active}"><button type="button" class="page-link" data-page="${p}">${p}</button></li>`);
        }

        const nextDisabled = currentPageNumber >= totalPages ? 'disabled' : '';
        $paginationUl.append(`<li class="page-item ${nextDisabled}"><button type="button" class="page-link" data-page="${currentPageNumber + 1}" ${nextDisabled ? 'disabled' : ''}><i class="bi bi-chevron-right"></i></button></li>`);
    }

    $paginationUl.on('click', '.page-link', function () {
        const page = parseInt($(this).data('page'), 10);
        if (!page || page < 1 || page > currentTotalPages || page === currentPageNumber) return;
        currentPageNumber = page;
        fetchRoles();
    });

    function triggerSearch() {
        currentSearchTerm = ($searchInput.val() || '').trim();
        currentPageNumber = 1;
        fetchRoles();
    }

    $btnSearchSubmit.on('click', triggerSearch);
    $searchInput.on('input', function () {
        updateFilterResetVisibility();
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(triggerSearch, 350);
    });
    $searchInput.on('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchDebounceTimer); triggerSearch(); }
    });
    $searchClearBtn.on('click', function () {
        $searchInput.val('');
        triggerSearch();
    });
    $btnResetFilters.on('click', function () {
        $searchInput.val('');
        currentSearchTerm = '';
        currentPageNumber = 1;
        fetchRoles();
    });
    $pageSizeFilter.on('change', function () {
        currentPageSize = parseInt($(this).val(), 10) || 10;
        currentPageNumber = 1;
        fetchRoles();
    });
    $btnRetry.on('click', fetchRoles);

    // Create
    $btnOpenCreate.on('click', function () {
        $createForm[0].reset();
        $createAlert.addClass('d-none').text('');
        createModalInstance?.show();
    });

    $createForm.on('submit', function (e) {
        e.preventDefault();
        const name = ($createName.val() || '').trim();
        const description = ($createDescription.val() || '').trim();
        if (!name) {
            $createAlert.removeClass('d-none').text('Role Name is required.');
            return;
        }
        $createAlert.addClass('d-none');
        $btnSubmitCreate.prop('disabled', true);
        $btnSubmitCreateText.text('Saving...');

        $.ajax({
            url: BASE_ROLE_URL,
            type: 'POST',
            contentType: 'application/json',
            headers: getAuthHeaders(),
            data: JSON.stringify({ name, description }),
            success: function (res) {
                if (res && res.succeeded === false) {
                    $createAlert.removeClass('d-none').text(res.message || 'Failed to create role.');
                    return;
                }
                createModalInstance?.hide();
                showToast(res?.message || 'Role created successfully.');
                fetchRoles();
            },
            error: function (xhr) {
                $createAlert.removeClass('d-none').text(xhr.responseJSON?.message || 'Failed to create role.');
            },
            complete: function () {
                $btnSubmitCreate.prop('disabled', false);
                $btnSubmitCreateText.text('Save Role');
            }
        });
    });

    // View
    $tableBody.on('click', '.js-view-role', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedRoles.find(r => r.id === id);
        if (!item) return;
        $('#viewRoleId').text(`#${item.id}`);
        $('#viewRoleName').text(item.name || '—');
        $('#viewRoleDescription').text(item.description || 'No description provided.');
        viewModalInstance?.show();
    });

    // Edit
    $tableBody.on('click', '.js-edit-role', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedRoles.find(r => r.id === id);
        if (!item) return;
        $editAlert.addClass('d-none').text('');
        $editId.val(item.id);
        $editName.val(item.name || '');
        $editDescription.val(item.description || '');
        editModalInstance?.show();
    });

    $editForm.on('submit', function (e) {
        e.preventDefault();
        const id = Number($editId.val());
        const name = ($editName.val() || '').trim();
        const description = ($editDescription.val() || '').trim();
        if (!name) {
            $editAlert.removeClass('d-none').text('Role Name is required.');
            return;
        }
        $editAlert.addClass('d-none');
        $btnSubmitEdit.prop('disabled', true);
        $btnSubmitEditText.text('Updating...');

        $.ajax({
            url: BASE_ROLE_URL,
            type: 'PUT',
            contentType: 'application/json',
            headers: getAuthHeaders(),
            data: JSON.stringify({ id, name, description }),
            success: function (res) {
                if (res && res.succeeded === false) {
                    $editAlert.removeClass('d-none').text(res.message || 'Failed to update role.');
                    return;
                }
                editModalInstance?.hide();
                showToast(res?.message || 'Role updated successfully.');
                fetchRoles();
            },
            error: function (xhr) {
                $editAlert.removeClass('d-none').text(xhr.responseJSON?.message || 'Failed to update role.');
            },
            complete: function () {
                $btnSubmitEdit.prop('disabled', false);
                $btnSubmitEditText.text('Update Role');
            }
        });
    });

    // Delete
    $tableBody.on('click', '.js-delete-role', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedRoles.find(r => r.id === id);
        if (!item) return;
        pendingDeleteRoleId = id;
        $('#deleteTargetId').text(`#${item.id}`);
        $('#deleteTargetName').text(item.name || 'Role');
        $('#deleteTargetDesc').text(item.description || '—');
        deleteModalInstance?.show();
    });

    $btnConfirmDelete.on('click', function () {
        if (!pendingDeleteRoleId) return;
        $btnConfirmDelete.prop('disabled', true);
        $btnConfirmDeleteText.text('Deleting...');

        $.ajax({
            url: `${BASE_ROLE_URL}/${pendingDeleteRoleId}`,
            type: 'DELETE',
            headers: getAuthHeaders(),
            success: function (res) {
                if (res && res.succeeded === false) {
                    showToast(res.message || 'Failed to delete role.', false);
                    return;
                }
                deleteModalInstance?.hide();
                showToast(res?.message || 'Role deleted successfully.');
                fetchRoles();
            },
            error: function (xhr) {
                showToast(xhr.responseJSON?.message || 'Failed to delete role.', false);
            },
            complete: function () {
                $btnConfirmDelete.prop('disabled', false);
                $btnConfirmDeleteText.text('Delete Role');
                pendingDeleteRoleId = null;
            }
        });
    });

    resolvePermissions();
    fetchRoles();
});
