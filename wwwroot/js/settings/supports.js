$(function () {
    'use strict';

    const $container = $('#supportsPageContainer');
    if (!$container.length) return;

    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const BASE_SUPPORTS_URL = `${apiBaseUrl}/api/Supports`;
    const GET_ALL_FOR_ADMIN_URL = `${BASE_SUPPORTS_URL}/GetAllForAdmin`;
    const GET_ALL_COMPANIES_URL = `${apiBaseUrl}/api/Company/GetAllCompanies`;
    const GET_SUPPORT_STATUSES_URL = `${apiBaseUrl}/api/Dropdown/GetAllSupportTicketStatus`;
    const MAX_IMAGE_BYTES = 300 * 1024; // 300 KB
    const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg'];

    // DOM Elements
    const $searchInput = $('#searchSupportInput');
    const $searchClearBtn = $('#supportSearchClearBtn');
    const $companyCombobox = $('#supportCompanyCombobox');
    const $selectedCompanyId = $('#selectedSupportCompanyId');
    const $companySearchInput = $('#supportCompanySearchInput');
    const $clearCompanyBtn = $('#clearSupportCompanyBtn');
    const $companyDropdown = $('#supportCompanyDropdown');
    const $statusSelect = $('#filterSupportStatus');
    const $pageSizeSelect = $('#filterSupportPageSize');
    const $btnSearch = $('#btnSearchSupports');
    const $btnReset = $('#btnResetSupportFilters');
    const $btnRetry = $('#btnRetrySupports');

    const $loadingState = $('#supportsLoadingState');
    const $emptyState = $('#supportsEmptyState');
    const $noResultsState = $('#supportsNoResultsState');
    const $errorState = $('#supportsErrorState');
    const $errorMsg = $('#supportsErrorMessageText');
    const $table = $('#supportsTable');
    const $tableBody = $('#supportsTableBody');
    const $paginationNav = $('#supportsPaginationNav');
    const $countSummary = $('#supportsTableCountSummary');
    const $paginationUl = $('#supportsPaginationUl');

    const $viewModalEl = $('#viewSupportModal');
    const viewModalInstance = ($viewModalEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Modal($viewModalEl[0])
        : null;

    const $editModalEl = $('#editSupportModal');
    const editModalInstance = ($editModalEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Modal($editModalEl[0])
        : null;
    const $editForm = $('#editSupportForm');
    const $editAlert = $('#editSupportAlert');
    const $editId = $('#editSupportId');
    const $editSubject = $('#editSupportSubject');
    const $editStatus = $('#editSupportStatus');
    const $editDescription = $('#editSupportDescription');
    const $editAdminRemarks = $('#editSupportAdminRemarks');
    const $editImageInput = $('#editSupportImage');
    const $editImagePreviewWrap = $('#editSupportImagePreviewWrap');
    const $editImagePreview = $('#editSupportImagePreview');
    const $editClearImageBtn = $('#editSupportClearImageBtn');
    const $btnSubmitEdit = $('#btnSubmitEditSupport');

    const $deleteModalEl = $('#deleteSupportModal');
    const deleteModalInstance = ($deleteModalEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Modal($deleteModalEl[0])
        : null;
    const $deleteAlert = $('#deleteSupportAlert');
    const $btnConfirmDelete = $('#btnConfirmDeleteSupport');

    const $toastEl = $('#supportAdminToast');
    const $toastBody = $('#supportAdminToastBody');

    // State
    let companiesList = [];
    let filteredCompanies = [];
    let highlightedCompanyIndex = -1;
    let supportStatuses = [];
    let currentTickets = [];
    let currentPageNumber = 1;
    let currentPageSize = 10;
    let searchDebounceTimer = null;
    let pendingDeleteId = null;
    let editPreviewObjectUrl = null;
    let editExistingImageUrl = '';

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
        return token || '';
    }

    function getAuthHeaders() {
        const token = getAuthToken();
        return token ? { 'Authorization': `Bearer ${token}` } : {};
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

    function resolveImageUrl(imagePath) {
        if (!imagePath) return '';
        const clean = String(imagePath).trim();
        if (!clean) return '';
        if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
        return `${apiBaseUrl}${clean.startsWith('/') ? clean : '/' + clean}`;
    }

    function formatDateTime(isoStr) {
        if (!isoStr) return '—';
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return escapeHtml(isoStr);
        return d.toLocaleString(undefined, {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    function getTicketStatusMeta(statusVal) {
        const raw = statusVal === null || statusVal === undefined ? '' : String(statusVal).trim();
        const normalized = raw.toLowerCase().replace(/[\s_-]+/g, '');

        if (normalized === '1' || normalized === 'open') {
            return { label: 'Open', css: 'ticket-status-open', icon: 'bi-circle-fill' };
        }
        if (normalized === '2' || normalized === 'inprogress') {
            return { label: 'In Progress', css: 'ticket-status-progress', icon: 'bi-hourglass-split' };
        }
        if (normalized === '3' || normalized === 'resolved') {
            return { label: 'Resolved', css: 'ticket-status-resolved', icon: 'bi-check-circle-fill' };
        }
        if (normalized === '4' || normalized === 'closed') {
            return { label: 'Closed', css: 'ticket-status-closed', icon: 'bi-lock-fill' };
        }
        return { label: raw || 'Unknown', css: 'ticket-status-closed', icon: 'bi-question-circle' };
    }

    function renderStatusBadge(statusVal) {
        const meta = getTicketStatusMeta(statusVal);
        return `<span class="ticket-status-pill ${meta.css}"><i class="bi ${meta.icon}" style="font-size: 0.65rem;"></i>${escapeHtml(meta.label)}</span>`;
    }

    function showTableState(stateName) {
        $loadingState.addClass('d-none');
        $emptyState.addClass('d-none');
        $noResultsState.addClass('d-none');
        $errorState.addClass('d-none');
        $table.addClass('d-none');
        $paginationNav.addClass('d-none');

        if (stateName === 'loading') {
            $loadingState.removeClass('d-none');
            $countSummary.text('Showing 0 to 0 of 0 entries');
        } else if (stateName === 'empty') {
            $emptyState.removeClass('d-none');
            $countSummary.text('Showing 0 to 0 of 0 entries');
        } else if (stateName === 'no-results') {
            $noResultsState.removeClass('d-none');
            $countSummary.text('Showing 0 to 0 of 0 entries');
        } else if (stateName === 'error') {
            $errorState.removeClass('d-none');
            $countSummary.text('Showing 0 to 0 of 0 entries');
        } else if (stateName === 'data') {
            $table.removeClass('d-none');
            $paginationNav.removeClass('d-none');
        }
    }

    function extractCompaniesArray(res) {
        if (res && res.succeeded !== false && res.data) {
            if (Array.isArray(res.data)) return res.data;
            if (Array.isArray(res.data.items)) return res.data.items;
        }
        if (Array.isArray(res)) return res;
        return [];
    }

    function loadCompaniesDropdown() {
        $.ajax({
            url: GET_ALL_COMPANIES_URL,
            type: 'GET',
            data: { PageNumber: 1, PageSize: 200 },
            headers: getAuthHeaders(),
            dataType: 'json',
            success: function (res) {
                companiesList = extractCompaniesArray(res);
                if ($companyDropdown.hasClass('show')) {
                    renderCompanyDropdown($companySearchInput.val());
                }
            },
            error: function () {
                companiesList = [];
            }
        });
    }

    function loadTicketStatusesDropdown() {
        $.ajax({
            url: GET_SUPPORT_STATUSES_URL,
            type: 'GET',
            headers: getAuthHeaders(),
            dataType: 'json',
            success: function (res) {
                const items = (res && res.succeeded !== false && Array.isArray(res.data))
                    ? res.data
                    : (Array.isArray(res) ? res : []);
                if (!items.length) return;

                supportStatuses = items;
                const currentFilterVal = $statusSelect.val();
                const currentEditVal = $editStatus.val();
                $statusSelect.find('option:not(:first)').remove();
                $editStatus.empty();

                items.forEach(function (item) {
                    const id = item.id ?? item.Id;
                    const name = item.name ?? item.Name ?? '';
                    if (id != null && name) {
                        const opt = `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`;
                        $statusSelect.append(opt);
                        $editStatus.append(opt);
                    }
                });
                if (currentFilterVal) {
                    $statusSelect.val(currentFilterVal);
                }
                if (currentEditVal) {
                    $editStatus.val(currentEditVal);
                }
            }
        });
    }

    function resolveStatusId(statusVal) {
        const raw = statusVal === null || statusVal === undefined ? '' : String(statusVal).trim();
        if (!raw) return '1';
        if (/^\d+$/.test(raw)) return raw;

        const norm = raw.toLowerCase().replace(/[\s_-]+/g, '');
        const match = supportStatuses.find(function (s) {
            const name = String(s.name ?? s.Name ?? '').toLowerCase().replace(/[\s_-]+/g, '');
            return name === norm;
        });
        if (match) {
            return String(match.id ?? match.Id);
        }
        if (norm === 'open') return '1';
        if (norm === 'inprogress') return '2';
        if (norm === 'resolved') return '3';
        if (norm === 'closed') return '4';
        return '1';
    }

    function showToast(message) {
        if (!$toastEl.length || !$toastBody.length || !window.bootstrap) return;
        $toastBody.html('<i class="bi bi-check-circle-fill"></i><span></span>');
        $toastBody.find('span').text(message || 'Action completed successfully.');
        window.bootstrap.Toast.getOrCreateInstance($toastEl[0], { delay: 3500 }).show();
    }

    function renderCompanyDropdown(filterText) {
        const query = (filterText || '').trim().toLowerCase();
        filteredCompanies = companiesList.filter(function (company) {
            const name = String(company.name ?? company.Name ?? '').toLowerCase();
            const code = String(company.companyCode ?? company.CompanyCode ?? '').toLowerCase();
            return !query || name.includes(query) || code.includes(query);
        });

        highlightedCompanyIndex = filteredCompanies.length > 0 ? 0 : -1;
        $companyDropdown.empty();

        if (filteredCompanies.length === 0) {
            $companyDropdown.append('<li class="company-empty">No matching companies found</li>');
            return;
        }

        const selectedId = String($selectedCompanyId.val() || '');
        filteredCompanies.forEach(function (company, idx) {
            const id = company.id ?? company.Id;
            const name = company.name ?? company.Name ?? 'Unnamed Company';
            const code = company.companyCode ?? company.CompanyCode ?? '';
            const isSelected = String(id) === selectedId;
            const isActive = idx === highlightedCompanyIndex;
            const codeLabel = code ? `(${escapeHtml(code)})` : `#${escapeHtml(id)}`;

            $companyDropdown.append(`
                <li class="company-option ${isActive ? 'active' : ''} ${isSelected ? 'selected' : ''}"
                    data-index="${idx}"
                    data-id="${escapeHtml(id)}"
                    role="option"
                    aria-selected="${isSelected ? 'true' : 'false'}">
                    <span class="d-flex align-items-center gap-2">
                        <i class="bi bi-building text-primary"></i>
                        <span>${escapeHtml(name)}</span>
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
        const id = company.id ?? company.Id;
        const name = company.name ?? company.Name ?? '';
        $selectedCompanyId.val(id != null ? String(id) : '');
        $companySearchInput.val(name);
        $clearCompanyBtn.show();
        closeCompanyDropdown();
        currentPageNumber = 1;
        loadSupports();
    }

    function clearSelectedCompany(reload) {
        const hadSelection = String($selectedCompanyId.val() || '').length > 0;
        $selectedCompanyId.val('');
        $companySearchInput.val('');
        $clearCompanyBtn.hide();
        if (reload && hadSelection) {
            currentPageNumber = 1;
            loadSupports();
        }
    }

    function loadSupports() {
        showTableState('loading');

        const queryParams = {
            PageNumber: currentPageNumber,
            PageSize: currentPageSize
        };

        const searchTerm = String($searchInput.val() || '').trim();
        const ticketStatus = String($statusSelect.val() || '').trim();
        const companyId = String($selectedCompanyId.val() || '').trim();

        if (searchTerm) queryParams.SearchTerm = searchTerm;
        if (ticketStatus) queryParams.TicketStatus = ticketStatus;
        if (companyId) queryParams.CompanyId = companyId;

        $.ajax({
            url: GET_ALL_FOR_ADMIN_URL,
            type: 'GET',
            data: queryParams,
            headers: getAuthHeaders(),
            dataType: 'json',
            success: function (res) {
                if (res && res.succeeded === false) {
                    $errorMsg.text(res.message || 'Failed to retrieve support tickets.');
                    showTableState('error');
                    return;
                }

                const pageData = (res && res.data) ? res.data : (res || {});
                const items = Array.isArray(pageData.items) ? pageData.items : (Array.isArray(pageData) ? pageData : []);
                currentTickets = items;

                const totalCount = pageData.totalCount ?? items.length;
                const totalPages = pageData.totalPages ?? 1;
                const pageNumber = pageData.pageNumber ?? currentPageNumber;
                const pageSize = pageData.pageSize ?? currentPageSize;
                const hasPrev = Boolean(pageData.hasPreviousPage);
                const hasNext = Boolean(pageData.hasNextPage);

                if (!items.length) {
                    const hasActiveFilter = Boolean(searchTerm || ticketStatus || companyId);
                    showTableState(hasActiveFilter ? 'no-results' : 'empty');
                    return;
                }

                renderTableRows(items);
                renderPagination(pageNumber, pageSize, totalCount, totalPages, hasPrev, hasNext);
                showTableState('data');
            },
            error: function (xhr) {
                let msg = 'An error occurred while fetching support tickets.';
                if (xhr.status === 401) {
                    msg = 'Session expired or unauthorized. Please re-login.';
                } else if (xhr.status === 403) {
                    msg = 'You do not have permission to view support tickets.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    msg = xhr.responseJSON.message;
                }
                $errorMsg.text(msg);
                showTableState('error');
            }
        });
    }

    function renderTableRows(items) {
        const rowsHtml = items.map(function (item) {
            const id = item.id ?? 0;
            const companyName = item.companyName || (item.companyId ? `Company #${item.companyId}` : '—');
            const userName = item.userName || (item.userId ? `User #${item.userId}` : '—');
            const subject = item.subject || '—';
            const description = item.description || '';

            return `
                <tr>
                    <td><span class="support-id-pill">#${escapeHtml(id)}</span></td>
                    <td>
                        <div class="fw-semibold text-dark">${escapeHtml(companyName)}</div>
                        <div class="small text-muted"><i class="bi bi-person me-1"></i>${escapeHtml(userName)}</div>
                    </td>
                    <td>
                        <div class="support-subject-title" title="${escapeHtml(subject)}">${escapeHtml(subject)}</div>
                        ${description ? `<div class="support-subject-desc" title="${escapeHtml(description)}">${escapeHtml(description)}</div>` : ''}
                    </td>
                    <td>${renderStatusBadge(item.ticketStatus)}</td>
                    <td class="text-muted small text-nowrap">${formatDateTime(item.createdOn)}</td>
                    <td class="text-end">
                        <div class="employee-actions-group">
                            <button type="button"
                                    class="btn-action-icon btn-action-view js-view-support"
                                    data-id="${escapeHtml(id)}"
                                    title="View Details"
                                    aria-label="View support ticket #${escapeHtml(id)}">
                                <i class="bi bi-eye" style="pointer-events: none;"></i>
                            </button>
                            <button type="button"
                                    class="btn-action-icon btn-action-edit js-edit-support"
                                    data-id="${escapeHtml(id)}"
                                    title="Update"
                                    aria-label="Edit support ticket #${escapeHtml(id)}">
                                <i class="bi bi-pencil-square" style="pointer-events: none;"></i>
                            </button>
                            <button type="button"
                                    class="btn-action-icon btn-action-delete js-delete-support"
                                    data-id="${escapeHtml(id)}"
                                    title="Delete"
                                    aria-label="Delete support ticket #${escapeHtml(id)}">
                                <i class="bi bi-trash" style="pointer-events: none;"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        $tableBody.html(rowsHtml);
    }

    function renderPagination(pageNumber, pageSize, totalCount, totalPages, hasPrev, hasNext) {
        const startItem = totalCount === 0 ? 0 : ((pageNumber - 1) * pageSize) + 1;
        const endItem = Math.min(pageNumber * pageSize, totalCount);
        $countSummary.text(`Showing ${startItem} to ${endItem} of ${totalCount} ticket${totalCount === 1 ? '' : 's'}`);

        const safeTotalPages = Math.max(1, totalPages);
        let pagesHtml = '';

        pagesHtml += `
            <li class="page-item ${!hasPrev || pageNumber <= 1 ? 'disabled' : ''}">
                <a class="page-link" href="#" data-page="${pageNumber - 1}" aria-label="Previous">&laquo;</a>
            </li>
        `;

        const maxVisible = 5;
        let startPage = Math.max(1, pageNumber - Math.floor(maxVisible / 2));
        let endPage = Math.min(safeTotalPages, startPage + maxVisible - 1);
        if (endPage - startPage + 1 < maxVisible) {
            startPage = Math.max(1, endPage - maxVisible + 1);
        }

        for (let p = startPage; p <= endPage; p++) {
            pagesHtml += `
                <li class="page-item ${p === pageNumber ? 'active' : ''}">
                    <a class="page-link" href="#" data-page="${p}">${p}</a>
                </li>
            `;
        }

        pagesHtml += `
            <li class="page-item ${!hasNext || pageNumber >= safeTotalPages ? 'disabled' : ''}">
                <a class="page-link" href="#" data-page="${pageNumber + 1}" aria-label="Next">&raquo;</a>
            </li>
        `;

        $paginationUl.html(pagesHtml);
    }

    function openSupportDetailsModal(ticketId) {
        const ticket = currentTickets.find(t => String(t.id) === String(ticketId));
        if (!ticket) return;

        $('#viewSupportModalSubtitle').text(`Ticket #${ticket.id}`);
        $('#viewSupportCompany').text(ticket.companyName || (ticket.companyId ? `Company #${ticket.companyId}` : '—'));
        $('#viewSupportUser').text(ticket.userName || (ticket.userId ? `User #${ticket.userId}` : '—'));
        $('#viewSupportStatusBadge').html(renderStatusBadge(ticket.ticketStatus));
        $('#viewSupportCreatedOn').text(formatDateTime(ticket.createdOn));
        $('#viewSupportResolvedOn').text(formatDateTime(ticket.resolvedOn));
        $('#viewSupportSubject').text(ticket.subject || '—');
        $('#viewSupportDescription').text(ticket.description || '—');

        const $remarksWrap = $('#viewSupportAdminRemarksWrap');
        if (ticket.adminRemarks) {
            $('#viewSupportAdminRemarks').text(ticket.adminRemarks);
            $remarksWrap.removeClass('d-none');
        } else {
            $('#viewSupportAdminRemarks').text('');
            $remarksWrap.addClass('d-none');
        }

        const $imgWrap = $('#viewSupportImageWrap');
        const imageUrl = resolveImageUrl(ticket.imagePath);
        if (imageUrl) {
            $('#viewSupportImage').attr('src', imageUrl);
            $('#viewSupportImageLink').attr('href', imageUrl);
            $imgWrap.removeClass('d-none');
        } else {
            $('#viewSupportImage').removeAttr('src');
            $('#viewSupportImageLink').attr('href', '#');
            $imgWrap.addClass('d-none');
        }

        if (viewModalInstance) {
            viewModalInstance.show();
        }
    }

    // Event Handlers
    $searchInput.on('input', function () {
        const hasVal = String($(this).val() || '').length > 0;
        $searchClearBtn.toggle(hasVal);

        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(function () {
            currentPageNumber = 1;
            loadSupports();
        }, 350);
    });

    $searchInput.on('keydown', function (e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            clearTimeout(searchDebounceTimer);
            currentPageNumber = 1;
            loadSupports();
        }
    });

    $searchClearBtn.on('click', function () {
        $searchInput.val('');
        $(this).hide();
        currentPageNumber = 1;
        loadSupports();
    });

    $companySearchInput.on('focus', function () {
        openCompanyDropdown();
    });

    $companySearchInput.on('input', function () {
        const val = String($(this).val() || '');
        if (val.trim().length > 0) {
            $clearCompanyBtn.show();
        } else {
            $clearCompanyBtn.hide();
            if ($selectedCompanyId.val()) {
                $selectedCompanyId.val('');
                currentPageNumber = 1;
                loadSupports();
            }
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
        if (!Number.isNaN(idx) && filteredCompanies[idx]) {
            selectCompany(filteredCompanies[idx]);
        }
    });

    $clearCompanyBtn.on('click', function () {
        clearSelectedCompany(true);
        $companySearchInput.trigger('focus');
        openCompanyDropdown();
    });

    $(document).on('click', function (e) {
        if (!$companyCombobox.is(e.target) && $companyCombobox.has(e.target).length === 0) {
            closeCompanyDropdown();
        }
    });

    $statusSelect.on('change', function () {
        currentPageNumber = 1;
        loadSupports();
    });

    $pageSizeSelect.on('change', function () {
        currentPageSize = parseInt($(this).val(), 10) || 10;
        currentPageNumber = 1;
        loadSupports();
    });

    $btnSearch.on('click', function () {
        clearTimeout(searchDebounceTimer);
        currentPageNumber = 1;
        loadSupports();
    });

    $btnReset.on('click', function () {
        clearTimeout(searchDebounceTimer);
        $searchInput.val('');
        $searchClearBtn.hide();
        clearSelectedCompany(false);
        closeCompanyDropdown();
        $statusSelect.val('');
        $pageSizeSelect.val('10');
        currentPageSize = 10;
        currentPageNumber = 1;
        loadSupports();
    });

    $btnRetry.on('click', function () {
        loadSupports();
    });

    $paginationUl.on('click', 'a.page-link', function (e) {
        e.preventDefault();
        const $li = $(this).closest('li');
        if ($li.hasClass('disabled') || $li.hasClass('active')) return;
        const targetPage = parseInt($(this).data('page'), 10);
        if (!Number.isNaN(targetPage) && targetPage >= 1) {
            currentPageNumber = targetPage;
            loadSupports();
        }
    });

    $tableBody.on('click', '.js-view-support', function () {
        const id = $(this).data('id');
        if (id != null) {
            openSupportDetailsModal(id);
        }
    });

    function clearEditNewImage() {
        if (editPreviewObjectUrl) {
            URL.revokeObjectURL(editPreviewObjectUrl);
            editPreviewObjectUrl = null;
        }
        $editImageInput.val('');
        $editClearImageBtn.addClass('d-none');

        if (editExistingImageUrl) {
            $editImagePreview.attr('src', editExistingImageUrl);
            $editImagePreviewWrap.removeClass('d-none');
        } else {
            $editImagePreview.removeAttr('src');
            $editImagePreviewWrap.addClass('d-none');
        }
    }

    function openEditSupportModal(ticketId) {
        const ticket = currentTickets.find(t => String(t.id) === String(ticketId));
        if (!ticket) return;

        $editAlert.addClass('d-none').text('');
        $('#editSupportModalSubtitle').text(`Ticket #${ticket.id}`);
        $editId.val(ticket.id);
        $editSubject.val(ticket.subject || '');
        $editDescription.val(ticket.description || '');
        $editAdminRemarks.val(ticket.adminRemarks || '');

        if (!$editStatus.children().length) {
            $editStatus.html(
                '<option value="1">Open</option>' +
                '<option value="2">In Progress</option>' +
                '<option value="3">Resolved</option>' +
                '<option value="4">Closed</option>'
            );
        }
        $editStatus.val(resolveStatusId(ticket.ticketStatus));

        editExistingImageUrl = resolveImageUrl(ticket.imagePath);
        clearEditNewImage();

        if (editModalInstance) {
            editModalInstance.show();
        }
    }

    function openDeleteSupportModal(ticketId) {
        const ticket = currentTickets.find(t => String(t.id) === String(ticketId));
        if (!ticket) return;

        pendingDeleteId = ticket.id;
        $deleteAlert.addClass('d-none').text('');
        $('#deleteSupportTicketCode').text(`Ticket #${ticket.id}`);
        $('#deleteSupportTicketSubject').text(ticket.subject || '—');

        if (deleteModalInstance) {
            deleteModalInstance.show();
        }
    }

    $tableBody.on('click', '.js-edit-support', function () {
        const id = $(this).data('id');
        if (id != null) {
            openEditSupportModal(id);
        }
    });

    $tableBody.on('click', '.js-delete-support', function () {
        const id = $(this).data('id');
        if (id != null) {
            openDeleteSupportModal(id);
        }
    });

    $editImageInput.on('change', function () {
        $editAlert.addClass('d-none').text('');
        const file = this.files && this.files[0] ? this.files[0] : null;
        if (!file) {
            clearEditNewImage();
            return;
        }

        if (!file.type || !ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
            clearEditNewImage();
            $editAlert.removeClass('d-none').text('Please select a valid image file (PNG, JPG, JPEG).');
            return;
        }

        if (file.size > MAX_IMAGE_BYTES) {
            clearEditNewImage();
            $editAlert.removeClass('d-none').text('Image size must be 300 KB or less.');
            return;
        }

        if (editPreviewObjectUrl) {
            URL.revokeObjectURL(editPreviewObjectUrl);
        }
        editPreviewObjectUrl = URL.createObjectURL(file);
        $editImagePreview.attr('src', editPreviewObjectUrl);
        $editImagePreviewWrap.removeClass('d-none');
        $editClearImageBtn.removeClass('d-none');
    });

    $editClearImageBtn.on('click', function () {
        clearEditNewImage();
    });

    $editForm.on('submit', function (e) {
        e.preventDefault();
        $editAlert.addClass('d-none').text('');

        const id = String($editId.val() || '').trim();
        const subject = String($editSubject.val() || '').trim();
        const description = String($editDescription.val() || '').trim();
        const ticketStatus = String($editStatus.val() || '').trim();
        const adminRemarks = String($editAdminRemarks.val() || '').trim();
        const fileEl = $editImageInput[0];
        const imageFile = fileEl && fileEl.files && fileEl.files[0] ? fileEl.files[0] : null;

        if (!subject) {
            $editAlert.removeClass('d-none').text('Subject is required.');
            $editSubject.trigger('focus');
            return;
        }
        if (!description) {
            $editAlert.removeClass('d-none').text('Description is required.');
            $editDescription.trigger('focus');
            return;
        }
        if (!ticketStatus) {
            $editAlert.removeClass('d-none').text('Ticket status is required.');
            $editStatus.trigger('focus');
            return;
        }

        const formData = new FormData();
        formData.append('Id', id);
        formData.append('Subject', subject);
        formData.append('Description', description);
        if (imageFile) {
            formData.append('Image', imageFile, imageFile.name);
        }
        formData.append('TicketStatus', ticketStatus);
        formData.append('AdminRemarks', adminRemarks);

        const originalHtml = $btnSubmitEdit.html();
        $btnSubmitEdit.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-1" role="status"></span> Updating...');

        $.ajax({
            url: BASE_SUPPORTS_URL,
            type: 'PUT',
            data: formData,
            processData: false,
            contentType: false,
            headers: getAuthHeaders(),
            success: function (res) {
                if (res && res.succeeded === false) {
                    $editAlert.removeClass('d-none').text(res.message || 'Failed to update support ticket.');
                    return;
                }
                if (editModalInstance) {
                    editModalInstance.hide();
                }
                showToast((res && res.message) ? res.message : 'Support ticket updated successfully.');
                loadSupports();
            },
            error: function (xhr) {
                let msg = 'Failed to update support ticket.';
                if (xhr.status === 401) {
                    msg = 'Session expired or unauthorized. Please re-login.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    msg = xhr.responseJSON.message;
                } else if (xhr.responseJSON && xhr.responseJSON.errors) {
                    const firstKey = Object.keys(xhr.responseJSON.errors)[0];
                    if (firstKey && Array.isArray(xhr.responseJSON.errors[firstKey]) && xhr.responseJSON.errors[firstKey].length) {
                        msg = xhr.responseJSON.errors[firstKey][0];
                    }
                }
                $editAlert.removeClass('d-none').text(msg);
            },
            complete: function () {
                $btnSubmitEdit.prop('disabled', false).html(originalHtml);
            }
        });
    });

    $btnConfirmDelete.on('click', function () {
        if (!pendingDeleteId) return;
        $deleteAlert.addClass('d-none').text('');

        const originalHtml = $btnConfirmDelete.html();
        $btnConfirmDelete.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-1" role="status"></span> Deleting...');

        $.ajax({
            url: `${BASE_SUPPORTS_URL}/${encodeURIComponent(pendingDeleteId)}`,
            type: 'DELETE',
            headers: getAuthHeaders(),
            success: function (res) {
                if (res && res.succeeded === false) {
                    $deleteAlert.removeClass('d-none').text(res.message || 'Failed to delete support ticket.');
                    return;
                }
                if (deleteModalInstance) {
                    deleteModalInstance.hide();
                }
                pendingDeleteId = null;
                showToast((res && res.message) ? res.message : 'Support ticket deleted successfully.');
                loadSupports();
            },
            error: function (xhr) {
                let msg = 'Failed to delete support ticket.';
                if (xhr.status === 401) {
                    msg = 'Session expired or unauthorized. Please re-login.';
                } else if (xhr.responseJSON && xhr.responseJSON.message) {
                    msg = xhr.responseJSON.message;
                }
                $deleteAlert.removeClass('d-none').text(msg);
            },
            complete: function () {
                $btnConfirmDelete.prop('disabled', false).html(originalHtml);
            }
        });
    });

    // Initial Load
    loadCompaniesDropdown();
    loadTicketStatusesDropdown();
    loadSupports();
});
