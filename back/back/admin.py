import os
from flask import Blueprint, jsonify, request
import requests
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash
from PIL import Image, ImageOps

admin_bp = Blueprint('admin', __name__)
DB_SERVICE_URL = "http://192.168.0.16:6000"

UPLOAD_FOLDER = os.path.join(os.path.expanduser('~'), 'rossiki_back', 'static', 'uploads')
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'webp'}

# Настройки ограничений для изображения
MAX_FILE_SIZE = 3 * 1024 * 1024  # 3 Мб
REQUIRED_WIDTH = 400
REQUIRED_HEIGHT = 400

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

@admin_bp.route('/products/add', methods=['POST'])
def add_product_with_image():
    if request.content_length and request.content_length > MAX_FILE_SIZE:
        return jsonify({"error": "Файл слишком большой. Максимальный размер: 3 МБ"}), 400

    form_data = request.form
    required = ['brand', 'name', 'price', 'size', 'stock_count', 'gender', 'description']
    if not all(k in form_data for k in required):
        return jsonify({"error": "Пропущены обязательные текстовые поля карточки"}), 400

    if 'image' not in request.files:
        return jsonify({"error": "Файл изображения (field 'image') не найден"}), 400

    file = request.files['image']
    if file.filename == '':
        return jsonify({"error": "Файл не выбран"}), 400

    if file and allowed_file(file.filename):
        try:
            img = Image.open(file.stream)
            
            # Изменение разрешения под 400х400
            img_resized = ImageOps.fit(img, (REQUIRED_WIDTH, REQUIRED_HEIGHT), Image.Resampling.LANCZOS)
            
            filename = secure_filename(file.filename)
            file_path = os.path.join(UPLOAD_FOLDER, filename)
            
            # Сохранение уже изменённого изображения до 400х400 на диск Бэка
            img_resized.save(file_path, quality=90)
            
            image_url = f'/static/uploads/{filename}'
            
        except Exception as e:
            return jsonify({"error": f"Ошибка обработки графического файла: {str(e)}"}), 400
    else:
        return jsonify({"error": "Недопустимый формат файла. Разрешены: png, jpg, jpeg, webp"}), 400

    # 2. Пакет для отправки на RossikiDB
    product_data = {
        "brand": form_data['brand'],
        "name": form_data['name'],
        "price": int(form_data['price']),
        "size": form_data['size'],
        "stock_count": int(form_data['stock_count']),
        "gender": form_data['gender'],
        "description": form_data['description'],
        "image_url": image_url
    }

    try:
        response = requests.post(f"{DB_SERVICE_URL}/api/db/sneakers/add", json=product_data, timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Сбой при отправке товара в СУБД: {str(e)}"}), 500

# --- ПРОСМОТР СПИСКА ПОЛЬЗОВАТЕЛЕЙ ---
@admin_bp.route('/users/list', methods=['GET'])
def list_users():
    try:
        # Запрашиваем полный список пользователей у машины RossikiDB
        response = requests.get(f"{DB_SERVICE_URL}/api/db/admin/users", timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Сбой при получении списка пользователей: {str(e)}"}), 500

@admin_bp.route('/users/update', methods=['PUT'])
def admin_update_user():
    data = request.get_json()
    print(f"--> БЭКЕНД ПОЛУЧИЛ ОТ ФРОНТЕНДА СЛЕДУЮЩИЕ ДАННЫЕ: {data}")
    user_id = data.get('user_id')
    requester_role = data.get('requester_role')

    if requester_role != 'admin':
        return jsonify({"error": "Нет прав доступа"}), 403

    if not user_id:
        return jsonify({"error": "Не указан ID пользователя"}), 400

    name = str(data.get('name', '')).strip()
    surname = str(data.get('surname', '')).strip()
    phone = str(data.get('phone', '')).strip()
    email = str(data.get('email', '')).strip()
    try:
        user_check = requests.get(
            f"{DB_SERVICE_URL}/api/db/admin/users/{user_id}",
            timeout=5
        )
        
        if user_check.status_code != 200:
            return jsonify({"error": f"База данных вернула код {user_check.status_code}"}), 400
            
        user_response = user_check.json()
     
        if isinstance(user_response, list):
            user_data = user_response[0] if len(user_response) > 0 else {}
        elif isinstance(user_response, dict) and "user" in user_response:
            user_data = user_response["user"]
        else:
            user_data = user_response

    except Exception as e:
       
        print(f"КРИТИЧЕСКАЯ ОШИБКА СВЯЗИ С БД: {str(e)}") 
        return jsonify({"error": f"Ошибка проверки пользователя на стороне БД: {str(e)}"}), 500

    if user_data.get("role") == "admin":
        return jsonify({"error": "Нельзя изменять других администраторов"}), 403

    update_packet = {
        "id_user": int(user_id),
        "name": name,
        "surname": surname,
        "phone": phone,
        "email": email,
        "role": "user"
    }

    try:
        response = requests.put(
            f"{DB_SERVICE_URL}/api/db/admin/users/update",
            json=update_packet,
            timeout=5
        )
        return jsonify(response.json()), response.status_code

    except Exception as e:
        return jsonify({"error": f"Сбой админки при сохранении в БД: {str(e)}"}), 500

@admin_bp.route('/products/edit/<int:product_id>', methods=['PUT'])
def edit_product_with_image(product_id):
    if request.content_length and request.content_length > MAX_FILE_SIZE:
        return jsonify({"error": "Файл слишком большой. Максимальный размер: 3 МБ"}), 400

    form_data = request.form
    required = ['brand', 'name', 'price', 'size', 'stock_count', 'gender', 'description']
    if not all(k in form_data for k in required):
        return jsonify({"error": "Пропущены обязательные текстовые поля для обновления карточки"}), 400

    if 'image' not in request.files:
        return jsonify({"error": "Файл изображения (field 'image') не найден"}), 400

    file = request.files['image']
    if file.filename == '':
        return jsonify({"error": "Файл не выбран"}), 400

    if file and allowed_file(file.filename):
        try:
            img = Image.open(file.stream)
            img_resized = ImageOps.fit(img, (REQUIRED_WIDTH, REQUIRED_HEIGHT), Image.Resampling.LANCZOS)
            
            filename = secure_filename(file.filename)
            file_path = os.path.join(UPLOAD_FOLDER, filename)
            img_resized.save(file_path, quality=90)
            
            image_url = f'/static/uploads/{filename}'
            
        except Exception as e:
            return jsonify({"error": f"Ошибка обработки графического файла: {str(e)}"}), 400
    else:
        return jsonify({"error": "Недопустимый формат файла"}), 400

    product_data = {
        "id_sneakers": product_id,
        "brand": form_data['brand'],
        "name": form_data['name'],
        "price": int(form_data['price']),
        "size": form_data['size'],
        "stock_count": int(form_data['stock_count']),
        "gender": form_data['gender'],
        "description": form_data['description'],
        "image_url": image_url
    }

    try:
        response = requests.put(f"{DB_SERVICE_URL}/api/db/sneakers/update", json=product_data, timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Сбой админки при обновлении товара: {str(e)}"}), 500

@admin_bp.route('/users/delete/<int:user_id>', methods=['DELETE'])
def admin_delete_user(user_id):
    try:
        response = requests.delete(f"{DB_SERVICE_URL}/api/db/admin/users/delete/{user_id}", timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Сбой админки при удалении пользователя: {str(e)}"}), 500


@admin_bp.route('/orders/step', methods=['PATCH'])
def admin_update_step():
    data = request.get_json(silent=True) or {}
    try:
        response = requests.put(f"{DB_SERVICE_URL}/api/db/admin/orders/step", json=data, timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Ошибка связи с СУБД: {str(e)}"}), 500

@admin_bp.route('/orders/delete/<int:order_id>', methods=['DELETE'])
def admin_delete_order(order_id):
    try:
        response = requests.delete(f"{DB_SERVICE_URL}/api/db/admin/orders/{order_id}", timeout=5)
        
        try:
            db_data = response.json()
        except ValueError:
            db_data = {"error": f"СУБД вернула некорректный ответ (Код {response.status_code})"}
            
        return jsonify(db_data), response.status_code
    except Exception as e:
        return jsonify({"error": f"Ошибка связи с СУБД: {str(e)}"}), 500


@admin_bp.route('/products/list', methods=['GET'])
def admin_products_list():
    try:
        response = requests.get(f"{DB_SERVICE_URL}/api/db/admin/products/list", timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@admin_bp.route('/products/update', methods=['PUT'])
def admin_update_product():
    data = request.get_json(silent=True) or {}
    try:
        response = requests.put(f"{DB_SERVICE_URL}/api/db/admin/products/update", json=data, timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@admin_bp.route('/products/delete/<int:sneaker_id>', methods=['DELETE'])
def admin_delete_product(sneaker_id):
    try:
        url = f"{DB_SERVICE_URL}/api/db/admin/products/{sneaker_id}"
        response = requests.delete(url, timeout=5)
        
        try:
            return jsonify(response.json()), response.status_code
        except ValueError:
            return jsonify({"error": "СУБД вернула пустой или некорректный ответ"}), response.status_code
            
    except requests.exceptions.RequestException as e:
        print(f"Ошибка запроса к СУБД: {e}")
        return jsonify({"error": f"Нет связи с машиной СУБД: {str(e)}"}), 500
    except Exception as e:
        return jsonify({"error": str(e)}), 500
