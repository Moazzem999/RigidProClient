/**
 * RigidPro - Settings Companies Management (companies.js)
 * ------------------------------------------------------------------------
 * Handles fetching, searching, pagination, creating, updating, viewing, and deleting companies.
 * API Endpoint:
 *   GET {ApiBaseUrl}/api/Company/GetAll?SearchTerm={term}&PageNumber={page}&PageSize={size}
 */

$(function () {
    'use strict';

    // 1. Configuration & DOM Elements
    const $container = $('#companiesPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');

    // Mixed content safeguard
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_URL = `${apiBaseUrl}/api/Company/GetAll`;
    const BASE_COMPANY_URL = `${apiBaseUrl}/api/Company`;

    // Table & States
    const $table = $('#companiesTable');
    const $tableBody = $('#companiesTableBody');
    const $emptyState = $('#tableEmptyState');
    const $loadingState = $('#tableLoadingState');
    const $noResultsState = $('#tableNoResultsState');
    const $errorState = $('#tableErrorState');
    const $errorMessageText = $('#errorMessageText');
    const $tableCountSummary = $('#tableCountSummary');
    const $paginationNav = $('#companiesPaginationNav');
    const $paginationUl = $('#companiesPaginationUl');

    // Controls
    const $searchInput = $('#searchCompanyInput');
    const $searchClearBtn = $('#searchClearBtn');
    const $btnSearchSubmit = $('#btnSearchSubmit');
    const $pageSizeFilter = $('#filterPageSize');
    const $btnResetFilters = $('#btnResetFilters');
    const $btnRetry = $('#btnRetryCompanies');

    // Modals & Toast
    const $createModalEl = $('#createCompanyModal');
    let createModalInstance = null;
    if ($createModalEl.length && typeof bootstrap !== 'undefined') {
        createModalInstance = new bootstrap.Modal($createModalEl[0]);
    }

    const $btnOpenCreate = $('#btnOpenCreateCompanyModal');
    const $createForm = $('#createCompanyForm');
    const $createAlert = $('#createCompanyAlert');
    const $createName = $('#createCompanyName');
    const $createCode = $('#createCompanyCode');
    const $createEmail = $('#createCompanyEmail');
    const $createPhone = $('#createCompanyPhone');
    const $createAddress = $('#createCompanyAddress');
    const $createLogo = $('#createCompanyLogo');
    const $createAdminName = $('#createAdminName');
    const $createAdminUserName = $('#createAdminUserName');
    const $createAdminEmail = $('#createAdminEmail');
    const $createAdminPassword = $('#createAdminPassword');
    const $btnSubmitCreate = $('#btnSubmitCreateCompany');
    const $btnSubmitCreateText = $('#btnSubmitCreateText');

    const $editModalEl = $('#editCompanyModal');
    let editModalInstance = null;
    if ($editModalEl.length && typeof bootstrap !== 'undefined') {
        editModalInstance = new bootstrap.Modal($editModalEl[0]);
    }

    const $editForm = $('#editCompanyForm');
    const $editAlert = $('#editCompanyAlert');
    const $editId = $('#editCompanyId');
    const $editName = $('#editCompanyName');
    const $editCode = $('#editCompanyCode');
    const $editEmail = $('#editCompanyEmail');
    const $editPhone = $('#editCompanyPhone');
    const $editAddress = $('#editCompanyAddress');
    const $editLogo = $('#editCompanyLogo');
    const $editCurrentLogoWrap = $('#editCurrentLogoWrap');
    const $editCurrentLogoImg = $('#editCurrentLogoImg');
    const $btnSubmitEdit = $('#btnSubmitEditCompany');
    const $btnSubmitEditText = $('#btnSubmitEditText');

    const $viewModalEl = $('#viewCompanyModal');
    let viewModalInstance = null;
    if ($viewModalEl.length && typeof bootstrap !== 'undefined') {
        viewModalInstance = new bootstrap.Modal($viewModalEl[0]);
    }

    const $logoPreviewModalEl = $('#companyLogoPreviewModal');
    let logoPreviewModalInstance = null;
    if ($logoPreviewModalEl.length && typeof bootstrap !== 'undefined') {
        logoPreviewModalInstance = new bootstrap.Modal($logoPreviewModalEl[0]);
    }

    const $deleteModalEl = $('#deleteCompanyModal');
    let deleteModalInstance = null;
    if ($deleteModalEl.length && typeof bootstrap !== 'undefined') {
        deleteModalInstance = new bootstrap.Modal($deleteModalEl[0]);
    }

    const $btnConfirmDelete = $('#btnConfirmDeleteCompany');
    const $btnConfirmDeleteText = $('#btnConfirmDeleteText');

    const $toastEl = $('#dashToast');
    let toastInstance = null;
    if ($toastEl.length && typeof bootstrap !== 'undefined') {
        toastInstance = new bootstrap.Toast($toastEl[0], { delay: 3500 });
    }
    const $toastMessage = $('#dashToastMessage');

    // State Variables
    let currentPageNumber = 1;
    let currentPageSize = 10;
    let currentSearchTerm = '';
    let searchDebounceTimer = null;
    let allFetchedCompanies = [];
    let currentTotalCount = 0;
    let currentTotalPages = 1;
    let hasPreviousPage = false;
    let hasNextPage = false;
    let isFetching = false;
    let pendingDeleteCompanyId = null;
    let companyPermissions = {
        isView: true,
        isInsert: false,
        isModify: false,
        isDelete: false
    };

    function applyCompanyPermissions() {
        if (window.RigidProPermissions && typeof window.RigidProPermissions.toggleButtonVisibility === 'function') {
            window.RigidProPermissions.toggleButtonVisibility('#btnOpenCreateCompanyModal', companyPermissions.isInsert);
        } else {
            $btnOpenCreate.toggleClass('d-none', !companyPermissions.isInsert);
            $btnOpenCreate.toggleClass('d-inline-flex', !!companyPermissions.isInsert);
        }
        $tableBody.find('.btn-edit-company').toggleClass('d-none', !companyPermissions.isModify);
        $tableBody.find('.btn-delete-company').toggleClass('d-none', !companyPermissions.isDelete);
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

    function getFullImageUrl(path) {
        if (!path) return '';
        if (path.startsWith('http://') || path.startsWith('https://')) return path;
        const cleanPath = path.startsWith('/') ? path : `/${path}`;
        return `${apiBaseUrl}${cleanPath}`;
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
        $loadingState.addClass('d-none');
        $emptyState.addClass('d-none');
        $noResultsState.addClass('d-none');
        $errorState.addClass('d-none');
        $table.removeClass('d-none');
        $paginationNav.removeClass('d-none');

        switch (state) {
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

    // 3. Load Companies from API
    function loadCompanies() {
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

                    allFetchedCompanies = items;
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
                        renderCompaniesTable(items);
                        renderPaginationControls();
                    }
                } else if (Array.isArray(response)) {
                    allFetchedCompanies = response;
                    currentTotalCount = response.length;
                    currentTotalPages = Math.max(1, Math.ceil(currentTotalCount / currentPageSize));
                    hasPreviousPage = currentPageNumber > 1;
                    hasNextPage = currentPageNumber < currentTotalPages;

                    if (response.length === 0) {
                        showState(currentSearchTerm ? 'no-results' : 'empty');
                        $tableCountSummary.text('Showing 0 to 0 of 0 entries');
                    } else {
                        showState('normal');
                        renderCompaniesTable(response);
                        renderPaginationControls();
                    }
                } else {
                    showState('empty');
                    $tableCountSummary.text('Showing 0 to 0 of 0 entries');
                }
            },
            error: function (xhr, status, error) {
                console.error('[Companies] Load error:', status, error, xhr);
                let msg = 'Failed to fetch companies from the server. Please verify your connection or API status.';
                if (xhr.status === 401) {
                    msg = 'Session expired or unauthorized. Please re-login to access companies.';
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
    function renderCompaniesTable(items) {
        $tableBody.empty();

        items.forEach(function (company) {
            const safeName = escapeHtml(company.name || 'Unnamed Company');
            const logoUrl = getFullImageUrl(company.logoPath);
            const logoMarkup = logoUrl
                ? `<img src="${escapeHtml(logoUrl)}" alt="${safeName}" data-logo-url="${escapeHtml(logoUrl)}" data-company-name="${safeName}" title="Click to preview logo" class="company-logo-img company-logo-clickable" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" /><div class="company-icon-avatar" style="display: none;"><i class="bi bi-building-fill"></i></div>`
                : `<div class="company-icon-avatar"><i class="bi bi-building-fill"></i></div>`;
            const safeCode = company.companyCode ? `<span class="company-code-badge">${escapeHtml(company.companyCode)}</span>` : '<span class="text-muted fst-italic">—</span>';
            const safeEmail = company.email ? escapeHtml(company.email) : '<span class="text-muted fst-italic">—</span>';
            const safePhone = company.phone ? escapeHtml(company.phone) : '<span class="text-muted fst-italic">—</span>';
            const safeAddress = company.address ? escapeHtml(company.address) : '<span class="text-muted fst-italic">—</span>';

            const rowHtml = `
                <tr data-id="${company.id}">
                    <td>
                        <span class="company-id-pill">#${company.id}</span>
                    </td>
                    <td>
                        <div class="d-flex align-items-center gap-2">
                            ${logoMarkup}
                            <div>
                                <h6 class="company-name-text mb-0">${safeName}</h6>
                            </div>
                        </div>
                    </td>
                    <td>${safeCode}</td>
                    <td>${safeEmail}</td>
                    <td>${safePhone}</td>
                    <td>${safeAddress}</td>
                    <td class="text-end">
                        <div class="companies-actions-group">
                            <button type="button"
                                    class="btn-action-icon btn-action-view btn-view-company"
                                    data-id="${company.id}"
                                    title="View Company Details">
                                <i class="bi bi-eye"></i>
                            </button>
                            <button type="button"
                                    class="btn-action-icon btn-action-edit btn-edit-company ${companyPermissions.isModify ? '' : 'd-none'}"
                                    data-id="${company.id}"
                                    title="Update Company">
                                <i class="bi bi-pencil-square"></i>
                            </button>
                            <button type="button"
                                    class="btn-action-icon btn-action-delete btn-delete-company ${companyPermissions.isDelete ? '' : 'd-none'}"
                                    data-id="${company.id}"
                                    title="Delete Company">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;

            $tableBody.append(rowHtml);
        });

        // Summary text in footer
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
            loadCompanies();
        }
    });

    $(document).on('click', '#btnPagePrev', function () {
        if (currentPageNumber > 1) {
            currentPageNumber--;
            loadCompanies();
        }
    });

    $(document).on('click', '#btnPageNext', function () {
        if (currentPageNumber < currentTotalPages) {
            currentPageNumber++;
            loadCompanies();
        }
    });

    // 7. Search & Filter Handlers
    function executeSearch() {
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        currentSearchTerm = $searchInput.val().trim();
        currentPageNumber = 1;
        loadCompanies();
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
            loadCompanies();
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
            loadCompanies();
        }
    });

    $pageSizeFilter.on('change', function () {
        currentPageSize = parseInt($(this).val(), 10) || 10;
        currentPageNumber = 1;
        loadCompanies();
    });

    $btnResetFilters.on('click', function () {
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        $searchInput.val('');
        $searchClearBtn.hide();
        currentSearchTerm = '';
        currentPageSize = 10;
        $pageSizeFilter.val('10');
        currentPageNumber = 1;
        loadCompanies();
    });

    $btnRetry.on('click', function () {
        loadCompanies();
    });

    // 8. Create Company Handlers
    $btnOpenCreate.on('click', function () {
        $createAlert.addClass('d-none').text('');
        $createName.val('');
        $createCode.val('');
        $createEmail.val('');
        $createPhone.val('');
        $createAddress.val('');
        $createLogo.val('');
        $createAdminName.val('');
        $createAdminUserName.val('');
        $createAdminEmail.val('');
        $createAdminPassword.val('');
        if (createModalInstance) {
            createModalInstance.show();
            setTimeout(function () { $createName.trigger('focus'); }, 200);
        }
    });

    $createForm.on('submit', function (e) {
        e.preventDefault();
        $createAlert.addClass('d-none').text('');

        const name = $createName.val().trim();
        const companyCode = $createCode.val().trim();
        const email = $createEmail.val().trim();
        const phone = $createPhone.val().trim();
        const address = $createAddress.val().trim();
        const logoInput = $createLogo[0];
        const logoFile = (logoInput && logoInput.files && logoInput.files.length > 0) ? logoInput.files[0] : null;
        const adminName = $createAdminName.val().trim();
        const adminUserName = $createAdminUserName.val().trim();
        const adminEmail = $createAdminEmail.val().trim();
        const adminPassword = $createAdminPassword.val() || '';

        if (!name) {
            $createAlert.removeClass('d-none').text('Please enter a company name.');
            $createName.trigger('focus');
            return;
        }

        if (!companyCode) {
            $createAlert.removeClass('d-none').text('Please enter a company code.');
            $createCode.trigger('focus');
            return;
        }

        if (!adminName) {
            $createAlert.removeClass('d-none').text('Please enter an admin name.');
            $createAdminName.trigger('focus');
            return;
        }

        if (!adminUserName) {
            $createAlert.removeClass('d-none').text('Please enter an admin username.');
            $createAdminUserName.trigger('focus');
            return;
        }

        if (!adminEmail) {
            $createAlert.removeClass('d-none').text('Please enter an admin email.');
            $createAdminEmail.trigger('focus');
            return;
        }

        if (!adminPassword) {
            $createAlert.removeClass('d-none').text('Please enter an admin password.');
            $createAdminPassword.trigger('focus');
            return;
        }

        $btnSubmitCreate.prop('disabled', true);
        $btnSubmitCreateText.text('Saving...');

        const token = getAuthToken();
        const headers = {
            'Accept': 'application/json'
        };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const formData = new FormData();
        formData.append('Id', '0');
        formData.append('Name', name);
        formData.append('CompanyCode', companyCode);
        if (email) formData.append('Email', email);
        if (phone) formData.append('Phone', phone);
        if (address) formData.append('Address', address);
        if (logoFile) formData.append('Logo', logoFile);
        formData.append('AdminName', adminName);
        formData.append('AdminUserName', adminUserName);
        formData.append('AdminEmail', adminEmail);
        formData.append('AdminPassword', adminPassword);

        $.ajax({
            url: BASE_COMPANY_URL,
            type: 'POST',
            data: formData,
            processData: false,
            contentType: false,
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (res && res.succeeded === false) {
                    $createAlert.removeClass('d-none').text(res.message || 'Failed to create company.');
                    return;
                }
                if (createModalInstance) {
                    createModalInstance.hide();
                }
                const successMsg = (res && res.message) ? res.message : 'Company created successfully.';
                showToast(successMsg, true);
                currentPageNumber = 1;
                loadCompanies();
            },
            error: function (xhr) {
                let errorMsg = 'Failed to create company.';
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
                $btnSubmitCreateText.text('Save Company');
            }
        });
    });

    // 9. Update Company Handlers
    $(document).on('click', '.btn-edit-company', function () {
        const id = parseInt($(this).data('id'), 10);
        const company = allFetchedCompanies.find(function (c) { return c.id === id; });
        if (!company) return;

        $editAlert.addClass('d-none').text('');
        $editId.val(company.id);
        $editName.val(company.name || '');
        $editCode.val(company.companyCode || '');
        $editEmail.val(company.email || '');
        $editPhone.val(company.phone || '');
        $editAddress.val(company.address || '');
        $editLogo.val('');

        const logoUrl = getFullImageUrl(company.logoPath);
        if (logoUrl) {
            $editCurrentLogoImg
                .attr('src', logoUrl)
                .attr('data-logo-url', logoUrl)
                .attr('data-company-name', company.name || 'Company Logo');
            $editCurrentLogoWrap.removeClass('d-none');
        } else {
            $editCurrentLogoImg.attr('src', '').removeAttr('data-logo-url');
            $editCurrentLogoWrap.addClass('d-none');
        }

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
        const companyCode = $editCode.val().trim();
        const email = $editEmail.val().trim();
        const phone = $editPhone.val().trim();
        const address = $editAddress.val().trim();
        const logoInput = $editLogo[0];
        const logoFile = (logoInput && logoInput.files && logoInput.files.length > 0) ? logoInput.files[0] : null;

        if (!name) {
            $editAlert.removeClass('d-none').text('Please enter a company name.');
            $editName.trigger('focus');
            return;
        }

        if (!companyCode) {
            $editAlert.removeClass('d-none').text('Please enter a company code.');
            $editCode.trigger('focus');
            return;
        }

        $btnSubmitEdit.prop('disabled', true);
        $btnSubmitEditText.text('Updating...');

        const token = getAuthToken();
        const headers = {
            'Accept': 'application/json'
        };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const formData = new FormData();
        formData.append('Id', String(id));
        formData.append('Name', name);
        formData.append('CompanyCode', companyCode);
        if (email) formData.append('Email', email);
        if (phone) formData.append('Phone', phone);
        if (address) formData.append('Address', address);
        if (logoFile) formData.append('Logo', logoFile);

        $.ajax({
            url: BASE_COMPANY_URL,
            type: 'PUT',
            data: formData,
            processData: false,
            contentType: false,
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (res && res.succeeded === false) {
                    $editAlert.removeClass('d-none').text(res.message || 'Failed to update company.');
                    return;
                }
                if (editModalInstance) {
                    editModalInstance.hide();
                }
                const successMsg = (res && res.message) ? res.message : 'Company updated successfully.';
                showToast(successMsg, true);
                loadCompanies();
            },
            error: function (xhr) {
                let errorMsg = 'Failed to update company.';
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
                $btnSubmitEditText.text('Update Company');
            }
        });
    });

    // 10. View Company Modal Handler
    $(document).on('click', '.btn-view-company', function () {
        const id = parseInt($(this).data('id'), 10);
        const company = allFetchedCompanies.find(function (c) { return c.id === id; });
        if (!company) return;

        $('#viewCompanyId').text(`#${company.id}`);
        $('#viewCompanyName').text(company.name || 'Unnamed Company');
        $('#viewCompanyCode').text(company.companyCode || '—');
        $('#viewCompanyEmail').text(company.email || '—');
        $('#viewCompanyPhone').text(company.phone || '—');
        $('#viewCompanyAddress').text(company.address || '—');

        const logoUrl = getFullImageUrl(company.logoPath);
        const $logoWrap = $('#viewCompanyLogoWrap');
        const $logoImg = $('#viewCompanyLogoImg');
        const $logoFallback = $('#viewCompanyLogoFallback');

        if (logoUrl) {
            $logoImg
                .attr('src', logoUrl)
                .attr('data-logo-url', logoUrl)
                .attr('data-company-name', company.name || 'Company Logo');
            $logoWrap.removeClass('d-none');
            $logoFallback.addClass('d-none');
        } else {
            $logoImg.attr('src', '').removeAttr('data-logo-url');
            $logoWrap.addClass('d-none');
            $logoFallback.removeClass('d-none');
        }

        if (viewModalInstance) {
            viewModalInstance.show();
        }
    });

    // Clickable Logo Preview Handler
    $(document).on('click', '.company-logo-clickable', function () {
        const logoUrl = $(this).attr('data-logo-url') || $(this).attr('src');
        const companyName = $(this).attr('data-company-name') || 'Company Logo';
        if (!logoUrl) return;

        $('#logoPreviewTitle').text(companyName);
        $('#logoPreviewImg').attr('src', logoUrl);
        $('#logoPreviewNewTabLink').attr('href', logoUrl);

        if (logoPreviewModalInstance) {
            logoPreviewModalInstance.show();
        } else {
            window.open(logoUrl, '_blank', 'noopener,noreferrer');
        }
    });

    // 11. Delete Company Handlers
    $(document).on('click', '.btn-delete-company', function () {
        const id = parseInt($(this).data('id'), 10);
        const company = allFetchedCompanies.find(function (c) { return c.id === id; });
        if (!company) return;

        pendingDeleteCompanyId = id;
        $('#deleteCompanyTargetName').text(company.name || 'Unnamed Company');
        $('#deleteCompanyTargetId').text(`#${company.id}`);

        if (deleteModalInstance) {
            deleteModalInstance.show();
        }
    });

    $btnConfirmDelete.on('click', function () {
        if (!pendingDeleteCompanyId) return;

        $btnConfirmDelete.prop('disabled', true);
        $btnConfirmDeleteText.text('Deleting...');

        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        $.ajax({
            url: `${BASE_COMPANY_URL}/${pendingDeleteCompanyId}`,
            type: 'DELETE',
            headers: headers,
            dataType: 'json',
            success: function (res) {
                if (deleteModalInstance) {
                    deleteModalInstance.hide();
                }

                if (res && res.succeeded === false) {
                    showToast(res.message || 'Failed to delete company.', false);
                    return;
                }

                const successMsg = (res && res.message) ? res.message : 'Company deleted successfully.';
                showToast(successMsg, true);

                if (allFetchedCompanies.length === 1 && currentPageNumber > 1) {
                    currentPageNumber--;
                }
                loadCompanies();
            },
            error: function (xhr) {
                if (deleteModalInstance) {
                    deleteModalInstance.hide();
                }
                let errorMsg = 'Failed to delete company.';
                if (xhr.status === 401) {
                    errorMsg = 'Session expired or unauthorized. Please re-login.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    errorMsg = xhr.responseJSON.message;
                }
                showToast(errorMsg, false);
            },
            complete: function () {
                $btnConfirmDelete.prop('disabled', false);
                $btnConfirmDeleteText.text('Delete Company');
                pendingDeleteCompanyId = null;
            }
        });
    });

    // Initial Load & Permission Resolution
    if (window.RigidProPermissions && typeof window.RigidProPermissions.resolvePagePermissions === 'function') {
        window.RigidProPermissions.resolvePagePermissions({
            controller: 'Settings',
            action: 'Companies',
            apiBaseUrl: apiBaseUrl,
            onChange: function (perms) {
                companyPermissions = perms || companyPermissions;
                applyCompanyPermissions();
            }
        });
    } else {
        applyCompanyPermissions();
    }

    loadCompanies();
});
