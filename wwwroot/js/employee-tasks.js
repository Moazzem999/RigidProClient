/**
 * Rigid Pro Soft - Employee Tasks (employee-tasks.js)
 * -----------------------------------------------------
 * Populates and displays tenant-scoped Employee Tasks (read-only + preview) using:
 * {ApiBaseUrl}/api/EmployeeTask/GetAll?SearchTerm={term}&PageNumber={page}&PageSize={size}
 */

$(function () {
    'use strict';

    // 1. Configuration & DOM Elements
    const $container = $('#employeeTasksPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').replace(/\/+$/, '');

    // Guard against mixed content if client is accessed via HTTPS
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_TASKS_URL = `${apiBaseUrl}/api/EmployeeTask/GetAll`;
    const TASK_BASE_URL = `${apiBaseUrl}/api/EmployeeTask`;
    const GET_TASK_STATUS_URL = `${apiBaseUrl}/api/Dropdown/GetAllTaskStatus`;
    const GET_EMPLOYEE_BY_NAME_URL = `${apiBaseUrl}/api/Employees/GetByName`;

    // Table & State containers
    const $table = $('#taskTable');
    const $tableBody = $('#taskTableBody');
    const $emptyState = $('#taskEmptyState');
    const $loadingState = $('#taskLoadingState');
    const $noResultsState = $('#taskNoResultsState');
    const $errorState = $('#taskErrorState');
    const $errorMessageText = $('#taskErrorMessageText');
    const $tableCountSummary = $('#taskTableCountSummary');
    const $paginationNav = $('#taskPaginationNav');
    const $paginationUl = $('#taskPaginationUl');

    // Controls
    const $searchInput = $('#taskSearchInput');
    const $searchClearBtn = $('#taskSearchClear');
    const $taskStatusFilter = $('#taskStatusFilter');
    const $pageSizeSelect = $('#taskPageSizeSelect');
    const $refreshBtn = $('#btnRefreshTasks');
    const $btnOpenCreate = $('#btnOpenCreateTask');
    const $btnRetry = $('#btnRetryTasks');

    // Modal elements
    const $detailModalEl = $('#taskDetailModal');
    let detailModalInstance = null;
    if ($detailModalEl.length && typeof bootstrap !== 'undefined') {
        detailModalInstance = new bootstrap.Modal($detailModalEl[0]);
    }

    const $formModalEl = $('#taskFormModal');
    let formModalInstance = null;
    if ($formModalEl.length && typeof bootstrap !== 'undefined') {
        formModalInstance = new bootstrap.Modal($formModalEl[0]);
    }

    const $deleteModalEl = $('#taskDeleteModal');
    let deleteModalInstance = null;
    if ($deleteModalEl.length && typeof bootstrap !== 'undefined') {
        deleteModalInstance = new bootstrap.Modal($deleteModalEl[0]);
    }

    // Toast elements
    const $toast = $('#dashToast');
    const $toastMessage = $('#dashToastMessage');
    let toastTimeout = null;

    // 2. Pagination & State Variables
    let currentPageNumber = 1;
    let currentPageSize = 10;
    let currentSearchTerm = '';
    const urlParams = new URLSearchParams(window.location.search);
    let pendingInitialTaskStatus = (urlParams.get('taskStatus') || '').trim();
    let currentTaskStatus = pendingInitialTaskStatus;
    let currentTotalCount = 0;
    let currentTotalPages = 1;
    let hasPreviousPage = false;
    let hasNextPage = false;
    let currentTasksList = [];
    let isFetching = false;
    let searchDebounceTimer = null;
    let pendingDeleteTaskId = null;
    let activeModalTaskStatus = '1';
    let empSearchDebounceTimer = null;
    let activeEmpSearchIndex = -1;
    let taskPermissions = {
        isInsert: false,
        isModify: false,
        isDelete: false,
        isApproval: false
    };
    let taskStatusMap = {
        1: 'Pending Approval',
        2: 'Approved',
        3: 'Rejected',
        4: 'Completed'
    };

    function getCurrentUserContext() {
        let roleName = localStorage.getItem('roleName') || '';
        let isSuperAdmin = String(localStorage.getItem('isSuperAdmin') || '').toLowerCase() === 'true';
        let empIdRaw = localStorage.getItem('employeeId') || '';

        try {
            const userRaw = localStorage.getItem('user');
            if (userRaw) {
                const user = JSON.parse(userRaw);
                if (!roleName) roleName = user.roleName || user.RoleName || '';
                if (!isSuperAdmin) isSuperAdmin = user.isSuperAdmin === true || String(user.isSuperAdmin || user.IsSuperAdmin || '').toLowerCase() === 'true';
                if (!empIdRaw && (user.employeeId != null || user.EmployeeId != null)) {
                    empIdRaw = String(user.employeeId ?? user.EmployeeId);
                }
            }
        } catch (e) {}

        const employeeId = /^\d+$/.test(String(empIdRaw).trim()) ? parseInt(String(empIdRaw).trim(), 10) : 0;
        const isAdminUser = isSuperAdmin || String(roleName).trim().toLowerCase() === 'admin' || employeeId <= 0;

        return {
            isAdminUser: isAdminUser,
            employeeId: employeeId
        };
    }

    function applyTaskStatusApprovalRestrictions() {
        const canApprove = Boolean(taskPermissions.isApproval);
        const canComplete = activeModalTaskStatus === '2' || activeModalTaskStatus === '4';
        $('#taskFormStatus option').each(function () {
            const val = String($(this).val() || '').trim();
            const text = String($(this).text() || '').trim().toLowerCase();
            if (val === '2' || val === '3' || text === 'approved' || text === 'rejected') {
                $(this).prop('disabled', !canApprove);
            } else if (val === '4' || text === 'completed') {
                $(this).prop('disabled', !canComplete);
            } else {
                $(this).prop('disabled', false);
            }
        });
    }

    function applyActionPermissions() {
        if (window.RigidProPermissions) {
            window.RigidProPermissions.toggleButtonVisibility('#btnOpenCreateTask', taskPermissions.isInsert);
        }
        applyTaskStatusApprovalRestrictions();
    }

    function resolveTaskPermissions() {
        if (!window.RigidProPermissions) return;
        window.RigidProPermissions.resolvePagePermissions({
            controller: 'Employee',
            action: 'Tasks',
            apiBaseUrl: apiBaseUrl,
            onChange: function (perms) {
                taskPermissions = {
                    isInsert: Boolean(perms && perms.isInsert),
                    isModify: Boolean(perms && perms.isModify),
                    isDelete: Boolean(perms && perms.isDelete),
                    isApproval: Boolean(perms && perms.isApproval)
                };
                applyActionPermissions();
                if (currentTasksList.length > 0) {
                    renderTaskTable(currentTasksList);
                }
            }
        });
    }

    // 3. Helper Functions
    function escapeHtml(text) {
        if (text === null || text === undefined) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function getFullImageUrl(path) {
        if (!path) return '';
        if (path.startsWith('http://') || path.startsWith('https://')) return path;
        const cleanPath = path.startsWith('/') ? path : `/${path}`;
        return `${apiBaseUrl}${cleanPath}`;
    }

    window.handleTaskAvatarError = function (imgEl, initial) {
        const $parent = $(imgEl).parent();
        $(imgEl).remove();
        $parent.html(`
            <div class="employee-avatar-fallback">
                ${escapeHtml(initial || 'E')}
            </div>
        `);
    };

    function formatDateTime(dateStr) {
        if (!dateStr) return '—';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return dateStr;
            const datePart = d.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            });
            const timePart = d.toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: true
            });
            return `${datePart}, ${timePart}`;
        } catch (e) {
            return dateStr;
        }
    }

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

    function getTaskStatusBadgeHtml(statusId) {
        const numericId = parseInt(statusId, 10);
        const label = escapeHtml(taskStatusMap[numericId] || (statusId != null ? `Status #${statusId}` : 'Unknown'));
        let badgeClass = 'bg-secondary-subtle text-secondary border border-secondary-subtle';

        if (numericId === 1) {
            badgeClass = 'bg-warning-subtle text-warning-emphasis border border-warning-subtle';
        } else if (numericId === 2) {
            badgeClass = 'bg-primary-subtle text-primary border border-primary-subtle';
        } else if (numericId === 3) {
            badgeClass = 'bg-danger-subtle text-danger border border-danger-subtle';
        } else if (numericId === 4) {
            badgeClass = 'bg-success-subtle text-success border border-success-subtle';
        }

        return `<span class="badge ${badgeClass} rounded-pill px-2 py-1 fw-semibold">${label}</span>`;
    }

    function loadTaskStatuses() {
        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        $.ajax({
            url: GET_TASK_STATUS_URL,
            type: 'GET',
            dataType: 'json',
            headers: headers,
            cache: false,
            timeout: 10000
        }).done(function (response) {
            const items = (response && response.succeeded !== false && Array.isArray(response.data))
                ? response.data
                : (Array.isArray(response) ? response : []);

            if (!items.length) return;

            const updatedMap = {};
            const filterOptionsHtml = ['<option value="">All Statuses</option>'];
            const formOptionsHtml = [];

            items.forEach(function (item) {
                if (item && item.id != null) {
                    const name = String(item.name || '').trim();
                    updatedMap[item.id] = name || `Status #${item.id}`;
                    const escapedName = escapeHtml(updatedMap[item.id]);
                    filterOptionsHtml.push(`<option value="${item.id}">${escapedName}</option>`);
                    formOptionsHtml.push(`<option value="${item.id}">${escapedName}</option>`);
                }
            });

            taskStatusMap = updatedMap;
            $taskStatusFilter.html(filterOptionsHtml.join(''));
            if (pendingInitialTaskStatus !== '') {
                const safeVal = (typeof CSS !== 'undefined' && typeof CSS.escape === 'function')
                    ? CSS.escape(pendingInitialTaskStatus)
                    : pendingInitialTaskStatus.replace(/"/g, '\\"');
                if ($taskStatusFilter.find(`option[value="${safeVal}"]`).length) {
                    $taskStatusFilter.val(pendingInitialTaskStatus);
                    currentTaskStatus = pendingInitialTaskStatus;
                }
                pendingInitialTaskStatus = '';
            }
            if (formOptionsHtml.length) {
                $('#taskFormStatus').html(formOptionsHtml.join(''));
                applyTaskStatusApprovalRestrictions();
            }
        });
    }

    function showToast(message, iconClass = 'bi bi-check-circle-fill text-success') {
        if (!$toast.length) return;
        if (toastTimeout) clearTimeout(toastTimeout);

        $toastMessage.text(message);
        $toast.find('.dash-toast-icon').attr('class', `dash-toast-icon ${iconClass}`);
        $toast.addClass('show');

        toastTimeout = setTimeout(function () {
            $toast.removeClass('show');
        }, 3200);
    }

    function smoothScrollToTable() {
        const cardEl = document.querySelector('.dash-table-card');
        if (cardEl) {
            cardEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    // 4. UI State Display
    function showState(state) {
        $emptyState.addClass('d-none');
        $loadingState.addClass('d-none');
        $noResultsState.addClass('d-none');
        $errorState.addClass('d-none');

        if (state === 'empty') {
            $table.addClass('d-none');
            $paginationNav.addClass('d-none');
            $emptyState.removeClass('d-none');
        } else if (state === 'loading') {
            $loadingState.removeClass('d-none');
        } else if (state === 'no-results') {
            $table.addClass('d-none');
            $paginationNav.addClass('d-none');
            $noResultsState.removeClass('d-none');
        } else if (state === 'error') {
            $table.addClass('d-none');
            $paginationNav.addClass('d-none');
            $errorState.removeClass('d-none');
        } else {
            $table.removeClass('d-none');
            $paginationNav.removeClass('d-none');
        }
    }

    // 5. Fetch Data from API
    function fetchTasks(pageNumber = 1) {
        if (isFetching) return;
        isFetching = true;

        currentPageNumber = pageNumber;
        const searchTerm = ($searchInput.val() || '').trim();
        currentSearchTerm = searchTerm;
        const selectedStatus = ($taskStatusFilter.val() || '').trim();
        currentTaskStatus = selectedStatus !== '' ? selectedStatus : pendingInitialTaskStatus;
        currentPageSize = parseInt($pageSizeSelect.val(), 10) || 10;

        if (searchTerm.length > 0) {
            $searchClearBtn.show();
        } else {
            $searchClearBtn.hide();
        }

        showState('loading');
        $tableBody.empty();
        $refreshBtn.prop('disabled', true);
        $refreshBtn.find('.refresh-icon').addClass('spin-animation');

        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const queryParams = {
            PageNumber: currentPageNumber,
            PageSize: currentPageSize
        };

        if (searchTerm) {
            queryParams.SearchTerm = searchTerm;
        }
        if (currentTaskStatus !== '') {
            queryParams.TaskStatus = currentTaskStatus;
        }

        $.ajax({
            url: GET_TASKS_URL,
            type: 'GET',
            data: queryParams,
            dataType: 'json',
            headers: headers,
            cache: false,
            timeout: 15000,
            success: function (response) {
                if (response && response.succeeded !== false && response.data) {
                    const dataObj = response.data;
                    const items = Array.isArray(dataObj.items) ? dataObj.items : (Array.isArray(dataObj) ? dataObj : []);

                    currentTasksList = items;
                    currentTotalCount = dataObj.totalCount ?? items.length;
                    currentTotalPages = dataObj.totalPages ?? Math.max(1, Math.ceil(currentTotalCount / currentPageSize));
                    hasPreviousPage = Boolean(dataObj.hasPreviousPage);
                    hasNextPage = Boolean(dataObj.hasNextPage);

                    renderTaskTable(items);
                    renderPaginationControls();
                } else if (Array.isArray(response)) {
                    currentTasksList = response;
                    currentTotalCount = response.length;
                    currentTotalPages = 1;
                    hasPreviousPage = false;
                    hasNextPage = false;

                    renderTaskTable(response);
                    renderPaginationControls();
                } else {
                    const message = response?.message || 'Unable to retrieve task data.';
                    showError(message);
                }
            },
            error: function (xhr, status, error) {
                console.error('[EmployeeTasks] Fetch error:', status, error, xhr);

                if (xhr.status === 401) {
                    showError('Authentication session expired (401). Please log in to view employee tasks.');
                    showToast('Session expired. Redirecting to login...', 'bi bi-shield-lock-fill text-warning');
                    setTimeout(function () {
                        window.location.href = '/Account/Login';
                    }, 2200);
                    return;
                }

                if (xhr.status === 403) {
                    showError('Access denied (403). You do not have permission to view employee tasks.');
                    return;
                }

                let msg = `Unable to connect to the EmployeeTask API (${GET_TASKS_URL}). Please verify the backend service is running.`;
                if (xhr.responseJSON && xhr.responseJSON.message) {
                    msg = xhr.responseJSON.message;
                } else if (xhr.statusText && xhr.statusText !== 'error') {
                    msg = `Server Error (${xhr.status}): ${xhr.statusText}`;
                }

                showError(msg);
            },
            complete: function () {
                isFetching = false;
                $loadingState.addClass('d-none');
                $refreshBtn.prop('disabled', false);
                $refreshBtn.find('.refresh-icon').removeClass('spin-animation');
            }
        });
    }

    function showError(message) {
        $errorMessageText.text(message);
        showState('error');
        $tableCountSummary.text('Showing 0 to 0 of 0 entries');
    }

    // 6. Render Table Rows
    function renderTaskTable(items) {
        if (!items || items.length === 0) {
            if (currentSearchTerm.length > 0 || currentTaskStatus !== '') {
                showState('no-results');
            } else {
                showState('empty');
            }
            $tableCountSummary.text('Showing 0 to 0 of 0 entries');
            return;
        }

        showState('normal');

        const rowsHtml = items.map((task, index) => {
            const id = task.id ?? (index + 1);
            const empCode = escapeHtml(task.employeeCode || '—');
            const empName = escapeHtml(task.employeeName || 'Unknown Employee');
            const initial = (task.employeeName || 'E').trim().charAt(0).toUpperCase();
            const title = escapeHtml(task.title || 'Untitled Task');
            const description = escapeHtml(task.description || '—');
            const scheduledOn = formatDateTime(task.scheduledOn);
            const fullPhotoUrl = getFullImageUrl(task.imagePath);

            const avatarMarkup = fullPhotoUrl
                ? `<img src="${fullPhotoUrl}" alt="${empName}" class="employee-avatar-img" onerror="handleTaskAvatarError(this, '${initial}')" />`
                : `<div class="employee-avatar-fallback">${initial}</div>`;

            return `
                <tr data-task-id="${id}" class="task-row">
                    <td>
                        <span class="dash-id-badge">#${id}</span>
                    </td>
                    <td>
                        <div class="d-flex align-items-center gap-3">
                            <div class="employee-avatar-wrapper btn-view-task" data-task-id="${id}" title="Click to preview task">
                                ${avatarMarkup}
                            </div>
                            <div>
                                <div class="fw-bold text-dark">${empName}</div>
                                <span class="text-muted small">Code: ${empCode}</span>
                            </div>
                        </div>
                    </td>
                    <td>
                        <a href="javascript:void(0);" class="task-title-link fw-semibold text-dark text-decoration-none btn-view-task" data-task-id="${id}">
                            ${title}
                        </a>
                    </td>
                    <td>
                        <div class="task-desc-truncate" title="${description}">${description}</div>
                    </td>
                    <td>
                        <span class="text-muted small"><i class="bi bi-calendar-event me-1"></i>${scheduledOn}</span>
                    </td>
                    <td>
                        ${getTaskStatusBadgeHtml(task.taskStatus)}
                    </td>
                    <td class="text-end">
                        <div class="employee-actions-group">
                            <button type="button" class="btn-action-icon btn-action-view btn-view-task" data-task-id="${id}" title="Preview Task">
                                <i class="bi bi-eye"></i>
                            </button>
                            ${taskPermissions.isModify ? `
                            <button type="button" class="btn-action-icon btn-action-edit btn-edit-task" data-task-id="${id}" title="Update Task">
                                <i class="bi bi-pencil-square" style="pointer-events: none;"></i>
                            </button>
                            ` : ''}
                            ${taskPermissions.isDelete ? `
                            <button type="button" class="btn-action-icon btn-action-delete btn-delete-task" data-task-id="${id}" title="Delete Task">
                                <i class="bi bi-trash" style="pointer-events: none;"></i>
                            </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        $tableBody.html(rowsHtml);

        const fromCount = (currentPageNumber - 1) * currentPageSize + 1;
        const toCount = Math.min(currentPageNumber * currentPageSize, currentTotalCount);
        $tableCountSummary.text(`Showing ${fromCount} to ${toCount} of ${currentTotalCount} entries`);
    }

    // 7. Render Pagination Controls
    function renderPaginationControls() {
        if (currentTotalCount === 0) {
            $paginationNav.addClass('d-none');
            return;
        }

        $paginationNav.removeClass('d-none');
        let paginationHtml = '';

        const prevDisabled = !hasPreviousPage && currentPageNumber <= 1 ? 'disabled' : '';
        paginationHtml += `
            <li class="page-item ${prevDisabled}" data-action="prev" title="Previous page">
                <button type="button" class="page-link" data-page="${currentPageNumber - 1}" ${prevDisabled ? 'disabled' : ''} aria-label="Previous">
                    <i class="bi bi-chevron-left"></i>
                </button>
            </li>
        `;

        const maxVisibleButtons = 5;
        let startPage = Math.max(1, currentPageNumber - Math.floor(maxVisibleButtons / 2));
        let endPage = Math.min(currentTotalPages, startPage + maxVisibleButtons - 1);

        if (endPage - startPage + 1 < maxVisibleButtons) {
            startPage = Math.max(1, endPage - maxVisibleButtons + 1);
        }

        if (startPage > 1) {
            paginationHtml += `
                <li class="page-item" data-page="1" title="Page 1">
                    <button type="button" class="page-link" data-page="1">1</button>
                </li>
            `;
            if (startPage > 2) {
                paginationHtml += `<li class="page-item disabled"><span class="page-link">&hellip;</span></li>`;
            }
        }

        for (let i = startPage; i <= endPage; i++) {
            const isActive = i === currentPageNumber;
            paginationHtml += `
                <li class="page-item ${isActive ? 'active' : ''}" data-page="${i}" title="Page ${i}">
                    <button type="button" class="page-link" data-page="${i}">${i}</button>
                </li>
            `;
        }

        if (endPage < currentTotalPages) {
            if (endPage < currentTotalPages - 1) {
                paginationHtml += `<li class="page-item disabled"><span class="page-link">&hellip;</span></li>`;
            }
            paginationHtml += `
                <li class="page-item" data-page="${currentTotalPages}" title="Page ${currentTotalPages}">
                    <button type="button" class="page-link" data-page="${currentTotalPages}">${currentTotalPages}</button>
                </li>
            `;
        }

        const nextDisabled = !hasNextPage && currentPageNumber >= currentTotalPages ? 'disabled' : '';
        paginationHtml += `
            <li class="page-item ${nextDisabled}" data-action="next" title="Next page">
                <button type="button" class="page-link" data-page="${currentPageNumber + 1}" ${nextDisabled ? 'disabled' : ''} aria-label="Next">
                    <i class="bi bi-chevron-right"></i>
                </button>
            </li>
        `;

        $paginationUl.html(paginationHtml);
    }

    // 8. Open Task Preview Modal
    function openTaskDetails(taskId) {
        const task = currentTasksList.find(t => String(t.id) === String(taskId));
        if (!task) {
            showToast('Task record not found in loaded dataset.', 'bi bi-exclamation-circle text-warning');
            return;
        }

        $('#modalTaskTitle').text(task.title || 'Task Details');
        $('#modalTaskId').text(`#${task.id}`);
        $('#modalTaskEmployeeSub').text(task.employeeName ? `Assigned to ${task.employeeName}` : 'Assigned Employee');

        $('#modalEmployeeName').text(task.employeeName || '—');
        $('#modalEmployeeCode').text(task.employeeCode || '—');
        $('#modalScheduledOn').text(formatDateTime(task.scheduledOn));
        $('#modalTaskStatus').html(getTaskStatusBadgeHtml(task.taskStatus));

        $('#modalTaskTitleBody').text(task.title || '—');
        $('#modalTaskDescription').text(task.description || 'No description provided.');

        $('#modalTaskCreatedOn').text(formatDateTime(task.createdOn));
        $('#modalTaskUpdatedOn').text(formatDateTime(task.updatedOn));
        $('#modalTaskCreatedBy').text(task.createdBy != null ? `#${task.createdBy}` : '—');
        $('#modalTaskUpdatedBy').text(task.updatedBy != null ? `#${task.updatedBy}` : '—');
        $('#modalTaskApprovedBy').text(task.approvedByName || (task.approvedBy != null ? `#${task.approvedBy}` : '—'));
        $('#modalTaskApprovedOn').text(formatDateTime(task.approvedOn));

        if (detailModalInstance) {
            detailModalInstance.show();
        } else {
            $detailModalEl.modal('show');
        }
    }

    // 8b. Create / Edit / Delete Task Handlers
    function toDateTimeLocalValue(dateStr) {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        const pad = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function searchEmployeesForTaskModal(term) {
        const $dropdown = $('#taskFormEmployeeDropdown');
        const $spinner = $('#taskFormEmployeeSpinner');

        if (!term || term.trim().length === 0) {
            activeEmpSearchIndex = -1;
            $dropdown.addClass('d-none').empty();
            return;
        }

        $spinner.removeClass('d-none');

        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        $.ajax({
            url: `${GET_EMPLOYEE_BY_NAME_URL}/${encodeURIComponent(term.trim())}`,
            type: 'GET',
            dataType: 'json',
            headers: headers,
            cache: false,
            timeout: 12000
        }).done(function (response) {
            const employees = (response && response.succeeded !== false && Array.isArray(response.data))
                ? response.data
                : (Array.isArray(response) ? response : []);

            if (!employees.length) {
                $dropdown.html('<li class="px-3 py-2 text-muted small">No matching employees found.</li>').removeClass('d-none');
                return;
            }

            const itemsHtml = employees.map(function (emp) {
                const empId = emp.id ?? 0;
                const empName = escapeHtml(emp.name || 'Unnamed');
                const empCode = escapeHtml(emp.employeeCode || '');
                const designation = escapeHtml(emp.designation || '');
                const initial = (emp.name || 'E').trim().charAt(0).toUpperCase();
                const photoUrl = getFullImageUrl(emp.imagePath);

                const avatarHtml = photoUrl
                    ? `<img src="${photoUrl}" alt="${empName}" class="task-emp-avatar" onerror="this.style.display='none'" />`
                    : `<div class="task-emp-avatar">${initial}</div>`;

                return `
                    <li class="task-emp-item" data-emp-id="${empId}" data-emp-name="${empName}" data-emp-code="${empCode}">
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
        }).fail(function () {
            $dropdown.html('<li class="px-3 py-2 text-danger small">Unable to search employees.</li>').removeClass('d-none');
        }).always(function () {
            $spinner.addClass('d-none');
        });
    }

    function openCreateTaskModal() {
        const userCtx = getCurrentUserContext();
        $('#taskFormAlert').addClass('d-none').text('');
        $('#taskFormId').val('0');
        $('#taskFormModalTitle').text('Create Task');
        $('#taskFormBadgeId').addClass('d-none').text('#0');
        $('#taskFormModalSub').text('Schedule and assign a new employee task');
        $('#btnSubmitTaskFormText').text('Save Task');

        $('#taskFormEmployeeDropdown').addClass('d-none').empty();
        if (userCtx.isAdminUser) {
            $('#taskFormEmployeeGroup').removeClass('d-none');
            $('#taskFormEmployeeId').val('0');
            $('#taskFormEmployeeSearch').val('');
            $('#taskFormSelectedEmployeeHint').addClass('d-none').text('');
        } else {
            $('#taskFormEmployeeGroup').addClass('d-none');
            $('#taskFormEmployeeId').val(String(userCtx.employeeId || 0));
        }

        $('#taskFormTitle').val('');
        $('#taskFormDescription').val('');
        $('#taskFormScheduledOn').val(toDateTimeLocalValue(new Date().toISOString()));
        activeModalTaskStatus = '1';
        applyTaskStatusApprovalRestrictions();
        $('#taskFormStatus').val('1');

        if (formModalInstance) {
            formModalInstance.show();
        } else {
            $formModalEl.modal('show');
        }
    }

    function openEditTaskModal(taskId) {
        const task = currentTasksList.find(t => String(t.id) === String(taskId));
        if (!task) {
            showToast('Task record not found in loaded dataset.', 'bi bi-exclamation-circle text-warning');
            return;
        }

        const userCtx = getCurrentUserContext();
        const empId = task.employeeId ?? userCtx.employeeId ?? 0;

        $('#taskFormAlert').addClass('d-none').text('');
        $('#taskFormId').val(String(task.id));
        $('#taskFormModalTitle').text('Update Task');
        $('#taskFormBadgeId').removeClass('d-none').text(`#${task.id}`);
        $('#taskFormModalSub').text(task.employeeName ? `Assigned to ${task.employeeName}` : 'Modify task schedule and status');
        $('#btnSubmitTaskFormText').text('Update Task');

        $('#taskFormEmployeeDropdown').addClass('d-none').empty();
        $('#taskFormEmployeeId').val(String(empId));
        if (userCtx.isAdminUser) {
            const empLabel = `${task.employeeName || ''}${task.employeeCode ? ` (${task.employeeCode})` : ''}`.trim();
            $('#taskFormEmployeeGroup').removeClass('d-none');
            $('#taskFormEmployeeSearch').val(empLabel);
            if (empId > 0 && empLabel) {
                $('#taskFormSelectedEmployeeHint').removeClass('d-none').text(`Selected: ${empLabel}`);
            } else {
                $('#taskFormSelectedEmployeeHint').addClass('d-none').text('');
            }
        } else {
            $('#taskFormEmployeeGroup').addClass('d-none');
        }

        $('#taskFormTitle').val(task.title || '');
        $('#taskFormDescription').val(task.description || '');
        $('#taskFormScheduledOn').val(toDateTimeLocalValue(task.scheduledOn));
        activeModalTaskStatus = String(task.taskStatus ?? 1);
        applyTaskStatusApprovalRestrictions();
        $('#taskFormStatus').val(activeModalTaskStatus);

        if (formModalInstance) {
            formModalInstance.show();
        } else {
            $formModalEl.modal('show');
        }
    }

    function openDeleteTaskModal(taskId) {
        const task = currentTasksList.find(t => String(t.id) === String(taskId));
        if (!task) {
            showToast('Task record not found in loaded dataset.', 'bi bi-exclamation-circle text-warning');
            return;
        }

        pendingDeleteTaskId = task.id;
        $('#deleteTaskTargetId').text(`#${task.id}`);
        $('#deleteTaskTargetTitle').text(task.title || 'Untitled Task');
        $('#deleteTaskTargetSchedule').text(`Scheduled: ${formatDateTime(task.scheduledOn)}`);

        if (deleteModalInstance) {
            deleteModalInstance.show();
        } else {
            $deleteModalEl.modal('show');
        }
    }

    function submitTaskForm() {
        const userCtx = getCurrentUserContext();
        const id = parseInt($('#taskFormId').val(), 10) || 0;
        const isUpdate = id > 0;
        const employeeId = parseInt($('#taskFormEmployeeId').val(), 10) || 0;
        const title = ($('#taskFormTitle').val() || '').trim();
        const description = ($('#taskFormDescription').val() || '').trim();
        const scheduledOnVal = $('#taskFormScheduledOn').val();
        const taskStatus = parseInt($('#taskFormStatus').val(), 10) || 1;

        const $alert = $('#taskFormAlert');
        $alert.addClass('d-none').text('');

        if (userCtx.isAdminUser && employeeId <= 0) {
            $alert.removeClass('d-none').text('Please search and select an employee.');
            $('#taskFormEmployeeSearch').focus();
            return;
        }
        if (!title) {
            $alert.removeClass('d-none').text('Title is required.');
            $('#taskFormTitle').focus();
            return;
        }
        if (!scheduledOnVal) {
            $alert.removeClass('d-none').text('Scheduled date & time is required.');
            $('#taskFormScheduledOn').focus();
            return;
        }

        const scheduledDate = new Date(scheduledOnVal);
        if (isNaN(scheduledDate.getTime())) {
            $alert.removeClass('d-none').text('Please enter a valid Scheduled On date & time.');
            $('#taskFormScheduledOn').focus();
            return;
        }

        const payload = {
            id: id,
            employeeId: employeeId,
            title: title,
            description: description,
            scheduledOn: scheduledDate.toISOString(),
            taskStatus: taskStatus
        };

        const token = getAuthToken();
        const headers = {
            'Accept': 'application/json',
            'Content-Type': 'application/json'
        };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const $btn = $('#btnSubmitTaskForm');
        const $btnText = $('#btnSubmitTaskFormText');
        $btn.prop('disabled', true);
        $btnText.text(isUpdate ? 'Updating...' : 'Saving...');

        $.ajax({
            url: TASK_BASE_URL,
            type: isUpdate ? 'PUT' : 'POST',
            data: JSON.stringify(payload),
            contentType: 'application/json',
            dataType: 'json',
            headers: headers,
            timeout: 15000
        }).done(function (res) {
            if (res && res.succeeded === false) {
                $alert.removeClass('d-none').text(res.message || 'Unable to save task.');
                return;
            }
            if (formModalInstance) {
                formModalInstance.hide();
            } else {
                $formModalEl.modal('hide');
            }
            showToast(isUpdate ? 'Task updated successfully!' : 'Task created successfully!', 'bi bi-check-circle-fill text-success');
            fetchTasks(isUpdate ? currentPageNumber : 1);
        }).fail(function (xhr) {
            if (xhr.status === 401) {
                window.location.href = '/Account/Login';
                return;
            }
            let msg = `Failed to ${isUpdate ? 'update' : 'create'} task.`;
            if (xhr.responseJSON && xhr.responseJSON.message) {
                msg = xhr.responseJSON.message;
            } else if (xhr.responseJSON && xhr.responseJSON.errors) {
                msg = Object.values(xhr.responseJSON.errors).flat().join(' ');
            }
            $alert.removeClass('d-none').text(msg);
        }).always(function () {
            $btn.prop('disabled', false);
            $btnText.text(isUpdate ? 'Update Task' : 'Save Task');
        });
    }

    function executeDeleteTask(taskId) {
        const token = getAuthToken();
        const headers = { 'Accept': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const $btn = $('#btnConfirmDeleteTask');
        const $btnText = $('#btnConfirmDeleteTaskText');
        $btn.prop('disabled', true);
        $btnText.text('Deleting...');

        $.ajax({
            url: `${TASK_BASE_URL}/${taskId}`,
            type: 'DELETE',
            dataType: 'json',
            headers: headers,
            timeout: 15000
        }).done(function (res) {
            if (res && res.succeeded === false) {
                showToast(res.message || 'Failed to delete task.', 'bi bi-exclamation-triangle-fill text-danger');
                return;
            }
            if (deleteModalInstance) {
                deleteModalInstance.hide();
            } else {
                $deleteModalEl.modal('hide');
            }
            showToast('Task deleted successfully!', 'bi bi-check-circle-fill text-success');
            const targetPage = (currentTasksList.length === 1 && currentPageNumber > 1) ? currentPageNumber - 1 : currentPageNumber;
            fetchTasks(targetPage);
        }).fail(function (xhr) {
            if (xhr.status === 401) {
                window.location.href = '/Account/Login';
                return;
            }
            const msg = (xhr.responseJSON && xhr.responseJSON.message) || 'Failed to delete task.';
            showToast(msg, 'bi bi-exclamation-triangle-fill text-danger');
        }).always(function () {
            pendingDeleteTaskId = null;
            $btn.prop('disabled', false);
            $btnText.text('Delete Task');
        });
    }

    // 9. Event Listeners
    $searchInput.on('input', function () {
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(function () {
            fetchTasks(1);
        }, 350);
    });

    $searchClearBtn.on('click', function () {
        $searchInput.val('').focus();
        fetchTasks(1);
    });

    $pageSizeSelect.on('change', function () {
        fetchTasks(1);
    });

    $taskStatusFilter.on('change', function () {
        pendingInitialTaskStatus = '';
        fetchTasks(1);
    });

    $refreshBtn.on('click', function () {
        fetchTasks(currentPageNumber);
        showToast('Refreshing employee tasks...', 'bi bi-arrow-clockwise text-primary');
    });

    $btnRetry.on('click', function () {
        fetchTasks(currentPageNumber);
    });

    $btnOpenCreate.on('click', function () {
        openCreateTaskModal();
    });

    function selectTaskFormEmployeeItem($item) {
        if (!$item || !$item.length) return;
        const empId = $item.data('emp-id');
        const empName = $item.data('emp-name') || '';
        const empCode = $item.data('emp-code') || '';
        const label = `${empName}${empCode ? ` (${empCode})` : ''}`.trim();

        $('#taskFormEmployeeId').val(String(empId));
        $('#taskFormEmployeeSearch').val(label);
        $('#taskFormSelectedEmployeeHint').removeClass('d-none').text(`Selected: ${label}`);
        $('#taskFormEmployeeDropdown').addClass('d-none').empty();
        activeEmpSearchIndex = -1;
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

    $('#taskFormEmployeeSearch').on('input', function () {
        const term = $(this).val() || '';
        activeEmpSearchIndex = -1;
        $('#taskFormEmployeeId').val('0');
        $('#taskFormSelectedEmployeeHint').addClass('d-none').text('');

        if (empSearchDebounceTimer) clearTimeout(empSearchDebounceTimer);
        empSearchDebounceTimer = setTimeout(function () {
            searchEmployeesForTaskModal(term);
        }, 300);
    });

    $('#taskFormEmployeeSearch').on('keydown', function (e) {
        const $dropdown = $('#taskFormEmployeeDropdown');
        if ($dropdown.hasClass('d-none')) return;

        const $items = $dropdown.find('.task-emp-item');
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
                selectTaskFormEmployeeItem($items.eq(activeEmpSearchIndex));
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            $dropdown.addClass('d-none');
            activeEmpSearchIndex = -1;
        }
    });

    $('#taskFormEmployeeDropdown').on('click', '.task-emp-item', function () {
        selectTaskFormEmployeeItem($(this));
    });

    $('#btnClearTaskFormEmployee').on('click', function () {
        activeEmpSearchIndex = -1;
        $('#taskFormEmployeeId').val('0');
        $('#taskFormEmployeeSearch').val('').focus();
        $('#taskFormSelectedEmployeeHint').addClass('d-none').text('');
        $('#taskFormEmployeeDropdown').addClass('d-none').empty();
    });

    $(document).on('click', function (e) {
        if (!$(e.target).closest('.task-emp-search-wrap').length) {
            $('#taskFormEmployeeDropdown').addClass('d-none');
            activeEmpSearchIndex = -1;
        }
    });

    $('#taskForm').on('submit', function (e) {
        e.preventDefault();
        submitTaskForm();
    });

    $tableBody.on('click', '.btn-view-task', function (e) {
        e.preventDefault();
        const taskId = $(this).data('task-id');
        if (taskId != null) {
            openTaskDetails(taskId);
        }
    });

    $tableBody.on('click', '.btn-edit-task', function (e) {
        e.preventDefault();
        e.stopPropagation();
        const taskId = $(this).data('task-id');
        if (taskId != null) {
            openEditTaskModal(taskId);
        }
    });

    $tableBody.on('click', '.btn-delete-task', function (e) {
        e.preventDefault();
        e.stopPropagation();
        const taskId = $(this).data('task-id');
        if (taskId != null) {
            openDeleteTaskModal(taskId);
        }
    });

    $('#btnConfirmDeleteTask').on('click', function () {
        if (!pendingDeleteTaskId) return;
        executeDeleteTask(pendingDeleteTaskId);
    });

    $paginationUl.off('click').on('click', '.page-item:not(.disabled)', function (e) {
        e.preventDefault();
        e.stopPropagation();

        const $item = $(this);
        const action = $item.data('action');
        const page = $item.data('page') || $item.find('[data-page]').data('page');

        if (action === 'prev') {
            if (currentPageNumber > 1) {
                fetchTasks(currentPageNumber - 1);
                smoothScrollToTable();
            }
        } else if (action === 'next') {
            if (currentPageNumber < currentTotalPages) {
                fetchTasks(currentPageNumber + 1);
                smoothScrollToTable();
            }
        } else if (page != null) {
            const requestedPage = parseInt(page, 10);
            if (requestedPage >= 1 && requestedPage <= currentTotalPages) {
                fetchTasks(requestedPage);
                smoothScrollToTable();
            }
        }
    });

    // 10. Initial API Call
    resolveTaskPermissions();
    loadTaskStatuses();
    fetchTasks(1);
});
