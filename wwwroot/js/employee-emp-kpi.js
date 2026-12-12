/**
 * Rigid Pro Soft - All Employee KPI (employee-emp-kpi.js)
 * -------------------------------------------------------------------
 * Fetches paginated employee KPI metrics from:
 * - {ApiBaseUrl}/api/EmployeeKpi/GetAll
 *   (Optional params: SearchTerm, EmployeeId, FromDate, ToDate, PageNumber, PageSize)
 */

$(function () {
    'use strict';

    const $container = $('#empKpiContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');

    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_ALL_KPI_URL = `${apiBaseUrl}/api/EmployeeKpi/GetAll`;

    const $fromDate = $('#empKpiFromDate');
    const $toDate = $('#empKpiToDate');
    const $filterForm = $('#empKpiDateFilterForm');
    const $resetBtn = $('#btnResetEmpKpiFilter');
    const $retryBtn = $('#btnRetryEmpKpi');

    const $searchInput = $('#empKpiSearchInput');
    const $searchClearBtn = $('#empKpiSearchClear');
    const $pageSizeSelect = $('#empKpiPageSizeSelect');

    const $tableBody = $('#empKpiTableBody');
    const $loadingState = $('#empKpiLoadingState');
    const $emptyState = $('#empKpiEmptyState');
    const $noResultsState = $('#empKpiNoResultsState');
    const $errorState = $('#empKpiErrorState');
    const $errorMessageText = $('#empKpiErrorMessageText');
    const $countSummary = $('#empKpiTableCountSummary');
    const $paginationUl = $('#empKpiPaginationUl');

    let currentPageNumber = 1;
    let currentPageSize = 10;
    let currentSearchTerm = '';
    let currentTotalPages = 1;
    let currentItems = [];
    let isFetching = false;
    let searchDebounceTimer = null;

    const MODAL_RING_RADIUS = 68;
    const MODAL_RING_CIRCUMFERENCE = 2 * Math.PI * MODAL_RING_RADIUS;

    function getAuthToken() {
        let token = localStorage.getItem('token') || localStorage.getItem('rigidpro_token') || '';
        if (!token) {
            const cookies = document.cookie.split(';');
            for (const c of cookies) {
                const idx = c.indexOf('=');
                if (idx === -1) continue;
                const key = c.slice(0, idx).trim();
                const val = c.slice(idx + 1).trim();
                if (key === 'rigidpro_token' || key === 'token') {
                    token = decodeURIComponent(val || '');
                    break;
                }
            }
        }
        return token;
    }

    function escapeHtml(value) {
        if (value == null) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getFullImageUrl(path) {
        if (!path) return '';
        if (path.startsWith('http://') || path.startsWith('https://')) return path;
        const cleanPath = path.startsWith('/') ? path : `/${path}`;
        return `${apiBaseUrl}${cleanPath}`;
    }

    function getInitials(name) {
        return String(name || '')
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(part => part[0].toUpperCase())
            .join('');
    }

    function formatDateInput(dateObj) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function initDefaultDateRange() {
        const now = new Date();
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
        const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        $fromDate.val(formatDateInput(firstDay));
        $toDate.val(formatDateInput(lastDay));
    }

    function clampPercent(val) {
        const num = Number(val);
        if (!Number.isFinite(num)) return 0;
        return Math.max(0, Math.min(100, num));
    }

    function formatPercent(val) {
        const num = clampPercent(val);
        return Number.isInteger(num) ? `${num}%` : `${num.toFixed(2).replace(/\.?0+$/, '')}%`;
    }

    function getCompletionMeta(pct, totalTasks) {
        if (totalTasks <= 0) {
            return { headline: 'No tasks yet', color: '#94a3b8' };
        }
        if (pct >= 100) {
            return { headline: 'Well done!', color: '#2f8510' };
        }
        if (pct >= 75) {
            return { headline: 'Great progress!', color: '#16a34a' };
        }
        if (pct >= 40) {
            return { headline: 'Keep going!', color: '#0284c7' };
        }
        return { headline: 'Getting started!', color: '#d97706' };
    }

    function showState(state) {
        $loadingState.toggleClass('d-none', state !== 'loading');
        $emptyState.toggleClass('d-none', state !== 'empty');
        $noResultsState.toggleClass('d-none', state !== 'no-results');
        $errorState.toggleClass('d-none', state !== 'error');
    }

    function buildAvatarHtml(item) {
        const fullUrl = getFullImageUrl(item.imagePath);
        const initials = escapeHtml(getInitials(item.employeeName)) || '<i class="bi bi-person"></i>';
        const altText = escapeHtml(item.employeeName || 'Employee');

        if (!fullUrl) {
            return `<span class="emp-kpi-avatar-fallback">${initials}</span>`;
        }

        return `<img src="${escapeHtml(fullUrl)}" alt="${altText}" class="emp-kpi-avatar" onerror="this.outerHTML='<span class=&quot;emp-kpi-avatar-fallback&quot;>${initials}</span>';" />`;
    }

    function renderTableRows(items) {
        if (!items.length) {
            $tableBody.empty();
            showState(currentSearchTerm ? 'no-results' : 'empty');
            return;
        }

        showState('table');

        const rowsHtml = items.map(function (item) {
            const empId = item.employeeId;
            const name = escapeHtml(item.employeeName || '—');
            const code = escapeHtml(item.employeeCode || '');
            const designation = escapeHtml(item.designation || '—');

            const total = Number(item.totalTasks) || 0;
            const pending = Number(item.pendingApprovalCount) || 0;
            const approved = Number(item.approvedCount) || 0;
            const rejected = Number(item.rejectedCount) || 0;
            const completed = Number(item.completedCount) || 0;

            const completionPct = clampPercent(item.completionRate);
            const pendingPct = clampPercent(item.pendingApprovalRate);
            const approvalPct = clampPercent(item.approvalRate);
            const rejectionPct = clampPercent(item.rejectionRate);
            const meta = getCompletionMeta(completionPct, total);

            return `
                <tr data-employee-id="${empId}">
                    <td>
                        <div class="d-flex align-items-center gap-2">
                            ${buildAvatarHtml(item)}
                            <div class="min-w-0">
                                <div class="fw-semibold text-dark text-truncate">${name}</div>
                                <div class="small text-muted text-truncate">
                                    ${code ? `<span class="badge bg-primary-subtle text-primary rounded-pill me-1">${code}</span>` : ''}${designation}
                                </div>
                            </div>
                        </div>
                    </td>
                    <td class="text-center fw-bold text-dark">${total.toLocaleString()}</td>
                    <td class="text-center">
                        <span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle rounded-pill px-2">${pending.toLocaleString()}</span>
                    </td>
                    <td class="text-center">
                        <span class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-2">${approved.toLocaleString()}</span>
                    </td>
                    <td class="text-center">
                        <span class="badge bg-danger-subtle text-danger border border-danger-subtle rounded-pill px-2">${rejected.toLocaleString()}</span>
                    </td>
                    <td class="text-center">
                        <span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2">${completed.toLocaleString()}</span>
                    </td>
                    <td>
                        <div class="emp-kpi-rate-cell">
                            <div class="emp-kpi-mini-track">
                                <div class="emp-kpi-mini-fill" style="width: ${completionPct}%; background: ${meta.color};"></div>
                            </div>
                            <span class="small fw-bold text-dark text-nowrap">${formatPercent(completionPct)}</span>
                        </div>
                    </td>
                    <td class="text-end fw-semibold text-warning-emphasis">${formatPercent(pendingPct)}</td>
                    <td class="text-end fw-semibold text-primary">${formatPercent(approvalPct)}</td>
                    <td class="text-end fw-semibold text-danger">${formatPercent(rejectionPct)}</td>
                    <td class="text-end">
                        <div class="employee-actions-group">
                            <button type="button"
                                    class="btn-action-icon btn-action-view btn-view-emp-kpi"
                                    data-employee-id="${empId}"
                                    title="View KPI Details">
                                <i class="bi bi-eye" style="pointer-events: none;"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        });

        $tableBody.html(rowsHtml.join(''));
    }

    function renderPagination(pageNumber, pageSize, totalCount, totalPages, hasPrev, hasNext) {
        currentTotalPages = totalPages || 1;

        if (!totalCount) {
            $countSummary.text('Showing 0 to 0 of 0 entries');
            $paginationUl.empty();
            return;
        }

        const startEntry = (pageNumber - 1) * pageSize + 1;
        const endEntry = Math.min(pageNumber * pageSize, totalCount);
        $countSummary.text(`Showing ${startEntry} to ${endEntry} of ${totalCount} entries`);

        const itemsHtml = [];
        itemsHtml.push(`
            <li class="page-item ${!hasPrev ? 'disabled' : ''}">
                <a class="page-link" href="#" data-action="prev" aria-label="Previous">
                    <i class="bi bi-chevron-left"></i>
                </a>
            </li>
        `);

        const maxVisible = 5;
        let startPage = Math.max(1, pageNumber - Math.floor(maxVisible / 2));
        let endPage = Math.min(currentTotalPages, startPage + maxVisible - 1);
        if (endPage - startPage + 1 < maxVisible) {
            startPage = Math.max(1, endPage - maxVisible + 1);
        }

        for (let p = startPage; p <= endPage; p++) {
            itemsHtml.push(`
                <li class="page-item ${p === pageNumber ? 'active' : ''}">
                    <a class="page-link" href="#" data-page="${p}">${p}</a>
                </li>
            `);
        }

        itemsHtml.push(`
            <li class="page-item ${!hasNext ? 'disabled' : ''}">
                <a class="page-link" href="#" data-action="next" aria-label="Next">
                    <i class="bi bi-chevron-right"></i>
                </a>
            </li>
        `);

        $paginationUl.html(itemsHtml.join(''));
    }

    function openDetailModal(employeeId) {
        const item = currentItems.find(x => String(x.employeeId) === String(employeeId));
        if (!item) return;

        const total = Number(item.totalTasks) || 0;
        const completionPct = clampPercent(item.completionRate);
        const pendingPct = clampPercent(item.pendingApprovalRate);
        const approvalPct = clampPercent(item.approvalRate);
        const rejectionPct = clampPercent(item.rejectionRate);
        const meta = getCompletionMeta(completionPct, total);
        const offset = MODAL_RING_CIRCUMFERENCE * (1 - completionPct / 100);

        $('#modalEmpKpiSub').text(item.designation || 'Employee KPI');
        $('#modalEmpKpiRing')
            .css('stroke', meta.color)
            .attr('stroke-dasharray', MODAL_RING_CIRCUMFERENCE.toFixed(2))
            .attr('stroke-dashoffset', offset.toFixed(2));

        $('#modalEmpKpiCompletionPct').text(formatPercent(completionPct));
        $('#modalEmpKpiHeadline').text(meta.headline);
        $('#modalEmpKpiName').text(item.employeeName || '—');
        $('#modalEmpKpiCode').text(item.employeeCode || '—');

        const $img = $('#modalEmpKpiAvatar');
        const $fallback = $('#modalEmpKpiAvatarFallback');
        const fullUrl = getFullImageUrl(item.imagePath);
        const initials = getInitials(item.employeeName);
        $fallback.html(initials || '<i class="bi bi-person"></i>');

        if (!fullUrl) {
            $img.addClass('d-none').attr('src', '');
            $fallback.removeClass('d-none');
        } else {
            $img
                .off('load error')
                .on('load', function () {
                    $fallback.addClass('d-none');
                    $img.removeClass('d-none');
                })
                .on('error', function () {
                    $img.addClass('d-none');
                    $fallback.removeClass('d-none');
                })
                .attr('src', fullUrl);
        }

        $('#modalEmpKpiTotal').text(total.toLocaleString());
        $('#modalEmpKpiPending').text((Number(item.pendingApprovalCount) || 0).toLocaleString());
        $('#modalEmpKpiApproved').text((Number(item.approvedCount) || 0).toLocaleString());
        $('#modalEmpKpiRejected').text((Number(item.rejectedCount) || 0).toLocaleString());
        $('#modalEmpKpiCompleted').text((Number(item.completedCount) || 0).toLocaleString());

        $('#modalEmpKpiPendingRate').text(formatPercent(pendingPct));
        $('#modalEmpKpiApprovalRate').text(formatPercent(approvalPct));
        $('#modalEmpKpiRejectionRate').text(formatPercent(rejectionPct));
        $('#modalEmpKpiCompletionRate').text(formatPercent(completionPct));

        const modalEl = document.getElementById('empKpiDetailModal');
        if (modalEl && window.bootstrap) {
            bootstrap.Modal.getOrCreateInstance(modalEl).show();
        }
    }

    function fetchAllEmployeeKpis(pageNumber = 1) {
        if (isFetching) return;
        isFetching = true;

        currentPageNumber = pageNumber;
        currentSearchTerm = ($searchInput.val() || '').trim();
        currentPageSize = parseInt($pageSizeSelect.val(), 10) || 10;

        $searchClearBtn.toggle(currentSearchTerm.length > 0);
        showState('loading');
        $tableBody.empty();
        $resetBtn.prop('disabled', true);
        $resetBtn.find('.refresh-icon').addClass('spin-animation');

        const queryParams = {
            PageNumber: currentPageNumber,
            PageSize: currentPageSize
        };

        if (currentSearchTerm) {
            queryParams.SearchTerm = currentSearchTerm;
        }
        const fromDate = ($fromDate.val() || '').trim();
        const toDate = ($toDate.val() || '').trim();
        if (fromDate) {
            queryParams.FromDate = fromDate;
        }
        if (toDate) {
            queryParams.ToDate = toDate;
        }

        const headers = { 'Accept': 'application/json' };
        const token = getAuthToken();
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        $.ajax({
            url: GET_ALL_KPI_URL,
            type: 'GET',
            data: queryParams,
            dataType: 'json',
            headers: headers,
            cache: false,
            timeout: 15000
        }).done(function (response) {
            if (response && response.succeeded !== false && response.data) {
                const dataObj = response.data;
                currentItems = Array.isArray(dataObj.items) ? dataObj.items : [];
                renderTableRows(currentItems);
                renderPagination(
                    dataObj.pageNumber || currentPageNumber,
                    dataObj.pageSize || currentPageSize,
                    dataObj.totalCount || 0,
                    dataObj.totalPages || 1,
                    !!dataObj.hasPreviousPage,
                    !!dataObj.hasNextPage
                );
            } else {
                currentItems = [];
                $tableBody.empty();
                $errorMessageText.text((response && response.message) ? response.message : 'Unable to retrieve KPI records.');
                showState('error');
                renderPagination(1, currentPageSize, 0, 1, false, false);
            }
        }).fail(function (xhr) {
            if (xhr.status === 401) {
                window.location.href = '/Account/Login';
                return;
            }
            currentItems = [];
            $tableBody.empty();
            $errorMessageText.text(xhr.status === 403
                ? 'You do not have permission to view all employee KPIs.'
                : 'An unexpected error occurred while communicating with the server.');
            showState('error');
            renderPagination(1, currentPageSize, 0, 1, false, false);
        }).always(function () {
            isFetching = false;
            $resetBtn.prop('disabled', false);
            $resetBtn.find('.refresh-icon').removeClass('spin-animation');
        });
    }

    $filterForm.on('submit', function (e) {
        e.preventDefault();
        fetchAllEmployeeKpis(1);
    });

    $resetBtn.on('click', function () {
        initDefaultDateRange();
        fetchAllEmployeeKpis(1);
    });

    $retryBtn.on('click', function () {
        fetchAllEmployeeKpis(currentPageNumber);
    });

    $searchInput.on('input', function () {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(function () {
            fetchAllEmployeeKpis(1);
        }, 350);
    });

    $searchClearBtn.on('click', function () {
        $searchInput.val('');
        fetchAllEmployeeKpis(1);
    });

    $pageSizeSelect.on('change', function () {
        fetchAllEmployeeKpis(1);
    });

    $paginationUl.on('click', 'a.page-link', function (e) {
        e.preventDefault();
        const $li = $(this).closest('.page-item');
        if ($li.hasClass('disabled') || $li.hasClass('active')) return;

        const action = $(this).data('action');
        const page = $(this).data('page');

        if (action === 'prev' && currentPageNumber > 1) {
            fetchAllEmployeeKpis(currentPageNumber - 1);
        } else if (action === 'next' && currentPageNumber < currentTotalPages) {
            fetchAllEmployeeKpis(currentPageNumber + 1);
        } else if (page != null) {
            const requested = parseInt(page, 10);
            if (requested >= 1 && requested <= currentTotalPages) {
                fetchAllEmployeeKpis(requested);
            }
        }
    });

    $tableBody.on('click', '.btn-view-emp-kpi', function (e) {
        e.stopPropagation();
        const empId = $(this).data('employee-id');
        if (empId != null) {
            openDetailModal(empId);
        }
    });

    $tableBody.on('click', 'tr', function (e) {
        if ($(e.target).closest('button, a').length) return;
        const empId = $(this).data('employee-id');
        if (empId != null) {
            openDetailModal(empId);
        }
    });

    initDefaultDateRange();
    fetchAllEmployeeKpis(1);
});
