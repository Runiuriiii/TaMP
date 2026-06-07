import re
from flask import Blueprint, jsonify, request
import requests
from werkzeug.security import check_password_hash, generate_password_hash

auth_bp = Blueprint('auth', __name__)

DB_SERVICE_URL = 'http://192.168.0.16:6000'


def validate_and_clean_data(data):
    """Валидация и очистка строго по спецификации БД (Стр. 1)"""
    # 1. СУБД не допускает пробелов в конце — обрезаем их через .strip()
    name = str(data.get('name', '')).strip()
    surname = str(data.get('surname', '')).strip()
    email = str(data.get('email', '')).strip()
    phone = str(data.get('phone', '')).strip()
    password = data.get('password', '')

    # 2. Проверка ограничений длины и символов (п. "Ограничения")
    # До 50 символов, только латиница, кириллица и дефис
    name_pattern = r'^[A-Za-zА-Яа-яЁё\-]{1,50}$'
    if not re.match(name_pattern, name):
        return None, 'Неверное имя (до 50 симв., без цифр и пробелов)'
    if not re.match(name_pattern, surname):
        return None, 'Неверная фамилия (до 50 симв., без цифр и пробелов)'

    # 3. Валидация почты (разрешены латиница, точка, дефис, подчёркивание)
    email_pattern = r'^[A-Za-z0-9._\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$'
    if not re.match(email_pattern, email) or len(email) > 50:
        return None, 'Неверный формат почты или длина более 50 символов'

    # 4. Номер телефона обязательно начинается с +7 и содержит только цифры
    if not phone.startswith('+7') or not phone[2:].isdigit():
        return None, 'Номер телефона должен начинаться с +7 и содержать только цифры'

    if not password or len(password) < 8:
        return None, 'Пароль должен быть не менее 8 символов'

    # Возвращаем очищенные данные и генерируем хэш
    return {
        'name': name,
        'surname': surname,
        'email': email,
        'phone': phone,
        'password_hash': generate_password_hash(password),
    }, None


# --- РЕГИСТРАЦИЯ ---
@auth_bp.route('/register', methods=['POST'])
def register():
    cleaned_data, error_msg = validate_and_clean_data(request.json)
    if error_msg:
        return jsonify({'error': error_msg}), 400

    try:
        response = requests.post(f"{DB_SERVICE_URL}/api/db/users/register", json=cleaned_data)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Машина БД недоступна: {str(e)}"}), 500


# --- АВТОРИЗАЦИЯ ---
@auth_bp.route('/login', methods=['POST'])
def login():
    data = request.json
    email = str(data.get('email', '')).strip()
    password = data.get('password', '')

    try:
        response = requests.get(f"{DB_SERVICE_URL}/api/db/users/get_hash", params={"email": email})
        user_info = response.json()

        if user_info and check_password_hash(user_info['password_hash'], password):
            return jsonify({
                "status": "success",
                "message": f"Добро пожаловать, {user_info['name']} {user_info['surname']}!",
                "user": {
                    "id": user_info['id_user'],
                    "name": user_info['name'],
                    "surname": user_info['surname'],
                    "role": user_info['role']
                }
            })
        return jsonify({"error": "Неверная почта или пароль"}), 401
    except Exception as e:
        return jsonify({"error": f"Ошибка авторизации: {str(e)}"}), 500


@auth_bp.route('/profile/update', methods=['PATCH'])
def update_profile():
    data = request.get_json(silent=True) or {}
    user_id = data.get('user_id')
    
    if not user_id:
        return jsonify({"error": "ID пользователя не указан"}), 400

    update_data = {"id_user": user_id}
    name_pattern = r"^[A-Za-zА-Яа-яЁё\-]{1,50}$"

    if 'name' in data and data['name']:
        name = str(data['name']).strip()
        if not re.match(name_pattern, name):
            return jsonify({"error": "Имя должно быть до 50 симв. без цифр и пробелов"}), 400
        update_data['name'] = name

    if 'surname' in data and data['surname']:
        surname = str(data['surname']).strip()
        if not re.match(name_pattern, surname):
            return jsonify({"error": "Фамилия должна быть до 50 симв. без цифр и пробелов"}), 400
        update_data['surname'] = surname

    if 'phone' in data and data['phone']:
        phone = str(data['phone']).strip()
        if not phone.startswith('+7') or not phone[2:].isdigit():
            return jsonify({"error": "Номер телефона должен начинаться с +7 и содержать только цифры"}), 400
        update_data['phone'] = phone

    if 'email' in data and data['email']:
        email = str(data['email']).strip()
        email_pattern = r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$"
        if not re.match(email_pattern, email):
            return jsonify({"error": "Некорректный формат Email адреса"}), 400
        update_data['email'] = email

    if len(update_data) == 1:
        return jsonify({"error": "Нет новых данных для обновления"}), 400

    try:
        response = requests.put(f"{DB_SERVICE_URL}/api/db/users/update", json=update_data, timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Сбой при обновлении в БД: {str(e)}"}), 500
