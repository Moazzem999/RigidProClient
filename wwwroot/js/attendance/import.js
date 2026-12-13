/**
 * RigidPro - Attendance Import Wizard (import.js)
 */
$(function () {
    'use strict';

    const Api = window.RigidProAttendanceApi;
    const $container = $('#importPageContainer');
    const client = Api.createClient($container.data('api-base-url'));

    let selectedFile = null;
    let profilesCache = [];
    let selectedProfile = null;
    let previewData = null;
    let lastUnmatchedEmployees = [];

    const $dropzone = $('#attDropzone');
    const $fileInput = $('#attFileInput');
    const $profileSelect = $('#savedProfileSelect');
    const $errorAlert = $('#importErrorAlert');

    function showError(msg) {
        $errorAlert.removeClass('d-none').text(msg);
    }

    function clearError() {
        $errorAlert.addClass('d-none').empty();
    }

    function setStep(stepNum) {
        $('#importStep1Card').toggleClass('d-none', stepNum !== 1);
        $('#importStep2Card').toggleClass('d-none', stepNum !== 2);
        $('#importStep3Card').toggleClass('d-none', stepNum !== 3);

        [1, 2, 3].forEach(function (n) {
            const $ind = $(`#wizardStepIndicator${n}`);
            $ind.removeClass('active completed');
            if (n < stepNum) $ind.addClass('completed');
            else if (n === stepNum) $ind.addClass('active');
        });
    }

    function handleFileSelected(file) {
        clearError();
        if (!file) return;
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (!['xlsx', 'xls', 'csv'].includes(ext)) {
            showError('Unsupported file type. Please upload an .xlsx, .xls, or .csv file.');
            return;
        }
        selectedFile = file;
        const sizeKb = (file.size / 1024).toFixed(1);
        $('#selectedFileName').text(file.name);
        $('#selectedFileMeta').text(`${sizeKb} KB`);
        $('#dropzoneEmptyView').addClass('d-none');
        $('#dropzoneSelectedView').removeClass('d-none');
        $('#btnPreviewFile').prop('disabled', false);
    }

    function resetFile() {
        selectedFile = null;
        $fileInput.val('');
        $('#dropzoneEmptyView').removeClass('d-none');
        $('#dropzoneSelectedView').addClass('d-none');
        $('#btnPreviewFile').prop('disabled', true);
    }

    // Dropzone Events
    $fileInput.on('click', function (e) {
        e.stopPropagation();
    });

    $('#btnBrowseFile').on('click', function (e) {
        e.stopPropagation();
        $fileInput[0].click();
    });

    $dropzone.on('click', function (e) {
        if (e.target === $fileInput[0]) return;
        if (!selectedFile) $fileInput[0].click();
    });

    $fileInput.on('change', function () {
        if (this.files && this.files[0]) {
            handleFileSelected(this.files[0]);
        }
    });

    $dropzone.on('dragover dragenter', function (e) {
        e.preventDefault();
        e.stopPropagation();
        $dropzone.addClass('dragover');
    });

    $dropzone.on('dragleave drop', function (e) {
        e.preventDefault();
        e.stopPropagation();
        $dropzone.removeClass('dragover');
    });

    $dropzone.on('drop', function (e) {
        const files = e.originalEvent.dataTransfer && e.originalEvent.dataTransfer.files;
        if (files && files[0]) {
            handleFileSelected(files[0]);
        }
    });

    $('#btnRemoveFile').on('click', function (e) {
        e.stopPropagation();
        resetFile();
    });

    // Load Saved Device Mapping Profiles
    function loadProfiles() {
        client.getMappingProfiles()
            .then(function (list) {
                profilesCache = Array.isArray(list) ? list : [];
                let opts = '<option value="">-- Custom / Auto-Detect Columns --</option>';
                profilesCache.forEach(function (p) {
                    opts += `<option value="${p.id}">${Api.escapeHtml(p.profileName)}</option>`;
                });
                $profileSelect.html(opts);
            })
            .catch(function () {
                // Non-blocking if no profiles exist yet
            });
    }

    $profileSelect.on('change', function () {
        const id = Number($(this).val() || 0);
        selectedProfile = profilesCache.find((p) => Number(p.id) === id) || null;
        $('#btnDeleteSelectedProfile').toggleClass('d-none', !selectedProfile);

        if (selectedProfile) {
            const colInfo = selectedProfile.punchDateTimeColumn
                ? `Combined: <strong>${Api.escapeHtml(selectedProfile.punchDateTimeColumn)}</strong>`
                : `Date: <strong>${Api.escapeHtml(selectedProfile.punchDateColumn)}</strong> + Time: <strong>${Api.escapeHtml(selectedProfile.punchTimeColumn)}</strong>`;
            $('#selectedProfileSummary').html(
                `Employee Col: <strong>${Api.escapeHtml(selectedProfile.employeeCodeColumn)}</strong> &bull; ${colInfo} &bull; Header Row: <strong>${selectedProfile.headerRowIndex || 1}</strong>`
            );
            if (selectedProfile.headerRowIndex) {
                $('#step1HeaderRowIndex').val(selectedProfile.headerRowIndex);
            }
        } else {
            $('#selectedProfileSummary').text('Choose a saved profile to pre-fill column mappings, or map columns manually in the next step.');
        }
    });

    $('#btnDeleteSelectedProfile').on('click', function () {
        if (!selectedProfile) return;
        const id = selectedProfile.id;
        client.deleteMappingProfile(id)
            .then(function () {
                Api.showToast('Device mapping profile deleted.');
                selectedProfile = null;
                $('#btnDeleteSelectedProfile').addClass('d-none');
                loadProfiles();
            })
            .catch(function (err) {
                showError(err.message || 'Failed to delete profile.');
            });
    });

    // Step 1 -> Step 2 Preview
    function runPreview(headerRowIndex) {
        if (!selectedFile) return;
        clearError();
        const $btn = $('#btnPreviewFile');
        $btn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-2"></span>Reading File...');

        client.previewImport(selectedFile, headerRowIndex)
            .then(function (data) {
                previewData = data || {};
                renderStep2Preview(previewData, headerRowIndex);
                setStep(2);
            })
            .catch(function (err) {
                showError(err.message || 'Failed to preview Excel/CSV file.');
            })
            .finally(function () {
                $btn.prop('disabled', false).html('<span>Next: Preview &amp; Map Columns</span><i class="bi bi-arrow-right ms-1"></i>');
            });
    }

    function populateHeaderDropdown($select, headers, preferredValue) {
        let html = '<option value="">-- Select Column --</option>';
        (headers || []).forEach(function (h) {
            html += `<option value="${Api.escapeHtml(h)}">${Api.escapeHtml(h)}</option>`;
        });
        $select.html(html);
        if (preferredValue && (headers || []).includes(preferredValue)) {
            $select.val(preferredValue);
        }
    }

    function guessHeader(headers, candidates) {
        const lowerMap = {};
        (headers || []).forEach((h) => { lowerMap[String(h).toLowerCase().trim()] = h; });
        for (const c of candidates) {
            if (lowerMap[c]) return lowerMap[c];
        }
        return '';
    }

    function renderStep2Preview(data, headerRowIndex) {
        const sheets = Array.isArray(data.sheets) ? data.sheets : [];
        const headers = Array.isArray(data.headers) ? data.headers : [];
        const sampleRows = Array.isArray(data.sampleRows) ? data.sampleRows : [];

        $('#detectedSheetsText').text(sheets.length ? sheets.join(', ') : 'Default');
        $('#step2HeaderRowIndex').val(headerRowIndex || 1);

        // Populate mapping selects
        const empColPref = (selectedProfile && selectedProfile.employeeCodeColumn) ||
            guessHeader(headers, ['employeeid', 'employeecode', 'empcode', 'ac-no.', 'ac-no', 'id', 'code']);
        const dtColPref = (selectedProfile && selectedProfile.punchDateTimeColumn) ||
            guessHeader(headers, ['punchdatetime', 'date/time', 'datetime', 'timestamp', 'punchtime']);
        const dateColPref = (selectedProfile && selectedProfile.punchDateColumn) ||
            guessHeader(headers, ['date', 'punchdate', 'attendancedate']);
        const timeColPref = (selectedProfile && selectedProfile.punchTimeColumn) ||
            guessHeader(headers, ['time', 'punchtime']);

        populateHeaderDropdown($('#mapEmployeeCodeCol'), headers, empColPref);
        populateHeaderDropdown($('#mapPunchDateTimeCol'), headers, dtColPref);
        populateHeaderDropdown($('#mapPunchDateCol'), headers, dateColPref);
        populateHeaderDropdown($('#mapPunchTimeCol'), headers, timeColPref);

        if (selectedProfile && !selectedProfile.punchDateTimeColumn && selectedProfile.punchDateColumn) {
            $('#modeSeparate').prop('checked', true).trigger('change');
        } else {
            $('#modeCombined').prop('checked', true).trigger('change');
        }

        $('#mapDateTimeFormat').val((selectedProfile && selectedProfile.dateTimeFormat) || '');

        // Render sample rows table
        const headHtml = `<tr>${headers.map((h) => `<th class="small text-nowrap">${Api.escapeHtml(h)}</th>`).join('')}</tr>`;
        $('#samplePreviewHead').html(headHtml);

        if (sampleRows.length === 0) {
            $('#samplePreviewBody').html(`<tr><td colspan="${Math.max(1, headers.length)}" class="text-center text-muted py-3 small">No sample rows detected.</td></tr>`);
        } else {
            const bodyHtml = sampleRows.map(function (row) {
                return `<tr>${headers.map((h) => `<td class="small text-nowrap">${Api.escapeHtml(row[h] ?? '')}</td>`).join('')}</tr>`;
            }).join('');
            $('#samplePreviewBody').html(bodyHtml);
        }
    }

    $('#btnPreviewFile').on('click', function () {
        const hr = parseInt($('#step1HeaderRowIndex').val() || '1', 10);
        runPreview(hr);
    });

    $('#btnRePreview').on('click', function () {
        const hr = parseInt($('#step2HeaderRowIndex').val() || '1', 10);
        runPreview(hr);
    });

    $('input[name="punchMode"]').on('change', function () {
        const isSeparate = $('#modeSeparate').is(':checked');
        $('#combinedColGroup').toggleClass('d-none', isSeparate);
        $('#separateColGroup').toggleClass('d-none', !isSeparate);
    });

    $('#saveNewProfileCheck').on('change', function () {
        $('#newProfileNameWrapper').toggleClass('d-none', !$(this).is(':checked'));
    });

    $('#btnBackToStep1').on('click', function () {
        clearError();
        setStep(1);
    });

    function isProfileUnmodified(empCol, isSeparate, dtCol, dateCol, timeCol, dtFormat, headerRow) {
        if (!selectedProfile) return false;
        const profSeparate = !selectedProfile.punchDateTimeColumn && Boolean(selectedProfile.punchDateColumn);
        if (profSeparate !== isSeparate) return false;
        if (selectedProfile.employeeCodeColumn !== empCol) return false;
        if ((selectedProfile.headerRowIndex || 1) !== headerRow) return false;
        if ((selectedProfile.dateTimeFormat || '') !== dtFormat) return false;
        if (isSeparate) {
            return selectedProfile.punchDateColumn === dateCol && selectedProfile.punchTimeColumn === timeCol;
        }
        return selectedProfile.punchDateTimeColumn === dtCol;
    }

    // Step 2 -> Step 3 Execute Import
    $('#btnRunImport').on('click', async function () {
        clearError();
        if (!selectedFile) return;

        const empCol = $('#mapEmployeeCodeCol').val();
        const isSeparate = $('#modeSeparate').is(':checked');
        const dtCol = $('#mapPunchDateTimeCol').val();
        const dateCol = $('#mapPunchDateCol').val();
        const timeCol = $('#mapPunchTimeCol').val();
        const dtFormat = ($('#mapDateTimeFormat').val() || '').trim();
        const headerRow = parseInt($('#step2HeaderRowIndex').val() || '1', 10);
        const saveProfile = $('#saveNewProfileCheck').is(':checked');
        const newProfileName = ($('#newProfileName').val() || '').trim();

        if (!empCol) {
            showError('Please select the Employee Code column.');
            return;
        }
        if (isSeparate && (!dateCol || !timeCol)) {
            showError('Please select both Date and Time columns.');
            return;
        }
        if (!isSeparate && !dtCol) {
            showError('Please select the Punch Date/Time column.');
            return;
        }
        if (saveProfile && !newProfileName) {
            showError('Please enter a name for the new Device Mapping Profile.');
            return;
        }

        const $btn = $(this);
        $btn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-2"></span>Importing...');

        try {
            let createdProfileId = null;
            if (saveProfile) {
                const profilePayload = {
                    id: 0,
                    profileName: newProfileName,
                    employeeCodeColumn: empCol,
                    punchDateTimeColumn: isSeparate ? null : dtCol,
                    punchDateColumn: isSeparate ? dateCol : null,
                    punchTimeColumn: isSeparate ? timeCol : null,
                    dateTimeFormat: dtFormat || null,
                    headerRowIndex: headerRow
                };
                const saved = await client.createMappingProfile(profilePayload);
                if (saved && saved.id) createdProfileId = saved.id;
                loadProfiles();
            }

            const fd = new FormData();
            fd.append('file', selectedFile, selectedFile.name);

            if (createdProfileId) {
                fd.append('mappingProfileId', String(createdProfileId));
            } else if (isProfileUnmodified(empCol, isSeparate, dtCol, dateCol, timeCol, dtFormat, headerRow)) {
                fd.append('mappingProfileId', String(selectedProfile.id));
            } else {
                fd.append('employeeCodeColumn', empCol);
                if (isSeparate) {
                    fd.append('punchDateColumn', dateCol);
                    fd.append('punchTimeColumn', timeCol);
                } else {
                    fd.append('punchDateTimeColumn', dtCol);
                }
                if (dtFormat) fd.append('dateTimeFormat', dtFormat);
                fd.append('headerRowIndex', String(headerRow));
            }

            const result = await client.executeImport(fd);
            renderImportSummary(result || {});
            Api.showToast('Attendance imported successfully.');
            setStep(3);
        } catch (err) {
            showError(err.message || 'Attendance import failed.');
        } finally {
            $btn.prop('disabled', false).html('<i class="bi bi-upload me-1"></i> Run Attendance Import');
        }
    });

    function renderImportSummary(res) {
        $('#resBatchId').text(`#${res.batchId ?? 0}`);
        $('#resFileName').text(res.fileName || (selectedFile && selectedFile.name) || '—');
        const fromStr = res.fromDate ? Api.formatDate(res.fromDate) : '—';
        const toStr = res.toDate ? Api.formatDate(res.toDate) : '—';
        $('#resDateRange').text(fromStr === toStr ? fromStr : `${fromStr} – ${toStr}`);

        $('#resTotalRows').text(res.totalRows ?? 0);
        $('#resInsertedLogs').text(res.insertedLogs ?? 0);
        $('#resDuplicates').text(res.duplicateLogsSkipped ?? 0);
        $('#resUnmatchedInvalid').text(`${res.unmatchedRows ?? 0} / ${res.invalidRows ?? 0}`);

        lastUnmatchedEmployees = Array.isArray(res.unmatchedEmployees) ? res.unmatchedEmployees : [];
        if (lastUnmatchedEmployees.length > 0) {
            const rowsHtml = lastUnmatchedEmployees.map(function (u) {
                const rowNums = Array.isArray(u.rowNumbers) ? u.rowNumbers.join(', ') : '';
                return `
                    <tr>
                        <td class="fw-bold text-danger">${Api.escapeHtml(u.employeeCode)}</td>
                        <td><span class="badge bg-warning-subtle text-warning-emphasis">${u.punchCount ?? 0}</span></td>
                        <td class="small text-muted">${Api.escapeHtml(rowNums)}</td>
                    </tr>
                `;
            }).join('');
            $('#unmatchedTableBody').html(rowsHtml);
            $('#unmatchedSection').removeClass('d-none');
        } else {
            $('#unmatchedSection').addClass('d-none');
        }
    }

    $('#btnToggleUnmatchedTable').on('click', function () {
        $('#unmatchedTableCollapse').toggleClass('d-none');
    });

    $('#btnExportUnmatchedCsv').on('click', function () {
        if (!lastUnmatchedEmployees.length) return;
        const lines = ['EmployeeCode,PunchCount,RowNumbers'];
        lastUnmatchedEmployees.forEach(function (u) {
            const rows = Array.isArray(u.rowNumbers) ? u.rowNumbers.join(';') : '';
            lines.push(`"${String(u.employeeCode || '').replace(/"/g, '""')}",${u.punchCount || 0},"${rows}"`);
        });
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'unmatched_employees.csv';
        a.click();
        URL.revokeObjectURL(url);
    });

    $('#btnImportAnother').on('click', function () {
        clearError();
        resetFile();
        $('#saveNewProfileCheck').prop('checked', false);
        $('#newProfileNameWrapper').addClass('d-none');
        $('#newProfileName').val('');
        setStep(1);
    });

    loadProfiles();
});
