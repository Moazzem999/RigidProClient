/**
 * Rigid Pro Soft - Dashboard Overview (dashboard-index.js)
 * -------------------------------------------------------------------
 * Loads tenant-scoped summary metric cards from:
 * - {ApiBaseUrl}/api/Dashboard/GetPendingApprovalTaskCount
 * - {ApiBaseUrl}/api/Dashboard/GetApprovedTaskCount
 * - {ApiBaseUrl}/api/Dashboard/GetRejectedTaskCount
 * - {ApiBaseUrl}/api/Dashboard/GetCompletedTaskCount
 */

$(function () {
    'use strict';

    const isSuperAdmin = (window.RigidProPermissions &&
        typeof window.RigidProPermissions.isSuperAdmin === 'function' &&
        window.RigidProPermissions.isSuperAdmin()) ||
        String(localStorage.getItem('isSuperAdmin') || '').toLowerCase() === 'true';

    if (isSuperAdmin) {
        return;
    }

    const $container = $('#dashboardIndexContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');

    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const metricConfigs = [
        {
            url: `${apiBaseUrl}/api/Dashboard/GetPendingApprovalTaskCount`,
            $value: $('#pendingApprovalTaskCountValue'),
            $status: $('#pendingApprovalTaskCountStatus'),
            defaultStatusHtml: '<i class="bi bi-clock"></i> Awaiting review'
        },
        {
            url: `${apiBaseUrl}/api/Dashboard/GetApprovedTaskCount`,
            $value: $('#approvedTaskCountValue'),
            $status: $('#approvedTaskCountStatus'),
            defaultStatusHtml: '<i class="bi bi-play-circle"></i> Ready for execution'
        },
        {
            url: `${apiBaseUrl}/api/Dashboard/GetRejectedTaskCount`,
            $value: $('#rejectedTaskCountValue'),
            $status: $('#rejectedTaskCountStatus'),
            defaultStatusHtml: '<i class="bi bi-slash-circle"></i> Declined tasks'
        },
        {
            url: `${apiBaseUrl}/api/Dashboard/GetCompletedTaskCount`,
            $value: $('#completedTaskCountValue'),
            $status: $('#completedTaskCountStatus'),
            defaultStatusHtml: '<i class="bi bi-award"></i> Finished tasks'
        }
    ];
    const $refreshBtn = $('#btnRefreshOverview');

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

    function buildHeaders() {
        const headers = { 'Accept': 'application/json' };
        const token = getAuthToken();
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }
        return headers;
    }

    function setCardLoading($valueEl) {
        $valueEl.text('').addClass('is-loading');
    }

    function setCardValue($valueEl, count) {
        $valueEl.removeClass('is-loading');
        const numeric = Number(count);
        $valueEl.text(Number.isFinite(numeric) ? numeric.toLocaleString() : '0');
    }

    function setCardError($valueEl, $statusEl, fallbackHtml) {
        $valueEl.removeClass('is-loading').text('—');
        if ($statusEl && $statusEl.length) {
            $statusEl.html(fallbackHtml);
        }
    }

    function fetchMetric(url, $valueEl, $statusEl, defaultStatusHtml) {
        setCardLoading($valueEl);
        $statusEl.html(defaultStatusHtml);

        return $.ajax({
            url: url,
            type: 'GET',
            dataType: 'json',
            headers: buildHeaders(),
            cache: false,
            timeout: 15000
        }).done(function (response) {
            if (response && response.succeeded !== false && response.data !== undefined && response.data !== null) {
                setCardValue($valueEl, response.data);
            } else {
                setCardError($valueEl, $statusEl, '<i class="bi bi-exclamation-circle text-warning"></i> Unable to load');
            }
        }).fail(function (xhr) {
            if (xhr.status === 401) {
                window.location.href = '/Account/Login';
                return;
            }
            if (xhr.status === 403) {
                setCardError($valueEl, $statusEl, '<i class="bi bi-shield-lock text-warning"></i> No permission');
                return;
            }
            setCardError($valueEl, $statusEl, '<i class="bi bi-exclamation-circle text-danger"></i> Failed to load');
        });
    }

    function loadDashboardMetrics() {
        $refreshBtn.prop('disabled', true);
        $refreshBtn.find('.refresh-icon').addClass('spin-animation');

        const requests = metricConfigs.map(function (cfg) {
            return fetchMetric(cfg.url, cfg.$value, cfg.$status, cfg.defaultStatusHtml);
        });

        $.when.apply($, requests).always(function () {
            $refreshBtn.prop('disabled', false);
            $refreshBtn.find('.refresh-icon').removeClass('spin-animation');
        });
    }

    $refreshBtn.on('click', function () {
        loadDashboardMetrics();
    });

    loadDashboardMetrics();
});
