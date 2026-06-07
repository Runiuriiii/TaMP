from flask import Blueprint, jsonify
import requests

catalog_bp = Blueprint('catalog', __name__)

DB_SERVICE_URL = "http://192.168.0.16:6000"

@catalog_bp.route('/products', methods=['GET'])
def get_products():
    try:
        response = requests.get(f"{DB_SERVICE_URL}/api/db/sneakers", timeout=5)
        
        return jsonify(response.json()), response.status_code
    except Exception as e:
        return jsonify({"error": f"Не удалось получить каталог товаров: {str(e)}"}), 500
