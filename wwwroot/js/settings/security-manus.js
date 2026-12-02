/**
 * Rigid Pro Soft - Settings SecurityManus Management (security-manus.js)
 * ------------------------------------------------------------------------
 * API Endpoints:
 *   GET    {ApiBaseUrl}/api/SecurityManu/GetAll?SearchTerm={term}&PageNumber={page}&PageSize={size}
 *   GET    {ApiBaseUrl}/api/SecurityManu/GetAllParentMenus
 *   POST   {ApiBaseUrl}/api/SecurityManu
 *   PUT    {ApiBaseUrl}/api/SecurityManu
 *   DELETE {ApiBaseUrl}/api/SecurityManu/{id}
 */

$(function () {
    'use strict';

    const $container = $('#securityManusPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_URL = `${apiBaseUrl}/api/SecurityManu/GetAll`;
    const GET_ALL_PARENT_MENUS_URL = `${apiBaseUrl}/api/SecurityManu/GetAllParentMenus`;
    const BASE_SECMANU_URL = `${apiBaseUrl}/api/SecurityManu`;

    const $table = $('#secManuTable');
    const $tableBody = $('#secManuTableBody');
    const $emptyState = $('#tableEmptyState');
    const $loadingState = $('#tableLoadingState');
    const $noResultsState = $('#tableNoResultsState');
    const $errorState = $('#tableErrorState');
    const $errorMessageText = $('#errorMessageText');
    const $tableCountSummary = $('#tableCountSummary');
    const $paginationNav = $('#secManuPaginationNav');
    const $paginationUl = $('#secManuPaginationUl');

    const $searchInput = $('#searchSecManuInput');
    const $searchClearBtn = $('#searchClearBtn');
    const $btnSearchSubmit = $('#btnSearchSubmit');
    const $pageSizeFilter = $('#filterPageSize');
    const $btnResetFilters = $('#btnResetFilters');
    const $btnRetry = $('#btnRetrySecManu');

    const createModalInstance = $('#createSecManuModal').length ? new bootstrap.Modal($('#createSecManuModal')[0]) : null;
    const editModalInstance = $('#editSecManuModal').length ? new bootstrap.Modal($('#editSecManuModal')[0]) : null;
    const viewModalInstance = $('#viewSecManuModal').length ? new bootstrap.Modal($('#viewSecManuModal')[0]) : null;
    const deleteModalInstance = $('#deleteSecManuModal').length ? new bootstrap.Modal($('#deleteSecManuModal')[0]) : null;

    const $btnOpenCreate = $('#btnOpenCreateSecManuModal');
    const $createForm = $('#createSecManuForm');
    const $createAlert = $('#createSecManuAlert');
    const $createParentManuId = $('#createParentManuId');
    const $createParentMenuSearch = $('#createParentMenuSearch');
    const $clearCreateParentMenu = $('#clearCreateParentMenu');
    const $createParentMenuDropdown = $('#createParentMenuDropdown');
    const $createManuName = $('#createManuName');
    const $createControllerName = $('#createControllerName');
    const $createActionName = $('#createActionName');
    const $createIcon = $('#createIcon');
    const $createIconPreview = $('#createIconPreview');
    const $createSort = $('#createSort');
    const $btnSubmitCreate = $('#btnSubmitCreateSecManu');
    const $btnSubmitCreateText = $('#btnSubmitCreateText');

    const $editForm = $('#editSecManuForm');
    const $editAlert = $('#editSecManuAlert');
    const $editId = $('#editSecManuId');
    const $editParentManuId = $('#editParentManuId');
    const $editParentMenuSearch = $('#editParentMenuSearch');
    const $clearEditParentMenu = $('#clearEditParentMenu');
    const $editParentMenuDropdown = $('#editParentMenuDropdown');
    const $editManuName = $('#editManuName');
    const $editControllerName = $('#editControllerName');
    const $editActionName = $('#editActionName');
    const $editIcon = $('#editIcon');
    const $editIconPreview = $('#editIconPreview');
    const $editSort = $('#editSort');
    const $btnSubmitEdit = $('#btnSubmitEditSecManu');
    const $btnSubmitEditText = $('#btnSubmitEditText');

    const $btnConfirmDelete = $('#btnConfirmDeleteSecManu');
    const $btnConfirmDeleteText = $('#btnConfirmDeleteText');

    const $toast = $('#dashToast');
    const $toastMessage = $('#dashToastMessage');
    let toastTimeout = null;

    let currentPageNumber = 1;
    let currentPageSize = 100;
    let currentSearchTerm = '';
    let searchDebounceTimer = null;
    let allFetchedItems = [];
    let parentMenusList = [];
    let currentTotalCount = 0;
    let currentTotalPages = 1;
    let isFetching = false;
    let pendingDeleteId = null;
    let menuPermissions = { isInsert: false, isModify: false, isDelete: false };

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

    function sanitizeIcon(icon) {
        if (!icon || typeof icon !== 'string') return 'bi bi-folder';
        const cleaned = icon.replace(/[^a-zA-Z0-9\s\-_]/g, '').trim();
        return cleaned || 'bi bi-folder';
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
        if (!window.ZamZamPermissions) return;
        window.ZamZamPermissions.resolvePagePermissions({
            controller: 'Settings',
            action: 'SecurityManus',
            apiBaseUrl: apiBaseUrl,
            onChange: function (perms) {
                menuPermissions = {
                    isInsert: Boolean(perms && perms.isInsert),
                    isModify: Boolean(perms && perms.isModify),
                    isDelete: Boolean(perms && perms.isDelete)
                };
                window.ZamZamPermissions.toggleButtonVisibility('#btnOpenCreateSecManuModal', menuPermissions.isInsert);
                if (allFetchedItems.length > 0) renderTable(allFetchedItems);
            }
        });
    }

    function loadParentMenus() {
        $.ajax({
            url: GET_ALL_PARENT_MENUS_URL,
            type: 'GET',
            dataType: 'json',
            headers: getAuthHeaders(),
            cache: false,
            success: function (res) {
                const data = res?.data ?? res;
                parentMenusList = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
            }
        });
    }

    function bindParentCombo($input, $hiddenId, $dropdown, $clearBtn) {
        function render(query) {
            const q = (query || '').trim().toLowerCase();
            const items = parentMenusList.filter(m => (m.manuName || '').toLowerCase().includes(q));
            $dropdown.empty();
            if (!items.length) {
                $dropdown.append('<li class="px-3 py-2 small text-muted">No parent menus found</li>');
            } else {
                items.forEach(m => {
                    const $li = $(`<li class="combo-option">${escapeHtml(m.manuName)}</li>`);
                    $li.on('mousedown', function (e) {
                        e.preventDefault();
                        $hiddenId.val(m.id);
                        $input.val(m.manuName);
                        $dropdown.removeClass('show');
                    });
                    $dropdown.append($li);
                });
            }
            $dropdown.addClass('show');
        }

        $input.on('focus', () => render($input.val()));
        $input.on('input', () => { $hiddenId.val(''); render($input.val()); });
        $input.on('blur', () => setTimeout(() => $dropdown.removeClass('show'), 150));
        $clearBtn.on('click', () => { $hiddenId.val(''); $input.val(''); });
    }

    bindParentCombo($createParentMenuSearch, $createParentManuId, $createParentMenuDropdown, $clearCreateParentMenu);
    bindParentCombo($editParentMenuSearch, $editParentManuId, $editParentMenuDropdown, $clearEditParentMenu);

    $createIcon.on('input', function () { $createIconPreview.attr('class', sanitizeIcon($(this).val())); });
    $editIcon.on('input', function () { $editIconPreview.attr('class', sanitizeIcon($(this).val())); });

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
            $errorMessageText.text(errMsg || 'Unable to load menus.');
            $errorState.removeClass('d-none');
        }
    }

    function updateFilterResetVisibility() {
        const hasFilter = Boolean(currentSearchTerm);
        $btnResetFilters.toggleClass('d-none', !hasFilter);
        $searchClearBtn.toggle(Boolean($searchInput.val()));
    }

    function fetchMenus() {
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
                    setViewState('error', res.message || 'Failed to load menus.');
                    return;
                }

                const data = res?.data ?? res;
                const items = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
                allFetchedItems = items;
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

    function getParentName(item) {
        if (item.parentManuName) return item.parentManuName;
        if (!item.parentManuId) return 'Root';
        const match = parentMenusList.find(p => p.id === item.parentManuId) || allFetchedItems.find(p => p.id === item.parentManuId);
        return match ? match.manuName : `#${item.parentManuId}`;
    }

    function renderTable(items) {
        $tableBody.empty();
        items.forEach(item => {
            const id = item.id ?? 0;
            const name = escapeHtml(item.manuName || '');
            const parentText = escapeHtml(getParentName(item));
            const route = (item.controllerName && item.actionName)
                ? `<code>${escapeHtml(item.controllerName)}/${escapeHtml(item.actionName)}</code>`
                : '<span class="text-muted small">—</span>';
            const iconCls = sanitizeIcon(item.icon);
            const sort = item.sort ?? 0;

            let actionHtml = `
                <button type="button" class="dash-action-btn btn-view js-view-secmanu" data-id="${id}" title="View Details">
                    <i class="bi bi-eye"></i>
                </button>`;
            if (menuPermissions.isModify) {
                actionHtml += `
                <button type="button" class="dash-action-btn btn-edit js-edit-secmanu" data-id="${id}" title="Edit Menu">
                    <i class="bi bi-pencil-square"></i>
                </button>`;
            }
            if (menuPermissions.isDelete) {
                actionHtml += `
                <button type="button" class="dash-action-btn btn-delete js-delete-secmanu" data-id="${id}" title="Delete Menu">
                    <i class="bi bi-trash3"></i>
                </button>`;
            }

            $tableBody.append(`
                <tr>
                    <td><span class="secmanu-id-pill">#${id}</span></td>
                    <td class="fw-semibold text-dark">${name}</td>
                    <td><span class="badge bg-light text-secondary border">${parentText}</span></td>
                    <td>${route}</td>
                    <td class="text-center"><i class="${iconCls} fs-5 text-primary"></i></td>
                    <td class="text-center fw-semibold">${sort}</td>
                    <td class="text-end">
                        <div class="dash-action-btn-group justify-content-end">${actionHtml}</div>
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
        if (currentTotalPages <= 1) {
            $paginationNav.addClass('d-none');
            return;
        }
        $paginationNav.removeClass('d-none');

        const prevDisabled = currentPageNumber <= 1 ? 'disabled' : '';
        $paginationUl.append(`<li class="page-item ${prevDisabled}"><button class="page-link" data-page="${currentPageNumber - 1}">&laquo;</button></li>`);
        for (let p = 1; p <= currentTotalPages; p++) {
            const active = p === currentPageNumber ? 'active' : '';
            $paginationUl.append(`<li class="page-item ${active}"><button class="page-link" data-page="${p}">${p}</button></li>`);
        }
        const nextDisabled = currentPageNumber >= currentTotalPages ? 'disabled' : '';
        $paginationUl.append(`<li class="page-item ${nextDisabled}"><button class="page-link" data-page="${currentPageNumber + 1}">&raquo;</button></li>`);
    }

    $paginationUl.on('click', '.page-link', function () {
        const page = parseInt($(this).data('page'), 10);
        if (!page || page < 1 || page > currentTotalPages || page === currentPageNumber) return;
        currentPageNumber = page;
        fetchMenus();
    });

    function triggerSearch() {
        currentSearchTerm = ($searchInput.val() || '').trim();
        currentPageNumber = 1;
        fetchMenus();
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
        fetchMenus();
    });
    $pageSizeFilter.on('change', function () {
        currentPageSize = parseInt($(this).val(), 10) || 100;
        currentPageNumber = 1;
        fetchMenus();
    });
    $btnRetry.on('click', fetchMenus);

    // Create
    $btnOpenCreate.on('click', function () {
        $createForm[0].reset();
        $createParentManuId.val('');
        $createIconPreview.attr('class', 'bi bi-folder');
        $createAlert.addClass('d-none').text('');
        createModalInstance?.show();
    });

    $createForm.on('submit', function (e) {
        e.preventDefault();
        const manuName = ($createManuName.val() || '').trim();
        if (!manuName) {
            $createAlert.removeClass('d-none').text('Menu Name is required.');
            return;
        }
        const parentVal = $createParentManuId.val();
        const payload = {
            parentManuId: parentVal ? parseInt(parentVal, 10) : null,
            manuName: manuName,
            controllerName: ($createControllerName.val() || '').trim() || null,
            actionName: ($createActionName.val() || '').trim() || null,
            icon: ($createIcon.val() || '').trim() || null,
            sort: parseInt($createSort.val(), 10) || 0
        };

        $createAlert.addClass('d-none');
        $btnSubmitCreate.prop('disabled', true);
        $btnSubmitCreateText.text('Saving...');

        $.ajax({
            url: BASE_SECMANU_URL,
            type: 'POST',
            contentType: 'application/json',
            headers: getAuthHeaders(),
            data: JSON.stringify(payload),
            success: function (res) {
                if (res && res.succeeded === false) {
                    $createAlert.removeClass('d-none').text(res.message || 'Failed to create menu.');
                    return;
                }
                createModalInstance?.hide();
                showToast(res?.message || 'Security menu created successfully.');
                loadParentMenus();
                fetchMenus();
            },
            error: function (xhr) {
                $createAlert.removeClass('d-none').text(xhr.responseJSON?.message || 'Failed to create menu.');
            },
            complete: function () {
                $btnSubmitCreate.prop('disabled', false);
                $btnSubmitCreateText.text('Save Menu');
            }
        });
    });

    // View
    $tableBody.on('click', '.js-view-secmanu', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedItems.find(m => m.id === id);
        if (!item) return;
        $('#viewSecManuId').text(`#${item.id}`);
        $('#viewSecManuSort').text(item.sort ?? 0);
        $('#viewSecManuName').text(item.manuName || '—');
        $('#viewSecManuParent').text(getParentName(item));
        $('#viewSecManuController').text(item.controllerName || '—');
        $('#viewSecManuAction').text(item.actionName || '—');
        $('#viewSecManuIcon').html(`<i class="${sanitizeIcon(item.icon)} me-2"></i> ${escapeHtml(item.icon || '—')}`);
        viewModalInstance?.show();
    });

    // Edit
    $tableBody.on('click', '.js-edit-secmanu', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedItems.find(m => m.id === id);
        if (!item) return;
        $editAlert.addClass('d-none').text('');
        $editId.val(item.id);
        $editManuName.val(item.manuName || '');
        $editParentManuId.val(item.parentManuId ?? '');
        $editParentMenuSearch.val(item.parentManuId ? getParentName(item) : '');
        $editControllerName.val(item.controllerName || '');
        $editActionName.val(item.actionName || '');
        $editIcon.val(item.icon || '');
        $editIconPreview.attr('class', sanitizeIcon(item.icon));
        $editSort.val(item.sort ?? 0);
        editModalInstance?.show();
    });

    $editForm.on('submit', function (e) {
        e.preventDefault();
        const id = parseInt($editId.val(), 10);
        const manuName = ($editManuName.val() || '').trim();
        if (!manuName) {
            $editAlert.removeClass('d-none').text('Menu Name is required.');
            return;
        }
        const parentVal = $editParentManuId.val();
        const payload = {
            id: id,
            parentManuId: parentVal ? parseInt(parentVal, 10) : null,
            manuName: manuName,
            controllerName: ($editControllerName.val() || '').trim() || null,
            actionName: ($editActionName.val() || '').trim() || null,
            icon: ($editIcon.val() || '').trim() || null,
            sort: parseInt($editSort.val(), 10) || 0
        };

        $editAlert.addClass('d-none');
        $btnSubmitEdit.prop('disabled', true);
        $btnSubmitEditText.text('Updating...');

        $.ajax({
            url: BASE_SECMANU_URL,
            type: 'PUT',
            contentType: 'application/json',
            headers: getAuthHeaders(),
            data: JSON.stringify(payload),
            success: function (res) {
                if (res && res.succeeded === false) {
                    $editAlert.removeClass('d-none').text(res.message || 'Failed to update menu.');
                    return;
                }
                editModalInstance?.hide();
                showToast(res?.message || 'Security menu updated successfully.');
                loadParentMenus();
                fetchMenus();
            },
            error: function (xhr) {
                $editAlert.removeClass('d-none').text(xhr.responseJSON?.message || 'Failed to update menu.');
            },
            complete: function () {
                $btnSubmitEdit.prop('disabled', false);
                $btnSubmitEditText.text('Update Menu');
            }
        });
    });

    // Delete
    $tableBody.on('click', '.js-delete-secmanu', function () {
        const id = Number($(this).data('id'));
        const item = allFetchedItems.find(m => m.id === id);
        if (!item) return;
        pendingDeleteId = id;
        $('#deleteTargetId').text(`#${item.id}`);
        $('#deleteTargetName').text(item.manuName || 'Menu');
        $('#deleteTargetRoute').text(item.controllerName && item.actionName ? `${item.controllerName}/${item.actionName}` : 'Parent / Group Menu');
        deleteModalInstance?.show();
    });

    $btnConfirmDelete.on('click', function () {
        if (!pendingDeleteId) return;
        $btnConfirmDelete.prop('disabled', true);
        $btnConfirmDeleteText.text('Deleting...');

        $.ajax({
            url: `${BASE_SECMANU_URL}/${pendingDeleteId}`,
            type: 'DELETE',
            headers: getAuthHeaders(),
            success: function (res) {
                if (res && res.succeeded === false) {
                    showToast(res.message || 'Failed to delete menu.', false);
                    return;
                }
                deleteModalInstance?.hide();
                showToast(res?.message || 'Security menu deleted successfully.');
                loadParentMenus();
                fetchMenus();
            },
            error: function (xhr) {
                showToast(xhr.responseJSON?.message || 'Failed to delete menu.', false);
            },
            complete: function () {
                $btnConfirmDelete.prop('disabled', false);
                $btnConfirmDeleteText.text('Delete Menu');
                pendingDeleteId = null;
            }
        });
    });

    resolvePermissions();
    loadParentMenus();
    fetchMenus();
});
