$(function () {
    'use strict';

    const $container = $('#supportsPageContainer');
    if (!$container.length) return;

    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_FOR_ADMIN_URL = `${apiBaseUrl}/api/Supports/GetAllForAdmin`;
    const GET_ALL_COMPANIES_URL = `${apiBaseUrl}/api/Company/GetAllCompanies`;

    // DOM Elements
    const $searchInput = $('#searchSupportInput');
    const $searchClearBtn = $('#supportSearchClearBtn');
    const $companySelect = $('#filterSupportCompanyId');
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
    const $tableWrapper = $('#supportsTableWrapper');
    const $tableBody = $('#supportsTableBody');
    const $paginationBar = $('#supportsPaginationBar');
    const $countSummary = $('#supportsTableCountSummary');
    const $paginationUl = $('#supportsPaginationUl');

    const $viewModalEl = $('#viewSupportModal');
    const viewModalInstance = ($viewModalEl.length && typeof bootstrap !== 'undefined')
        ? new bootstrap.Modal($viewModalEl[0])
        : null;

    // State
    let currentTickets = [];
    let currentPageNumber = 1;
    let currentPageSize = 10;
    let searchDebounceTimer = null;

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
        const code = Number(statusVal);
        switch (code) {
            case 1:
                return { label: 'Open', css: 'ticket-status-open', icon: 'bi-circle-fill' };
            case 2:
                return { label: 'In Progress', css: 'ticket-status-progress', icon: 'bi-hourglass-split' };
            case 3:
                return { label: 'Resolved', css: 'ticket-status-resolved', icon: 'bi-check-circle-fill' };
            case 4:
                return { label: 'Closed', css: 'ticket-status-closed', icon: 'bi-lock-fill' };
            default:
                return { label: code ? `Status ${code}` : 'Unknown', css: 'ticket-status-closed', icon: 'bi-question-circle' };
        }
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
        $tableWrapper.addClass('d-none');
        $paginationBar.addClass('d-none');

        if (stateName === 'loading') $loadingState.removeClass('d-none');
        else if (stateName === 'empty') $emptyState.removeClass('d-none');
        else if (stateName === 'no-results') $noResultsState.removeClass('d-none');
        else if (stateName === 'error') $errorState.removeClass('d-none');
        else if (stateName === 'data') {
            $tableWrapper.removeClass('d-none');
            $paginationBar.removeClass('d-none');
        }
    }

    function loadCompaniesDropdown() {
        $.ajax({
            url: GET_ALL_COMPANIES_URL,
            type: 'GET',
            data: { PageNumber: 1, PageSize: 200 },
            headers: getAuthHeaders(),
            dataType: 'json',
            success: function (res) {
                const data = res && res.data ? res.data : res;
                const items = Array.isArray(data) ? data : (Array.isArray(data && data.items) ? data.items : []);
                if (!items.length) return;

                const currentVal = $companySelect.val();
                $companySelect.find('option:not(:first)').remove();
                items.forEach(function (c) {
                    const id = c.id ?? c.Id;
                    const name = c.name ?? c.Name ?? '';
                    if (id != null && name) {
                        $companySelect.append(`<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`);
                    }
                });
                if (currentVal) {
                    $companySelect.val(currentVal);
                }
            }
        });
    }

    function loadSupports() {
        showTableState('loading');

        const queryParams = {
            PageNumber: currentPageNumber,
            PageSize: currentPageSize
        };

        const searchTerm = String($searchInput.val() || '').trim();
        const ticketStatus = String($statusSelect.val() || '').trim();
        const companyId = String($companySelect.val() || '').trim();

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
            const imageUrl = resolveImageUrl(item.imagePath);

            const attachmentHtml = imageUrl
                ? `<img src="${escapeHtml(imageUrl)}" alt="Ticket attachment" class="support-thumb js-view-support" data-id="${escapeHtml(id)}" title="Click to view details" />`
                : `<span class="text-muted small">—</span>`;

            return `
                <tr>
                    <td><span class="support-id-pill">#${escapeHtml(id)}</span></td>
                    <td><span class="fw-semibold text-dark">${escapeHtml(companyName)}</span></td>
                    <td><span>${escapeHtml(userName)}</span></td>
                    <td>
                        <div class="support-subject-title" title="${escapeHtml(subject)}">${escapeHtml(subject)}</div>
                        ${description ? `<div class="support-subject-desc" title="${escapeHtml(description)}">${escapeHtml(description)}</div>` : ''}
                    </td>
                    <td>${attachmentHtml}</td>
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

    $companySelect.on('change', function () {
        currentPageNumber = 1;
        loadSupports();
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
        $companySelect.val('');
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

    // Initial Load
    loadCompaniesDropdown();
    loadSupports();
});
