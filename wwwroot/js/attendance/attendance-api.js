/**
 * RigidPro - Employee Attendance Management API Service Layer
 * ------------------------------------------------------------------
 * Centralizes all HTTP calls, auth headers, response normalization,
 * and shared formatting helpers for Shifts, Device Mapping Profiles,
 * Excel Import, Daily Attendance, Raw Logs, and Import History.
 */
window.RigidProAttendanceApi = (function () {
    'use strict';

    function normalizeApiBaseUrl(rawUrl) {
        let base = (rawUrl || 'https://localhost:7148').replace(/\/+$/, '');
        if (window.location.protocol === 'https:' && base.startsWith('http://localhost:')) {
            base = base.replace('http://localhost:', 'https://localhost:');
        }
        return base;
    }

    function getAuthToken() {
        let token = localStorage.getItem('token') || localStorage.getItem('rigidpro_token') || '';
        if (!token) {
            const cookies = document.cookie.split(';');
            for (const c of cookies) {
                const idx = c.indexOf('=');
                if (idx === -1) continue;
                const key = c.slice(0, idx).trim();
                if (key === 'rigidpro_token' || key === 'token') {
                    token = decodeURIComponent(c.slice(idx + 1).trim());
                    break;
                }
            }
        }
        return token;
    }

    function buildHeaders(extraHeaders) {
        const headers = Object.assign({ Accept: 'application/json' }, extraHeaders || {});
        const token = getAuthToken();
        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }
        return headers;
    }

    function extractErrorMessage(xhr, fallback) {
        const res = xhr && xhr.responseJSON;
        if (res) {
            if (typeof res === 'string') return res;
            if (res.message) return res.message;
            if (res.title) return res.title;
            if (res.errors) {
                const firstKey = Object.keys(res.errors)[0];
                if (firstKey && Array.isArray(res.errors[firstKey]) && res.errors[firstKey].length) {
                    return res.errors[firstKey][0];
                }
            }
        }
        if (xhr && xhr.status === 401) {
            return 'Your session has expired. Please sign in again.';
        }
        if (xhr && xhr.status === 403) {
            return 'You do not have permission to perform this action.';
        }
        return fallback || 'An unexpected error occurred while communicating with the server.';
    }

    function requestJson(url, method, data, queryParams) {
        return new Promise(function (resolve, reject) {
            let finalUrl = url;
            if (queryParams && typeof queryParams === 'object') {
                const qs = new URLSearchParams();
                Object.keys(queryParams).forEach(function (key) {
                    const val = queryParams[key];
                    if (val !== undefined && val !== null && val !== '') {
                        qs.append(key, String(val));
                    }
                });
                const queryString = qs.toString();
                if (queryString) {
                    finalUrl += (finalUrl.includes('?') ? '&' : '?') + queryString;
                }
            }

            const ajaxOpts = {
                url: finalUrl,
                type: method || 'GET',
                headers: buildHeaders(),
                timeout: 30000,
                success: function (res) {
                    if (res && res.succeeded === false) {
                        reject(new Error(res.message || 'Request failed.'));
                        return;
                    }
                    resolve(res);
                },
                error: function (xhr) {
                    reject(new Error(extractErrorMessage(xhr)));
                }
            };

            if (data !== undefined && data !== null && method !== 'GET') {
                ajaxOpts.contentType = 'application/json; charset=utf-8';
                ajaxOpts.data = JSON.stringify(data);
            }

            $.ajax(ajaxOpts);
        });
    }

    function requestFormData(url, formData) {
        return new Promise(function (resolve, reject) {
            $.ajax({
                url: url,
                type: 'POST',
                data: formData,
                processData: false,
                contentType: false,
                headers: buildHeaders(),
                timeout: 60000,
                success: function (res) {
                    if (res && res.succeeded === false) {
                        reject(new Error(res.message || 'Upload request failed.'));
                        return;
                    }
                    resolve(res);
                },
                error: function (xhr) {
                    reject(new Error(extractErrorMessage(xhr)));
                }
            });
        });
    }

    /**
     * Unwraps API responses that may either be raw arrays/objects
     * or wrapped in `{ succeeded: true, data: ... }`.
     */
    function unwrapData(res) {
        if (res && typeof res === 'object' && 'data' in res && ('succeeded' in res || 'message' in res)) {
            return res.data;
        }
        return res;
    }

    function unwrapList(res) {
        const payload = unwrapData(res);
        if (Array.isArray(payload)) return payload;
        if (payload && Array.isArray(payload.items)) return payload.items;
        if (payload && Array.isArray(payload.data)) return payload.data;
        return [];
    }

    function unwrapPaged(res, fallbackPageNumber, fallbackPageSize) {
        const payload = unwrapData(res);
        if (Array.isArray(payload)) {
            return {
                items: payload,
                totalCount: payload.length,
                pageNumber: fallbackPageNumber || 1,
                pageSize: fallbackPageSize || payload.length || 10,
                totalPages: 1
            };
        }
        const items = (payload && (payload.items || payload.data || payload.results)) || [];
        const totalCount = Number(
            (payload && (payload.totalCount ?? payload.totalRecords ?? payload.count)) ?? items.length
        );
        const pageNumber = Number((payload && payload.pageNumber) ?? fallbackPageNumber ?? 1);
        const pageSize = Number((payload && payload.pageSize) ?? fallbackPageSize ?? 10);
        const totalPages = Number(
            (payload && payload.totalPages) ?? Math.max(1, Math.ceil(totalCount / Math.max(1, pageSize)))
        );
        return { items, totalCount, pageNumber, pageSize, totalPages };
    }

    function escapeHtml(val) {
        if (val === null || val === undefined) return '';
        return String(val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatDate(isoStr) {
        if (!isoStr) return '—';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return escapeHtml(isoStr);
        return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
    }

    function formatTimeSpan(timeStr) {
        if (!timeStr) return '—';
        const parts = String(timeStr).split(':');
        if (parts.length < 2) return escapeHtml(timeStr);
        const h = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        if (isNaN(h) || isNaN(m)) return escapeHtml(timeStr);
        const period = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 || 12;
        return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
    }

    function formatDateTime(isoStr) {
        if (!isoStr) return '—';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return escapeHtml(isoStr);
        return d.toLocaleString(undefined, {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    /**
     * Formats a punch timestamp relative to the attendanceDate.
     * Shows only time if same calendar day, or includes date if overnight (next day).
     */
    function formatShiftPunch(isoStr, attendanceDateIso) {
        if (!isoStr) return '<span class="text-muted">—</span>';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return escapeHtml(isoStr);

        const timePart = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        if (!attendanceDateIso) return escapeHtml(timePart);

        const base = new Date(attendanceDateIso);
        if (isNaN(base.getTime())) return escapeHtml(timePart);

        const sameDay =
            d.getFullYear() === base.getFullYear() &&
            d.getMonth() === base.getMonth() &&
            d.getDate() === base.getDate();

        if (sameDay) {
            return `<span class="fw-semibold text-dark">${escapeHtml(timePart)}</span>`;
        }

        const datePart = d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' });
        return `<span class="fw-semibold text-dark">${escapeHtml(timePart)}</span> <span class="badge bg-info-subtle text-info-emphasis border border-info-subtle ms-1" title="Overnight / next-day punch">${escapeHtml(datePart)}</span>`;
    }

    function toDateTimeLocalValue(isoStr) {
        if (!isoStr) return '';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return '';
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function formatWorkingHours(hoursVal) {
        if (hoursVal === null || hoursVal === undefined || hoursVal === '') return '—';
        const num = Number(hoursVal);
        if (isNaN(num)) return escapeHtml(hoursVal);
        const h = Math.floor(num);
        const m = Math.round((num - h) * 60);
        return `${h}h ${String(m).padStart(2, '0')}m`;
    }

    function showToast(message, iconClass) {
        const $toast = $('#dashToast');
        const $msg = $('#dashToastMessage');
        if (!$toast.length) return;
        $msg.text(message);
        $toast.find('.dash-toast-icon').attr('class', `dash-toast-icon ${iconClass || 'bi bi-check-circle-fill text-success'}`);
        $toast.addClass('show');
        clearTimeout(window.__attToastTimer);
        window.__attToastTimer = setTimeout(function () {
            $toast.removeClass('show');
        }, 3500);
    }

    /**
     * Renders pagination matching RigidProClient's standard `.pagination-custom` design.
     */
    function renderPagination($nav, $ul, $summary, pageNumber, pageSize, totalCount, totalPages) {
        if (!totalCount || totalCount <= 0) {
            if ($summary && $summary.length) $summary.text('Showing 0 to 0 of 0 entries');
            if ($nav && $nav.length) $nav.addClass('d-none');
            if ($ul && $ul.length) $ul.empty();
            return;
        }

        const fromCount = (pageNumber - 1) * pageSize + 1;
        const toCount = Math.min(pageNumber * pageSize, totalCount);
        if ($summary && $summary.length) {
            $summary.text(`Showing ${fromCount} to ${toCount} of ${totalCount} entries`);
        }

        if ($nav && $nav.length) $nav.removeClass('d-none');
        if (!$ul || !$ul.length) return;

        let html = '';
        const prevDisabled = pageNumber <= 1 ? 'disabled' : '';
        html += `
            <li class="page-item ${prevDisabled}" data-action="prev" title="Previous page">
                <button type="button" class="page-link" data-page="${pageNumber - 1}" ${prevDisabled ? 'disabled' : ''} aria-label="Previous">
                    <i class="bi bi-chevron-left"></i>
                </button>
            </li>
        `;

        const maxVisible = 5;
        let startPage = Math.max(1, pageNumber - Math.floor(maxVisible / 2));
        let endPage = Math.min(totalPages, startPage + maxVisible - 1);
        if (endPage - startPage + 1 < maxVisible) {
            startPage = Math.max(1, endPage - maxVisible + 1);
        }

        if (startPage > 1) {
            html += `
                <li class="page-item" data-page="1" title="Page 1">
                    <button type="button" class="page-link" data-page="1">1</button>
                </li>
            `;
            if (startPage > 2) {
                html += '<li class="page-item disabled"><span class="page-link">&hellip;</span></li>';
            }
        }

        for (let i = startPage; i <= endPage; i++) {
            const isActive = i === pageNumber;
            html += `
                <li class="page-item ${isActive ? 'active' : ''}" data-page="${i}" title="Page ${i}">
                    <button type="button" class="page-link" data-page="${i}">${i}</button>
                </li>
            `;
        }

        if (endPage < totalPages) {
            if (endPage < totalPages - 1) {
                html += '<li class="page-item disabled"><span class="page-link">&hellip;</span></li>';
            }
            html += `
                <li class="page-item" data-page="${totalPages}" title="Page ${totalPages}">
                    <button type="button" class="page-link" data-page="${totalPages}">${totalPages}</button>
                </li>
            `;
        }

        const nextDisabled = pageNumber >= totalPages ? 'disabled' : '';
        html += `
            <li class="page-item ${nextDisabled}" data-action="next" title="Next page">
                <button type="button" class="page-link" data-page="${pageNumber + 1}" ${nextDisabled ? 'disabled' : ''} aria-label="Next">
                    <i class="bi bi-chevron-right"></i>
                </button>
            </li>
        `;

        $ul.html(html);
    }

    function createClient(rawApiBaseUrl) {
        const base = normalizeApiBaseUrl(rawApiBaseUrl);

        return {
            baseUrl: base,

            // A. Shifts (/api/Shifts)
            getAllShifts: function () {
                return requestJson(`${base}/api/Shifts/GetAll`, 'GET').then(unwrapList);
            },
            getShiftById: function (id) {
                return requestJson(`${base}/api/Shifts/GetById/${id}`, 'GET').then(unwrapData);
            },
            createShift: function (dto) {
                return requestJson(`${base}/api/Shifts`, 'POST', dto).then(unwrapData);
            },
            updateShift: function (dto) {
                return requestJson(`${base}/api/Shifts`, 'PUT', dto).then(unwrapData);
            },
            deleteShift: function (id) {
                return requestJson(`${base}/api/Shifts/${id}`, 'DELETE').then(unwrapData);
            },

            // B. Device Mapping Profiles (/api/Attendance/mapping-profiles)
            getMappingProfiles: function () {
                return requestJson(`${base}/api/Attendance/mapping-profiles`, 'GET').then(unwrapList);
            },
            createMappingProfile: function (dto) {
                return requestJson(`${base}/api/Attendance/mapping-profiles`, 'POST', dto).then(unwrapData);
            },
            updateMappingProfile: function (dto) {
                return requestJson(`${base}/api/Attendance/mapping-profiles`, 'PUT', dto).then(unwrapData);
            },
            deleteMappingProfile: function (id) {
                return requestJson(`${base}/api/Attendance/mapping-profiles/${id}`, 'DELETE').then(unwrapData);
            },

            // C. Excel Preview & Import (/api/Attendance/import)
            previewImport: function (file, headerRowIndex) {
                const fd = new FormData();
                fd.append('file', file, file.name);
                if (headerRowIndex !== undefined && headerRowIndex !== null && headerRowIndex !== '') {
                    fd.append('headerRowIndex', String(headerRowIndex));
                }
                return requestFormData(`${base}/api/Attendance/import/preview`, fd).then(unwrapData);
            },
            executeImport: function (formData) {
                return requestFormData(`${base}/api/Attendance/import`, formData).then(unwrapData);
            },

            // D. Daily Attendance, Raw Logs & Import History (/api/Attendance)
            getDailyAttendance: function (params) {
                return requestJson(`${base}/api/Attendance/daily`, 'GET', null, params)
                    .then((res) => unwrapPaged(res, params && params.pageNumber, params && params.pageSize));
            },
            overrideDailyAttendance: function (id, dto) {
                return requestJson(`${base}/api/Attendance/daily/${id}`, 'PUT', dto).then(unwrapData);
            },
            getRawLogs: function (params) {
                return requestJson(`${base}/api/Attendance/logs`, 'GET', null, params)
                    .then((res) => unwrapPaged(res, params && params.pageNumber, params && params.pageSize));
            },
            getImportHistory: function (params) {
                return requestJson(`${base}/api/Attendance/imports`, 'GET', null, params)
                    .then((res) => unwrapPaged(res, params && params.pageNumber, params && params.pageSize));
            },

            // Employees & Dropdown lookups
            getEmployees: function (params) {
                return requestJson(`${base}/api/Employees/GetAll`, 'GET', null, params || { PageNumber: 1, PageSize: 200 })
                    .then((res) => unwrapPaged(res, 1, 200));
            },
            searchEmployeesByName: function (term) {
                return requestJson(`${base}/api/Employees/GetByName/${encodeURIComponent(String(term || '').trim())}`, 'GET')
                    .then(unwrapList);
            },
            getAttendanceStatuses: function () {
                return requestJson(`${base}/api/Dropdown/GetAllAttendanceStatus`, 'GET').then(unwrapList);
            }
        };
    }

    return {
        createClient,
        normalizeApiBaseUrl,
        getAuthToken,
        escapeHtml,
        formatDate,
        formatTimeSpan,
        formatDateTime,
        formatShiftPunch,
        toDateTimeLocalValue,
        formatWorkingHours,
        showToast,
        renderPagination
    };
})();
