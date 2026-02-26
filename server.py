import os
import re
import json
import logging
import datetime
import bcrypt
import jwt
import psycopg2
from psycopg2.extras import RealDictCursor
from flask import Flask, request, jsonify
from flask_cors import CORS
from dotenv import load_dotenv
from zhipuai import ZhipuAI

load_dotenv()

app = Flask(__name__)
CORS(app)

# Logging configuration
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Database connection


def get_db_connection():
    return psycopg2.connect(os.getenv("DATABASE_URL"), cursor_factory=RealDictCursor)


def generate_jwt(user_id, email):
    payload = {
        'id': user_id,
        'email': email,
        'exp': datetime.datetime.utcnow() + datetime.timedelta(hours=24)
    }
    return jwt.encode(payload, os.getenv("JWT_SECRET"), algorithm='HS256')

# JSON-RPC Handlers


class JsonRpcHandlers:
    @staticmethod
    def ping(params):
        return "pong"

    @staticmethod
    def getProjects(params):
        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM projects ORDER BY created_at DESC")
                projects = cur.fetchall()
                # Convert datetime objects to strings
                for p in projects:
                    if 'created_at' in p and p['created_at']:
                        p['created_at'] = p['created_at'].isoformat()
                return projects
        finally:
            conn.close()

    @staticmethod
    def register(params):
        args = params[0] if params else {}
        email = args.get('email')
        password = args.get('password')

        if not email or not password:
            raise Exception("Email and password are required")

        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM users WHERE email = %s", (email,))
                if cur.fetchone():
                    return {"error": {"code": -32001, "message": "User already exists"}}

                hashed = bcrypt.hashpw(
                    password.encode('utf-8'), bcrypt.gensalt())

                cur.execute(
                    "INSERT INTO users (email, password) VALUES (%s, %s) RETURNING id, email, created_at",
                    (email, hashed.decode('utf-8'))
                )
                user = cur.fetchone()
                conn.commit()

                if user and 'created_at' in user and user['created_at']:
                    user['created_at'] = user['created_at'].isoformat()

                return {"message": "User registered successfully", "user": user}
        except Exception as e:
            conn.rollback()
            raise e
        finally:
            conn.close()

    @staticmethod
    def login(params):
        args = params[0] if params else {}
        email = args.get('email')
        password = args.get('password')

        if not email or not password:
            raise Exception("Email and password are required")

        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM users WHERE email = %s", (email,))
                user = cur.fetchone()

                if not user or not bcrypt.checkpw(password.encode('utf-8'), user['password'].encode('utf-8')):
                    return {"error": {"code": -32002, "message": "Invalid credentials"}}

                token = generate_jwt(user['id'], user['email'])

                return {
                    "token": token,
                    "user": {"id": user['id'], "email": user['email']}
                }
        finally:
            conn.close()


@app.route('/chat', methods=['POST'])
def handle_chat():
    """Chat endpoint that calls ZhipuAI GLM-5 model."""
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid request body"}), 400

    messages = data.get('messages')
    if not messages or not isinstance(messages, list):
        return jsonify({"error": "'messages' field is required and must be a list"}), 400

    model = data.get('model', 'glm-5')
    temperature = data.get('temperature', 0.7)
    max_tokens = data.get('max_tokens', 32768)

    api_key = os.getenv('ZHIPUAI_API_KEY')
    if not api_key:
        logger.error("ZHIPUAI_API_KEY is not set")
        return jsonify({"error": "Server configuration error: ZHIPUAI_API_KEY not set"}), 500

    username = data.get('username')
    if not username:
        return jsonify({"error": "username is required to save content"}), 400

    # Sanitize username for path usage
    safe_username = "".join(
        [c for c in username if c.isalnum() or c in ('-', '_', '.')]).strip()
    user_dir = os.path.join(os.getcwd(), safe_username)
    index_path = os.path.join(user_dir, 'index.html')

    # Prepare context messages
    context_messages = messages.copy()

    # If index.html exists, add it as a system context message
    if os.path.exists(index_path):
        try:
            with open(index_path, 'r', encoding='utf-8') as f:
                current_code = f.read()
            if current_code.strip():
                context_msg = {
                    "role": "system",
                    "content": f"The user currently has the following code in index.html:\n```html\n{current_code}\n```\nWhen generating improvements or new features, please reference or modify this existing code."
                }
                # Insert right after the client-provided system message (if any)
                if context_messages and context_messages[0]['role'] == 'system':
                    context_messages.insert(1, context_msg)
                else:
                    context_messages.insert(0, context_msg)
        except Exception as e:
            logger.warning(f"Failed to read index.html for context: {str(e)}")

    try:
        client = ZhipuAI(api_key=api_key)
        response = client.chat.completions.create(
            model=model,
            messages=context_messages,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        choice = response.choices[0]
        ai_content = choice.message.content

        # Extract code and save to user directory
        code_match = re.search(
            r'```html\s+([\s\S]*?)```', ai_content, re.IGNORECASE)
        file_saved = False
        if code_match:
            code = code_match.group(1).strip()
            # Sanitize username
            safe_username = "".join(
                [c for c in username if c.isalnum() or c in ('-', '_', '.')]).strip()
            user_dir = os.path.join(os.getcwd(), safe_username)
            if not os.path.exists(user_dir):
                os.makedirs(user_dir)

            file_path = os.path.join(user_dir, 'index.html')
            with open(file_path, 'w', encoding='utf-8') as f:
                f.write(code)
            file_saved = True
            logger.info(f"Automatically saved code to {file_path}")

        return jsonify({
            "id": response.id,
            "model": response.model,
            "message": {
                "role": choice.message.role,
                "content": ai_content,
            },
            "finish_reason": choice.finish_reason,
            "usage": {
                "prompt_tokens": response.usage.prompt_tokens,
                "completion_tokens": response.usage.completion_tokens,
                "total_tokens": response.usage.total_tokens,
            },
            "file_saved": file_saved
        })
    except Exception as e:
        logger.error(f"Chat API error: {str(e)}")
        return jsonify({"error": str(e)}), 500


@app.route('/files/<username>', methods=['GET'])
def get_user_files(username):
    """
    Get all files and their contents in the user's directory.
    If the directory doesn't exist, create it.
    """
    # Sanitize username to prevent path traversal
    safe_username = "".join(
        [c for c in username if c.isalnum() or c in ('-', '_', '.')]).strip()
    if not safe_username:
        return jsonify({"error": "Invalid username"}), 400

    user_dir = os.path.join(os.getcwd(), safe_username)

    if not os.path.exists(user_dir):
        try:
            os.makedirs(user_dir)
            logger.info(f"Created directory for user: {safe_username}")
        except Exception as e:
            logger.error(f"Error creating directory: {str(e)}")
            return jsonify({"error": f"Failed to create user directory: {str(e)}"}), 500

    files_content = []
    try:
        for filename in os.listdir(user_dir):
            file_path = os.path.join(user_dir, filename)
            if os.path.isfile(file_path):
                try:
                    with open(file_path, 'r', encoding='utf-8') as f:
                        content = f.read()
                    files_content.append({
                        "name": filename,
                        "content": content
                    })
                except Exception as e:
                    logger.warning(f"Could not read file {filename}: {str(e)}")
                    files_content.append({
                        "name": filename,
                        "content": f"Error reading file: {str(e)}"
                    })

        return jsonify({
            "username": safe_username,
            "files": files_content
        })
    except Exception as e:
        logger.error(f"Error listing files: {str(e)}")
        return jsonify({"error": str(e)}), 500


@app.route('/files/<username>/write', methods=['POST'])
def write_user_file(username):
    """
    Write a specific file into the user's directory.
    """
    safe_username = "".join(
        [c for c in username if c.isalnum() or c in ('-', '_', '.')]).strip()
    if not safe_username:
        return jsonify({"error": "Invalid username"}), 400

    data = request.get_json()
    if not data or 'filename' not in data or 'content' not in data:
        return jsonify({"error": "Missing filename or content"}), 400

    filename = data['filename']
    content = data['content']

    # Basic filename sanitization
    filename = "".join([c for c in filename if c.isalnum()
                       or c in ('.', '-', '_')]).strip()

    user_dir = os.path.join(os.getcwd(), safe_username)
    if not os.path.exists(user_dir):
        os.makedirs(user_dir)

    file_path = os.path.join(user_dir, filename)
    try:
        with open(file_path, 'w', encoding='utf-8') as f:
            f.write(content)
        return jsonify({"message": f"File {filename} written successfully"})
    except Exception as e:
        logger.error(f"Error writing file: {str(e)}")
        return jsonify({"error": str(e)}), 500


@app.route('/', methods=['POST'])
def handle_rpc():
    data = request.get_json()
    if not data or data.get('jsonrpc') != '2.0':
        return jsonify({"jsonrpc": "2.0", "error": {"code": -32600, "message": "Invalid Request"}, "id": None}), 400

    method_name = data.get('method')
    params = data.get('params', [])
    rpc_id = data.get('id')

    handler = getattr(JsonRpcHandlers, method_name, None)

    if not handler:
        return jsonify({
            "jsonrpc": "2.0",
            "error": {"code": -32601, "message": "Method not found"},
            "id": rpc_id
        }), 404

    try:
        result = handler(params)

        # Check if handler returned a custom error structure
        if isinstance(result, dict) and "error" in result:
            return jsonify({
                "jsonrpc": "2.0",
                "error": result["error"],
                "id": rpc_id
            })

        return jsonify({
            "jsonrpc": "2.0",
            "result": result,
            "id": rpc_id
        })
    except Exception as e:
        logger.error(f"RPC Error in {method_name}: {str(e)}")
        return jsonify({
            "jsonrpc": "2.0",
            "error": {"code": -32603, "message": str(e) or "Internal error"},
            "id": rpc_id
        }), 500


if __name__ == '__main__':
    port = int(os.getenv("PORT", 4000))
    app.run(host='0.0.0.0', port=port)
