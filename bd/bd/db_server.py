import sqlite3
from flask import Flask, jsonify, request
import re
import os

app = Flask(__name__)
DB_PATH = '/home/vboxuser/db_service/Rossiki-4.db'


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.create_function("REGEXP", 2, lambda expr, item: re.search(expr, str(item)) is not None)
    conn.execute('PRAGMA foreign_keys = ON;')
    return conn


# --- КАТАЛОГ ---
@app.route('/api/db/sneakers', methods=['GET'])
def get_sneakers():
    try:

        conn = get_db()

        conn.row_factory = sqlite3.Row 
        cur = conn.cursor()
        
        cur.execute('SELECT * FROM sneakers')
        rows = cur.fetchall()
        conn.close()
        
        products = []
        for row in rows:
            p = dict(row)
            
            raw_val = p.get('image_url') or p.get('Image_url') or row[7]
            
            p['image_url'] = str(raw_val)
            
            products.append(p)
            
        return jsonify(products), 200
        
    except Exception as e:
        return jsonify({"error_db_service": f"Ошибка на СУБД: {str(e)}"}), 500

# --- ПОЛЬЗОВАТЕЛИ ---
@app.route('/api/db/users/register', methods=['POST'])
def add_user():
    data = request.json
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            'INSERT INTO users (name, surname, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
            (
                data['name'],
                data['surname'],
                data['email'],
                data['phone'],
                data['password_hash'],
                data.get('role', 'user'),
            ),
        )
        conn.commit()
        return jsonify({'status': 'success', 'user_id': cur.lastrowid}), 201
    except sqlite3.IntegrityError:
        return jsonify({'error': 'Email уже зарегистрирован'}), 400
    finally:
        conn.close()


@app.route('/api/db/users/get_hash', methods=['GET'])
def get_user_hash():
    email = request.args.get('email')
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        'SELECT id_user, name, surname, password_hash, role FROM users WHERE email = ?',
        (email,),
    )
    row = cur.fetchone()
    conn.close()
    return jsonify(dict(row) if row else None)


@app.route('/api/db/orders/create', methods=['POST'])
def create_order():
    data = request.json
    conn = get_db()
    cur = conn.cursor()
    try:
        for item in data['items']:
            cur.execute('SELECT stock_count, name FROM sneakers WHERE id_sneakers = ?', (item['sneaker_id'],))
            row = cur.fetchone()
            if not row:
                return jsonify({"error": f"Товар ID {item['sneaker_id']} не найден в каталоге"}), 404
            
            stock_count, sneaker_name = row[0], row[1]
            if stock_count < item['quantity']:
                return jsonify({"error": f"Недостаточно товара '{sneaker_name}' на складе! Осталось: {stock_count} шт."}), 400

        cur.execute(
            'INSERT INTO orders (user_id, total_price, step, address, payment_method, status) VALUES (?, ?, ?, ?, ?, ?)',
            (
                data['user_id'],
                data['total_price'],
                data.get('step', 'в сборке'),
                data['address'],
                data['payment_method'],
                data['status']
            )
        )
        order_id = cur.lastrowid

        for item in data['items']:
            cur.execute(
                'INSERT INTO order_items (order_id, sneaker_id, quantity, price_at_time) VALUES (?, ?, ?, ?)',
                (order_id, item['sneaker_id'], item['quantity'], item['price'])
            )
            
            cur.execute('''
                UPDATE sneakers 
                SET stock_count = stock_count - ? 
                WHERE id_sneakers = ?
            ''', (item['quantity'], item['sneaker_id']))

        conn.commit()
        return jsonify({'status': 'success', 'order_id': order_id}), 201
        
    except Exception as e:
        conn.rollback()
        return jsonify({'error': str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/orders/pay', methods=['POST'])
def db_pay_order():
    data = request.json
    order_id = data.get('id_order')
    
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('SELECT status FROM orders WHERE id_order = ? OR user_id = ?', (order_id, order_id))
        row = cur.fetchone()
        
        if not row:
            return jsonify({"error": "Заказ не найден"}), 404
        
        current_status = str(row[0]).lower()
        if current_status == 'оплачен':
            return jsonify({"error": "Этот заказ уже был оплачен ранее"}), 400
      
        cur.execute("UPDATE orders SET status = 'оплачен' WHERE id_order = ?", (order_id,))
        
        conn.commit()
        return jsonify({"status": "success", "message": "Заказ успешно оплачен!"}), 200
    except Exception as e:
        conn.rollback() 
        print(f"Ошибка при оплате: {str(e)}") 
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/sneakers/add', methods=['POST'])
def db_add_sneaker():
    data = request.json
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            'INSERT INTO sneakers (brand, name, price, size, stock_count, gender, description, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            (
                data['brand'],
                data['name'],
                data['price'],
                data['size'],
                data['stock_count'],
                data['gender'],
                data['description'],
                data['image_url'],
            ),
        )
        conn.commit()
        return jsonify({'status': 'success', 'id_sneakers': cur.lastrowid}), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/users/update', methods=['PUT'])
def db_update_user():
    data = request.get_json(silent=True) or {}
    user_id = data.get('id_user')
    
    if not user_id:
        return jsonify({"error": "id_user обязателен"}), 400

    fields_to_update = []
    values = []

    if 'name' in data:
        fields_to_update.append("name = ?")
        values.append(data['name'])
    if 'surname' in data:
        fields_to_update.append("surname = ?")
        values.append(data['surname'])
    if 'phone' in data:
        fields_to_update.append("phone = ?")
        values.append(data['phone'])
    if 'email' in data:
        fields_to_update.append("email = ?")
        values.append(data['email'])

    if not fields_to_update:
        return jsonify({"message": "Нет данных для обновления в БД"}), 200

    values.append(user_id)
    
    sql_query = f"UPDATE users SET {', '.join(fields_to_update)} WHERE id_user = ?"
    
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(sql_query, tuple(values))
        conn.commit()
        return jsonify({"status": "success"}), 200
    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()
        
@app.route('/api/db/orders/user/<int:user_id>', methods=['GET'])
def db_get_user_orders(user_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('''
            SELECT id_order, total_price, step, address, payment_method, status, created_at 
            FROM orders 
            WHERE user_id = ?
            ORDER BY created_at DESC
        ''', (user_id,))
        orders = [dict(row) for row in cur.fetchall()]

        for order in orders:
            cur.execute('''
                SELECT oi.quantity, oi.price_at_time, s.brand, s.name 
                FROM order_items oi
                JOIN sneakers s ON oi.sneaker_id = s.id_sneakers
                WHERE oi.order_id = ?
            ''', (order['id_order'],))
            order['items'] = [dict(row) for row in cur.fetchall()]

        return jsonify(orders)
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()



@app.route('/api/db/admin/users', methods=['GET'])
def db_get_all_users():
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('SELECT id_user, name, surname, email, phone, role FROM users ORDER BY id_user ASC')
        rows = cur.fetchall()
        return jsonify([dict(r) for r in rows])
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/admin/users/<int:user_id>', methods=['GET'])
def db_get_single_user(user_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('SELECT id_user, name, surname, email, phone, role FROM users WHERE id_user = ?', (user_id,))
        row = cur.fetchone()
        
        if row:
            return jsonify(dict(row)), 200
        else:
            return jsonify({"error": "Пользователь не найден в БД"}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/admin/users/update', methods=['PUT'])
def db_admin_update_user():
    data = request.json
    user_id = data.get('id_user')
    conn = get_db()
    cur = conn.cursor()
    try:
        if data.get('password_hash'):
            cur.execute('''
                UPDATE users 
                SET name = ?, surname = ?, phone = ?, role = ?, password_hash = ? 
                WHERE id_user = ?
            ''', (data['name'], data['surname'], data['phone'], data['role'], data['password_hash'], user_id))
        else:
            cur.execute('''
                UPDATE users 
                SET name = ?, surname = ?, phone = ?, role = ? 
                WHERE id_user = ?
            ''', (data['name'], data['surname'], data['phone'], data['role'], user_id))
        
        conn.commit()
        return jsonify({"status": "success", "message": "Данные пользователя успешно изменены администратором"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


@app.route('/api/db/admin/orders/step', methods=['PUT'])
def db_admin_update_order_step():
    data = request.get_json(silent=True) or {}
    order_id = data.get('id_order')
    step = data.get('step')
    
    if not order_id or not step:
        return jsonify({"error": "id_order и step обязательны"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('UPDATE orders SET step = ? WHERE id_order = ?', (step, order_id))
        conn.commit()
        return jsonify({"status": "success", "message": "Статус успешно обновлен в базе данных"}), 200
    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/admin/orders/<int:order_id>', methods=['DELETE'])
def db_admin_delete_order(order_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('SELECT step FROM orders WHERE id_order = ?', (order_id,))
        row = cur.fetchone()
        
        if not row:
            return jsonify({"error": "Заказ не найден (возможно, уже удален)"}), 404
            
        current_step = str(row[0]).lower().strip()
        if current_step == 'завершён':
            return jsonify({"error": "Запрещено удалять завершенные заказы! Они должны оставаться в истории."}), 400

        cur.execute('DELETE FROM order_items WHERE order_id = ?', (order_id,))
        
        cur.execute('DELETE FROM orders WHERE id_order = ?', (order_id,))
        
        conn.commit()
        return jsonify({"status": "success", "message": "Заказ успешно удален из БД"}), 200
        
    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()
        
@app.route('/api/db/orders/cancel', methods=['POST'])
def db_cancel_order():
    data = request.json or {}
    order_id = data.get('id_order')
    
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('SELECT step FROM orders WHERE id_order = ?', (order_id,))
        row = cur.fetchone()
        
        if not row:
            return jsonify({"error": "Заказ не найден (возможно, уже удален)"}), 404
            
        current_step = str(row[0]).lower().strip()
        
        if current_step == 'завершен':
            return jsonify({"error": "Нельзя отменить и удалить уже завершенный заказ"}), 400

        cur.execute('SELECT sneaker_id, quantity FROM order_items WHERE order_id = ?', (order_id,))
        items = cur.fetchall()
        
        for item in items:
            sneaker_id = item[0]
            quantity = item[1]
            
            cur.execute('''
                UPDATE sneakers 
                SET stock_count = stock_count + ? 
                WHERE id_sneakers = ?
            ''', (quantity, sneaker_id))
            
        cur.execute('DELETE FROM order_items WHERE order_id = ?', (order_id,))
        
        cur.execute('DELETE FROM orders WHERE id_order = ?', (order_id,))
        
        conn.commit()
        return jsonify({"status": "success", "message": "Заказ успешно отменен и удален из БД, товары возвращены на склад"}), 200
        
    except Exception as e:
        conn.rollback()
        print(f"Ошибка при удалении заказа: {str(e)}")
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/admin/products/list', methods=['GET'])
def db_admin_get_products():
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('SELECT id_sneakers, brand, name, price, size, stock_count, gender, description, image_url FROM sneakers')
        rows = cur.fetchall()
        return jsonify([dict(row) for row in rows]), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/admin/products/update', methods=['PUT'])
def db_admin_update_product():
    data = request.get_json(silent=True) or {}
    sneaker_id = data.get('id_sneakers')
    
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('''
            UPDATE sneakers 
            SET brand = ?, name = ?, price = ?, size = ?, stock_count = ?, gender = ?, description = ? 
            WHERE id_sneakers = ?
        ''', (
            data.get('brand'), 
            data.get('name'), 
            data.get('price'), 
            data.get('size'), 
            data.get('stock_count'), 
            data.get('gender'), 
            data.get('description'), 
            sneaker_id
        ))
        conn.commit()
        return jsonify({"status": "success", "message": "Модель успешно обновлена"}), 200
    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/admin/products/<int:id_sneakers>', methods=['DELETE'])
def db_admin_delete_product(id_sneakers):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("PRAGMA foreign_keys = ON;")
        
        cur.execute('DELETE FROM sneakers WHERE id_sneakers = ?', (id_sneakers,))
        conn.commit()
        
        return jsonify({"status": "success", "message": "Товар успешно удален"}), 200
    except Exception as e:
        conn.rollback()
        error_text = str(e)
        if "FOREIGN KEY" in error_text:
            error_text = "Нельзя удалить товар: он находится в заказах или корзине у покупателей."
        return jsonify({"error": error_text}), 400
    finally:
        conn.close()
        
@app.route('/api/db/sneakers/update', methods=['PUT'])
def db_update_sneaker():
    data = request.json
    sneaker_id = data.get('id_sneakers')
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('''
            UPDATE sneakers 
            SET brand = ?, name = ?, price = ?, size = ?, stock_count = ?, gender = ?, description = ?, image_url = ?
            WHERE id_sneakers = ?
        ''', (data['brand'], data['name'], data['price'], data['size'], data['stock_count'], data['gender'], data['description'], data['image_url'], sneaker_id))
        
        conn.commit()
        return jsonify({"status": "success", "message": "Товар в базе данных успешно обновлен"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()
        
@app.route('/api/db/admin/users/delete/<int:user_id>', methods=['DELETE'])
def db_admin_delete_user(user_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('DELETE FROM users WHERE id_user = ?', (user_id,))
        conn.commit()
        return jsonify({"status": "success", "message": f"Пользователь с ID {user_id} удален из БД"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

@app.route('/api/db/sneakers/<int:product_id>/reduce-stock', methods=['PATCH'])
def reduce_stock(product_id):
    data = request.json
    quantity_to_reduce = int(data.get('quantity', 0))
    
    if quantity_to_reduce <= 0:
        return jsonify({"error": "Некорректное количество для списания"}), 400
        
    conn = sqlite3.connect('instance/database.db') 
    cursor = conn.cursor()
    
    try:
        cursor.execute("""
            UPDATE sneakers 
            SET stock_count = stock_count - ? 
            WHERE id_sneakers = ? AND stock_count >= ?
        """, (quantity_to_reduce, product_id, quantity_to_reduce))
        
        
        if cursor.rowcount == 0:
            conn.rollback()
            return jsonify({"error": "Не удалось списать товар. Возможно, недостаточно остатков."}), 400
            
        conn.commit()
        return jsonify({"message": "Остатки на складе успешно обновлены"}), 200
        
    except Exception as e:
        conn.rollback()
        return jsonify({"error": f"Ошибка БД: {str(e)}"}), 500
    finally:
        conn.close()

@app.route('/api/db/sneakers/<int:product_id>', methods=['GET'])
def db_get_single_sneaker(product_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute('SELECT * FROM sneakers WHERE id_sneakers = ?', (product_id,))
        row = cur.fetchone()
        if row:
            return jsonify(dict(row))
        return jsonify({"error": "Товар не найден в базе данных"}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=6000)

