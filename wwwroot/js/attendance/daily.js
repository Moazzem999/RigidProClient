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
    let searchTimer = null;
    let attendanceStatuses = [
        { id: 1, name: 'Present' },
        { id: 2, name: 'Late' },
        { id: 3, name: 'Half Day' },
        { id: 4, name: 'Incomplete' },
        { id: 5, name: 'Absent' }
    ];

    // Default date range: last 7 days up to today
    const today = new Date();
    const weekAgo = new Date(today);
    weekAgo.setDate(today.getDate() - 7);
    const toIsoDate = (d) => d.toISOString().split('T')[0];
    $('#filterFromDate').val(toIsoDate(weekAgo));
    $('#filterToDate').val(toIsoDate(today));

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

    function loadEmployeesFilter() {
        client.getEmployees({ PageNumber: 1, PageSize: 200 })
            .then(function (paged) {
                const items = paged.items || [];
                let opts = '<option value="">All Employees</option>';
                items.forEach(function (emp) {
                    const code = emp.employeeCode || '';
                    const name = emp.name || '';
                    opts += `<option value="${emp.id}">${Api.escapeHtml(code ? `${code} - ${name}` : name)}</option>`;
                });
                $('#filterEmployee').html(opts);
            })
            .catch(function () {});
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
            employeeId: $('#filterEmployee').val(),
            attendanceStatus: statusFilter,
            status: statusFilter,
            search: ($('#filterSearch').val() || '').trim(),
            pageNumber: currentPage,
            pageSize: parseInt($('#dailyPageSizeSelect').val() || '25', 10)
        };

        client.getDailyAttendance(params)
            .then(renderTable)
            .catch(function (err) {
                $errorText.text(err.message || 'Unable to load daily attendance.');
                setState('error');
            });
    }

    // Filter events
    $('#filterFromDate, #filterToDate, #filterEmployee, #filterStatus, #dailyPageSizeSelect').on('change', function () {
        loadDailyAttendance(1);
    });

    $('#filterSearch').on('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
            loadDailyAttendance(1);
        }, 350);
    });

    $('#btnRefreshDaily, #btnRetryDaily').on('click', function () {
        loadDailyAttendance(currentPage);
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

    loadEmployeesFilter();
    loadAttendanceStatuses().then(function () {
        loadDailyAttendance(1);
    });
});
