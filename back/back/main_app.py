from flask import Flask, jsonify
from flask_cors import CORS
from auth import auth_bp
from catalog import catalog_bp
from admin import admin_bp
from cart import cart_bp
from orders import orders_bp

app = Flask(__name__)
CORS(app)
app.json.ensure_ascii = False


# Регистрируем модули с соответствующими префиксами
app.register_blueprint(auth_bp, url_prefix='/api/auth')
app.register_blueprint(catalog_bp, url_prefix='/api')
app.register_blueprint(admin_bp, url_prefix='/api/admin')
app.register_blueprint(cart_bp, url_prefix='/api/cart')
app.register_blueprint(orders_bp, url_prefix='/api/orders')

# Базовый маршрут для проверки работоспособности сервера
@app.route('/')
def index():
    return jsonify({
        "project": "Rossiki Sneakers Shop",
        "status": "Online",
        "version": "1.0.0",
        "description": "Backend is modular and running"
    })

# Обработка ошибки 404 (если путь не найден)
@app.errorhandler(404)
def not_found(e):
    return jsonify({"error": "Endpoint not found"}), 404

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
