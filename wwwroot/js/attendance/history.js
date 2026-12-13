/**
 * RigidPro - Import History Page (history.js)
 */
$(function () {
    'use strict';

    const Api = window.RigidProAttendanceApi;
    const $container = $('#importHistoryContainer');
    const client = Api.createClient($container.data('api-base-url'));

    const $table = $('#historyTable');
    const $tableBody = $('#historyTableBody');
    const $loadingState = $('#historyLoadingState');
    const $emptyState = $('#historyEmptyState');
    const $errorState = $('#historyErrorState');
    const $errorText = $('#historyErrorText');
    const $countSummary = $('#historyCountSummary');
    const $paginationNav = $('#historyPaginationNav');
    const $paginationUl = $('#historyPaginationUl');

    const batchLogsModalEl = document.getElementById('batchLogsModal');
    const batchLogsModal = batchLogsModalEl ? new bootstrap.Modal(batchLogsModalEl) : null;
    const batchUnmatchedModalEl = document.getElementById('batchUnmatchedModal');
    const batchUnmatchedModal = batchUnmatchedModalEl ? new bootstrap.Modal(batchUnmatchedModalEl) : null;

    let currentPage = 1;
    let batchesCache = [];
    let activeUnmatchedList = [];

    function setState(state) {
        $table.toggleClass('d-none', state !== 'table');
        $loadingState.toggleClass('d-none', state !== 'loading');
        $emptyState.toggleClass('d-none', state !== 'empty');
        $errorState.toggleClass('d-none', state !== 'error');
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

    function parseUnmatched(batch) {
        if (Array.isArray(batch.unmatchedEmployees)) return batch.unmatchedEmployees;
        const jsonStr = batch.errorSummaryJson || batch.unmatchedEmployeesJson;
        if (typeof jsonStr === 'string' && jsonStr.trim()) {
            try {
                const parsed = JSON.parse(jsonStr);
                return Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                return [];
            }
        }
        return [];
    }

    function renderTable(paged) {
        batchesCache = paged.items || [];
        const totalCount = paged.totalCount || 0;

        if (batchesCache.length === 0) {
            $tableBody.empty();
            $countSummary.text('Showing 0 batches');
            $paginationNav.addClass('d-none');
            setState('empty');
            return;
        }

        const rowsHtml = batchesCache.map(function (b) {
            const batchId = b.batchId ?? b.id ?? 0;
            const fromStr = b.fromDate ? Api.formatDate(b.fromDate) : '—';
            const toStr = b.toDate ? Api.formatDate(b.toDate) : '—';
            const range = fromStr === toStr ? fromStr : `${fromStr} – ${toStr}`;
            const unmatchedCount = b.unmatchedRows ?? 0;
            const unmatchedList = parseUnmatched(b);
            const hasUnmatched = unmatchedCount > 0 || unmatchedList.length > 0;

            return `
                <tr data-batch-id="${batchId}">
                    <td class="fw-bold text-primary">#${batchId}</td>
                    <td>
                        <div class="fw-semibold text-dark">${Api.escapeHtml(b.fileName || '—')}</div>
                    </td>
                    <td class="text-nowrap small">${range}</td>
                    <td>${b.totalRows ?? 0}</td>
                    <td><span class="badge bg-success-subtle text-success">${b.insertedLogs ?? 0}</span></td>
                    <td><span class="badge bg-primary-subtle text-primary">${b.duplicateLogsSkipped ?? 0}</span></td>
                    <td>
                        ${hasUnmatched
                            ? `<span class="badge bg-warning-subtle text-warning-emphasis">${unmatchedCount}</span>`
                            : '<span class="text-muted">0</span>'}
                    </td>
                    <td>${b.invalidRows ? `<span class="badge bg-danger-subtle text-danger">${b.invalidRows}</span>` : '<span class="text-muted">0</span>'}</td>
                    <td class="text-nowrap small text-muted">${Api.formatDateTime(b.createdOn || b.createdAt || b.importedAt || b.uploadedAt)}</td>
                    <td class="text-end">
                        <div class="employee-actions-group">
                            <button type="button" class="btn-action-icon btn-action-view btn-view-batch-logs" data-batch-id="${batchId}" title="View Batch Punches">
                                <i class="bi bi-eye" style="pointer-events: none;"></i>
                            </button>
                            ${hasUnmatched ? `
                            <button type="button" class="btn-action-icon btn-action-edit btn-view-unmatched" data-batch-id="${batchId}" title="Inspect Unmatched Employees">
                                <i class="bi bi-exclamation-triangle" style="pointer-events: none;"></i>
                            </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        $tableBody.html(rowsHtml);
        $countSummary.text(`Showing ${batchesCache.length} of ${totalCount} batch${totalCount === 1 ? '' : 'es'} (Page ${paged.pageNumber} of ${paged.totalPages})`);
        renderPagination(paged.pageNumber, paged.totalPages);
        setState('table');
    }

    function loadHistory(page) {
        currentPage = page || 1;
        setState('loading');
        client.getImportHistory({
            pageNumber: currentPage,
            pageSize: parseInt($('#historyPageSizeSelect').val() || '10', 10)
        }).then(renderTable)
          .catch(function (err) {
              $errorText.text(err.message || 'Unable to load import history.');
              setState('error');
          });
    }

    $('#historyPageSizeSelect').on('change', function () {
        loadHistory(1);
    });

    $('#btnRefreshHistory, #btnRetryHistory').on('click', function () {
        loadHistory(currentPage);
    });

    $paginationUl.on('click', 'a.page-link', function (e) {
        e.preventDefault();
        const p = Number($(this).data('page'));
        if (p && p !== currentPage) {
            loadHistory(p);
        }
    });

    $tableBody.on('click', '.btn-view-batch-logs', function () {
        const batchId = Number($(this).data('batch-id'));
        const batch = batchesCache.find((x) => Number(x.batchId ?? x.id) === batchId);
        $('#batchLogsSubtitle').text(`Batch #${batchId} • ${(batch && batch.fileName) || ''}`);
        $('#batchLogsLoading').removeClass('d-none');
        $('#batchLogsContent, #batchLogsEmpty').addClass('d-none');
        if (batchLogsModal) batchLogsModal.show();

        client.getRawLogs({ importBatchId: batchId, pageNumber: 1, pageSize: 100 })
            .then(function (paged) {
                const logs = paged.items || [];
                $('#batchLogsLoading').addClass('d-none');
                if (logs.length === 0) {
                    $('#batchLogsEmpty').removeClass('d-none');
                    return;
                }
                const html = logs.map(function (l, i) {
                    return `
                        <tr>
                            <td class="text-muted">${i + 1}</td>
                            <td>
                                <div class="fw-semibold">${Api.escapeHtml(l.employeeName || '—')}</div>
                                <small class="text-muted">${Api.escapeHtml(l.employeeCode || '')}</small>
                            </td>
                            <td class="fw-bold text-dark">${Api.formatDateTime(l.punchDateTime)}</td>
                            <td>${Api.formatDate(l.logicalAttendanceDate)}</td>
                        </tr>
                    `;
                }).join('');
                $('#batchLogsTableBody').html(html);
                $('#batchLogsContent').removeClass('d-none');
            })
            .catch(function (err) {
                $('#batchLogsLoading').addClass('d-none');
                $('#batchLogsEmpty').removeClass('d-none').text(err.message || 'Failed to load batch punches.');
            });
    });

    $tableBody.on('click', '.btn-view-unmatched', function () {
        const batchId = Number($(this).data('batch-id'));
        const batch = batchesCache.find((x) => Number(x.batchId ?? x.id) === batchId);
        if (!batch) return;

        activeUnmatchedList = parseUnmatched(batch);
        $('#batchUnmatchedSubtitle').text(`Batch #${batchId} • ${batch.fileName || ''}`);

        if (activeUnmatchedList.length === 0) {
            $('#batchUnmatchedTableBody').html('<tr><td colspan="3" class="text-center text-muted py-3">Detailed unmatched breakdown is not stored for this batch.</td></tr>');
        } else {
            const html = activeUnmatchedList.map(function (u) {
                const empCode = u.employeeCode ?? u.EmployeeCode ?? '';
                const punchCount = u.punchCount ?? u.PunchCount ?? 0;
                const rawRows = u.rowNumbers ?? u.RowNumbers;
                const rowNums = Array.isArray(rawRows) ? rawRows.join(', ') : '';
                return `
                    <tr>
                        <td class="fw-bold text-danger">${Api.escapeHtml(empCode)}</td>
                        <td><span class="badge bg-warning-subtle text-warning-emphasis">${punchCount}</span></td>
                        <td class="small text-muted">${Api.escapeHtml(rowNums)}</td>
                    </tr>
                `;
            }).join('');
            $('#batchUnmatchedTableBody').html(html);
        }
        if (batchUnmatchedModal) batchUnmatchedModal.show();
    });

    $('#btnExportBatchUnmatchedCsv').on('click', function () {
        if (!activeUnmatchedList.length) return;
        const lines = ['EmployeeCode,PunchCount,RowNumbers'];
        activeUnmatchedList.forEach(function (u) {
            const empCode = u.employeeCode ?? u.EmployeeCode ?? '';
            const punchCount = u.punchCount ?? u.PunchCount ?? 0;
            const rawRows = u.rowNumbers ?? u.RowNumbers;
            const rows = Array.isArray(rawRows) ? rawRows.join(';') : '';
            lines.push(`"${String(empCode).replace(/"/g, '""')}",${punchCount},"${rows}"`);
        });
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'batch_unmatched_employees.csv';
        a.click();
        URL.revokeObjectURL(url);
    });

    loadHistory(1);
});
