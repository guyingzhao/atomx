# AtomX (Atoms Demo)

AtomX 是一个受 atoms.dev 启发的 AI 驱动的交互式 Web 开发平台。它允许用户通过自然语言指令实时生成、预览并保存网页组件。

## 🌟 核心特性

- **AI 智能聊天**：集成智谱 AI GLM 大模型（支持 GLM-5, GLM-4.7-flash），精准理解开发需求。
- **实时代码生成**：自动生成包含 HTML、CSS 和 JavaScript 的单文件组件。
- **即时预览**：双栏布局，左侧输入指令，右侧立即通过 Iframe 渲染生成效果。
- **持久化存储**：为每个用户创建独立工作目录，生成的代码自动保存为 `index.html`。
- **代码查看器**：支持切换到 "Code" 标签页查看生成的源代码。
- **认证系统**：完整的注册/登录流程，基于 JWT 和加密存储。

## 🛠️ 技术栈

- **前端**: Vanilla HTML, CSS, JavaScript (无过度框架依赖).
- **后端**: Python Flask, Flask-CORS.
- **AI SDK**: ZhipuAI Python SDK.
- **数据库**: PostgreSQL (存储用户信息).
- **工具**: Browser-sync (前端实时热更新), Dotenv.

## 🚀 快速开始

### 1. 环境准备

确保你已安装 Python 3.14+ 和 Node.js。

### 2. 获取智谱 API Key

访问 [智谱 AI 开放平台](https://open.bigmodel.cn/) 注册并获取 API Key。

### 3. 配置环境变量

在项目根目录下创建 `.env` 文件并填入以下内容：

```env
DATABASE_URL=postgres://localhost:5432/atoms
PORT=4000
JWT_SECRET=your_secret_key
ZHIPUAI_API_KEY=你的智谱API_KEY
```

### 4. 安装依赖

```bash
# 安装 Python 依赖
source venv/bin/activate
pip install -r requirements.txt

# 安装前端开发依赖
npm install
```

### 5. 启动服务

你可以使用 VS Code 的调试功能（F5）一键启动全部服务，或者手动执行：

```bash
# 启动后端服务
python server.py

# 启动前端服务
npm run start
```

## 📂 项目结构

```text
├── server.py           # Flask 后端核心逻辑
├── index.html          # 首页入口
├── auth.html/js        # 登录注册页面
├── workbench.html/js   # 工作台核心页面
├── style.css           # 全局样式
├── workbench.css       # 工作台专用样式
├── venv/               # Python 虚拟环境
└── username/           # 用户生成的代码目录
```

## 📖 使用指南

1. 注册并登录 AtomX。
2. 在 Workbench 的左侧聊天框输入指令，例如：“帮我生成一个网页贪吃蛇游戏”。
3. 观察 AI 生成代码并自动刷新右侧预览。
4. 点击 "Code" 标签页查看详细源码。
5. 保存代码，AI 会自动保存到 `username` 目录下的 `index.html` 文件中。