/**
 * RigidPro - Daily Attendance Dashboard (daily.js)
 */
$(function () {
    'use strict';

    const Api = window.RigidProAttendanceApi;
    const $container = $('#dailyAttendanceContainer');
    const client = Api.createClient($container.data('api-base-url'));

    const $table = $('#dailyTable');
    const $tableBody = $('#dailyTableBody');
    const $loadingState = $('#dailyLoadingState');
    const $emptyState = $('#dailyEmptyState');
    const $errorState = $('#dailyErrorState');
    const $errorText = $('#dailyErrorText');
    const $countSummary = $('#dailyCountSummary');
    const $paginationNav = $('#dailyPaginationNav');
    const $paginationUl = $('#dailyPaginationUl');

    const rawPunchesModalEl = document.getElementById('rawPunchesModal');
    const rawPunchesModal = rawPunchesModalEl ? new bootstrap.Modal(rawPunchesModalEl) : null;
    const overrideModalEl = document.getElementById('overrideModal');
    const overrideModal = overrideModalEl ? new bootstrap.Modal(overrideModalEl) : null;

    let currentPage = 1;
    let currentRecords = [];
    let empSearchTimer = null;
    let activeEmpSearchIndex = -1;
    let attendanceStatuses = [
        { id: 1, name: 'Present' },
        { id: 2, name: 'Late' },
        { id: 3, name: 'Half Day' },
        { id: 4, name: 'Incomplete' },
        { id: 5, name: 'Absent' }
    ];

    // Default date range: today's local date for both From Date and To Date
    const today = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const todayLocal = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
    $('#filterFromDate').val(todayLocal);
    $('#filterToDate').val(todayLocal);

    function setState(state) {
        $table.toggleClass('d-none', state !== 'table');
        $loadingState.toggleClass('d-none', state !== 'loading');
        $emptyState.toggleClass('d-none', state !== 'empty');
        $errorState.toggleClass('d-none', state !== 'error');
    }

    function resolveStatusInfo(rawStatus, rawStatusName) {
        const cleanName = rawStatusName !== null && rawStatusName !== undefined ? String(rawStatusName).trim() : '';
        if (cleanName && cleanName !== '0') {
            const byName = attendanceStatuses.find(
                (s) => s.name.toLowerCase().replace(/\s+/g, '') === cleanName.toLowerCase().replace(/\s+/g, '')
            );
            return { id: byName ? byName.id : rawStatus, name: cleanName };
        }
        if (rawStatus !== null && rawStatus !== undefined && rawStatus !== '') {
            const num = Number(rawStatus);
            if (!isNaN(num)) {
                if (num === 0) return { id: 0, name: 'Not Set' };
                const byId = attendanceStatuses.find((s) => Number(s.id) === num);
                if (byId) return { id: byId.id, name: byId.name };
            }
            const byStr = attendanceStatuses.find(
                (s) => s.name.toLowerCase().replace(/\s+/g, '') === String(rawStatus).toLowerCase().replace(/\s+/g, '')
            );
            if (byStr) return { id: byStr.id, name: byStr.name };
            return { id: rawStatus, name: String(rawStatus) };
        }
        return { id: 0, name: 'Not Set' };
    }

    function renderStatusBadge(status, statusName) {
        const resolved = resolveStatusInfo(status, statusName);
        const key = resolved.name.toLowerCase().replace(/\s+/g, '');
        const map = {
            present: 'att-status-present',
            late: 'att-status-late',
            halfday: 'att-status-halfday',
            incomplete: 'att-status-incomplete',
            absent: 'att-status-absent',
            notset: 'bg-light text-muted border'
        };
        const cls = map[key] || 'att-status-absent';
        return `<span class="att-status-badge ${cls}">${Api.escapeHtml(resolved.name)}</span>`;
    }

    function populateStatusDropdowns(list) {
        if (Array.isArray(list) && list.length > 0) {
            attendanceStatuses = list;
        }
        let filterOpts = '<option value="">All Statuses</option>';
        let overrideOpts = '';
        attendanceStatuses.forEach(function (st) {
            filterOpts += `<option value="${st.id}">${Api.escapeHtml(st.name)}</option>`;
            overrideOpts += `<option value="${st.id}">${Api.escapeHtml(st.name)}</option>`;
        });
        const prevFilter = $('#filterStatus').val();
        $('#filterStatus').html(filterOpts);
        if (prevFilter) $('#filterStatus').val(prevFilter);

        $('#overrideStatus').html(overrideOpts);
    }

    function loadAttendanceStatuses() {
        return client.getAttendanceStatuses()
            .then(function (list) {
                populateStatusDropdowns(list);
            })
            .catch(function () {
                populateStatusDropdowns(attendanceStatuses);
            });
    }

    function getFullImageUrl(path) {
        if (!path) return '';
        if (/^https?:\/\//i.test(path)) return path;
        return `${client.baseUrl}/${String(path).replace(/^\/+/, '')}`;
    }

    function updateEmpDropdownHighlight($items) {
        $items.removeClass('active');
        if (activeEmpSearchIndex >= 0 && activeEmpSearchIndex < $items.length) {
            const $active = $items.eq(activeEmpSearchIndex).addClass('active');
            const el = $active[0];
            if (el && typeof el.scrollIntoView === 'function') {
                el.scrollIntoView({ block: 'nearest' });
            }
        }
    }

    function selectFilterEmployeeItem($item) {
        const empId = $item.data('emp-id');
        const empName = $item.data('emp-name') || '';
        const empCode = $item.data('emp-code') || '';
        const label = empCode ? `${empName} (${empCode})` : empName;

        $('#filterEmployeeId').val(empId ? String(empId) : '');
        $('#filterEmployeeSearch').val(label);
        $('#filterEmployeeDropdown').addClass('d-none').empty();
        activeEmpSearchIndex = -1;
        loadDailyAttendance(1);
    }

    function searchEmployeesForFilter(term) {
        const $dropdown = $('#filterEmployeeDropdown');
        const $spinner = $('#filterEmployeeSpinner');
        const trimmed = (term || '').trim();

        if (!trimmed) {
            activeEmpSearchIndex = -1;
            $dropdown.addClass('d-none').empty();
            return;
        }

        $spinner.removeClass('d-none');
        client.searchEmployeesByName(trimmed)
            .then(function (employees) {
                if (!employees || !employees.length) {
                    $dropdown.html('<li class="px-3 py-2 text-muted small">No matching employees found.</li>').removeClass('d-none');
                    return;
                }
                const itemsHtml = employees.map(function (emp) {
                    const empId = emp.id ?? 0;
                    const empName = Api.escapeHtml(emp.name || 'Unnamed');
                    const empCode = Api.escapeHtml(emp.employeeCode || '');
                    const designation = Api.escapeHtml(emp.designation || '');
                    const initial = (emp.name || 'E').trim().charAt(0).toUpperCase();
                    const photoUrl = getFullImageUrl(emp.imagePath);
                    const avatarHtml = photoUrl
                        ? `<img src="${photoUrl}" alt="${empName}" class="att-emp-avatar" onerror="this.style.display='none'" />`
                        : `<div class="att-emp-avatar">${initial}</div>`;

                    return `
                        <li class="att-emp-item" data-emp-id="${empId}" data-emp-name="${empName}" data-emp-code="${empCode}">
                            ${avatarHtml}
                            <div class="min-width-0">
                                <div class="fw-semibold text-dark small text-truncate">${empName} ${empCode ? `<span class="text-primary">(${empCode})</span>` : ''}</div>
                                ${designation ? `<div class="text-muted" style="font-size: 0.75rem;">${designation}</div>` : ''}
                            </div>
                        </li>
                    `;
                }).join('');
                activeEmpSearchIndex = -1;
                $dropdown.html(itemsHtml).removeClass('d-none');
            })
            .catch(function () {
                $dropdown.html('<li class="px-3 py-2 text-danger small">Unable to search employees.</li>').removeClass('d-none');
            })
            .finally(function () {
                $spinner.addClass('d-none');
            });
    }

    function updateKpis(items, totalCount) {
        let present = 0;
        let late = 0;
        let incomplete = 0;
        let overrides = 0;
        items.forEach(function (r) {
            const key = resolveStatusInfo(r.attendanceStatus ?? r.status, r.attendanceStatusName ?? r.statusName)
                .name.toLowerCase().replace(/\s+/g, '');
            if (key === 'present') present++;
            else if (key === 'late') late++;
            else if (key === 'incomplete') incomplete++;
            if (r.isManualOverride) overrides++;
        });
        $('#kpiTotalRecords').text(totalCount);
        $('#kpiPresentLate').text(`${present} / ${late}`);
        $('#kpiIncomplete').text(incomplete);
        $('#kpiOverrides').text(overrides);
    }

    function renderPagination(pageNumber, totalPages) {
        if (totalPages <= 1) {
            $paginationNav.addClass('d-none');
            $paginationUl.empty();
            return;
        }
        $paginationNav.removeClass('d-none');
        let html = `
            <li class="page-item ${pageNumber <= 1 ? 'disabled' : ''}">
                <a class="page-link" href="#" data-page="${pageNumber - 1}">&laquo;</a>
            </li>
        `;
        const start = Math.max(1, pageNumber - 2);
        const end = Math.min(totalPages, pageNumber + 2);
        for (let p = start; p <= end; p++) {
            html += `
                <li class="page-item ${p === pageNumber ? 'active' : ''}">
                    <a class="page-link" href="#" data-page="${p}">${p}</a>
                </li>
            `;
        }
        html += `
            <li class="page-item ${pageNumber >= totalPages ? 'disabled' : ''}">
                <a class="page-link" href="#" data-page="${pageNumber + 1}">&raquo;</a>
            </li>
        `;
        $paginationUl.html(html);
    }

    function renderTable(paged) {
        currentRecords = paged.items || [];
        const totalCount = paged.totalCount || 0;
        updateKpis(currentRecords, totalCount);

        if (currentRecords.length === 0) {
            $tableBody.empty();
            $('#dailyTableFoot').addClass('d-none');
            $countSummary.text('Showing 0 records');
            $paginationNav.addClass('d-none');
            setState('empty');
            return;
        }

        const rowsHtml = currentRecords.map(function (r) {
            const overrideBadge = r.isManualOverride
                ? `<span class="badge bg-info-subtle text-info-emphasis border border-info-subtle ms-1" title="${Api.escapeHtml(r.remarks || 'Manual HR Override')}"><i class="bi bi-shield-check"></i> Override</span>`
                : '';

            return `
                <tr data-id="${r.id}">
                    <td>
                        <div class="fw-bold text-dark">${Api.escapeHtml(r.employeeName || '—')}</div>
                        <small class="text-muted">${Api.escapeHtml(r.employeeCode || '')}</small>
                    </td>
                    <td class="text-nowrap">${Api.formatDate(r.attendanceDate)}</td>
                    <td><span class="badge bg-light text-dark border">${Api.escapeHtml(r.shiftName || 'Default')}</span></td>
                    <td class="text-nowrap">${Api.formatShiftPunch(r.checkInDateTime, r.attendanceDate)}</td>
                    <td class="text-nowrap">${Api.formatShiftPunch(r.checkOutDateTime, r.attendanceDate)}</td>
                    <td class="text-nowrap fw-semibold">${Api.formatWorkingHours(r.workingHours)}</td>
                    <td>${r.lateMinutes ? `<span class="text-warning fw-bold">${r.lateMinutes}m</span>` : '<span class="text-muted">0m</span>'}</td>
                    <td>${r.earlyOutMinutes ? `<span class="text-danger fw-bold">${r.earlyOutMinutes}m</span>` : '<span class="text-muted">0m</span>'}</td>
                    <td><span class="badge bg-secondary-subtle text-secondary-emphasis">${r.totalPunches ?? 0}</span></td>
                    <td class="text-nowrap">
                        ${renderStatusBadge(r.attendanceStatus ?? r.status, r.attendanceStatusName ?? r.statusName)}
                        ${overrideBadge}
                    </td>
                    <td class="text-end">
                        <div class="employee-actions-group">
                            <button type="button" class="btn-action-icon btn-action-view btn-view-punches" data-id="${r.id}" title="View Raw Punches">
                                <i class="bi bi-eye" style="pointer-events: none;"></i>
                            </button>
                            <button type="button" class="btn-action-icon btn-action-edit btn-edit-override" data-id="${r.id}" title="Edit / Manual Override">
                                <i class="bi bi-pencil-square" style="pointer-events: none;"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        $tableBody.html(rowsHtml);
        const totals = computeTotals(currentRecords);
        $('#footTotalWorkHrs').text(Api.formatWorkingHours(totals.workHours));
        $('#footTotalLate').text(`${totals.lateMinutes}m`);
        $('#footTotalEarlyOut').text(`${totals.earlyOutMinutes}m`);
        $('#dailyTableFoot').removeClass('d-none');

        $countSummary.text(`Showing ${currentRecords.length} of ${totalCount} record${totalCount === 1 ? '' : 's'} (Page ${paged.pageNumber} of ${paged.totalPages})`);
        renderPagination(paged.pageNumber, paged.totalPages);
        setState('table');
    }

    function loadDailyAttendance(page) {
        currentPage = page || 1;
        setState('loading');

        const statusFilter = $('#filterStatus').val();
        const params = {
            fromDate: $('#filterFromDate').val(),
            toDate: $('#filterToDate').val(),
            employeeId: $('#filterEmployeeId').val(),
            attendanceStatus: statusFilter,
            status: statusFilter,
            pageNumber: currentPage,
            pageSize: parseInt($('#dailyPageSizeSelect').val() || '100', 10)
        };

        client.getDailyAttendance(params)
            .then(renderTable)
            .catch(function (err) {
                $errorText.text(err.message || 'Unable to load daily attendance.');
                setState('error');
            });
    }

    // Filter events
    $('#filterFromDate, #filterToDate, #filterStatus, #dailyPageSizeSelect').on('change', function () {
        loadDailyAttendance(1);
    });

    // Employee Searchbox Events
    $('#filterEmployeeSearch').on('input', function () {
        const term = $(this).val() || '';
        const hadSelected = Boolean($('#filterEmployeeId').val());
        activeEmpSearchIndex = -1;
        $('#filterEmployeeId').val('');

        if (!term.trim() && hadSelected) {
            loadDailyAttendance(1);
        }

        if (empSearchTimer) clearTimeout(empSearchTimer);
        empSearchTimer = setTimeout(function () {
            searchEmployeesForFilter(term);
        }, 300);
    });

    $('#filterEmployeeSearch').on('keydown', function (e) {
        const $dropdown = $('#filterEmployeeDropdown');
        if ($dropdown.hasClass('d-none')) return;

        const $items = $dropdown.find('.att-emp-item');
        if (!$items.length) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            activeEmpSearchIndex = (activeEmpSearchIndex + 1) % $items.length;
            updateEmpDropdownHighlight($items);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            activeEmpSearchIndex = activeEmpSearchIndex <= 0 ? $items.length - 1 : activeEmpSearchIndex - 1;
            updateEmpDropdownHighlight($items);
        } else if (e.key === 'Enter') {
            if (activeEmpSearchIndex >= 0 && activeEmpSearchIndex < $items.length) {
                e.preventDefault();
                selectFilterEmployeeItem($items.eq(activeEmpSearchIndex));
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            $dropdown.addClass('d-none');
            activeEmpSearchIndex = -1;
        }
    });

    $('#filterEmployeeDropdown').on('click', '.att-emp-item', function () {
        selectFilterEmployeeItem($(this));
    });

    $('#btnClearFilterEmployee').on('click', function () {
        const hadSelected = Boolean($('#filterEmployeeId').val());
        activeEmpSearchIndex = -1;
        $('#filterEmployeeId').val('');
        $('#filterEmployeeSearch').val('').focus();
        $('#filterEmployeeDropdown').addClass('d-none').empty();
        if (hadSelected) {
            loadDailyAttendance(1);
        }
    });

    $(document).on('click', function (e) {
        if (!$(e.target).closest('.att-emp-search-wrap').length) {
            $('#filterEmployeeDropdown').addClass('d-none');
            activeEmpSearchIndex = -1;
        }
    });

    $('#btnRefreshDaily, #btnRetryDaily').on('click', function () {
        loadDailyAttendance(currentPage);
    });

    function formatExportTime(isoStr, attendanceDateIso) {
        if (!isoStr) return '—';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return String(isoStr);
        const timePart = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        if (!attendanceDateIso) return timePart;
        const base = new Date(attendanceDateIso);
        if (isNaN(base.getTime())) return timePart;
        const sameDay =
            d.getFullYear() === base.getFullYear() &&
            d.getMonth() === base.getMonth() &&
            d.getDate() === base.getDate();
        if (sameDay) return timePart;
        const datePart = d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' });
        return `${timePart} (${datePart})`;
    }

    function computeTotals(records) {
        return (records || []).reduce(function (acc, r) {
            acc.workHours += Number(r.workingHours) || 0;
            acc.lateMinutes += Number(r.lateMinutes) || 0;
            acc.earlyOutMinutes += Number(r.earlyOutMinutes) || 0;
            return acc;
        }, { workHours: 0, lateMinutes: 0, earlyOutMinutes: 0 });
    }

    function buildExportRows() {
        return (currentRecords || []).map(function (r) {
            const statusObj = resolveStatusInfo(r.attendanceStatus ?? r.status, r.attendanceStatusName ?? r.statusName);
            return {
                code: r.employeeCode || '',
                name: r.employeeName || '',
                date: Api.formatDate(r.attendanceDate),
                shift: r.shiftName || 'Default',
                checkIn: formatExportTime(r.checkInDateTime, r.attendanceDate),
                checkOut: formatExportTime(r.checkOutDateTime, r.attendanceDate),
                workingHrs: Api.formatWorkingHours(r.workingHours),
                lateMins: `${r.lateMinutes ?? 0}m`,
                earlyOutMins: `${r.earlyOutMinutes ?? 0}m`,
                punches: r.totalPunches ?? 0,
                status: statusObj.name,
                override: r.isManualOverride ? 'Yes' : 'No'
            };
        });
    }

    function getExportFileStem() {
        const from = $('#filterFromDate').val() || 'all';
        const to = $('#filterToDate').val() || 'all';
        return `daily_attendance_${from}_to_${to}`;
    }

    $('#btnExportDailyExcel').on('click', function () {
        const rows = buildExportRows();
        if (!rows.length) {
            Api.showToast('No attendance records to export.', 'bi bi-exclamation-circle-fill text-warning');
            return;
        }

        const totals = computeTotals(currentRecords);
        const totalWorkStr = Api.formatWorkingHours(totals.workHours);
        const totalLateStr = `${totals.lateMinutes}m`;
        const totalEarlyOutStr = `${totals.earlyOutMinutes}m`;

        if (typeof window.XLSX !== 'undefined') {
            const sheetRows = rows.map(function (r) {
                return {
                    'Employee Code': r.code,
                    'Employee Name': r.name,
                    'Date': r.date,
                    'Shift': r.shift,
                    'Check-In': r.checkIn,
                    'Check-Out': r.checkOut,
                    'Working Hrs': r.workingHrs,
                    'Late (m)': r.lateMins,
                    'Early Out (m)': r.earlyOutMins,
                    'Punches': r.punches,
                    'Status': r.status,
                    'Override': r.override
                };
            });
            sheetRows.push({
                'Employee Code': '',
                'Employee Name': '',
                'Date': '',
                'Shift': '',
                'Check-In': '',
                'Check-Out': 'TOTAL',
                'Working Hrs': totalWorkStr,
                'Late (m)': totalLateStr,
                'Early Out (m)': totalEarlyOutStr,
                'Punches': '',
                'Status': '',
                'Override': ''
            });
            const ws = window.XLSX.utils.json_to_sheet(sheetRows);
            const wb = window.XLSX.utils.book_new();
            window.XLSX.utils.book_append_sheet(wb, ws, 'Daily Attendance');
            window.XLSX.writeFile(wb, `${getExportFileStem()}.xlsx`);
            Api.showToast('Excel file downloaded.');
            return;
        }

        // CSV fallback if SheetJS is unavailable
        const headers = ['Employee Code', 'Employee Name', 'Date', 'Shift', 'Check-In', 'Check-Out', 'Working Hrs', 'Late (m)', 'Early Out (m)', 'Punches', 'Status', 'Override'];
        const csvLines = [headers.join(',')];
        rows.forEach(function (r) {
            const vals = [r.code, r.name, r.date, r.shift, r.checkIn, r.checkOut, r.workingHrs, r.lateMins, r.earlyOutMins, r.punches, r.status, r.override]
                .map((v) => `"${String(v).replace(/"/g, '""')}"`);
            csvLines.push(vals.join(','));
        });
        csvLines.push(['', '', '', '', '', 'TOTAL', totalWorkStr, totalLateStr, totalEarlyOutStr, '', '', ''].map((v) => `"${v}"`).join(','));
        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${getExportFileStem()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    });

    $('#btnExportDailyPdf').on('click', function () {
        const rows = buildExportRows();
        if (!rows.length) {
            Api.showToast('No attendance records to export.', 'bi bi-exclamation-circle-fill text-warning');
            return;
        }

        if (window.jspdf && window.jspdf.jsPDF) {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
            const from = $('#filterFromDate').val() || '—';
            const to = $('#filterToDate').val() || '—';

            doc.setFontSize(14);
            doc.text('Daily Attendance Report', 40, 36);
            doc.setFontSize(9);
            doc.setTextColor(100);
            doc.text(`Date Range: ${from} to ${to}  |  Total Records: ${rows.length}`, 40, 52);

            if (typeof doc.autoTable === 'function') {
                const totals = computeTotals(currentRecords);
                doc.autoTable({
                    startY: 64,
                    head: [['Code', 'Employee', 'Date', 'Shift', 'Check-In', 'Check-Out', 'Work Hrs', 'Late', 'Early Out', 'Punches', 'Status', 'Override']],
                    body: rows.map((r) => [r.code, r.name, r.date, r.shift, r.checkIn, r.checkOut, r.workingHrs, r.lateMins, r.earlyOutMins, r.punches, r.status, r.override]),
                    foot: [['', '', '', '', '', 'TOTAL', Api.formatWorkingHours(totals.workHours), `${totals.lateMinutes}m`, `${totals.earlyOutMinutes}m`, '', '', '']],
                    showFoot: 'lastPage',
                    styles: { fontSize: 8, cellPadding: 4 },
                    headStyles: { fillColor: [37, 99, 235] },
                    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' }
                });
            }

            doc.save(`${getExportFileStem()}.pdf`);
            Api.showToast('PDF file downloaded.');
            return;
        }

        window.print();
    });

    $paginationUl.on('click', 'a.page-link', function (e) {
        e.preventDefault();
        const p = Number($(this).data('page'));
        if (p && p !== currentPage) {
            loadDailyAttendance(p);
        }
    });

    // View Raw Punches
    $tableBody.on('click', '.btn-view-punches', function () {
        const id = Number($(this).data('id'));
        const rec = currentRecords.find((x) => Number(x.id) === id);
        if (!rec) return;

        const dateOnly = rec.attendanceDate ? String(rec.attendanceDate).split('T')[0] : '';
        $('#rawPunchesSubtitle').text(`${rec.employeeName} (${rec.employeeCode}) • ${Api.formatDate(rec.attendanceDate)}`);
        $('#rawPunchesLoading').removeClass('d-none');
        $('#rawPunchesContent, #rawPunchesEmpty').addClass('d-none');
        if (rawPunchesModal) rawPunchesModal.show();

        client.getRawLogs({
            employeeId: rec.employeeId,
            fromDate: dateOnly,
            toDate: dateOnly,
            pageNumber: 1,
            pageSize: 100
        }).then(function (paged) {
            const logs = paged.items || [];
            $('#rawPunchesLoading').addClass('d-none');
            if (logs.length === 0) {
                $('#rawPunchesEmpty').removeClass('d-none');
                return;
            }
            const html = logs.map(function (l, i) {
                return `
                    <tr>
                        <td class="text-muted">${i + 1}</td>
                        <td class="fw-semibold">${Api.escapeHtml(l.employeeCode)}</td>
                        <td class="fw-bold text-dark">${Api.formatDateTime(l.punchDateTime)}</td>
                        <td>${Api.formatDate(l.logicalAttendanceDate)}</td>
                        <td><span class="badge bg-light text-dark border">#${l.importBatchId ?? '—'}</span></td>
                    </tr>
                `;
            }).join('');
            $('#rawPunchesTableBody').html(html);
            $('#rawPunchesContent').removeClass('d-none');
        }).catch(function (err) {
            $('#rawPunchesLoading').addClass('d-none');
            $('#rawPunchesEmpty').removeClass('d-none').text(err.message || 'Failed to load raw punches.');
        });
    });

    // Edit / Manual Override
    $tableBody.on('click', '.btn-edit-override', function () {
        const id = Number($(this).data('id'));
        const rec = currentRecords.find((x) => Number(x.id) === id);
        if (!rec) return;

        $('#overrideModalAlert').addClass('d-none').empty();
        $('#overrideRecordId').val(rec.id);
        $('#overrideSubtitle').text(`${rec.employeeName} (${rec.employeeCode}) • ${Api.formatDate(rec.attendanceDate)}`);
        $('#overrideCheckIn').val(Api.toDateTimeLocalValue(rec.checkInDateTime));
        $('#overrideCheckOut').val(Api.toDateTimeLocalValue(rec.checkOutDateTime));
        const resolved = resolveStatusInfo(rec.attendanceStatus ?? rec.status, rec.attendanceStatusName ?? rec.statusName);
        $('#overrideStatus').val(String(resolved.id || 1));
        $('#overrideRemarks').val(rec.remarks || '');

        if (overrideModal) overrideModal.show();
    });

    $('#overrideForm').on('submit', function (e) {
        e.preventDefault();
        const id = Number($('#overrideRecordId').val() || 0);
        if (!id) return;

        const checkInRaw = $('#overrideCheckIn').val();
        const checkOutRaw = $('#overrideCheckOut').val();
        const statusVal = parseInt($('#overrideStatus').val() || '1', 10);
        const dto = {
            checkInDateTime: checkInRaw ? `${checkInRaw}:00` : null,
            checkOutDateTime: checkOutRaw ? `${checkOutRaw}:00` : null,
            attendanceStatus: statusVal,
            status: statusVal,
            remarks: ($('#overrideRemarks').val() || '').trim()
        };

        const $btn = $('#btnSaveOverride');
        $btn.prop('disabled', true).text('Saving...');
        $('#overrideModalAlert').addClass('d-none').empty();

        client.overrideDailyAttendance(id, dto)
            .then(function () {
                if (overrideModal) overrideModal.hide();
                Api.showToast('Attendance record overridden successfully.');
                loadDailyAttendance(currentPage);
            })
            .catch(function (err) {
                $('#overrideModalAlert').removeClass('d-none').text(err.message || 'Failed to save override.');
            })
            .finally(function () {
                $btn.prop('disabled', false).text('Save Override');
            });
    });

    loadAttendanceStatuses().then(function () {
        loadDailyAttendance(1);
    });
});
