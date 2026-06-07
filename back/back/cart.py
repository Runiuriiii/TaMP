from flask import Blueprint, request, jsonify
import requests

cart_bp = Blueprint('cart', __name__)

# Временное хранилище корзины в памяти, так как не реализовано в БД
temp_carts = {}

@cart_bp.route('/add', methods=['POST'])
def add_to_cart():
    data = request.json
    user_id = data.get('user_id')
    product_id = data.get('product_id')
    quantity = int(data.get('quantity', 1))
    chosen_size = data.get('size')  # Фронтенд всё равно присылает размер

    if quantity > 50:
        return jsonify({"error": "Превышен лимит заказа (макс. 50 ед. одного товара)"}), 400

    try:
        response = requests.get(f"http://192.168.0.16:6000/api/db/sneakers/{product_id}", timeout=5)
        product_info = response.json()
        
        if not product_info or "error" in product_info:
            return jsonify({"error": "Товар не найден в каталоге"}), 404
            
        stock = int(product_info.get('stock_count', 0))

        if stock == 0:
            return jsonify({"error": "Данного товара нет в наличии на складе"}), 400
            
        # Проверяем общий склад модели (без привязки к конкретному размеру)
        current_in_cart = 0
        if user_id in temp_carts:
            for item in temp_carts[user_id]:
                if item['product_id'] == product_id:
                    current_in_cart = item['quantity']
                    break

        if (quantity + current_in_cart) > stock:
            return jsonify({"error": f"Недостаточно товара на складе. Доступно: {stock} шт., у вас в корзине уже: {current_in_cart} шт."}), 400

        if user_id not in temp_carts:
            temp_carts[user_id] = []
            
        item_found = False
        for item in temp_carts[user_id]:
            # Группируем ТОЛЬКО по product_id
            if item['product_id'] == product_id:
                item['quantity'] += quantity
                item['size'] = chosen_size  # Просто обновляем размер на последний выбранный
                item_found = True
                break
                
        if not item_found:
            temp_carts[user_id].append({
                "product_id": product_id, 
                "quantity": quantity,
                "size": chosen_size  # Сохраняем размер для истории заказа
            })
            
        return jsonify({
            "message": "Товар успешно добавлен в корзину",
            "current_cart": temp_carts[user_id]
        }), 201

    except Exception as e:
        return jsonify({"error": f"Ошибка проверки склада: {str(e)}"}), 500
@cart_bp.route('/<int:user_id>', methods=['GET'])
def view_cart(user_id):
    user_cart = temp_carts.get(user_id, [])
    return jsonify({
        "user_id": user_id,
        "items": user_cart,
        "total_items": len(user_cart)
    })
# --- ИЗМЕНЕНИЕ КОЛИЧЕСТВА ТОВАРА В КОРЗИНЕ ---
@cart_bp.route('/update', methods=['PATCH'])
def update_quantity():
    data = request.json
    user_id = data.get('user_id')
    product_id = data.get('product_id')
    new_quantity = int(data.get('quantity', 1))

    if new_quantity > 50:
        return jsonify({"error": "Превышен лимит заказа (макс. 50 ед.)"}), 400
    if new_quantity < 1:
        return jsonify({"error": "Количество не может быть меньше 1"}), 400

    try:
        response = requests.get(f"http://192.168.0.16:6000/api/db/sneakers/{product_id}", timeout=5)
        product_info = response.json()
        
        if not product_info or "error" in product_info:
            return jsonify({"error": "Товар не найден"}), 404
            
        stock = int(product_info.get('stock_count', 0))

        if new_quantity > stock:
            return jsonify({"error": f"Недостаточно товара. Доступно: {stock} шт."}), 400

        if user_id in temp_carts:
            for item in temp_carts[user_id]:
                if item['product_id'] == product_id:
                    item['quantity'] = new_quantity
                    break

        return jsonify({"message": "Количество успешно обновлено"}), 200

    except Exception as e:
        return jsonify({"error": f"Ошибка проверки склада: {str(e)}"}), 500
        
# --- УДАЛЕНИЕ КОНКРЕТНОГО ТОВАРА ИЗ КОРЗИНЫ ---
@cart_bp.route('/remove/<int:user_id>/<int:product_id>', methods=['DELETE'])
def remove_item(user_id, product_id):
    if user_id in temp_carts:

        temp_carts[user_id] = [item for item in temp_carts[user_id] if item['product_id'] != product_id]
        
    return jsonify({"message": "Товар удален из корзины"}), 200
@cart_bp.route('/clear/<int:user_id>', methods=['DELETE'])
def clear_cart(user_id):
    if user_id in temp_carts:
        temp_carts[user_id] = []
    return jsonify({"message": "Корзина очищена"})


@cart_bp.route('/checkout', methods=['POST'])
def checkout():
    data = request.json
    user_id = data.get('user_id')
    
    user_cart = temp_carts.get(user_id, [])
    if not user_cart:
        return jsonify({"error": "Корзина пуста, оформлять нечего"}), 400

    try:
       
        for item in user_cart:
            product_id = item['product_id']
            qty = item['quantity']
            
            response = requests.get(f"http://192.168.0.16:6000/api/db/sneakers/{product_id}", timeout=5)
            product_info = response.json()
            
            if not product_info or "error" in product_info:
                return jsonify({"error": f"Товар с ID {product_id} не найден в каталоге"}), 404
                
            stock = int(product_info.get('stock_count', 0))
            if qty > stock:
                return jsonify({"error": f"Недостаточно товара на складе. Модель ID {product_id}: требуется {qty} шт, доступно {stock} шт."}), 400


        for item in user_cart:
            product_id = item['product_id']
            qty = item['quantity']
            
            update_response = requests.patch(
                f"http://192.168.0.16:6000/api/db/sneakers/{product_id}/reduce-stock",
                json={"quantity": qty},
                timeout=5
            )
            
            if update_response.status_code != 200:
                return jsonify({"error": f"Ошибка при обновлении остатков товара {product_id} на складе"}), 500

        temp_carts[user_id] = []
        
        return jsonify({"message": "Заказ успешно создан, склад обновлен!"}), 200

    except Exception as e:
        return jsonify({"error": f"Ошибка при оформлении заказа: {str(e)}"}), 500    
