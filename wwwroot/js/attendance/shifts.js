/**
 * RigidPro - Shift Management Page (shifts.js)
 */
$(function () {
    'use strict';

    const Api = window.RigidProAttendanceApi;
    const $container = $('#shiftsPageContainer');
    const client = Api.createClient($container.data('api-base-url'));

    const $table = $('#shiftsTable');
    const $tableBody = $('#shiftsTableBody');
    const $loadingState = $('#shiftsLoadingState');
    const $emptyState = $('#shiftsEmptyState');
    const $errorState = $('#shiftsErrorState');
    const $errorText = $('#shiftsErrorText');
    const $countBadge = $('#shiftCountBadge');

    const shiftModalEl = document.getElementById('shiftModal');
    const shiftModal = shiftModalEl ? new bootstrap.Modal(shiftModalEl) : null;
    const deleteModalEl = document.getElementById('deleteShiftModal');
    const deleteModal = deleteModalEl ? new bootstrap.Modal(deleteModalEl) : null;

    let shiftsCache = [];

    function normalizeTimeToHms(val) {
        if (!val) return '00:00:00';
        const parts = String(val).trim().split(':');
        const h = String(parts[0] || '00').padStart(2, '0');
        const m = String(parts[1] || '00').padStart(2, '0');
        const s = String(parts[2] || '00').padStart(2, '0');
        return `${h}:${m}:${s}`;
    }

    function setState(state) {
        $table.toggleClass('d-none', state !== 'table');
        $loadingState.toggleClass('d-none', state !== 'loading');
        $emptyState.toggleClass('d-none', state !== 'empty');
        $errorState.toggleClass('d-none', state !== 'error');
    }

    function renderShifts(list) {
        shiftsCache = Array.isArray(list) ? list : [];
        $countBadge.text(`${shiftsCache.length} shift${shiftsCache.length === 1 ? '' : 's'}`);

        if (shiftsCache.length === 0) {
            $tableBody.empty();
            setState('empty');
            return;
        }

        const rowsHtml = shiftsCache.map(function (s, idx) {
            const isNight = Boolean(s.isNightShift);
            const isDefault = Boolean(s.isDefault);
            return `
                <tr data-id="${s.id}">
                    <td class="text-muted fw-semibold">${idx + 1}</td>
                    <td>
                        <div class="fw-bold text-dark">${Api.escapeHtml(s.name)}</div>
                    </td>
                    <td><span class="fw-semibold">${Api.formatTimeSpan(s.startTime)}</span></td>
                    <td><span class="fw-semibold">${Api.formatTimeSpan(s.endTime)}</span></td>
                    <td>
                        ${isNight
                            ? '<span class="badge bg-indigo-subtle text-primary border border-primary-subtle rounded-pill px-2 py-1"><i class="bi bi-moon-stars-fill me-1"></i>Night Shift</span>'
                            : '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle rounded-pill px-2 py-1"><i class="bi bi-sun-fill me-1"></i>Day Shift</span>'}
                    </td>
                    <td>${Number(s.graceMinutes ?? 0)} min</td>
                    <td>${Number(s.halfDayThresholdMinutes ?? 0)} min</td>
                    <td>${Api.formatTimeSpan(s.dayCutoffTime)}</td>
                    <td>
                        ${isDefault
                            ? '<span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2 py-1"><i class="bi bi-check-circle-fill me-1"></i>Default</span>'
                            : '<span class="text-muted small">—</span>'}
                    </td>
                    <td class="text-end">
                        <div class="employee-actions-group">
                            <button type="button" class="btn-action-icon btn-action-edit btn-edit-shift" data-id="${s.id}" title="Edit Shift">
                                <i class="bi bi-pencil-square" style="pointer-events: none;"></i>
                            </button>
                            <button type="button" class="btn-action-icon btn-action-delete btn-delete-shift" data-id="${s.id}" title="Delete Shift">
                                <i class="bi bi-trash" style="pointer-events: none;"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        $tableBody.html(rowsHtml);
        setState('table');
    }

    function loadShifts() {
        setState('loading');
        client.getAllShifts()
            .then(renderShifts)
            .catch(function (err) {
                $errorText.text(err.message || 'Unable to load shifts.');
                setState('error');
            });
    }

    function openShiftModal(shift) {
        $('#shiftModalAlert').addClass('d-none').empty();
        if (shift) {
            $('#shiftModalTitle').text('Edit Shift');
            $('#shiftId').val(shift.id);
            $('#shiftName').val(shift.name || '');
            $('#shiftStartTime').val(normalizeTimeToHms(shift.startTime));
            $('#shiftEndTime').val(normalizeTimeToHms(shift.endTime));
            $('#shiftDayCutoffTime').val(normalizeTimeToHms(shift.dayCutoffTime || '12:00:00'));
            $('#shiftGraceMinutes').val(shift.graceMinutes ?? 15);
            $('#shiftHalfDayMinutes').val(shift.halfDayThresholdMinutes ?? 240);
            $('#shiftIsNightShift').prop('checked', Boolean(shift.isNightShift));
            $('#shiftIsDefault').prop('checked', Boolean(shift.isDefault));
        } else {
            $('#shiftModalTitle').text('Add Shift');
            $('#shiftId').val('0');
            $('#shiftName').val('');
            $('#shiftStartTime').val('09:00:00');
            $('#shiftEndTime').val('17:00:00');
            $('#shiftDayCutoffTime').val('12:00:00');
            $('#shiftGraceMinutes').val(15);
            $('#shiftHalfDayMinutes').val(240);
            $('#shiftIsNightShift').prop('checked', false);
            $('#shiftIsDefault').prop('checked', false);
        }
        if (shiftModal) shiftModal.show();
    }

    // Auto-suggest Night Shift when End Time < Start Time
    $('#shiftStartTime, #shiftEndTime').on('change', function () {
        const start = normalizeTimeToHms($('#shiftStartTime').val());
        const end = normalizeTimeToHms($('#shiftEndTime').val());
        if (end < start) {
            $('#shiftIsNightShift').prop('checked', true);
        }
    });

    $('#btnAddShift').on('click', function () {
        openShiftModal(null);
    });

    $('#btnRefreshShifts, #btnRetryShifts').on('click', loadShifts);

    $tableBody.on('click', '.btn-edit-shift', function () {
        const id = Number($(this).data('id'));
        const found = shiftsCache.find((x) => Number(x.id) === id);
        if (found) {
            openShiftModal(found);
        }
    });

    $tableBody.on('click', '.btn-delete-shift', function () {
        const id = Number($(this).data('id'));
        const found = shiftsCache.find((x) => Number(x.id) === id);
        $('#deleteShiftId').val(id);
        $('#deleteShiftNameLabel').text(found ? found.name : `#${id}`);
        if (deleteModal) deleteModal.show();
    });

    $('#shiftForm').on('submit', function (e) {
        e.preventDefault();
        const id = Number($('#shiftId').val() || 0);
        const name = ($('#shiftName').val() || '').trim();
        if (!name) {
            $('#shiftModalAlert').removeClass('d-none').text('Shift Name is required.');
            return;
        }

        const dto = {
            id: id,
            name: name,
            startTime: normalizeTimeToHms($('#shiftStartTime').val()),
            endTime: normalizeTimeToHms($('#shiftEndTime').val()),
            isNightShift: $('#shiftIsNightShift').is(':checked'),
            graceMinutes: parseInt($('#shiftGraceMinutes').val() || '0', 10),
            halfDayThresholdMinutes: parseInt($('#shiftHalfDayMinutes').val() || '0', 10),
            dayCutoffTime: normalizeTimeToHms($('#shiftDayCutoffTime').val()),
            isDefault: $('#shiftIsDefault').is(':checked')
        };

        const $btn = $('#btnSaveShift');
        $btn.prop('disabled', true).text('Saving...');
        $('#shiftModalAlert').addClass('d-none').empty();

        const req = id > 0 ? client.updateShift(dto) : client.createShift(dto);
        req.then(function () {
            if (shiftModal) shiftModal.hide();
            Api.showToast(id > 0 ? 'Shift updated successfully.' : 'Shift created successfully.');
            loadShifts();
        }).catch(function (err) {
            $('#shiftModalAlert').removeClass('d-none').text(err.message || 'Failed to save shift.');
        }).finally(function () {
            $btn.prop('disabled', false).text('Save Shift');
        });
    });

    $('#btnConfirmDeleteShift').on('click', function () {
        const id = Number($('#deleteShiftId').val() || 0);
        if (!id) return;
        const $btn = $(this);
        $btn.prop('disabled', true).text('Deleting...');
        client.deleteShift(id)
            .then(function () {
                if (deleteModal) deleteModal.hide();
                Api.showToast('Shift deleted successfully.');
                loadShifts();
            })
            .catch(function (err) {
                Api.showToast(err.message || 'Failed to delete shift.', 'bi bi-exclamation-triangle-fill text-danger');
            })
            .finally(function () {
                $btn.prop('disabled', false).text('Delete');
            });
    });

    loadShifts();
});
