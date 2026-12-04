/**
 * Rigid Pro Soft - Settings User Role Mappings (user-role-mappings.js)
 * ------------------------------------------------------------------------
 * Handles fetching, searching, pagination, viewing, creating, editing, and deleting user role mappings.
 * API Endpoints:
 *   GET    {ApiBaseUrl}/api/UserRoleMapping/GetAll?SearchTerm={term}&PageNumber={page}&PageSize={size}
 *   POST   {ApiBaseUrl}/api/UserRoleMapping
 *   PUT    {ApiBaseUrl}/api/UserRoleMapping
 *   DELETE {ApiBaseUrl}/api/UserRoleMapping/{id}
 *   GET    {ApiBaseUrl}/api/Company/GetAllCompanies
 *   GET    {ApiBaseUrl}/api/Users/GetAllUsers/{companyId}
 *   GET    {ApiBaseUrl}/api/Role/GetAllRoles/{companyId} (fallback: /api/Role/GetAll?CompanyId={companyId})
 */

$(function () {
    'use strict';

    // 1. Configuration & DOM Elements
    const $container = $('#userRoleMappingsPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');

    // Mixed content safeguard
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_URL = `${apiBaseUrl}/api/UserRoleMapping/GetAll`;
    const GET_ALL_COMPANIES_URL = `${apiBaseUrl}/api/Company/GetAllCompanies`;
    const BASE_MAPPING_URL = `${apiBaseUrl}/api/UserRoleMapping`;
    const GET_ALL_USERS_URL = `${apiBaseUrl}/api/Users/GetAllUsers`;
    const GET_ALL_ROLES_URL = `${apiBaseUrl}/api/Role/GetAllRoles`;
    const GET_ALL_ROLES_FALLBACK_URL = `${apiBaseUrl}/api/Role/GetAll`;

    // Company Combobox Elements
    const $companyCombobox = $('#companySearchCombobox');
    const $selectedCompanyId = $('#selectedCompanyId');
    const $companySearchInput = $('#companySearchInput');
    const $clearCompanySearchBtn = $('#clearCompanySearchBtn');
    const $companyDropdown = $('#companySearchDropdown');
    const $selectedCompanyBadgeWrap = $('#selectedCompanyBadgeWrap');
    const $selectedCompanyBadgeText = $('#selectedCompanyBadgeText');

    // Table & States
    const $table = $('#mappingsTable');
    const $tableBody = $('#mappingsTableBody');
    const $selectCompanyState = $('#tableSelectCompanyState');
    const $emptyState = $('#tableEmptyState');
    const $loadingState = $('#tableLoadingState');
    const $noResultsState = $('#tableNoResultsState');
    const $errorState = $('#tableErrorState');
    const $errorMessageText = $('#errorMessageText');
    const $tableCountSummary = $('#tableCountSummary');
    const $paginationNav = $('#mappingsPaginationNav');
    const $paginationUl = $('#mappingsPaginationUl');

    // Controls
    const $searchInput = $('#searchMappingInput');
    const $searchClearBtn = $('#searchClearBtn');
    const $btnSearchSubmit = $('#btnSearchSubmit');
    const $pageSizeFilter = $('#filterPageSize');
    const $btnResetFilters = $('#btnResetFilters');
    const $btnRetry = $('#btnRetryMappings');

    // Modals & Toast
    const $createModalEl = $('#createMappingModal');
    const createModalInstance = ($createModalEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Modal($createModalEl[0])
        : null;

    const $btnOpenCreate = $('#btnOpenCreateMappingModal');
    const $createForm = $('#createMappingForm');
    const $createAlert = $('#createMappingAlert');
    const $createUserSearch = $('#createMappingUserSearch');
    const $createUserId = $('#createMappingUserId');
    const $createRoleSearch = $('#createMappingRoleSearch');
    const $createRoleId = $('#createMappingRoleId');
    const $btnSubmitCreate = $('#btnSubmitCreateMapping');
    const $btnSubmitCreateText = $('#btnSubmitCreateText');

    const $editModalEl = $('#editMappingModal');
    const editModalInstance = ($editModalEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Modal($editModalEl[0])
        : null;

    const $editForm = $('#editMappingForm');
    const $editAlert = $('#editMappingAlert');
    const $editMappingId = $('#editMappingId');
    const $editUserSearch = $('#editMappingUserSearch');
    const $editUserId = $('#editMappingUserId');
    const $editRoleSearch = $('#editMappingRoleSearch');
    const $editRoleId = $('#editMappingRoleId');
    const $btnSubmitEdit = $('#btnSubmitEditMapping');
    const $btnSubmitEditText = $('#btnSubmitEditText');

    const $viewModalEl = $('#viewMappingModal');
    const viewModalInstance = ($viewModalEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Modal($viewModalEl[0])
        : null;

    const $deleteModalEl = $('#deleteMappingModal');
    const deleteModalInstance = ($deleteModalEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Modal($deleteModalEl[0])
        : null;

    const $btnConfirmDelete = $('#btnConfirmDeleteMapping');
    const $btnConfirmDeleteText = $('#btnConfirmDeleteText');

    const $toastEl = $('#dashToast');
    const toastInstance = ($toastEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Toast($toastEl[0], { delay: 3500 })
        : null;
    const $toastMessage = $('#dashToastMessage');

    // State Variables
    let companiesList = [];
    let filteredCompanies = [];
    let highlightedCompanyIndex = -1;
    let currentCompany = null;
    let currentPageNumber = 1;
    let currentPageSize = 10;
    let currentSearchTerm = '';
    let searchDebounceTimer = null;
    let allFetchedMappings = [];
    let currentTotalCount = 0;
    let currentTotalPages = 1;
    let hasPreviousPage = false;
    let hasNextPage = false;
    let isFetching = false;
    let pendingDeleteMappingId = null;
    let mappingPermissions = { isInsert: false, isModify: false, isDelete: false };

    // 2. Helper Utilities
    function getAuthToken() {
        let token = localStorage.getItem('token') || '';
        if (!token) {
            const match = document.cookie.match(/(?:^|;\s*)(?:rigidpro_token|token)=([^;]*)/);
            if (match) token = decodeURIComponent(match[1]);
        }
        return token;
    }

    function escapeHtml(text) {
        if (text === null || text === undefined) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function getInitials(name) {
        if (!name || !name.trim()) return 'U';
        const parts = name.trim().split(/\s+/);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return parts[0].substring(0, 2).toUpperCase();
    }

    function showToast(message, isSuccess = true) {
        if (!toastInstance) return;
        $toastMessage.text(message);
        const $icon = $toastEl.find('.dash-toast-icon');
        if (isSuccess) {
            $icon.attr('class', 'bi bi-check-circle-fill text-success fs-5 dash-toast-icon');
        } else {
            $icon.attr('class', 'bi bi-exclamation-triangle-fill text-danger fs-5 dash-toast-icon');
        }
        toastInstance.show();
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
                if (allFetchedMappings.length > 0) {
                    renderMappingsTable(allFetchedMappings);
                }
            }
        });
    }

    function showState(state) {
        $selectCompanyState.addClass('d-none');
        $loadingState.addClass('d-none');
        $emptyState.addClass('d-none');
        $noResultsState.addClass('d-none');
        $errorState.addClass('d-none');
        $table.removeClass('d-none');
        $paginationNav.removeClass('d-none');

        switch (state) {
            case 'select-company':
                $table.addClass('d-none');
                $selectCompanyState.removeClass('d-none');
                $paginationNav.addClass('d-none');
                break;
            case 'loading':
                $table.addClass('d-none');
                $loadingState.removeClass('d-none');
                break;
            case 'empty':
                $table.addClass('d-none');
                $emptyState.removeClass('d-none');
                $paginationNav.addClass('d-none');
                break;
            case 'no-results':
                $table.addClass('d-none');
                $noResultsState.removeClass('d-none');
                $paginationNav.addClass('d-none');
                break;
            case 'error':
                $table.addClass('d-none');
                $errorState.removeClass('d-none');
                $paginationNav.addClass('d-none');
                break;
            case 'normal':
            default:
                break;
        }
    }

    // 2b. Company Search Combobox
    function extractCompaniesArray(res) {
        if (res && res.succeeded !== false && res.data) {
            if (Array.isArray(res.data)) return res.data;
            if (Array.isArray(res.data.items)) return res.data.items;
        }
        if (Array.isArray(res)) return res;
        return [];
    }

    function loadCompanies() {
        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        $.ajax({
            url: GET_ALL_COMPANIES_URL,
            type: 'GET',
            dataType: 'json',
            headers: headers,
            cache: false,
            success: function (res) {
                companiesList = extractCompaniesArray(res);
                if ($companyDropdown.hasClass('show')) {
                    renderCompanyDropdown($companySearchInput.val());
                }
            },
            error: function (xhr) {
                console.error('[UserRoleMappings] Failed to load companies:', xhr);
                companiesList = [];
            }
        });
    }

    function renderCompanyDropdown(filterText) {
        const query = (filterText || '').trim().toLowerCase();
        filteredCompanies = companiesList.filter(function (company) {
            const name = (company.name || '').toLowerCase();
            const code = (company.companyCode || '').toLowerCase();
            return !query || name.includes(query) || code.includes(query);
        });

        highlightedCompanyIndex = filteredCompanies.length > 0 ? 0 : -1;
        $companyDropdown.empty();

        if (filteredCompanies.length === 0) {
            $companyDropdown.append('<li class="company-empty">No matching companies found</li>');
            return;
        }

        const selectedId = $selectedCompanyId.val();
        filteredCompanies.forEach(function (company, idx) {
            const isSelected = String(company.id) === String(selectedId);
            const isActive = idx === highlightedCompanyIndex;
            const codeLabel = company.companyCode ? `(${escapeHtml(company.companyCode)})` : `#${company.id}`;
            $companyDropdown.append(`
                <li class="company-option ${isActive ? 'active' : ''} ${isSelected ? 'selected' : ''}"
                    data-index="${idx}"
                    data-id="${company.id}"
                    role="option"
                    aria-selected="${isSelected ? 'true' : 'false'}">
                    <span class="d-flex align-items-center gap-2">
                        <i class="bi bi-building text-primary"></i>
                        <span>${escapeHtml(company.name || 'Unnamed Company')}</span>
                    </span>
                    <span class="text-muted small">${codeLabel}</span>
                </li>
            `);
        });
    }

    function openCompanyDropdown() {
        renderCompanyDropdown($companySearchInput.val());
        $companyDropdown.addClass('show');
        $companySearchInput.attr('aria-expanded', 'true');
    }

    function closeCompanyDropdown() {
        $companyDropdown.removeClass('show');
        $companySearchInput.attr('aria-expanded', 'false');
        highlightedCompanyIndex = -1;
    }

    function updateCompanyHighlight() {
        const $options = $companyDropdown.find('.company-option');
        $options.removeClass('active');
        if (highlightedCompanyIndex >= 0 && highlightedCompanyIndex < $options.length) {
            const $active = $options.eq(highlightedCompanyIndex);
            $active.addClass('active');
            $active[0].scrollIntoView({ block: 'nearest' });
        }
    }

    function selectCompany(company) {
        if (!company) return;
        currentCompany = company;
        $selectedCompanyId.val(company.id);
        $companySearchInput.val(company.name || '');
        $clearCompanySearchBtn.show();
        $selectedCompanyBadgeText.text(`${company.name || 'Company'} (#${company.id})`);
        $selectedCompanyBadgeWrap.removeClass('d-none');
        closeCompanyDropdown();
        currentPageNumber = 1;
        loadMappings();
    }

    function clearSelectedCompany() {
        currentCompany = null;
        allFetchedMappings = [];
        currentTotalCount = 0;
        $selectedCompanyId.val('');
        $companySearchInput.val('');
        $clearCompanySearchBtn.hide();
        $selectedCompanyBadgeWrap.addClass('d-none');
        $tableBody.empty();
        $tableCountSummary.text('Showing 0 to 0 of 0 entries');
        showState('select-company');
    }

    $companySearchInput.on('focus', function () {
        openCompanyDropdown();
    });

    $companySearchInput.on('input', function () {
        const val = $(this).val();
        if (val.trim().length > 0) {
            $clearCompanySearchBtn.show();
        } else {
            $clearCompanySearchBtn.hide();
        }
        openCompanyDropdown();
    });

    $companySearchInput.on('keydown', function (e) {
        const isOpen = $companyDropdown.hasClass('show');

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!isOpen) {
                openCompanyDropdown();
                return;
            }
            if (filteredCompanies.length > 0) {
                highlightedCompanyIndex = (highlightedCompanyIndex + 1) % filteredCompanies.length;
                updateCompanyHighlight();
            }
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (!isOpen) {
                openCompanyDropdown();
                return;
            }
            if (filteredCompanies.length > 0) {
                highlightedCompanyIndex = (highlightedCompanyIndex - 1 + filteredCompanies.length) % filteredCompanies.length;
                updateCompanyHighlight();
            }
        } else if (e.key === 'Enter') {
            if (isOpen && highlightedCompanyIndex >= 0 && highlightedCompanyIndex < filteredCompanies.length) {
                e.preventDefault();
                selectCompany(filteredCompanies[highlightedCompanyIndex]);
            }
        } else if (e.key === 'Escape') {
            if (isOpen) {
                e.preventDefault();
                closeCompanyDropdown();
            }
        }
    });

    $companyDropdown.on('mousedown', '.company-option', function (e) {
        e.preventDefault();
        const idx = parseInt($(this).data('index'), 10);
        if (!isNaN(idx) && filteredCompanies[idx]) {
            selectCompany(filteredCompanies[idx]);
        }
    });

    $clearCompanySearchBtn.on('click', function () {
        clearSelectedCompany();
        $companySearchInput.trigger('focus');
        openCompanyDropdown();
    });

    $(document).on('click', function (e) {
        if (!$companyCombobox.is(e.target) && $companyCombobox.has(e.target).length === 0) {
            closeCompanyDropdown();
        }
    });

    // 3. Load User Role Mappings from API
    function loadMappings() {
        if (!currentCompany || !currentCompany.id) {
            showState('select-company');
            $tableCountSummary.text('Showing 0 to 0 of 0 entries');
            return;
        }

        if (isFetching) return;
        isFetching = true;

        showState('loading');
        $tableBody.empty();

        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const queryParams = {
            CompanyId: currentCompany.id,
            PageNumber: currentPageNumber,
            PageSize: currentPageSize
        };

        if (currentSearchTerm && currentSearchTerm.trim() !== '') {
            queryParams.SearchTerm = currentSearchTerm.trim();
        }

        $.ajax({
            url: GET_ALL_URL,
            type: 'GET',
            data: queryParams,
            dataType: 'json',
            headers: headers,
            cache: false,
            timeout: 15000,
            success: function (response) {
                if (response && response.succeeded !== false && response.data) {
                    const dataObj = response.data;
                    const items = Array.isArray(dataObj.items) ? dataObj.items : (Array.isArray(dataObj) ? dataObj : []);

                    allFetchedMappings = items;
                    currentTotalCount = dataObj.totalCount != null ? dataObj.totalCount : items.length;
                    currentTotalPages = dataObj.totalPages != null ? dataObj.totalPages : Math.max(1, Math.ceil(currentTotalCount / currentPageSize));
                    hasPreviousPage = dataObj.hasPreviousPage != null ? Boolean(dataObj.hasPreviousPage) : (currentPageNumber > 1);
                    hasNextPage = dataObj.hasNextPage != null ? Boolean(dataObj.hasNextPage) : (currentPageNumber < currentTotalPages);

                    if (items.length === 0) {
                        showState(currentSearchTerm && currentSearchTerm.trim() !== '' ? 'no-results' : 'empty');
                        $tableCountSummary.text('Showing 0 to 0 of 0 entries');
                        renderPaginationControls();
                    } else {
                        showState('normal');
                        renderMappingsTable(items);
                        renderPaginationControls();
                    }
                } else if (Array.isArray(response)) {
                    allFetchedMappings = response;
                    currentTotalCount = response.length;
                    currentTotalPages = Math.max(1, Math.ceil(currentTotalCount / currentPageSize));
                    hasPreviousPage = currentPageNumber > 1;
                    hasNextPage = currentPageNumber < currentTotalPages;

                    if (response.length === 0) {
                        showState(currentSearchTerm ? 'no-results' : 'empty');
                        $tableCountSummary.text('Showing 0 to 0 of 0 entries');
                    } else {
                        showState('normal');
                        renderMappingsTable(response);
                        renderPaginationControls();
                    }
                } else {
                    showState('empty');
                    $tableCountSummary.text('Showing 0 to 0 of 0 entries');
                }
            },
            error: function (xhr, status, error) {
                console.error('[UserRoleMappings] Load error:', status, error, xhr);
                if (xhr.status === 401) {
                    window.location.href = '/Account/Login';
                    return;
                }
                const msg = xhr.responseJSON?.message || 'Failed to fetch user role mappings from the server. Please verify your connection or API status.';
                $errorMessageText.text(msg);
                showState('error');
            },
            complete: function () {
                isFetching = false;
            }
        });
    }

    // 4. Render Table Rows
    function renderMappingsTable(items) {
        $tableBody.empty();

        items.forEach(function (item) {
            const safeUserName = escapeHtml(item.userName || 'Unknown User');
            const safeUserEmail = escapeHtml(item.userEmail || '—');
            const safeRoleName = escapeHtml(item.roleName || 'Unassigned');
            const initials = escapeHtml(getInitials(item.userName));

            let actionsHtml = `
                <button type="button"
                        class="btn-action-icon btn-action-view btn-view-mapping"
                        data-id="${item.id}"
                        title="View Mapping Details">
                    <i class="bi bi-eye"></i>
                </button>`;

            if (mappingPermissions.isModify) {
                actionsHtml += `
                <button type="button"
                        class="btn-action-icon btn-action-edit btn-edit-mapping"
                        data-id="${item.id}"
                        title="Update Mapping">
                    <i class="bi bi-pencil-square"></i>
                </button>`;
            }

            if (mappingPermissions.isDelete) {
                actionsHtml += `
                <button type="button"
                        class="btn-action-icon btn-action-delete btn-delete-mapping"
                        data-id="${item.id}"
                        title="Delete Mapping">
                    <i class="bi bi-trash"></i>
                </button>`;
            }

            const rowHtml = `
                <tr data-id="${item.id}">
                    <td>
                        <span class="mapping-id-pill">#${item.id}</span>
                    </td>
                    <td>
                        <div class="d-flex align-items-center gap-2">
                            <div class="mapping-user-avatar">${initials}</div>
                            <div>
                                <h6 class="mapping-user-name mb-0">${safeUserName}</h6>
                                <small class="text-muted">${safeUserEmail}</small>
                            </div>
                        </div>
                    </td>
                    <td>
                        <span class="mapping-role-badge">
                            <i class="bi bi-shield-lock-fill"></i>
                            <span>${safeRoleName}</span>
                        </span>
                    </td>
                    <td class="text-end">
                        <div class="mappings-actions-group">${actionsHtml}</div>
                    </td>
                </tr>
            `;

            $tableBody.append(rowHtml);
        });

        if (currentTotalCount === 0) {
            $tableCountSummary.text('Showing 0 to 0 of 0 entries');
        } else {
            const fromCount = (currentPageNumber - 1) * currentPageSize + 1;
            const toCount = Math.min(currentPageNumber * currentPageSize, currentTotalCount);
            $tableCountSummary.text(`Showing ${fromCount} to ${toCount} of ${currentTotalCount} entries`);
        }
    }

    // 5. Render Pagination Controls
    function renderPaginationControls() {
        $paginationUl.empty();

        if (currentTotalCount === 0) {
            $paginationNav.addClass('d-none');
            return;
        }

        $paginationNav.removeClass('d-none');

        const prevDisabled = !hasPreviousPage && currentPageNumber <= 1;
        $paginationUl.append(`
            <li class="page-item ${prevDisabled ? 'disabled' : ''}">
                <button type="button" class="page-link" id="btnPagePrev" ${prevDisabled ? 'disabled' : ''} aria-label="Previous">
                    <i class="bi bi-chevron-left"></i>
                </button>
            </li>
        `);

        const maxButtons = 5;
        let startPage = Math.max(1, currentPageNumber - Math.floor(maxButtons / 2));
        let endPage = Math.min(currentTotalPages, startPage + maxButtons - 1);

        if (endPage - startPage + 1 < maxButtons) {
            startPage = Math.max(1, endPage - maxButtons + 1);
        }

        if (startPage > 1) {
            $paginationUl.append(`
                <li class="page-item"><button type="button" class="page-link page-num-btn" data-page="1">1</button></li>
            `);
            if (startPage > 2) {
                $paginationUl.append(`<li class="page-item disabled"><span class="page-link">&hellip;</span></li>`);
            }
        }

        for (let p = startPage; p <= endPage; p++) {
            const isActive = p === currentPageNumber;
            $paginationUl.append(`
                <li class="page-item ${isActive ? 'active' : ''}">
                    <button type="button" class="page-link page-num-btn" data-page="${p}">${p}</button>
                </li>
            `);
        }

        if (endPage < currentTotalPages) {
            if (endPage < currentTotalPages - 1) {
                $paginationUl.append(`<li class="page-item disabled"><span class="page-link">&hellip;</span></li>`);
            }
            $paginationUl.append(`
                <li class="page-item"><button type="button" class="page-link page-num-btn" data-page="${currentTotalPages}">${currentTotalPages}</button></li>
            `);
        }

        const nextDisabled = !hasNextPage && currentPageNumber >= currentTotalPages;
        $paginationUl.append(`
            <li class="page-item ${nextDisabled ? 'disabled' : ''}">
                <button type="button" class="page-link" id="btnPageNext" ${nextDisabled ? 'disabled' : ''} aria-label="Next">
                    <i class="bi bi-chevron-right"></i>
                </button>
            </li>
        `);
    }

    // 6. Pagination Clicks
    $(document).on('click', '.page-num-btn', function () {
        const page = parseInt($(this).data('page'), 10);
        if (page && page !== currentPageNumber) {
            currentPageNumber = page;
            loadMappings();
        }
    });

    $(document).on('click', '#btnPagePrev', function () {
        if (currentPageNumber > 1) {
            currentPageNumber--;
            loadMappings();
        }
    });

    $(document).on('click', '#btnPageNext', function () {
        if (currentPageNumber < currentTotalPages) {
            currentPageNumber++;
            loadMappings();
        }
    });

    // 7. Search & Filter Handlers
    function executeSearch() {
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        currentSearchTerm = $searchInput.val().trim();
        currentPageNumber = 1;
        loadMappings();
    }

    $btnSearchSubmit.on('click', function () {
        executeSearch();
    });

    $searchInput.on('input', function () {
        const val = $(this).val().trim();
        if (val.length > 0) {
            $searchClearBtn.show();
        } else {
            $searchClearBtn.hide();
        }

        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(function () {
            currentSearchTerm = val;
            currentPageNumber = 1;
            loadMappings();
        }, 350);
    });

    $searchInput.on('keydown', function (e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            executeSearch();
        }
    });

    $searchClearBtn.on('click', function () {
        $searchInput.val('');
        $(this).hide();
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        if (currentSearchTerm !== '') {
            currentSearchTerm = '';
            currentPageNumber = 1;
            loadMappings();
        }
    });

    $pageSizeFilter.on('change', function () {
        currentPageSize = parseInt($(this).val(), 10) || 10;
        currentPageNumber = 1;
        loadMappings();
    });

    $btnResetFilters.on('click', function () {
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        $searchInput.val('');
        $searchClearBtn.hide();
        currentSearchTerm = '';
        currentPageSize = 10;
        $pageSizeFilter.val('10');
        currentPageNumber = 1;
        loadMappings();
    });

    $btnRetry.on('click', function () {
        loadMappings();
    });

    // 8. Create Mapping Handlers & Searchable Selectors
    function createSearchableSelect(config) {
        const $wrapper = $(config.wrapperSelector);
        const $input = $(config.inputSelector);
        const $clearBtn = $(config.clearBtnSelector);
        const $hiddenId = $(config.hiddenIdSelector);
        const $dropdown = $(config.dropdownSelector);

        let items = [];
        let isLoading = false;
        let currentMatches = [];
        let highlightedIndex = -1;

        function updateHighlight() {
            const $options = $dropdown.find('.search-select-option');
            $options.removeClass('highlighted');
            if (highlightedIndex >= 0 && highlightedIndex < $options.length) {
                const $target = $options.eq(highlightedIndex).addClass('highlighted');
                const container = $dropdown[0];
                const el = $target[0];
                if (container && el) {
                    const top = el.offsetTop;
                    const bottom = top + el.offsetHeight;
                    if (top < container.scrollTop) {
                        container.scrollTop = top;
                    } else if (bottom > container.scrollTop + container.clientHeight) {
                        container.scrollTop = bottom - container.clientHeight;
                    }
                }
            }
        }

        function render(filterText) {
            if (isLoading) {
                $dropdown.html(`<div class="search-select-empty">${escapeHtml(config.loadingText)}</div>`).show();
                currentMatches = [];
                highlightedIndex = -1;
                return;
            }

            const term = (filterText || '').trim().toLowerCase();
            currentMatches = term === ''
                ? items
                : items.filter(function (item) { return config.matchFn(item, term); });

            if (currentMatches.length === 0) {
                $dropdown.html(`<div class="search-select-empty">${escapeHtml(config.emptyText)}</div>`).show();
                highlightedIndex = -1;
                return;
            }

            const selectedId = parseInt($hiddenId.val(), 10);
            let html = '';
            currentMatches.forEach(function (item, idx) {
                const isSelected = item.id === selectedId ? 'selected' : '';
                html += `<div class="search-select-option ${isSelected}" data-index="${idx}">${config.renderOptionHtml(item)}</div>`;
            });

            $dropdown.html(html).show();
            highlightedIndex = 0;
            updateHighlight();
        }

        function selectItem(item) {
            if (!item) return;
            $hiddenId.val(item.id);
            $input.val(config.getLabel(item));
            $clearBtn.show();
            $dropdown.hide();
            highlightedIndex = -1;
        }

        $input.on('focus', function () {
            render($hiddenId.val() ? '' : $(this).val());
        });

        $input.on('input', function () {
            const val = $(this).val();
            $hiddenId.val('');
            if (val.length > 0) {
                $clearBtn.show();
            } else {
                $clearBtn.hide();
            }
            render(val);
        });

        $input.on('keydown', function (e) {
            const isOpen = $dropdown.is(':visible');
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (!isOpen) {
                    render($hiddenId.val() ? '' : $(this).val());
                    return;
                }
                if (currentMatches.length > 0) {
                    highlightedIndex = (highlightedIndex + 1) % currentMatches.length;
                    updateHighlight();
                }
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (!isOpen) {
                    render($hiddenId.val() ? '' : $(this).val());
                    return;
                }
                if (currentMatches.length > 0) {
                    highlightedIndex = highlightedIndex <= 0 ? currentMatches.length - 1 : highlightedIndex - 1;
                    updateHighlight();
                }
            } else if (e.key === 'Enter') {
                if (isOpen && highlightedIndex >= 0 && highlightedIndex < currentMatches.length) {
                    e.preventDefault();
                    selectItem(currentMatches[highlightedIndex]);
                }
            } else if (e.key === 'Escape') {
                if (isOpen) {
                    e.stopPropagation();
                    $dropdown.hide();
                }
            }
        });

        $clearBtn.on('click', function () {
            $input.val('');
            $hiddenId.val('');
            $(this).hide();
            render('');
            $input.trigger('focus');
        });

        $dropdown.on('click', '.search-select-option', function () {
            const idx = parseInt($(this).data('index'), 10);
            if (!isNaN(idx) && currentMatches[idx]) {
                selectItem(currentMatches[idx]);
            }
        });

        $(document).on('click', function (e) {
            if ($wrapper.length && !$(e.target).closest(config.wrapperSelector).length) {
                $dropdown.hide();
            }
        });

        return {
            setLoading: function (loading, placeholder) {
                isLoading = loading;
                $input.val('').prop('disabled', loading).attr('placeholder', placeholder);
                $hiddenId.val('');
                $clearBtn.hide();
                $dropdown.hide();
            },
            setItems: function (list, placeholder) {
                items = Array.isArray(list) ? list : [];
                isLoading = false;
                $input.prop('disabled', false).attr('placeholder', placeholder);
            },
            setSelected: function (id, label) {
                if (id) {
                    $hiddenId.val(id);
                    $input.val(label || '');
                    $clearBtn.show();
                } else {
                    $hiddenId.val('');
                    $input.val('');
                    $clearBtn.hide();
                }
                $dropdown.hide();
            }
        };
    }

    function userSelectConfig(prefix, clearBtnId) {
        return {
            wrapperSelector: `#${prefix}UserWrapper`,
            inputSelector: `#${prefix}UserSearch`,
            clearBtnSelector: `#${clearBtnId}`,
            hiddenIdSelector: `#${prefix}UserId`,
            dropdownSelector: `#${prefix}UserDropdown`,
            loadingText: 'Loading users...',
            emptyText: 'No matching users found',
            matchFn: function (u, term) {
                return (u.name || '').toLowerCase().includes(term) ||
                       (u.email || '').toLowerCase().includes(term) ||
                       (u.userName || '').toLowerCase().includes(term);
            },
            renderOptionHtml: function (u) {
                const displayName = escapeHtml(u.name || u.userName || `User #${u.id}`);
                const email = escapeHtml(u.email || '');
                return `<div class="fw-semibold text-dark small">${displayName}</div>` +
                       (email ? `<div class="text-muted" style="font-size: 0.78rem;">${email}</div>` : '');
            },
            getLabel: function (u) {
                return u.email
                    ? `${u.name || u.userName || 'User'} (${u.email})`
                    : (u.name || u.userName || `User #${u.id}`);
            }
        };
    }

    function roleSelectConfig(prefix, clearBtnId) {
        return {
            wrapperSelector: `#${prefix}RoleWrapper`,
            inputSelector: `#${prefix}RoleSearch`,
            clearBtnSelector: `#${clearBtnId}`,
            hiddenIdSelector: `#${prefix}RoleId`,
            dropdownSelector: `#${prefix}RoleDropdown`,
            loadingText: 'Loading roles...',
            emptyText: 'No matching roles found',
            matchFn: function (r, term) {
                return (r.name || '').toLowerCase().includes(term) ||
                       (r.description || '').toLowerCase().includes(term);
            },
            renderOptionHtml: function (r) {
                const safeName = escapeHtml(r.name || `Role #${r.id}`);
                const desc = r.description ? escapeHtml(r.description) : '';
                return `<div class="fw-semibold text-dark small">${safeName}</div>` +
                       (desc ? `<div class="text-muted" style="font-size: 0.78rem;">${desc}</div>` : '');
            },
            getLabel: function (r) {
                return r.name || `Role #${r.id}`;
            }
        };
    }

    const userSelect = createSearchableSelect(userSelectConfig('createMapping', 'clearUserSearchBtn'));
    const roleSelect = createSearchableSelect(roleSelectConfig('createMapping', 'clearRoleSearchBtn'));
    const editUserSelect = createSearchableSelect(userSelectConfig('editMapping', 'clearEditUserSearchBtn'));
    const editRoleSelect = createSearchableSelect(roleSelectConfig('editMapping', 'clearEditRoleSearchBtn'));

    function loadUsersDropdown(targetSelect, initialSelection, companyId) {
        if (!companyId) {
            targetSelect.setItems([], 'Select a company first');
            return;
        }

        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        targetSelect.setLoading(true, 'Loading users...');

        $.ajax({
            url: `${GET_ALL_USERS_URL}/${companyId}`,
            type: 'GET',
            headers: headers,
            dataType: 'json',
            cache: false,
            success: function (res) {
                const users = (res && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);
                targetSelect.setItems(users, 'Search user by name, email, or username...');
                if (initialSelection && initialSelection.id) {
                    targetSelect.setSelected(initialSelection.id, initialSelection.label);
                }
            },
            error: function (xhr) {
                console.error('[UserRoleMappings] Users dropdown load error:', xhr);
                targetSelect.setItems([], 'Failed to load users');
                if (initialSelection && initialSelection.id) {
                    targetSelect.setSelected(initialSelection.id, initialSelection.label);
                }
            }
        });
    }

    function extractRolesList(res) {
        const dataObj = res && res.data ? res.data : res;
        return Array.isArray(dataObj) ? dataObj : (dataObj && Array.isArray(dataObj.items) ? dataObj.items : []);
    }

    function loadRolesDropdown(targetSelect, initialSelection, companyId) {
        if (!companyId) {
            targetSelect.setItems([], 'Select a company first');
            return;
        }

        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        targetSelect.setLoading(true, 'Loading roles...');

        function applyRoles(res) {
            targetSelect.setItems(extractRolesList(res), 'Search role by name...');
            if (initialSelection && initialSelection.id) {
                targetSelect.setSelected(initialSelection.id, initialSelection.label);
            }
        }

        $.ajax({
            url: `${GET_ALL_ROLES_URL}/${companyId}`,
            type: 'GET',
            headers: headers,
            dataType: 'json',
            cache: false,
            success: applyRoles,
            error: function () {
                $.ajax({
                    url: GET_ALL_ROLES_FALLBACK_URL,
                    type: 'GET',
                    data: { CompanyId: companyId, PageNumber: 1, PageSize: 100 },
                    headers: headers,
                    dataType: 'json',
                    cache: false,
                    success: applyRoles,
                    error: function (xhr) {
                        console.error('[UserRoleMappings] Roles dropdown load error:', xhr);
                        targetSelect.setItems([], 'Failed to load roles');
                        if (initialSelection && initialSelection.id) {
                            targetSelect.setSelected(initialSelection.id, initialSelection.label);
                        }
                    }
                });
            }
        });
    }

    $btnOpenCreate.on('click', function () {
        if (!currentCompany || !currentCompany.id) {
            showToast('Please select a company first.', false);
            return;
        }
        $createAlert.addClass('d-none').text('');
        loadUsersDropdown(userSelect, null, currentCompany.id);
        loadRolesDropdown(roleSelect, null, currentCompany.id);
        if (createModalInstance) {
            createModalInstance.show();
        }
    });

    $createForm.on('submit', function (e) {
        e.preventDefault();
        $createAlert.addClass('d-none').text('');

        const userId = parseInt($createUserId.val(), 10);
        const roleId = parseInt($createRoleId.val(), 10);

        if (!userId || userId <= 0) {
            $createAlert.removeClass('d-none').text('Please search and select a user.');
            $createUserSearch.trigger('focus');
            return;
        }

        if (!roleId || roleId <= 0) {
            $createAlert.removeClass('d-none').text('Please search and select a role.');
            $createRoleSearch.trigger('focus');
            return;
        }

        $btnSubmitCreate.prop('disabled', true);
        $btnSubmitCreateText.text('Saving...');

        const token = getAuthToken();
        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const payload = {
            id: 0,
            userId: userId,
            roleId: roleId
        };

        $.ajax({
            url: BASE_MAPPING_URL,
            type: 'POST',
            data: JSON.stringify(payload),
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (res && res.succeeded === false) {
                    $createAlert.removeClass('d-none').text(res.message || 'Failed to create user role mapping.');
                    return;
                }
                if (createModalInstance) {
                    createModalInstance.hide();
                }
                const successMsg = (res && res.message) ? res.message : 'User role mapping created successfully.';
                showToast(successMsg, true);
                currentPageNumber = 1;
                loadMappings();
            },
            error: function (xhr) {
                let errorMsg = 'Failed to create user role mapping.';
                if (xhr.status === 401) {
                    errorMsg = 'Session expired or unauthorized. Please re-login.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    errorMsg = xhr.responseJSON.message;
                } else if (xhr.responseJSON && xhr.responseJSON.errors) {
                    const firstKey = Object.keys(xhr.responseJSON.errors)[0];
                    errorMsg = xhr.responseJSON.errors[firstKey][0] || errorMsg;
                }
                $createAlert.removeClass('d-none').text(errorMsg);
            },
            complete: function () {
                $btnSubmitCreate.prop('disabled', false);
                $btnSubmitCreateText.text('Save Mapping');
            }
        });
    });

    // 9. Update Mapping Handlers
    $(document).on('click', '.btn-edit-mapping', function () {
        const id = parseInt($(this).data('id'), 10);
        const mapping = allFetchedMappings.find(function (m) { return m.id === id; });
        if (!mapping) return;

        $editAlert.addClass('d-none').text('');
        $editMappingId.val(mapping.id);

        const userLabel = mapping.userEmail
            ? `${mapping.userName || 'User'} (${mapping.userEmail})`
            : (mapping.userName || `User #${mapping.userId}`);

        const companyId = mapping.companyId ?? mapping.CompanyId ?? (currentCompany ? currentCompany.id : null);
        loadUsersDropdown(editUserSelect, { id: mapping.userId, label: userLabel }, companyId);
        loadRolesDropdown(editRoleSelect, { id: mapping.roleId, label: mapping.roleName || `Role #${mapping.roleId}` }, companyId);

        if (editModalInstance) {
            editModalInstance.show();
        }
    });

    $editForm.on('submit', function (e) {
        e.preventDefault();
        $editAlert.addClass('d-none').text('');

        const id = parseInt($editMappingId.val(), 10);
        const userId = parseInt($editUserId.val(), 10);
        const roleId = parseInt($editRoleId.val(), 10);

        if (!userId || userId <= 0) {
            $editAlert.removeClass('d-none').text('Please search and select a user.');
            $editUserSearch.trigger('focus');
            return;
        }

        if (!roleId || roleId <= 0) {
            $editAlert.removeClass('d-none').text('Please search and select a role.');
            $editRoleSearch.trigger('focus');
            return;
        }

        $btnSubmitEdit.prop('disabled', true);
        $btnSubmitEditText.text('Updating...');

        const token = getAuthToken();
        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const payload = {
            id: id,
            userId: userId,
            roleId: roleId
        };

        $.ajax({
            url: BASE_MAPPING_URL,
            type: 'PUT',
            data: JSON.stringify(payload),
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (res && res.succeeded === false) {
                    $editAlert.removeClass('d-none').text(res.message || 'Failed to update user role mapping.');
                    return;
                }
                if (editModalInstance) {
                    editModalInstance.hide();
                }
                const successMsg = (res && res.message) ? res.message : 'User role mapping updated successfully.';
                showToast(successMsg, true);
                loadMappings();
            },
            error: function (xhr) {
                let errorMsg = 'Failed to update user role mapping.';
                if (xhr.status === 401) {
                    errorMsg = 'Session expired or unauthorized. Please re-login.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    errorMsg = xhr.responseJSON.message;
                } else if (xhr.responseJSON && xhr.responseJSON.errors) {
                    const firstKey = Object.keys(xhr.responseJSON.errors)[0];
                    errorMsg = xhr.responseJSON.errors[firstKey][0] || errorMsg;
                }
                $editAlert.removeClass('d-none').text(errorMsg);
            },
            complete: function () {
                $btnSubmitEdit.prop('disabled', false);
                $btnSubmitEditText.text('Update Mapping');
            }
        });
    });

    // 10. View Mapping Modal Handler
    $(document).on('click', '.btn-view-mapping', function () {
        const id = parseInt($(this).data('id'), 10);
        const mapping = allFetchedMappings.find(function (m) { return m.id === id; });
        if (!mapping) return;

        $('#viewMappingId').text(`#${mapping.id}`);
        $('#viewMappingUserName').text(mapping.userName || 'Unknown User');
        $('#viewMappingUserEmail').text(mapping.userEmail || '—');
        $('#viewMappingRoleName').text(mapping.roleName || 'Unassigned');

        if (viewModalInstance) {
            viewModalInstance.show();
        }
    });

    // 11. Delete Mapping Handlers
    $(document).on('click', '.btn-delete-mapping', function () {
        const id = parseInt($(this).data('id'), 10);
        const mapping = allFetchedMappings.find(function (m) { return m.id === id; });
        if (!mapping) return;

        pendingDeleteMappingId = id;
        $('#deleteMappingTargetUser').text(mapping.userName || 'Unknown User');
        $('#deleteMappingTargetRole').text(mapping.roleName || 'Unassigned');
        $('#deleteMappingTargetId').text(`#${mapping.id}`);

        if (deleteModalInstance) {
            deleteModalInstance.show();
        }
    });

    $btnConfirmDelete.on('click', function () {
        if (!pendingDeleteMappingId) return;

        $btnConfirmDelete.prop('disabled', true);
        $btnConfirmDeleteText.text('Deleting...');

        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        $.ajax({
            url: `${BASE_MAPPING_URL}/${pendingDeleteMappingId}`,
            type: 'DELETE',
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (deleteModalInstance) {
                    deleteModalInstance.hide();
                }

                if (res && res.succeeded === false) {
                    showToast(res.message || 'Failed to delete user role mapping.', false);
                    return;
                }

                const successMsg = (res && res.message) ? res.message : 'User role mapping deleted successfully.';
                showToast(successMsg, true);

                if (allFetchedMappings.length === 1 && currentPageNumber > 1) {
                    currentPageNumber--;
                }
                loadMappings();
            },
            error: function (xhr) {
                if (deleteModalInstance) {
                    deleteModalInstance.hide();
                }
                let errorMsg = 'Failed to delete user role mapping.';
                if (xhr.status === 401) {
                    errorMsg = 'Session expired or unauthorized. Please re-login.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    errorMsg = xhr.responseJSON.message;
                }
                showToast(errorMsg, false);
            },
            complete: function () {
                $btnConfirmDelete.prop('disabled', false);
                $btnConfirmDeleteText.text('Delete Mapping');
                pendingDeleteMappingId = null;
            }
        });
    });

    // Initial Load
    resolvePermissions();
    showState('select-company');
    loadCompanies();
});
