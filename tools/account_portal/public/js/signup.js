(() => {
    'use strict';

    const form = document.getElementById('signup');
    const done = document.getElementById('done');
    const submit = document.getElementById('submit');
    const formError = document.getElementById('form-error');
    const fields = ['username', 'password', 'confirm', 'email'];

    let csrfToken = '';
    let siteKey = '';
    let widgetId = null;

    function setFieldError(name, message) {
        const input = document.getElementById(name);
        const error = document.getElementById(`${name}-error`);
        error.textContent = message || '';
        if (message) {
            input.setAttribute('aria-invalid', 'true');
        } else {
            input.removeAttribute('aria-invalid');
        }
    }

    function clearErrors() {
        formError.textContent = '';
        fields.forEach((name) => setFieldError(name, ''));
    }

    // Same rules as the server; the server always checks again.
    function validate(values) {
        const errors = {};
        if (values.username.length < 3 || values.username.length > 16) {
            errors.username = 'Username must be 3 to 16 characters.';
        } else if (!/^[A-Za-z0-9_]+$/.test(values.username)) {
            errors.username = 'Username may only contain letters, numbers and underscores.';
        }
        if (values.password.length < 8 || values.password.length > 32) {
            errors.password = 'Password must be 8 to 32 characters.';
        } else if (!/^[\x21-\x7e]+$/.test(values.password)) {
            errors.password = 'Password may only contain letters, numbers and common symbols, with no spaces.';
        } else if (values.password.toLowerCase() === values.username.toLowerCase()) {
            errors.password = 'Password must be different from the username.';
        }
        if (!errors.password && values.password !== values.confirm) {
            errors.confirm = 'Passwords do not match.';
        }
        if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
            errors.email = 'Enter a valid email address, or leave it empty.';
        }
        return errors;
    }

    function showErrors(errors) {
        let first = null;
        fields.forEach((name) => {
            if (errors[name]) {
                setFieldError(name, errors[name]);
                first = first || document.getElementById(name);
            }
        });
        if (first) {
            first.focus();
        }
    }

    function loadCaptcha() {
        window.onPortalCaptchaReady = () => {
            widgetId = window.turnstile.render('#captcha', { sitekey: siteKey, theme: 'dark' });
        };
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onPortalCaptchaReady&render=explicit';
        script.async = true;
        document.head.appendChild(script);
    }

    async function loadConfig() {
        const res = await fetch('api/config', { credentials: 'same-origin' });
        const config = await res.json();
        csrfToken = config.csrfToken;
        if (config.serverName) {
            document.getElementById('server-name').textContent = config.serverName;
            document.title = `Create an account - ${config.serverName}`;
        }
        if (config.turnstileSiteKey && !siteKey) {
            siteKey = config.turnstileSiteKey;
            loadCaptcha();
        }
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearErrors();

        const values = {
            username: form.username.value.trim(),
            password: form.password.value,
            confirm: form.confirm.value,
            email: form.email.value.trim(),
            website: form.website.value,
        };

        const errors = validate(values);
        if (Object.keys(errors).length > 0) {
            showErrors(errors);
            return;
        }

        if (siteKey) {
            values.captcha = window.turnstile ? window.turnstile.getResponse(widgetId) : '';
            if (!values.captcha) {
                formError.textContent = 'Please complete the captcha.';
                return;
            }
        }

        submit.disabled = true;
        submit.textContent = 'Creating...';

        try {
            const res = await fetch('api/register', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                body: JSON.stringify(values),
            });
            const data = await res.json().catch(() => ({}));

            if (res.ok && data.ok) {
                document.getElementById('done-name').textContent = data.username;
                form.reset();
                form.hidden = true;
                done.hidden = false;
                return;
            }

            if (res.status === 403) {
                await loadConfig().catch(() => {});
            }
            if (data.fields) {
                showErrors(data.fields);
            }
            if (!data.fields || res.status !== 409) {
                formError.textContent = data.error || 'Could not create the account. Please try again.';
            }
        } catch {
            formError.textContent = 'Could not reach the server. Check your connection and try again.';
        } finally {
            submit.disabled = false;
            submit.textContent = 'Create account';
            if (siteKey && window.turnstile) {
                window.turnstile.reset(widgetId);
            }
        }
    });

    document.getElementById('again').addEventListener('click', () => {
        done.hidden = true;
        form.hidden = false;
        form.username.focus();
    });

    loadConfig().catch(() => {
        formError.textContent = 'Could not load the page settings. Please reload.';
    });
})();
