/**
 * Rigid Pro Soft - User Profile Info & Photo Upload
 * Endpoints:
 *   GET {ApiBaseUrl}/api/Users/GetUserInfo
 *   PUT {ApiBaseUrl}/api/Users/UpdateProfilePhoto
 */
$(function () {
    const $container = $('#profileInfoPageContainer');
    let apiBaseUrl = ($container.data('api-base-url') || 'https://localhost:7148').toString().replace(/\/+$/, '');
    if (window.location.protocol === 'https:' && apiBaseUrl.startsWith('http://localhost:')) {
        apiBaseUrl = apiBaseUrl.replace('http://localhost:', 'https://localhost:');
    }

    const GET_USER_INFO_URL = `${apiBaseUrl}/api/Users/GetUserInfo`;
    const UPDATE_PHOTO_URL = `${apiBaseUrl}/api/Users/UpdateProfilePhoto`;

    const $loading = $('#profileInfoLoading');
    const $content = $('#profileInfoContent');
    const $alert = $('#profileInfoAlert');
    const $alertIcon = $('#profileInfoAlertIcon');
    const $alertText = $('#profileInfoAlertText');

    const $photoInput = $('#profilePhotoInput');
    const $choosePhotoBtn = $('#choosePhotoBtn');
    const $uploadPhotoBtn = $('#uploadPhotoBtn');
    const $uploadPhotoBtnText = $('#uploadPhotoBtnText');
    const $selectedFileName = $('#selectedPhotoFileName');

    const $avatarInitials = $('#profileAvatarInitials');
    const $avatarImage = $('#profileAvatarImage');

    let selectedFile = null;

    function getAuthToken() {
        let token = localStorage.getItem('token') || '';
        if (!token && document.cookie) {
            const cookies = document.cookie.split(';');
            for (const c of cookies) {
                const [key, val] = c.trim().split('=');
                if (key === 'rigidpro_token' || key === 'token') {
                    token = decodeURIComponent(val || '');
                    break;
                }
            }
        }
        return token;
    }

    function showAlert(type, message) {
        $alert.removeClass('d-none alert-danger alert-success').addClass('d-flex');
        if (type === 'success') {
            $alert.addClass('alert-success');
            $alertIcon.attr('class', 'bi bi-check-circle-fill flex-shrink-0');
        } else {
            $alert.addClass('alert-danger');
            $alertIcon.attr('class', 'bi bi-exclamation-triangle-fill flex-shrink-0');
        }
        $alertText.text(message);
    }

    function hideAlert() {
        $alert.addClass('d-none').removeClass('d-flex alert-danger alert-success');
    }

    function getFullImageUrl(path) {
        if (!path) return '';
        if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) return path;
        const cleanPath = path.startsWith('/') ? path : `/${path}`;
        return `${apiBaseUrl}${cleanPath}`;
    }

    function computeInitials(name) {
        if (!name) return 'U';
        const parts = String(name).trim().split(/\s+/);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        if (parts[0].length >= 2) {
            return parts[0].substring(0, 2).toUpperCase();
        }
        return parts[0].toUpperCase();
    }

    function formatDate(dateStr) {
        if (!dateStr) return '-';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '-';
        return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }

    function setAvatarPreview(photoUrl, displayName) {
        $avatarInitials.text(computeInitials(displayName));
        if (photoUrl) {
            $avatarImage.off('load error').on('load', function () {
                $avatarImage.removeClass('d-none');
                $avatarInitials.addClass('d-none');
            }).on('error', function () {
                $avatarImage.addClass('d-none');
                $avatarInitials.removeClass('d-none');
            }).attr('src', photoUrl);
        } else {
            $avatarImage.removeAttr('src').addClass('d-none');
            $avatarInitials.removeClass('d-none');
        }
    }

    function renderUserInfo(data) {
        const user = data.user || {};
        const employee = data.employee || null;

        const fullName = user.name || (employee && employee.name) || user.userName || '-';
        const email = user.email || (employee && employee.email) || '-';
        const userName = user.userName || '-';
        const isActive = user.status === 1;

        $('#profileHeroName').text(fullName);
        $('#profileHeroEmail').text(email);
        $('#userFullName').text(fullName);
        $('#userUsername').text(userName);
        $('#userEmail').text(email);

        const $statusBadge = $('#profileStatusBadge');
        $statusBadge.removeClass('success').css({ background: '', color: '' });
        if (isActive) {
            $statusBadge.addClass('success');
            $('#profileStatusText').text('Active');
        } else {
            $statusBadge.css({ background: '#fef2f2', color: '#b91c1c' });
            $('#profileStatusText').text('Inactive');
        }

        const rawImagePath = user.imagePath || user.ImagePath || '';
        const fullPhotoUrl = getFullImageUrl(rawImagePath);
        setAvatarPreview(fullPhotoUrl, fullName);

        try {
            localStorage.setItem('userProfilePhotoUrl', fullPhotoUrl);
        } catch (e) {}
        if (typeof window.applyUserAvatarPhoto === 'function') {
            window.applyUserAvatarPhoto(fullPhotoUrl);
        }

        if (employee) {
            $('#employeeDetailsCard').removeClass('d-none');

            if (employee.designation) {
                $('#profileDesignationBadge').removeClass('d-none');
                $('#profileDesignationText').text(employee.designation);
            } else {
                $('#profileDesignationBadge').addClass('d-none');
            }

            if (employee.employeeCode) {
                $('#profileEmpCodeBadge').removeClass('d-none');
                $('#profileEmpCodeText').text(employee.employeeCode);
            } else {
                $('#profileEmpCodeBadge').addClass('d-none');
            }

            $('#empCode').text(employee.employeeCode || '-');
            $('#empDesignation').text(employee.designation || '-');
            $('#empMobile').text(employee.mobile || '-');
            $('#empFatherName').text(employee.fatherName || '-');
            $('#empNidNo').text(employee.nidNo || '-');
            $('#empDob').text(formatDate(employee.dateOfBirth));
            $('#empJoiningDate').text(formatDate(employee.joiningDate));
            $('#empQualification').text(employee.academicQualification || '-');
            $('#empPresentAddress').text(employee.presentAddress || '-');
            $('#empPermanentAddress').text(employee.permanentAddress || '-');
        } else {
            $('#employeeDetailsCard').addClass('d-none');
            $('#profileDesignationBadge').addClass('d-none');
            $('#profileEmpCodeBadge').addClass('d-none');
        }
    }

    function loadUserInfo() {
        const token = getAuthToken();
        if (!token) {
            window.location.href = '/Account/Login';
            return;
        }

        $.ajax({
            url: GET_USER_INFO_URL,
            type: 'GET',
            dataType: 'json',
            headers: {
                'Accept': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            cache: false,
            timeout: 15000
        }).done(function (res) {
            if (res && res.succeeded !== false && res.data) {
                renderUserInfo(res.data);
                $loading.addClass('d-none');
                $content.removeClass('d-none');
            } else {
                $loading.addClass('d-none');
                showAlert('danger', (res && res.message) || 'Failed to retrieve user information.');
            }
        }).fail(function (xhr) {
            $loading.addClass('d-none');
            if (xhr && xhr.status === 401) {
                window.location.href = '/Account/Login';
                return;
            }
            const msg = (xhr.responseJSON && xhr.responseJSON.message) || 'Unable to load profile information. Please try again.';
            showAlert('danger', msg);
        });
    }

    $choosePhotoBtn.on('click', function () {
        $photoInput.trigger('click');
    });

    $photoInput.on('change', function () {
        hideAlert();
        const file = this.files && this.files[0];
        if (!file) {
            selectedFile = null;
            $uploadPhotoBtn.addClass('d-none');
            $selectedFileName.text('PNG, JPG, JPEG up to 300 KB');
            return;
        }

        const allowedTypes = ['image/png', 'image/jpeg'];
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (!allowedTypes.includes(file.type) && !['png', 'jpg', 'jpeg'].includes(ext)) {
            showAlert('danger', 'Please select a valid PNG, JPG, or JPEG image.');
            $photoInput.val('');
            selectedFile = null;
            $uploadPhotoBtn.addClass('d-none');
            return;
        }

        if (file.size > 300 * 1024) {
            showAlert('danger', 'Image size must be 300 KB or smaller.');
            $photoInput.val('');
            selectedFile = null;
            $uploadPhotoBtn.addClass('d-none');
            return;
        }

        selectedFile = file;
        $selectedFileName.text(file.name);
        $uploadPhotoBtn.removeClass('d-none');

        const reader = new FileReader();
        reader.onload = function (ev) {
            if (ev.target && ev.target.result) {
                setAvatarPreview(ev.target.result, $('#profileHeroName').text());
            }
        };
        reader.readAsDataURL(file);
    });

    $uploadPhotoBtn.on('click', function () {
        if (!selectedFile) return;

        const token = getAuthToken();
        if (!token) {
            window.location.href = '/Account/Login';
            return;
        }

        hideAlert();
        $uploadPhotoBtn.prop('disabled', true);
        $choosePhotoBtn.prop('disabled', true);
        const originalHtml = $uploadPhotoBtnText.html();
        $uploadPhotoBtnText.html('<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span> Uploading...');

        const formData = new FormData();
        formData.append('Image', selectedFile);

        $.ajax({
            url: UPDATE_PHOTO_URL,
            type: 'PUT',
            data: formData,
            processData: false,
            contentType: false,
            headers: {
                'Accept': '*/*',
                'Authorization': `Bearer ${token}`
            },
            timeout: 30000
        }).done(function (res) {
            if (res && res.succeeded === false) {
                showAlert('danger', res.message || 'Failed to update profile photo.');
                return;
            }

            showAlert('success', (res && res.message) || 'Profile photo updated successfully.');
            selectedFile = null;
            $photoInput.val('');
            $uploadPhotoBtn.addClass('d-none');
            $selectedFileName.text('PNG, JPG, JPEG up to 300 KB');

            // Refresh user info so the latest server imagePath is loaded and synced to the navbar avatar
            loadUserInfo();
        }).fail(function (xhr) {
            if (xhr && xhr.status === 401) {
                window.location.href = '/Account/Login';
                return;
            }
            const msg = (xhr.responseJSON && xhr.responseJSON.message) || 'Failed to upload profile photo. Please try again.';
            showAlert('danger', msg);
        }).always(function () {
            $uploadPhotoBtn.prop('disabled', false);
            $choosePhotoBtn.prop('disabled', false);
            $uploadPhotoBtnText.html(originalHtml);
        });
    });

    loadUserInfo();
});
