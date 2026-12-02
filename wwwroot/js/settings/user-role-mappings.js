/**
 * Rigid Pro Soft - Settings User Role Mappings (user-role-mappings.js)
 * ------------------------------------------------------------------------
 * API Endpoints:
 *   GET    {ApiBaseUrl}/api/UserRoleMapping/GetAll?SearchTerm={term}&PageNumber={page}&PageSize={size}
 *   POST   {ApiBaseUrl}/api/UserRoleMapping
 *   PUT    {ApiBaseUrl}/api/UserRoleMapping
 *   DELETE {ApiBaseUrl}/api/UserRoleMapping/{id}
 *   GET    {ApiBaseUrl}/api/Users/GetAllUsers
 *   GET    {ApiBaseUrl}/api/Role/GetAllRoles (fallback: /api/Role/GetAll)
 */

$(function () {
    'use strict';

    const $container = $('#userRoleMappingsPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_URL = `${apiBaseUrl}/api/UserRoleMapping/GetAll`;
    const BASE_MAPPING_URL = `${apiBaseUrl}/api/UserRoleMapping`;
    const GET_ALL_USERS_URL = `${apiBaseUrl}/api/Users/GetAllUsers`;
    const GET_ALL_ROLES_URL = `${apiBaseUrl}/api/Role/GetAllRoles`;
    const GET_ALL_ROLES_FALLBACK_URL = `${apiBaseUrl}/api/Role/GetAll`;

    const $table = $('#mappingsTable');
    const $tableBody = $('#mappingsTableBody');
    const $emptyState = $('#tableEmptyState');
    const $loadingState = $('#tableLoadingState');
    const $noResultsState = $('#tableNoResultsState');
    const $errorState = $('#tableErrorState');
    const $errorMessageText = $('#errorMessageText');
    const $tableCountSummary = $('#tableCountSummary');
    const $paginationNav = $('#mappingsPaginationNav');
    const $paginationUl = $('#mappingsPaginationUl');

    const $searchInput = $('#searchMappingInput');
    const $searchClearBtn = $('#searchClearBtn');
    const $btnSearchSubmit = $('#btnSearchSubmit');
    const $pageSizeFilter = $('#filterPageSize');
    const $btnResetFilters = $('#btnResetFilters');
    const $btnRetry = $('#btnRetryMappings');

    const createModalInstance = $('#createMappingModal').length ? new bootstrap.Modal($('#createMappingModal')[0]) : null;
    const editModalInstance = $('#editMappingModal').length ? new bootstrap.Modal($('#editMappingModal')[0]) : null;
    const viewModalInstance = $('#viewMappingModal').length ? new bootstrap.Modal($('#viewMappingModal')[0]) : null;
    const deleteModalInstance = $('#deleteMappingModal').length ? new bootstrap.Modal($('#deleteMappingModal')[0]) : null;

    const $btnOpenCreate = $('#btnOpenCreateMappingModal');
    const $createForm = $('#createMappingForm');
    const $createAlert = $('#createMappingAlert');
    const $createUserSearch = $('#createMappingUserSearch');
    const $createUserId = $('#createMappingUserId');
    const $createUserDropdown = $('#createMappingUserDropdown');
    const $createRoleSearch = $('#createMappingRoleSearch');
    const $createRoleId = $('#createMappingRoleId');
    const $createRoleDropdown = $('#createMappingRoleDropdown');
    const $btnSubmitCreate = $('#btnSubmitCreateMapping');
    const $btnSubmitCreateText = $('#btnSubmitCreateText');

    const $editForm = $('#editMappingForm');
    const $editAlert = $('#editMappingAlert');
    const $editMappingId = $('#editMappingId');
    const $editUserSearch = $('#editMappingUserSearch');
    const $editUserId = $('#editMappingUserId');
    const $editUserDropdown = $('#editMappingUserDropdown');
    const $editRoleSearch = $('#editMappingRoleSearch');
    const $editRoleId = $('#editMappingRoleId');
    const $editRoleDropdown = $('#editMappingRoleDropdown');
    const $btnSubmitEdit = $('#btnSubmitEditMapping');
    const $btnSubmitEditText = $('#btnSubmitEditText');

    const $btnConfirmDelete = $('#btnConfirmDeleteMapping');
    const $btnConfirmDeleteText = $('#btnConfirmDeleteText');

    const $toast = $('#dashToast');
    const $toastMessage = $('#dashToastMessage');
    let toastTimeout = null;

    let currentPageNumber = 1;
    let currentPageSize = 10;
    let currentSearchTerm = '';
    let searchDebounceTimer = null;
    let allFetchedMappings = [];
    let allUsers = [];
    let allRoles = [];
    let currentTotalCount = 0;
    let currentTotalPages = 1;
    let isFetching = false;
    let pendingDeleteMappingId = null;
    let mappingPermissions = { isInsert: false, isModify: false, isDelete: false };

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
            action: 'UserRoleMappings',
            apiBaseUrl: apiBaseUrl,
            onChange: function (perms) {
                mappingPermissions = {
                    isInsert: Boolean(perms && perms.isInsert),
                    isModify: Boolean(perms && perms.isModify),
                    isDelete: Boolean(perms && perms.isDelete)
                };
                window.RigidProPermissions.toggleButtonVisibility('#btnOpenCreateMappingModal', mappingPermissions.isInsert);
                if (allFetchedMappings.length > 0) renderTable(allFetchedMappings);
            }
        });
    }

    function extractItems(res) {
        const data = res?.data ?? res;
        if (Array.isArray(data)) return data;
        if (Array.isArray(data?.items)) return data.items;
        return [];
    }

    function loadUsersAndRoles() {
        $.ajax({
            url: GET_ALL_USERS_URL,
            type: 'GET',
            dataType: 'json',
            headers: getAuthHeaders(),
            cache: false,
            success: function (res) {
                allUsers = extractItems(res);
            }
        });

        $.ajax({
            url: GET_ALL_ROLES_URL,
            type: 'GET',
            dataType: 'json',
            headers: getAuthHeaders(),
            cache: false,
            success: function (res) {
                allRoles = extractItems(res);
                if (!allRoles.length) loadRolesFallback();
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
                allRoles = extractItems(res);
            }
        });
    }

    function bindSearchCombo($input, $hiddenId, $dropdown, getItemsFn, formatLabelFn, renderOptionHtmlFn) {
        let filteredItems = [];
        let activeIndex = -1;

        function selectItem(item) {
            if (!item) return;
            $hiddenId.val(item.id);
            $input.val(formatLabelFn(item));
            $dropdown.removeClass('show');
            activeIndex = -1;
        }

        function setActiveIndex(idx) {
            const $options = $dropdown.find('.combo-option');
            if (!$options.length) {
                activeIndex = -1;
                return;
            }
            if (idx < 0) idx = $options.length - 1;
            if (idx >= $options.length) idx = 0;
            activeIndex = idx;
            $options.removeClass('active');
            const $active = $options.eq(activeIndex).addClass('active');
            if ($active.length && $active[0].scrollIntoView) {
                $active[0].scrollIntoView({ block: 'nearest' });
            }
        }

        function renderDropdown(query) {
            const q = (query || '').trim().toLowerCase();
            filteredItems = getItemsFn().filter(item => formatLabelFn(item).toLowerCase().includes(q)).slice(0, 50);
            activeIndex = filteredItems.length > 0 ? 0 : -1;
            $dropdown.empty();

            if (!filteredItems.length) {
                $dropdown.append('<li class="px-3 py-2 small text-muted">No matches found</li>');
            } else {
                filteredItems.forEach((item, idx) => {
                    const $li = $(`<li class="combo-option ${idx === 0 ? 'active' : ''}" data-index="${idx}">${renderOptionHtmlFn(item)}</li>`);
                    $li.on('mouseenter', function () {
                        setActiveIndex(idx);
                    });
                    $li.on('mousedown', function (e) {
                        e.preventDefault();
                        selectItem(item);
                    });
                    $dropdown.append($li);
                });
            }
            $dropdown.addClass('show');
        }

        $input.on('focus', function () { renderDropdown($input.val()); });
        $input.on('input', function () {
            $hiddenId.val('');
            renderDropdown($input.val());
        });
        $input.on('keydown', function (e) {
            if (!$dropdown.hasClass('show')) {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    renderDropdown($input.val());
                }
                return;
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex(activeIndex + 1);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex(activeIndex - 1);
            } else if (e.key === 'Enter') {
                if (filteredItems.length > 0) {
                    e.preventDefault();
                    const chosen = activeIndex >= 0 ? filteredItems[activeIndex] : filteredItems[0];
                    selectItem(chosen);
                }
            } else if (e.key === 'Escape') {
                $dropdown.removeClass('show');
                activeIndex = -1;
            }
        });
        $input.on('blur', function () {
            setTimeout(() => $dropdown.removeClass('show'), 150);
        });
    }

    function getUserLabel(u) {
        const name = u.name || u.fullName || u.userName || '';
        const email = u.email ? ` (${u.email})` : '';
        return `${name}${email}`.trim();
    }

    function renderUserOptionHtml(u) {
        const name = escapeHtml(u.name || u.fullName || u.userName || '');
        const email = escapeHtml(u.email || u.userName || '');
        return `<div class="combo-option-title">${name}</div>${email ? `<div class="combo-option-sub">${email}</div>` : ''}`;
    }

    function getRoleLabel(r) {
        return r.name || '';
    }

    function renderRoleOptionHtml(r) {
        return `<div class="combo-option-title">${escapeHtml(r.name || '')}</div>`;
    }

    bindSearchCombo($createUserSearch, $createUserId, $createUserDropdown, () => allUsers, getUserLabel, renderUserOptionHtml);
    bindSearchCombo($createRoleSearch, $createRoleId, $createRoleDropdown, () => allRoles, getRoleLabel, renderRoleOptionHtml);
    bindSearchCombo($editUserSearch, $editUserId, $editUserDropdown, () => allUsers, getUserLabel, renderUserOptionHtml);
    bindSearchCombo($editRoleSearch, $editRoleId, $editRoleDropdown, () => allRoles, getRoleLabel, renderRoleOptionHtml);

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
            $errorMessageText.text(errMsg || 'Unable to load mappings.');
            $errorState.removeClass('d-none');
        }
    }

    function updateFilterResetVisibility() {
        $searchClearBtn.toggle(Boolean($searchInput.val()));
    }

    function fetchMappings() {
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
                    setViewState('error', res.message || 'Failed to load mappings.');
                    return;
                }

                const data = res?.data ?? res;
                const items = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
                allFetchedMappings = items;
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

    function getUserInitials(name) {
        const parts = (name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return '?';
        if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    function getMappingUserName(m) {
        return m.userFullName || m.fullName || m.name || m.userName || `User #${m.userId}`;
    }

    function getMappingUserEmail(m) {
        return m.email || m.userEmail || '';
    }

    function getMappingUserDisplay(m) {
        const name = getMappingUserName(m);
        const email = getMappingUserEmail(m);
        return email ? `${name} (${email})` : name;
    }

    function getMappingRoleDisplay(m) {
        return m.roleName || `Role #${m.roleId}`;
    }

    function renderTable(items) {
        $tableBody.empty();
        items.forEach(item => {
            const id = item.id ?? 0;
            const userName = getMappingUserName(item);
            const userEmail = getMappingUserEmail(item);
            const initials = escapeHtml(getUserInitials(userName));
            const roleText = escapeHtml(getMappingRoleDisplay(item));

            let actionHtml = `
                <button type="button" class="btn-action-icon btn-action-view js-view-mapping" data-id="${id}" title="View Details">
                    <i class="bi bi-eye"></i>
                </button>`;
            if (mappingPermissions.isModify) {
                actionHtml += `
                <button type="button" class="btn-action-icon btn-action-edit js-edit-mapping" data-id="${id}" title="Edit Mapping">
                    <i class="bi bi-pencil-square"></i>
                </button>`;
            }
            if (mappingPermissions.isDelete) {
                actionHtml += `
                <button type="button" class="btn-action-icon btn-action-delete js-delete-mapping" data-id="${id}" title="Delete Mapping">
                    <i class="bi bi-trash3"></i>
                </button>`;
            }

            $tableBody.append(`
                <tr>
                    <td><span class="mapping-id-pill">#${id}</span></td>
                    <td>
                        <div class="d-flex align-items-center gap-2">
                            <span class="user-avatar-initials">${initials}</span>
                            <div>
                                <div class="fw-semibold text-dark" style="line-height: 1.25;">${escapeHtml(userName)}</div>
                                ${userEmail ? `<div class="small text-muted" style="font-size: 0.78rem;">${escapeHtml(userEmail)}</div>` : ''}
                            </div>
                        </div>
                    </td>
                    <td><span class="role-pill-badge"><i class="bi bi-shield-lock-fill"></i> ${roleText}</span></td>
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
        fetchMappings();
    });

    function triggerSearch() {
        currentSearchTerm = ($searchInput.val() || '').trim();
        currentPageNumber = 1;
        fetchMappings();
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
    $searchClearBtn.on('click', function () { $searchInput.val(''); triggerSearch(); });
    $btnResetFilters.on('click', function () {
        $searchInput.val('');
        currentSearchTerm = '';
        currentPageNumber = 1;
        fetchMappings();
    });
    $pageSizeFilter.on('change', function () {
        currentPageSize = parseInt($(this).val(), 10) || 10;
        currentPageNumber = 1;
        fetchMappings();
    });
    $btnRetry.on('click', fetchMappings);

    // Create
    $btnOpenCreate.on('click', function () {
        $createForm[0].reset();
        $createUserId.val('');
        $createRoleId.val('');
        $createAlert.addClass('d-none').text('');
        createModalInstance?.show();
    });

    $createForm.on('submit', function (e) {
        e.preventDefault();
        const userId = parseInt($createUserId.val(), 10);
        const roleId = parseInt($createRoleId.val(), 10);
        if (!userId || !roleId) {
            $createAlert.removeClass('d-none').text('Please select both a User and a Role.');
            return;
        }
        $createAlert.addClass('d-none');
        $btnSubmitCreate.prop('disabled', true);
        $btnSubmitCreateText.text('Saving...');

        $.ajax({
            url: BASE_MAPPING_URL,
            type: 'POST',
            contentType: 'application/json',
            headers: getAuthHeaders(),
            data: JSON.stringify({ userId, roleId }),
            success: function (res) {
                if (res && res.succeeded === false) {
                    $createAlert.removeClass('d-none').text(res.message || 'Failed to assign role.');
                    return;
                }
                createModalInstance?.hide();
                showToast(res?.message || 'Role assigned successfully.');
                fetchMappings();
            },
            error: function (xhr) {
                $createAlert.removeClass('d-none').text(xhr.responseJSON?.message || 'Failed to assign role.');
            },
            complete: function () {
                $btnSubmitCreate.prop('disabled', false);
                $btnSubmitCreateText.text('Save Mapping');
            }
        });
    });

    // View
    $tableBody.on('click', '.js-view-mapping', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedMappings.find(m => m.id === id);
        if (!item) return;
        $('#viewMappingId').text(`#${item.id}`);
        $('#viewMappingUser').text(getMappingUserDisplay(item));
        $('#viewMappingRole').text(getMappingRoleDisplay(item));
        viewModalInstance?.show();
    });

    // Edit
    $tableBody.on('click', '.js-edit-mapping', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedMappings.find(m => m.id === id);
        if (!item) return;
        $editAlert.addClass('d-none').text('');
        $editMappingId.val(item.id);
        $editUserId.val(item.userId || '');
        $editUserSearch.val(getMappingUserDisplay(item));
        $editRoleId.val(item.roleId || '');
        $editRoleSearch.val(getMappingRoleDisplay(item));
        editModalInstance?.show();
    });

    $editForm.on('submit', function (e) {
        e.preventDefault();
        const id = parseInt($editMappingId.val(), 10);
        const userId = parseInt($editUserId.val(), 10);
        const roleId = parseInt($editRoleId.val(), 10);
        if (!userId || !roleId) {
            $editAlert.removeClass('d-none').text('Please select both a User and a Role.');
            return;
        }
        $editAlert.addClass('d-none');
        $btnSubmitEdit.prop('disabled', true);
        $btnSubmitEditText.text('Updating...');

        $.ajax({
            url: BASE_MAPPING_URL,
            type: 'PUT',
            contentType: 'application/json',
            headers: getAuthHeaders(),
            data: JSON.stringify({ id, userId, roleId }),
            success: function (res) {
                if (res && res.succeeded === false) {
                    $editAlert.removeClass('d-none').text(res.message || 'Failed to update mapping.');
                    return;
                }
                editModalInstance?.hide();
                showToast(res?.message || 'Mapping updated successfully.');
                fetchMappings();
            },
            error: function (xhr) {
                $editAlert.removeClass('d-none').text(xhr.responseJSON?.message || 'Failed to update mapping.');
            },
            complete: function () {
                $btnSubmitEdit.prop('disabled', false);
                $btnSubmitEditText.text('Update Mapping');
            }
        });
    });

    // Delete
    $tableBody.on('click', '.js-delete-mapping', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedMappings.find(m => m.id === id);
        if (!item) return;
        pendingDeleteMappingId = id;
        $('#deleteTargetId').text(`#${item.id}`);
        $('#deleteTargetUser').text(getMappingUserDisplay(item));
        $('#deleteTargetRole').text(`Role: ${getMappingRoleDisplay(item)}`);
        deleteModalInstance?.show();
    });

    $btnConfirmDelete.on('click', function () {
        if (!pendingDeleteMappingId) return;
        $btnConfirmDelete.prop('disabled', true);
        $btnConfirmDeleteText.text('Removing...');

        $.ajax({
            url: `${BASE_MAPPING_URL}/${pendingDeleteMappingId}`,
            type: 'DELETE',
            headers: getAuthHeaders(),
            success: function (res) {
                if (res && res.succeeded === false) {
                    showToast(res.message || 'Failed to remove mapping.', false);
                    return;
                }
                deleteModalInstance?.hide();
                showToast(res?.message || 'Mapping removed successfully.');
                fetchMappings();
            },
            error: function (xhr) {
                showToast(xhr.responseJSON?.message || 'Failed to remove mapping.', false);
            },
            complete: function () {
                $btnConfirmDelete.prop('disabled', false);
                $btnConfirmDeleteText.text('Delete Mapping');
                pendingDeleteMappingId = null;
            }
        });
    });

    resolvePermissions();
    loadUsersAndRoles();
    fetchMappings();
});
