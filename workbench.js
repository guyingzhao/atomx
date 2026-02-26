// Auth Check
function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
}

function checkAuthentication() {
    const token = getCookie('auth_token');
    if (!token) {
        localStorage.setItem('redirect_after_login', window.location.pathname);
        window.location.href = 'auth.html';
        return false;
    }
    return true;
}

if (!checkAuthentication()) {
    throw new Error("Authentication required");
}

document.addEventListener('DOMContentLoaded', () => {
    const userInput = document.getElementById('userInput');
    const sendBtn = document.getElementById('sendBtn');
    const chatHistory = document.getElementById('chatHistory');
    const previewContainer = document.getElementById('previewContainer');
    const logoutBtn = document.getElementById('logoutBtn');
    const tabs = document.querySelectorAll('.tab');

    let currentMode = 'preview';
    let lastQuery = '';
    let chatMessages = [
        { role: "system", content: "你是一个专业的 Web 开发助手。请根据用户的需求生成可以直接在浏览器中运行的单 HTML 文件（包含 CSS 和 JS）。请务必将代码放在 ```html ... ``` 代码块中。" }
    ];

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const mode = tab.textContent.toLowerCase();

            if (mode === 'code') {
                currentMode = 'code';
                showCodeView();
            } else if (mode === 'preview') {
                currentMode = 'preview';
                if (lastQuery) {
                    updatePreview();
                } else {
                    showEmptyState();
                }
            }
        });
    });

    async function checkAndLoadDefaultPreview() {
        const userEmail = getCookie('user_email');
        if (!userEmail) return;
        const username = userEmail.split('@')[0];

        try {
            const response = await fetch(`http://localhost:4000/files/${username}`);
            const data = await response.json();

            if (data.files && data.files.length > 0) {
                const indexFile = data.files.find(f => f.name === 'index.html');
                if (indexFile) {
                    lastQuery = indexFile.content;
                    updatePreview();
                } else {
                    showEmptyState();
                }
            } else {
                showEmptyState();
            }
        } catch (error) {
            console.error('Error checking default preview:', error);
            showEmptyState();
        }
    }

    // Load default preview on startup
    checkAndLoadDefaultPreview();

    async function showCodeView() {
        previewContainer.innerHTML = '<div style="padding: 2rem; text-align: center; color: #a1a1aa;">正在加载代码...</div>';
        const userEmail = getCookie('user_email');
        if (!userEmail) return;
        const username = userEmail.split('@')[0];

        try {
            const response = await fetch(`http://localhost:4000/files/${username}`);
            const data = await response.json();
            if (data.files && data.files.length > 0) {
                renderCodeFiles(data.files);
            } else {
                previewContainer.innerHTML = `<div style="padding: 2rem; text-align: center; color: #71717a; height: 100%; background: #1e1e1e; display: flex; align-items: center; justify-content: center;">该目录下暂无文件</div>`;
            }
        } catch (error) {
            previewContainer.innerHTML = `<div style="padding: 2rem; color: #ef4444;">获取代码失败: ${error.message}</div>`;
        }
    }

    function renderCodeFiles(files) {
        previewContainer.innerHTML = '';
        previewContainer.style.display = 'block';
        previewContainer.style.background = '#1e1e1e';
        previewContainer.style.overflow = 'auto';
        previewContainer.style.height = '100%';
        previewContainer.style.alignItems = 'initial';
        previewContainer.style.justifyContent = 'initial';

        const container = document.createElement('div');
        container.style.width = '100%';
        container.style.minHeight = '100%';

        files.forEach(file => {
            const fileSection = document.createElement('div');
            fileSection.style.borderBottom = '1px solid #333';

            const fileHeader = document.createElement('div');
            fileHeader.style.padding = '10px 20px';
            fileHeader.style.background = '#2d2d2d';
            fileHeader.style.color = '#ccc';
            fileHeader.style.fontSize = '0.8rem';
            fileHeader.style.fontFamily = 'monospace';
            fileHeader.textContent = file.name;

            const fileContent = document.createElement('pre');
            fileContent.style.margin = '0';
            fileContent.style.padding = '20px';
            fileContent.style.color = '#d4d4d4';
            fileContent.style.fontSize = '0.85rem';
            fileContent.style.background = '#1e1e1e';
            fileContent.style.whiteSpace = 'pre-wrap';
            fileContent.style.wordBreak = 'break-all';
            fileContent.textContent = file.content;

            fileSection.appendChild(fileHeader);
            fileSection.appendChild(fileContent);
            container.appendChild(fileSection);
        });
        previewContainer.appendChild(container);
    }

    // --- REAL CHAT LOGIC ---
    async function sendMessage() {
        const text = userInput.value.trim();
        if (!text) return;

        addMessage(text, 'user');
        chatMessages.push({ role: "user", content: text });

        userInput.value = '';
        userInput.style.height = 'auto';

        // Show loading state in chat
        const loadingMsg = addMessage("正在处理您的请求", "agent loading");

        // Update status badge
        const statusBadge = document.querySelector('.status-badge span');
        const statusDot = document.querySelector('.status-badge .dot');
        if (statusBadge) statusBadge.textContent = 'Generating...';
        if (statusDot) statusDot.style.background = '#f59e0b'; // Amber

        const userEmail = getCookie('user_email');
        const username = userEmail ? userEmail.split('@')[0] : 'guest';

        try {
            const response = await fetch('http://localhost:4000/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: chatMessages,
                    username: username
                })
            });
            const data = await response.json();

            if (data.error) throw new Error(data.error);

            const aiContent = data.message.content;
            chatMessages.push({ role: "assistant", content: aiContent });

            // Extract code for frontend preview
            const code = extractCode(aiContent);
            if (code) {
                lastQuery = code;
                if (currentMode === 'preview') {
                    updatePreview();
                } else {
                    showCodeView();
                }

                loadingMsg.className = "message agent";
                if (data.finish_reason === 'length') {
                    loadingMsg.textContent = "代码已生成，但由于内容过长被部分截断。建议您输入 '继续' 或尝试更具体的需求。";
                    loadingMsg.style.color = "#f59e0b";
                } else {
                    loadingMsg.textContent = data.file_saved ? "代码已生成并保存至您的目录。预览已刷新。" : "代码已生成，但由于格式原因未能自动保存。";
                }
            } else {
                loadingMsg.className = "message agent";
                loadingMsg.textContent = aiContent;
                if (data.finish_reason === 'length') {
                    loadingMsg.textContent += "\n\n(注意：内容因长度限制未显示完整)";
                }
            }
        } catch (error) {
            console.error("Chat Error:", error);
            loadingMsg.className = "message agent error";
            loadingMsg.textContent = `出错了: ${error.message}`;
            loadingMsg.style.color = "#ef4444";
        } finally {
            // Reset status badge
            if (statusBadge) statusBadge.textContent = 'Ready';
            if (statusDot) statusDot.style.background = '#22c55e'; // Green
        }
    }

    function extractCode(content) {
        const regex = /```html\s+([\s\S]*?)```/i;
        const match = content.match(regex);
        return match ? match[1].trim() : null;
    }

    function updatePreview() {
        if (!lastQuery) return;
        previewContainer.innerHTML = '';
        previewContainer.style.display = 'block';
        previewContainer.style.background = 'white';
        previewContainer.style.padding = '0';
        previewContainer.style.alignItems = 'initial';
        previewContainer.style.justifyContent = 'initial';

        const iframe = document.createElement('iframe');
        iframe.className = 'preview-frame';
        iframe.style.width = '100%';
        iframe.style.height = '100%';
        iframe.style.border = 'none';
        previewContainer.appendChild(iframe);

        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(lastQuery);
        doc.close();
    }

    function addMessage(text, sender) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${sender}`;
        msgDiv.textContent = text;
        chatHistory.appendChild(msgDiv);
        chatHistory.scrollTop = chatHistory.scrollHeight;
        return msgDiv;
    }

    sendBtn.addEventListener('click', sendMessage);
    userInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    logoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        document.cookie = "auth_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
        document.cookie = "user_email=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
        window.location.href = 'index.html';
    });

    userInput.addEventListener('input', () => {
        userInput.style.height = 'auto';
        userInput.style.height = userInput.scrollHeight + 'px';
    });
});
