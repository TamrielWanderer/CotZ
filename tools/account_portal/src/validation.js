// Rules mirror the login server (src/login/auth_session.cpp):
// usernames are at most 16 bytes, passwords at most 32, no control characters.
// The portal is stricter on purpose so names stay easy to type in xiloader.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 16;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 32;
export const EMAIL_MAX = 64;

const USERNAME_RE = /^[A-Za-z0-9_]+$/;
// Printable ASCII only: the game loader sends the password as raw bytes.
const PASSWORD_RE = /^[\x21-\x7e]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSignup(input) {
    const errors = {};
    const username = typeof input?.username === 'string' ? input.username.trim() : '';
    const password = typeof input?.password === 'string' ? input.password : '';
    const confirm = typeof input?.confirm === 'string' ? input.confirm : '';
    const email = typeof input?.email === 'string' ? input.email.trim() : '';

    if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
        errors.username = `Username must be ${USERNAME_MIN} to ${USERNAME_MAX} characters.`;
    } else if (!USERNAME_RE.test(username)) {
        errors.username = 'Username may only contain letters, numbers and underscores.';
    }

    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
        errors.password = `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`;
    } else if (!PASSWORD_RE.test(password)) {
        errors.password = 'Password may only contain letters, numbers and common symbols, with no spaces.';
    } else if (password.toLowerCase() === username.toLowerCase()) {
        errors.password = 'Password must be different from the username.';
    }

    if (!errors.password && password !== confirm) {
        errors.confirm = 'Passwords do not match.';
    }

    if (email !== '') {
        if (email.length > EMAIL_MAX || !EMAIL_RE.test(email)) {
            errors.email = 'Enter a valid email address, or leave it empty.';
        }
    }

    return {
        ok: Object.keys(errors).length === 0,
        errors,
        values: { username, password, email },
    };
}
