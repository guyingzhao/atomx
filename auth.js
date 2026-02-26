const authForm = document.getElementById('auth-form');
const authTitle = document.getElementById('auth-title');
const authSubmit = document.getElementById('auth-submit');
const toggleText = document.getElementById('toggle-text');
const authMessage = document.getElementById('auth-message');
const confirmPasswordGroup = document.getElementById('confirm-password-group');
const confirmPasswordInput = document.getElementById('confirm-password');

let isLogin = true;

function updateToggleUI() {
    authTitle.textContent = isLogin ? 'Welcome Back' : 'Create Account';
    authSubmit.textContent = isLogin ? 'Sign In' : 'Sign Up';
    toggleText.innerHTML = isLogin
        ? "Don't have an account? <span id='toggle-btn' style='color: var(--text-color); font-weight: 600; cursor: pointer; text-decoration: underline;'>Sign Up</span>"
        : "Already have an account? <span id='toggle-btn' style='color: var(--text-color); font-weight: 600; cursor: pointer; text-decoration: underline;'>Sign In</span>";

    // Show/Hide confirm password
    confirmPasswordGroup.style.display = isLogin ? 'none' : 'block';
    confirmPasswordInput.required = !isLogin;

    // Re-attach listener to the new span
    document.getElementById('toggle-btn').addEventListener('click', toggleAuthMode);
}

function toggleAuthMode() {
    isLogin = !isLogin;
    updateToggleUI();
    authMessage.className = 'message';
    authMessage.style.display = 'none';
}

// Initial listener
document.getElementById('toggle-btn').addEventListener('click', toggleAuthMode);

// Cookie helper
function setCookie(name, value, days) {
    let expires = "";
    if (days) {
        const date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = "; expires=" + date.toUTCString();
    }
    document.cookie = name + "=" + (value || "") + expires + "; path=/";
}

async function callJsonRpc(method, params) {
    try {
        const response = await fetch('http://localhost:4000', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                method: method,
                params: params,
                id: Date.now()
            })
        });
        const data = await response.json();
        if (data.error) throw new Error(data.error.message);
        return data.result;
    } catch (error) {
        throw error;
    }
}

authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;

    if (!isLogin) {
        const confirmPassword = confirmPasswordInput.value;
        if (password !== confirmPassword) {
            authMessage.className = 'message error';
            authMessage.textContent = 'Passwords do not match.';
            authMessage.style.display = 'block';
            return;
        }
    }

    authMessage.className = 'message';
    authMessage.textContent = 'Processing...';
    authMessage.style.display = 'block';

    try {
        if (!isLogin) {
            // Registration flow
            await callJsonRpc('register', [{ email, password }]);
            // Auto login after successful registration
            const loginResult = await callJsonRpc('login', [{ email, password }]);
            handleLoginSuccess(loginResult);
        } else {
            // Login flow
            const loginResult = await callJsonRpc('login', [{ email, password }]);
            handleLoginSuccess(loginResult);
        }
    } catch (error) {
        authMessage.className = 'message error';
        authMessage.textContent = error.message || 'An error occurred.';
    }
});

function handleLoginSuccess(result) {
    authMessage.className = 'message success';
    authMessage.textContent = 'Success! Redirecting...';
    setCookie('auth_token', result.token, 1);
    setCookie('user_email', result.user.email, 1);
    setTimeout(() => {
        const redirectUrl = localStorage.getItem('redirect_after_login') || 'index.html';
        localStorage.removeItem('redirect_after_login'); // Clear it
        window.location.href = redirectUrl;
    }, 1000);
}
