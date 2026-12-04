/**
 * RigidPro - Settings Users Management (users.js)
 * ------------------------------------------------------------------------
 * Handles company selection and fetching, searching, pagination, creating,
 * updating, viewing, and deleting company users.
 * API Endpoints:
 *   GET {ApiBaseUrl}/api/Company/GetAllCompanies
 *   GET {ApiBaseUrl}/api/Users/GetAllUsers?CompanyId={companyId}&SearchTerm={term}&PageNumber={page}&PageSize={size}
 */

$(function () {
    'use strict';

    // 1. Configuration & DOM Elements
    const $container = $('#usersPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');

    // Mixed content safeguard
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_COMPANIES_URL = `${apiBaseUrl}/api/Company/GetAllCompanies`;
    const GET_ALL_USERS_URL = `${apiBaseUrl}/api/Users/GetAllUsers`;
    const BASE_USER_URL = `${apiBaseUrl}/api/Users`;

    // Company Combobox Elements
    const $companyCombobox = $('#companySearchCombobox');
    const $selectedCompanyId = $('#selectedCompanyId');
    const $companySearchInput = $('#companySearchInput');
    const $clearCompanySearchBtn = $('#clearCompanySearchBtn');
    const $companyDropdown = $('#companySearchDropdown');
    const $selectedCompanyBadgeWrap = $('#selectedCompanyBadgeWrap');
    const $selectedCompanyBadgeText = $('#selectedCompanyBadgeText');

    // Table & States
    const $table = $('#usersTable');
    const $tableBody = $('#usersTableBody');
    const $selectCompanyState = $('#tableSelectCompanyState');
    const $emptyState = $('#tableEmptyState');
    const $loadingState = $('#tableLoadingState');
    const $noResultsState = $('#tableNoResultsState');
    const $errorState = $('#tableErrorState');
    const $errorMessageText = $('#errorMessageText');
    const $tableCountSummary = $('#tableCountSummary');
    const $paginationNav = $('#usersPaginationNav');
    const $paginationUl = $('#usersPaginationUl');

    // Controls
    const $searchInput = $('#searchUserInput');
    const $searchClearBtn = $('#searchClearBtn');
    const $btnSearchSubmit = $('#btnSearchSubmit');
    const $pageSizeFilter = $('#filterPageSize');
    const $btnResetFilters = $('#btnResetFilters');
    const $btnRetry = $('#btnRetryUsers');

    // Modals & Toast
    const $createModalEl = $('#createUserModal');
    let createModalInstance = null;
    if ($createModalEl.length && typeof bootstrap !== 'undefined') {
        createModalInstance = new bootstrap.Modal($createModalEl[0]);
    }

    const $btnOpenCreate = $('#btnOpenCreateUserModal');
    const $createForm = $('#createUserForm');
    const $createAlert = $('#createUserAlert');
    const $createName = $('#createUserName');
    const $createUsername = $('#createUserUsername');
    const $createEmail = $('#createUserEmail');
    const $createPassword = $('#createUserPassword');
    const $btnSubmitCreate = $('#btnSubmitCreateUser');
    const $btnSubmitCreateText = $('#btnSubmitCreateText');

    const $editModalEl = $('#editUserModal');
    let editModalInstance = null;
    if ($editModalEl.length && typeof bootstrap !== 'undefined') {
        editModalInstance = new bootstrap.Modal($editModalEl[0]);
    }

    const $editForm = $('#editUserForm');
    const $editAlert = $('#editUserAlert');
    const $editId = $('#editUserId');
    const $editName = $('#editUserName');
    const $editUsername = $('#editUserUsername');
    const $editEmail = $('#editUserEmail');
    const $editPasswordGroup = $('#editUserPasswordGroup');
    const $editPassword = $('#editUserPassword');
    const $btnSubmitEdit = $('#btnSubmitEditUser');
    const $btnSubmitEditText = $('#btnSubmitEditText');

    const $viewModalEl = $('#viewUserModal');
    let viewModalInstance = null;
    if ($viewModalEl.length && typeof bootstrap !== 'undefined') {
        viewModalInstance = new bootstrap.Modal($viewModalEl[0]);
    }

    const $deleteModalEl = $('#deleteUserModal');
    let deleteModalInstance = null;
    if ($deleteModalEl.length && typeof bootstrap !== 'undefined') {
        deleteModalInstance = new bootstrap.Modal($deleteModalEl[0]);
    }

    const $btnConfirmDelete = $('#btnConfirmDeleteUser');
    const $btnConfirmDeleteText = $('#btnConfirmDeleteText');

    const $toastEl = $('#dashToast');
    let toastInstance = null;
    if ($toastEl.length && typeof bootstrap !== 'undefined') {
        toastInstance = new bootstrap.Toast($toastEl[0], { delay: 3500 });
    }
    const $toastMessage = $('#dashToastMessage');

    // State Variables
    let companiesList = [];
    let filteredCompanies = [];
    let highlightedCompanyIndex = -1;
    let currentCompany = null;
    let allFetchedUsers = [];
    let currentPageNumber = 1;
    let currentPageSize = 10;
    let currentSearchTerm = '';
    let searchDebounceTimer = null;
    let currentTotalCount = 0;
    let currentTotalPages = 1;
    let hasPreviousPage = false;
    let hasNextPage = false;
    let isFetching = false;
    let pendingDeleteUserId = null;
    let userPermissions = {
        isView: true,
        isInsert: false,
        isModify: false,
        isDelete: false
    };

    function applyUserPermissions() {
        if (window.RigidProPermissions && typeof window.RigidProPermissions.toggleButtonVisibility === 'function') {
            window.RigidProPermissions.toggleButtonVisibility('#btnOpenCreateUserModal', userPermissions.isInsert);
        } else {
            $btnOpenCreate.toggleClass('d-none', !userPermissions.isInsert);
            $btnOpenCreate.toggleClass('d-inline-flex', !!userPermissions.isInsert);
        }
        $tableBody.find('.btn-edit-user').toggleClass('d-none', !userPermissions.isModify);
        $tableBody.find('.btn-delete-user').toggleClass('d-none', !userPermissions.isDelete);
    }

    // 2. Helper Utilities
    function getAuthToken() {
        let token = localStorage.getItem('token') || localStorage.getItem('rigidpro_token');
        if (!token) {
            const cookies = document.cookie ? document.cookie.split(';') : [];
            for (const c of cookies) {
                const [key, val] = c.trim().split('=');
                if (key === 'rigidpro_token' || key === 'token') {
                    token = decodeURIComponent(val || '');
                    break;
                }
            }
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
        const clean = String(name || '').trim();
        if (!clean) return 'U';
        const parts = clean.split(/\s+/);
        if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
        return clean.substring(0, 2).toUpperCase();
    }

    function formatDate(dateStr) {
        if (!dateStr) return '—';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return dateStr;
            return d.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            });
        } catch (e) {
            return dateStr;
        }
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
                console.error('[Users] Failed to load companies:', xhr);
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
        loadUsers();
    }

    function clearSelectedCompany() {
        currentCompany = null;
        allFetchedUsers = [];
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

    // 3. Load Users from API
    function loadUsers() {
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
            url: GET_ALL_USERS_URL,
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

                    allFetchedUsers = items;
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
                        renderUsersTable(items);
                        renderPaginationControls();
                    }
                } else if (Array.isArray(response)) {
                    allFetchedUsers = response;
                    currentTotalCount = response.length;
                    currentTotalPages = Math.max(1, Math.ceil(currentTotalCount / currentPageSize));
                    hasPreviousPage = currentPageNumber > 1;
                    hasNextPage = currentPageNumber < currentTotalPages;

                    if (response.length === 0) {
                        showState(currentSearchTerm ? 'no-results' : 'empty');
                        $tableCountSummary.text('Showing 0 to 0 of 0 entries');
                    } else {
                        showState('normal');
                        renderUsersTable(response);
                        renderPaginationControls();
                    }
                } else {
                    showState('empty');
                    $tableCountSummary.text('Showing 0 to 0 of 0 entries');
                }
            },
            error: function (xhr, status, error) {
                console.error('[Users] Load error:', status, error, xhr);
                let msg = 'Failed to fetch users from the server. Please verify your connection or API status.';
                if (xhr.status === 401) {
                    msg = 'Session expired or unauthorized. Please re-login to access users.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    msg = xhr.responseJSON.message;
                }
                $errorMessageText.text(msg);
                showState('error');
            },
            complete: function () {
                isFetching = false;
            }
        });
    }

    // 4. Render Table Rows
    function renderUsersTable(items) {
        $tableBody.empty();

        items.forEach(function (user) {
            const safeName = escapeHtml(user.name || 'Unnamed User');
            const safeUsername = user.userName ? `<span class="user-username-badge">${escapeHtml(user.userName)}</span>` : '<span class="text-muted fst-italic">—</span>';
            const safeEmail = user.email ? escapeHtml(user.email) : '<span class="text-muted fst-italic">—</span>';
            const initials = escapeHtml(getInitials(user.name || user.userName));
            const typeBadge = user.isSuperAdmin
                ? '<span class="badge bg-primary-subtle text-primary rounded-pill px-2 py-1">Super Admin</span>'
                : '<span class="badge bg-light text-secondary border rounded-pill px-2 py-1">Company User</span>';

            const rowHtml = `
                <tr data-id="${user.id}">
                    <td>
                        <span class="user-id-pill">#${user.id}</span>
                    </td>
                    <td>
                        <div class="d-flex align-items-center gap-2">
                            <div class="user-icon-avatar">${initials}</div>
                            <div>
                                <h6 class="user-name-text mb-0">${safeName}</h6>
                            </div>
                        </div>
                    </td>
                    <td>${safeUsername}</td>
                    <td>${safeEmail}</td>
                    <td>${typeBadge}</td>
                    <td class="text-end">
                        <div class="users-actions-group">
                            <button type="button"
                                    class="btn-action-icon btn-action-view btn-view-user"
                                    data-id="${user.id}"
                                    title="View User Details">
                                <i class="bi bi-eye"></i>
                            </button>
                            <button type="button"
                                    class="btn-action-icon btn-action-edit btn-edit-user ${userPermissions.isModify ? '' : 'd-none'}"
                                    data-id="${user.id}"
                                    title="Update User">
                                <i class="bi bi-pencil-square"></i>
                            </button>
                            <button type="button"
                                    class="btn-action-icon btn-action-delete btn-delete-user ${userPermissions.isDelete ? '' : 'd-none'}"
                                    data-id="${user.id}"
                                    title="Delete User">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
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
            loadUsers();
        }
    });

    $(document).on('click', '#btnPagePrev', function () {
        if (currentPageNumber > 1) {
            currentPageNumber--;
            loadUsers();
        }
    });

    $(document).on('click', '#btnPageNext', function () {
        if (currentPageNumber < currentTotalPages) {
            currentPageNumber++;
            loadUsers();
        }
    });

    // 7. Search & Filter Handlers
    function executeSearch() {
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        currentSearchTerm = $searchInput.val().trim();
        currentPageNumber = 1;
        loadUsers();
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
            loadUsers();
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
            loadUsers();
        }
    });

    $pageSizeFilter.on('change', function () {
        currentPageSize = parseInt($(this).val(), 10) || 10;
        currentPageNumber = 1;
        loadUsers();
    });

    $btnResetFilters.on('click', function () {
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        $searchInput.val('');
        $searchClearBtn.hide();
        currentSearchTerm = '';
        currentPageSize = 10;
        $pageSizeFilter.val('10');
        currentPageNumber = 1;
        loadUsers();
    });

    $btnRetry.on('click', function () {
        loadUsers();
    });

    // 8. Create User Handlers
    $btnOpenCreate.on('click', function () {
        if (!currentCompany || !currentCompany.id) {
            showToast('Please select a company first.', false);
            return;
        }
        $createAlert.addClass('d-none').text('');
        $createName.val('');
        $createUsername.val('');
        $createEmail.val('');
        $createPassword.val('');
        if (createModalInstance) {
            createModalInstance.show();
            setTimeout(function () { $createName.trigger('focus'); }, 200);
        }
    });

    $createForm.on('submit', function (e) {
        e.preventDefault();
        $createAlert.addClass('d-none').text('');

        const name = $createName.val().trim();
        const userName = $createUsername.val().trim();
        const email = $createEmail.val().trim();
        const password = $createPassword.val() || '';

        if (!name) {
            $createAlert.removeClass('d-none').text('Please enter a full name.');
            $createName.trigger('focus');
            return;
        }
        if (!userName) {
            $createAlert.removeClass('d-none').text('Please enter a username.');
            $createUsername.trigger('focus');
            return;
        }
        if (!email) {
            $createAlert.removeClass('d-none').text('Please enter an email address.');
            $createEmail.trigger('focus');
            return;
        }
        if (!password) {
            $createAlert.removeClass('d-none').text('Please enter a password.');
            $createPassword.trigger('focus');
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
            companyId: currentCompany ? currentCompany.id : null,
            name: name,
            userName: userName,
            email: email,
            password: password
        };

        $.ajax({
            url: BASE_USER_URL,
            type: 'POST',
            data: JSON.stringify(payload),
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (res && res.succeeded === false) {
                    $createAlert.removeClass('d-none').text(res.message || 'Failed to create user.');
                    return;
                }
                if (createModalInstance) {
                    createModalInstance.hide();
                }
                const successMsg = (res && res.message) ? res.message : 'User created successfully.';
                showToast(successMsg, true);
                currentPageNumber = 1;
                loadUsers();
            },
            error: function (xhr) {
                let errorMsg = 'Failed to create user.';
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
                $btnSubmitCreateText.text('Save User');
            }
        });
    });

    // 9. Update User Handlers
    $(document).on('click', '.btn-edit-user', function () {
        const id = parseInt($(this).data('id'), 10);
        const user = allFetchedUsers.find(function (u) { return u.id === id; });
        if (!user) return;

        $editAlert.addClass('d-none').text('');
        $editId.val(user.id);
        $editName.val(user.name || '');
        $editUsername.val(user.userName || '');
        $editEmail.val(user.email || '');
        $editPassword.val('');

        const isSuperAdmin = window.RigidProPermissions &&
            typeof window.RigidProPermissions.isSuperAdmin === 'function' &&
            window.RigidProPermissions.isSuperAdmin();
        $editPasswordGroup.toggleClass('d-none', !isSuperAdmin);

        if (editModalInstance) {
            editModalInstance.show();
            setTimeout(function () { $editName.trigger('focus'); }, 200);
        }
    });

    $editForm.on('submit', function (e) {
        e.preventDefault();
        $editAlert.addClass('d-none').text('');

        const id = parseInt($editId.val(), 10);
        const name = $editName.val().trim();
        const userName = $editUsername.val().trim();
        const email = $editEmail.val().trim();
        const password = $editPassword.val() || '';

        if (!name) {
            $editAlert.removeClass('d-none').text('Please enter a full name.');
            $editName.trigger('focus');
            return;
        }
        if (!userName) {
            $editAlert.removeClass('d-none').text('Please enter a username.');
            $editUsername.trigger('focus');
            return;
        }
        if (!email) {
            $editAlert.removeClass('d-none').text('Please enter an email address.');
            $editEmail.trigger('focus');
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
            name: name,
            email: email,
            userName: userName,
            companyId: currentCompany ? currentCompany.id : null
        };
        if (password) {
            payload.password = password;
        }

        $.ajax({
            url: BASE_USER_URL,
            type: 'PUT',
            data: JSON.stringify(payload),
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (res && res.succeeded === false) {
                    $editAlert.removeClass('d-none').text(res.message || 'Failed to update user.');
                    return;
                }
                if (editModalInstance) {
                    editModalInstance.hide();
                }
                const successMsg = (res && res.message) ? res.message : 'User updated successfully.';
                showToast(successMsg, true);
                loadUsers();
            },
            error: function (xhr) {
                let errorMsg = 'Failed to update user.';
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
                $btnSubmitEditText.text('Update User');
            }
        });
    });

    // 10. View User Modal Handler
    $(document).on('click', '.btn-view-user', function () {
        const id = parseInt($(this).data('id'), 10);
        const user = allFetchedUsers.find(function (u) { return u.id === id; });
        if (!user) return;

        $('#viewUserId').text(`#${user.id}`);
        $('#viewUserName').text(user.name || 'Unnamed User');
        $('#viewUserUsername').text(user.userName || '—');
        $('#viewUserEmail').text(user.email || '—');
        $('#viewUserType').text(user.isSuperAdmin ? 'Super Admin' : 'Company User');
        $('#viewUserCreatedOn').text(formatDate(user.createdOn));

        if (viewModalInstance) {
            viewModalInstance.show();
        }
    });

    // 11. Delete User Handlers
    $(document).on('click', '.btn-delete-user', function () {
        const id = parseInt($(this).data('id'), 10);
        const user = allFetchedUsers.find(function (u) { return u.id === id; });
        if (!user) return;

        pendingDeleteUserId = id;
        $('#deleteUserTargetName').text(user.name || user.userName || 'Unnamed User');
        $('#deleteUserTargetId').text(`#${user.id}`);

        if (deleteModalInstance) {
            deleteModalInstance.show();
        }
    });

    $btnConfirmDelete.on('click', function () {
        if (!pendingDeleteUserId) return;

        $btnConfirmDelete.prop('disabled', true);
        $btnConfirmDeleteText.text('Deleting...');

        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        $.ajax({
            url: `${BASE_USER_URL}/${pendingDeleteUserId}`,
            type: 'DELETE',
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (deleteModalInstance) {
                    deleteModalInstance.hide();
                }

                if (res && res.succeeded === false) {
                    showToast(res.message || 'Failed to delete user.', false);
                    return;
                }

                const successMsg = (res && res.message) ? res.message : 'User deleted successfully.';
                showToast(successMsg, true);
                loadUsers();
            },
            error: function (xhr) {
                if (deleteModalInstance) {
                    deleteModalInstance.hide();
                }
                let errorMsg = 'Failed to delete user.';
                if (xhr.status === 401) {
                    errorMsg = 'Session expired or unauthorized. Please re-login.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    errorMsg = xhr.responseJSON.message;
                }
                showToast(errorMsg, false);
            },
            complete: function () {
                $btnConfirmDelete.prop('disabled', false);
                $btnConfirmDeleteText.text('Delete User');
                pendingDeleteUserId = null;
            }
        });
    });

    // Initial Load & Permission Resolution
    if (window.RigidProPermissions && typeof window.RigidProPermissions.resolvePagePermissions === 'function') {
        window.RigidProPermissions.resolvePagePermissions({
            controller: 'Settings',
            action: 'Users',
            apiBaseUrl: apiBaseUrl,
            onChange: function (perms) {
                userPermissions = perms || userPermissions;
                applyUserPermissions();
            }
        });
    } else {
        applyUserPermissions();
    }

    showState('select-company');
    loadCompanies();
});
