/**
 * Rigid Pro Soft - Employee KPI (employee-kpi.js)
 * -------------------------------------------------------------------
 * Fetches and renders KPI metrics for the logged-in employee from:
 * - {ApiBaseUrl}/api/EmployeeKpi/GetByEmployeeId/{employeeId}?fromDate=...&toDate=...
 */

$(function () {
    'use strict';

    const $container = $('#employeeKpiContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');

    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const $fromDate = $('#kpiFromDate');
    const $toDate = $('#kpiToDate');
    const $filterForm = $('#kpiDateFilterForm');
    const $refreshBtn = $('#btnRefreshKpi');
    const $retryBtn = $('#btnRetryKpi');

    const $loadingState = $('#kpiLoadingState');
    const $messageState = $('#kpiMessageState');
    const $contentState = $('#kpiContentState');

    const RING_RADIUS = 84;
    const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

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

    function getLoggedInEmployeeId() {
        let empIdRaw = localStorage.getItem('employeeId') || '';

        if (!empIdRaw) {
            try {
                const userRaw = localStorage.getItem('user');
                if (userRaw) {
                    const user = JSON.parse(userRaw);
                    if (user && (user.employeeId != null || user.EmployeeId != null)) {
                        empIdRaw = String(user.employeeId ?? user.EmployeeId);
                    }
                }
            } catch (e) {
                // ignore malformed user JSON
            }
        }

        return /^\d+$/.test(String(empIdRaw).trim()) ? parseInt(String(empIdRaw).trim(), 10) : 0;
    }

    function getFullImageUrl(path) {
        if (!path) return '';
        if (path.startsWith('http://') || path.startsWith('https://')) return path;
        const cleanPath = path.startsWith('/') ? path : `/${path}`;
        return `${apiBaseUrl}${cleanPath}`;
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

    function showViewState(state) {
        $loadingState.toggleClass('d-none', state !== 'loading');
        $messageState.toggleClass('d-none', state !== 'message');
        $contentState.toggleClass('d-none', state !== 'content');
    }

    function showMessage(title, text, showRetry) {
        $('#kpiMessageTitle').text(title);
        $('#kpiMessageText').text(text);
        $retryBtn.toggleClass('d-none', !showRetry);
        showViewState('message');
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
            return { headline: 'No tasks yet', stroke: '#94a3b8' };
        }
        if (pct >= 100) {
            return { headline: 'Well done!', stroke: '#2f8510' };
        }
        if (pct >= 75) {
            return { headline: 'Great progress!', stroke: '#16a34a' };
        }
        if (pct >= 40) {
            return { headline: 'Keep going!', stroke: '#0284c7' };
        }
        return { headline: 'Getting started!', stroke: '#d97706' };
    }

    function renderAvatar(imagePath, employeeName) {
        const $img = $('#kpiEmployeeAvatar');
        const $fallback = $('#kpiEmployeeAvatarFallback');
        const fullUrl = getFullImageUrl(imagePath);

        const initials = String(employeeName || '')
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(part => part[0].toUpperCase())
            .join('');

        $fallback.html(initials ? initials : '<i class="bi bi-person"></i>');

        if (!fullUrl) {
            $img.addClass('d-none').attr('src', '');
            $fallback.removeClass('d-none');
            return;
        }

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

    function renderKpiData(data) {
        const totalTasks = Number(data.totalTasks) || 0;
        const completionRate = clampPercent(data.completionRate);
        const approvalRate = clampPercent(data.approvalRate);
        const pendingApprovalRate = clampPercent(data.pendingApprovalRate);
        const rejectionRate = clampPercent(data.rejectionRate);

        const meta = getCompletionMeta(completionRate, totalTasks);
        const offset = RING_CIRCUMFERENCE * (1 - completionRate / 100);

        $('#kpiRingProgress')
            .css('stroke', meta.stroke)
            .attr('stroke-dasharray', RING_CIRCUMFERENCE.toFixed(2))
            .attr('stroke-dashoffset', offset.toFixed(2));

        $('#kpiCompletionPct').text(formatPercent(completionRate));
        $('#kpiHeadline').text(meta.headline);

        $('#kpiEmployeeName').text(data.employeeName || '—');
        $('#kpiEmployeeCode').text(data.employeeCode || '—');
        $('#kpiEmployeeDesignation').text(data.designation || '—');
        renderAvatar(data.imagePath, data.employeeName);

        $('#kpiTotalTasks').text(totalTasks.toLocaleString());
        $('#kpiPendingCount').text((Number(data.pendingApprovalCount) || 0).toLocaleString());
        $('#kpiApprovedCount').text((Number(data.approvedCount) || 0).toLocaleString());
        $('#kpiRejectedCount').text((Number(data.rejectedCount) || 0).toLocaleString());
        $('#kpiCompletedCount').text((Number(data.completedCount) || 0).toLocaleString());

        $('#kpiCompletionRateVal').text(formatPercent(completionRate));
        $('#kpiApprovalRateVal').text(formatPercent(approvalRate));
        $('#kpiPendingRateVal').text(formatPercent(pendingApprovalRate));
        $('#kpiRejectionRateVal').text(formatPercent(rejectionRate));

        $('#kpiCompletionRateBar').css('width', `${completionRate}%`);
        $('#kpiApprovalRateBar').css('width', `${approvalRate}%`);
        $('#kpiPendingRateBar').css('width', `${pendingApprovalRate}%`);
        $('#kpiRejectionRateBar').css('width', `${rejectionRate}%`);

        showViewState('content');
    }

    function fetchEmployeeKpi() {
        const employeeId = getLoggedInEmployeeId();
        if (employeeId <= 0) {
            showMessage(
                'No Employee Profile Linked',
                'KPI metrics are only available for accounts linked to an employee profile.',
                false
            );
            return;
        }

        const fromDate = ($fromDate.val() || '').trim();
        const toDate = ($toDate.val() || '').trim();

        if (!fromDate || !toDate) {
            showMessage('Invalid Date Range', 'Please select both From and To dates.', false);
            return;
        }

        showViewState('loading');
        $refreshBtn.prop('disabled', true);
        $refreshBtn.find('.refresh-icon').addClass('spin-animation');

        const headers = { 'Accept': 'application/json' };
        const token = getAuthToken();
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        $.ajax({
            url: `${apiBaseUrl}/api/EmployeeKpi/GetByEmployeeId/${employeeId}`,
            type: 'GET',
            data: { fromDate: fromDate, toDate: toDate },
            dataType: 'json',
            headers: headers,
            cache: false,
            timeout: 15000
        }).done(function (response) {
            if (response && response.succeeded !== false && response.data) {
                renderKpiData(response.data);
            } else {
                showMessage(
                    'Unable to Load KPI',
                    (response && response.message) ? response.message : 'No KPI data returned for the selected period.',
                    true
                );
            }
        }).fail(function (xhr) {
            if (xhr.status === 401) {
                window.location.href = '/Account/Login';
                return;
            }
            if (xhr.status === 403) {
                showMessage('Access Denied', 'You do not have permission to view this KPI.', false);
                return;
            }
            showMessage('Failed to Load KPI', 'An error occurred while retrieving your KPI metrics.', true);
        }).always(function () {
            $refreshBtn.prop('disabled', false);
            $refreshBtn.find('.refresh-icon').removeClass('spin-animation');
        });
    }

    $filterForm.on('submit', function (e) {
        e.preventDefault();
        fetchEmployeeKpi();
    });

    $refreshBtn.on('click', function () {
        initDefaultDateRange();
        fetchEmployeeKpi();
    });

    $retryBtn.on('click', function () {
        fetchEmployeeKpi();
    });

    initDefaultDateRange();
    fetchEmployeeKpi();
});
