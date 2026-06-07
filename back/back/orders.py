from flask import Blueprint, request, jsonify
import requests

orders_bp = Blueprint('orders', __name__)
DB_SERVICE_URL = "http://192.168.0.16:6000"

@orders_bp.route('/create', methods=['POST'])
def create_order():
    data = request.json
    user_id = data.get('user_id')
    items = data.get('items', []) # Список вида [{"sneaker_id": 9, "quantity": 1, "price": 5500}]
    address = data.get('address', '').strip()
    payment_method = data.get('payment_method', 'Карта')

    if not items:
        return jsonify({"error": "Нельзя оформить заказ с пустой корзиной"}), 400
    if not address:
        return jsonify({"error": "Необходимо указать адрес доставки"}), 400
    
    total_price = sum(item['price'] * item['quantity'] for item in items)

    # Формируем пакет данных для СУБД
    order_data = {
        "user_id": user_id,
        "total_price": total_price,
        "step": "в сборке",
        "address": address,
        "payment_method": payment_method,
        "status": "не оплачен",
        "items": items
    }

    try:
        response = requests.post(f"{DB_SERVICE_URL}/api/db/orders/create", json=order_data, timeout=5)
        db_result = response.json()

        # ИНЪЕКЦИЯ ЛОГИКИ ДЛЯ ФРОНТЕНДА
        # Если БД успешно создала заказ (код 200 или 201)
        if response.status_code in [200, 201]:
            if payment_method.lower() == 'наличные':
                db_result['action'] = 'cash_success'
                db_result['message'] = 'Заказ успешно оформлен! Оплата при получении.'
            else:
                db_result['action'] = 'pay_online'

        return jsonify(db_result), response.status_code
        
    except Exception as e:
        return jsonify({"error": f"Сбой при отправке заказа в БД: {str(e)}"}), 500
# --- ИСТОРИЯ ЗАКАЗОВ ПОЛЬЗОВАТЕЛЯ---
@orders_bp.route('/user/<int:user_id>', methods=['GET'])
def get_user_orders(user_id):
    try:
        response = requests.get(f"{DB_SERVICE_URL}/api/db/orders/user/{user_id}", timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Сбой при получении истории заказов: {str(e)}"}), 500

@orders_bp.route('/cancel', methods=['POST'])
def cancel_order():
    data = request.json or {}
    try:
        # Пересылаем запрос на машину СУБД
        response = requests.post(f"{DB_SERVICE_URL}/api/db/orders/cancel", json=data, timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Ошибка связи с СУБД: {str(e)}"}), 500

# --- ИМИТАЦИЯ ОПЛАТЫ ЗАКАЗА ---
@orders_bp.route('/pay', methods=['POST'])
def pay_order():
    data = request.json
    order_id = data.get('id_order')
    
    if not order_id:
        return jsonify({"error": "Не указан ID заказа"}), 400

    try:
        response = requests.post(f"{DB_SERVICE_URL}/api/db/orders/pay", json={"id_order": order_id}, timeout=5)
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Сбой при проведении оплаты: {str(e)}"}), 500


