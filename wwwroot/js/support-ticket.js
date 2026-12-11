(function ($) {
    'use strict';

    const MAX_IMAGE_BYTES = 300 * 1024; // 300 KB
    const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg'];

    function resolveApiBaseUrl(modalEl) {
        let baseUrl = (modalEl ? modalEl.getAttribute('data-api-base-url') : '') || 'https://localhost:7148';
        baseUrl = baseUrl.replace(/\/+$/, '');
        if (window.location.protocol === 'https:' && baseUrl.startsWith('http://localhost:')) {
            baseUrl = baseUrl.replace('http://localhost:', 'https://localhost:');
        }
        return baseUrl;
    }

    function isCurrentUserSuperAdmin() {
        if (window.RigidProPermissions && typeof window.RigidProPermissions.isSuperAdmin === 'function') {
            return window.RigidProPermissions.isSuperAdmin();
        }
        return String(localStorage.getItem('isSuperAdmin') || '').toLowerCase() === 'true';
    }

    function showToast(message) {
        const toastEl = document.getElementById('supportTicketToast');
        const toastBodyEl = document.getElementById('supportTicketToastBody');
        if (!toastEl || !toastBodyEl || !window.bootstrap) return;

        toastBodyEl.innerHTML = `<i class="bi bi-check-circle-fill"></i><span></span>`;
        toastBodyEl.querySelector('span').textContent = message || 'Support ticket submitted successfully.';
        window.bootstrap.Toast.getOrCreateInstance(toastEl, { delay: 4000 }).show();
    }

    $(function () {
        const modalEl = document.getElementById('createSupportTicketModal');
        const openBtn = document.getElementById('openSupportTicketBtn');
        if (!modalEl || !openBtn) return;

        // Client-side guard in case server cookie was stale for a SuperAdmin session
        if (isCurrentUserSuperAdmin()) {
            openBtn.classList.add('d-none');
            return;
        }

        const $form = $('#createSupportTicketForm');
        const $alert = $('#supportTicketAlert');
        const $subject = $('#supportTicketSubject');
        const $description = $('#supportTicketDescription');
        const $imageInput = $('#supportTicketImage');
        const $previewWrap = $('#supportTicketImagePreviewWrap');
        const $previewImg = $('#supportTicketImagePreview');
        const $removeImgBtn = $('#supportTicketRemoveImageBtn');
        const $submitBtn = $('#supportTicketSubmitBtn');
        const apiUrl = `${resolveApiBaseUrl(modalEl)}/api/Supports`;

        let activePreviewUrl = null;

        function clearImagePreview() {
            if (activePreviewUrl) {
                URL.revokeObjectURL(activePreviewUrl);
                activePreviewUrl = null;
            }
            $imageInput.val('');
            $previewImg.removeAttr('src');
            $previewWrap.addClass('d-none');
        }

        function showError(msg) {
            $alert.removeClass('d-none').text(msg);
        }

        function clearError() {
            $alert.addClass('d-none').text('');
        }

        function resetForm() {
            clearError();
            clearImagePreview();
            if ($form.length && $form[0]) {
                $form[0].reset();
            }
        }

        modalEl.addEventListener('show.bs.modal', resetForm);
        modalEl.addEventListener('hidden.bs.modal', resetForm);

        $imageInput.on('change', function () {
            clearError();
            const file = this.files && this.files[0] ? this.files[0] : null;
            if (!file) {
                clearImagePreview();
                return;
            }

            if (!file.type || !ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
                clearImagePreview();
                showError('Please select a valid image file (PNG, JPG, JPEG).');
                return;
            }

            if (file.size > MAX_IMAGE_BYTES) {
                clearImagePreview();
                showError('Image size must be 300 KB or less.');
                return;
            }

            if (activePreviewUrl) {
                URL.revokeObjectURL(activePreviewUrl);
            }
            activePreviewUrl = URL.createObjectURL(file);
            $previewImg.attr('src', activePreviewUrl);
            $previewWrap.removeClass('d-none');
        });

        $removeImgBtn.on('click', function () {
            clearImagePreview();
        });

        $form.on('submit', function (e) {
            e.preventDefault();
            clearError();

            const subject = String($subject.val() || '').trim();
            const description = String($description.val() || '').trim();
            const fileInputEl = $imageInput[0];
            const imageFile = fileInputEl && fileInputEl.files && fileInputEl.files[0] ? fileInputEl.files[0] : null;

            if (!subject) {
                showError('Subject is required.');
                $subject.trigger('focus');
                return;
            }

            if (!description) {
                showError('Description is required.');
                $description.trigger('focus');
                return;
            }

            const formData = new FormData();
            formData.append('Id', '0');
            formData.append('Subject', subject);
            formData.append('Description', description);
            if (imageFile) {
                formData.append('Image', imageFile, imageFile.name);
            }
            formData.append('TicketStatus', '1');
            formData.append('AdminRemarks', '');

            const token = localStorage.getItem('token') || '';
            const headers = {};
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            const originalBtnHtml = $submitBtn.html();
            $submitBtn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span> Submitting...');

            $.ajax({
                url: apiUrl,
                type: 'POST',
                data: formData,
                processData: false,
                contentType: false,
                headers: headers,
                success: function (res) {
                    if (res && res.succeeded === false) {
                        showError(res.message || 'Failed to submit support ticket.');
                        return;
                    }

                    const modalInstance = window.bootstrap
                        ? window.bootstrap.Modal.getOrCreateInstance(modalEl)
                        : null;
                    if (modalInstance) {
                        modalInstance.hide();
                    }
                    showToast((res && res.message) ? res.message : 'Support ticket submitted successfully.');
                },
                error: function (xhr) {
                    let errorMsg = 'Failed to submit support ticket.';
                    if (xhr.status === 401) {
                        errorMsg = 'Session expired or unauthorized. Please re-login.';
                    } else if (xhr.responseJSON && xhr.responseJSON.message) {
                        errorMsg = xhr.responseJSON.message;
                    } else if (xhr.responseJSON && xhr.responseJSON.errors) {
                        const firstKey = Object.keys(xhr.responseJSON.errors)[0];
                        if (firstKey && Array.isArray(xhr.responseJSON.errors[firstKey]) && xhr.responseJSON.errors[firstKey].length) {
                            errorMsg = xhr.responseJSON.errors[firstKey][0];
                        }
                    }
                    showError(errorMsg);
                },
                complete: function () {
                    $submitBtn.prop('disabled', false).html(originalBtnHtml);
                }
            });
        });
    });
})(jQuery);
