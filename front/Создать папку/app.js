const BACKEND_URL = `http://192.168.0.20:5000`;

let catalogCache = []; 
let currentGenderFilter = 'все';

// 
// 1. СИСТЕМА НАВИГАЦИИ 
// 
function switchScreen(screenId) {

    document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));

    document.getElementById(screenId).classList.remove('hidden');

    document.querySelectorAll('nav a').forEach(a => a.classList.remove('active'));
    
    const linkMap = {
        'catalog-screen': 'nav-catalog',
        'cart-screen': 'nav-cart',
        'profile-screen': 'nav-profile',
        'admin-screen': 'nav-admin',
        'auth-screen': 'nav-auth'
    };
    if (linkMap[screenId]) {
        document.getElementById(linkMap[screenId]).classList.add('active');
    }

    if (screenId === 'catalog-screen') loadCatalog();
    if (screenId === 'cart-screen') loadCartFromServer();
    if (screenId === 'profile-screen') { loadProfileData(); loadOrdersHistory(); }
    if (screenId === 'admin-screen') { adminLoadUsers(); }
    if (screenId === 'admin-screen') { adminLoadProducts(); }
}

function updateNavigationUI() {
    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    
    if (user) {
        document.querySelectorAll('.auth-only').forEach(el => el.classList.remove('hidden'));
        document.getElementById('nav-auth').classList.add('hidden');
        
        // Если администратор
if (user.role === 'admin') {
    document.querySelectorAll('.admin-only').forEach(el => el.classList.remove('hidden'));
}  else {
            document.querySelectorAll('.admin-only').forEach(el => el.classList.add('hidden'));
        }
    } else {
        // Гость
        document.querySelectorAll('.auth-only').forEach(el => el.classList.add('hidden'));
        document.querySelectorAll('.admin-only').forEach(el => el.classList.add('hidden'));
        document.getElementById('nav-auth').classList.remove('hidden');
    }
}

// 
// 2. КАТАЛОГ И ФИЛЬТРАЦИЯ (Модуль catalog.py)
// 
async function loadCatalog() {
    try {
        const response = await fetch(`${BACKEND_URL}/api/products`); 
        if (!response.ok) throw new Error('Не удалось загрузить данные товаров');
        
        const allProducts = await response.json();
        
        // ФИЛЬТРАЦИЯ: Оставляем только те модели, которые физически есть на складе
        catalogCache = allProducts.filter(p => p.stock_count > 0);
        
        renderCatalog(catalogCache);
    } catch (err) {
        document.getElementById('catalog-grid').innerHTML = `<p style="color:red; text-align:center;">Ошибка подключения к бэкенду: ${err.message}</p>`;
    }
}

function renderCatalog(products) {
    const grid = document.getElementById('catalog-grid');
    grid.innerHTML = '';

    if (products.length === 0) {
        grid.innerHTML = '<p class="loading">Товары не найдены</p>';
        return;
    }

    products.forEach(p => {
        const card = document.createElement('div');
        card.className = 'product-card';
        const fullImgUrl = `${BACKEND_URL}${p.image_url}`; 

        card.innerHTML = `
            <div onclick="openProductModal(${p.id_sneakers})" style="cursor:pointer;">
                <span class="brand">${p.brand}</span>
                <h3>${p.name}</h3>
                <span class="gender-tag">${p.gender}</span>
            </div>
            <img src="${fullImgUrl}" alt="${p.name}" onclick="openProductModal(${p.id_sneakers})" style="cursor:pointer;">
            <div>
                <p class="size">Размеры: ${p.size}</p>
                <p class="price">${p.price} руб.</p>
                <button class="btn-primary" style="width:100%" onclick="openProductModal(${p.id_sneakers})">Посмотреть модель</button>
            </div>
        `;
        grid.appendChild(card);
    });
}

function openProductModal(productId) {
    const product = catalogCache.find(p => p.id_sneakers === productId);
    if (!product) {
        console.error(`Товар с id ${productId} не найден в кэше!`);
        return;
    }

    selectedSize = null; 

    document.getElementById('modal-product-img').src = `${BACKEND_URL}${product.image_url}`;
    document.getElementById('modal-product-brand').innerText = product.brand;
    document.getElementById('modal-product-name').innerText = product.name;
    document.getElementById('modal-product-gender').innerText = product.gender;

    document.getElementById('modal-product-desc').innerText = product.description || "Описание модели отсутствует.";
    document.getElementById('modal-product-price').innerText = `${product.price} руб.`;

    const sizesContainer = document.getElementById('modal-sizes-container');
    sizesContainer.innerHTML = '';

    const sizesStr = product.size ? product.size.toString() : '';

    const sizesArray = sizesStr ? sizesStr.split(',').map(s => s.trim()).filter(Boolean) : [];

    sizesArray.forEach(size => {
        const sizeBtn = document.createElement('button');
        sizeBtn.className = 'btn-size-select';
        sizeBtn.innerText = size;
        sizeBtn.onclick = function() {
            document.querySelectorAll('.btn-size-select').forEach(b => b.classList.remove('active'));
            sizeBtn.classList.add('active');
            selectedSize = size;
        };
        sizesContainer.appendChild(sizeBtn);
    });

    const addToCartBtn = document.getElementById('modal-add-to-cart-btn');
    addToCartBtn.onclick = function() {
        addProductToCart(product.id_sneakers);
    };

    document.getElementById('product-modal').classList.remove('hidden');
} 
function closeProductModal(event) {
    if (event.target.id === 'product-modal') {
        document.getElementById('product-modal').classList.add('hidden');
    }
}

function filterGender(gender, buttonEl) {
    currentGenderFilter = gender;
    document.querySelectorAll('.btn-filter').forEach(btn => btn.classList.remove('active'));
    buttonEl.classList.add('active');
    filterCatalog();
}

function filterCatalog() {
    const query = document.getElementById('search-input').value.toLowerCase();
    
    const filtered = catalogCache.filter(p => {
        const matchesSearch = p.name.toLowerCase().includes(query) || p.brand.toLowerCase().includes(query);
        
        let matchesGender = false;
        if (currentGenderFilter === 'все') matchesGender = true;
        else if (currentGenderFilter === 'мужские' && p.gender.startsWith('муж')) matchesGender = true;
        else if (currentGenderFilter === 'женские' && p.gender.startsWith('жен')) matchesGender = true;
        else if (currentGenderFilter === 'унисекс' && p.gender === 'унисекс') matchesGender = true;

        return matchesSearch && matchesGender;
    });

    renderCatalog(filtered);
}

//
// 3. АВТОРИЗАЦИЯ И РЕГИСТРАЦИЯ (Модуль auth.py)
// 
async function registerUser() {
    const name = document.getElementById('reg-name').value.trim();
    const surname = document.getElementById('reg-surname').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const phoneInput = document.getElementById('reg-phone').value;
    const password = document.getElementById('reg-password').value;

    const phone = '+' + phoneInput.replace(/\D/g, ''); 

    if (!name || !surname || !email || !phoneInput || !password) { 
        return alert('Заполните все поля!'); 
    }

    if (!phone.startsWith('+7')) { 
        return alert('Номер телефона должен начинаться с +7'); 
    }

    if (phone.length !== 12) {
        return alert('Пожалуйста, введите корректный номер телефона (11 цифр)!');
    }

    try {
        const response = await fetch(`${BACKEND_URL}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, surname, email, phone, password }) // теперь phone существует!
        });
        
        const data = await response.json().catch(() => ({}));

        if (response.ok) {
            alert('Регистрация успешна! Теперь вы можете войти.');
            // Очищаем инпуты внутри карточки регистрации
            document.querySelectorAll('#auth-screen input').forEach(i => i.value = '');
        } else {
            alert(data.error || 'Ошибка регистрации');
        }
    } catch (e) { 
        console.error("Ошибка при регистрации:", e);
        alert('Сервер недоступен'); 
    }
}

function initPhoneMask() {
    const phoneInput = document.getElementById('reg-phone');
    if (!phoneInput) return;

    //  подставляем "+7 "
    phoneInput.addEventListener('focus', function() {
        if (!phoneInput.value) {
            phoneInput.value = '+7 ';
        }
    });

    phoneInput.addEventListener('input', function(e) {
        let value = e.target.value;
        let digits = value.replace(/\D/g, '');
        
        
        if (!digits) {
            e.target.value = '';
            return;
        }
        if (digits.startsWith('7') || digits.startsWith('8')) {
            digits = digits.substring(1);
        }
        let formatted = '+7';
        if (digits.length > 0) formatted += ' (' + digits.substring(0, 3);
        if (digits.length >= 4) formatted += ') ' + digits.substring(3, 6);
        if (digits.length >= 7) formatted += '-' + digits.substring(6, 8);
        if (digits.length >= 9) formatted += '-' + digits.substring(8, 10);

        e.target.value = formatted;
    });
}

initPhoneMask();

async function loginUser() {
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;

    try {
        const response = await fetch(`${BACKEND_URL}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }) 
        });
        const data = await response.json();

        if (response.ok && data.status === 'success') {
            alert(data.message); 
            // cохраняем объект юзера по полям {id, role} из auth_bp 
            localStorage.setItem('rossiki_user', JSON.stringify(data.user)); 
            updateNavigationUI();
            switchScreen('catalog-screen');
        } else {
            alert(data.error || 'Неверные данные для входа');
        }
    } catch (e) { alert('Ошибка авторизации на сервере'); }
}

function logoutUser() {
    localStorage.removeItem('rossiki_user');
    updateNavigationUI();
    switchScreen('catalog-screen');
    alert('Вы успешно вышли из системы'); 
}

//
// 4. УПРАВЛЕНИЕ КОРЗИНОЙ (Модуль cart.py)
// 
async function addProductToCart(productId) {
    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    if (!user) {
        alert('Для добавления товаров в корзину необходимо авторизоваться!');
        document.getElementById('product-modal').classList.add('hidden');
        switchScreen('auth-screen');
        return;
    }

    if (!selectedSize) {
        alert('Пожалуйста, выберите размер обуви перед добавлением в корзину!');
        return;
    }

    try {
        const response = await fetch(`${BACKEND_URL}/api/cart/add`, { 
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                user_id: user.id, 
                product_id: productId, 
                quantity: 1,
                size: selectedSize 
            })
        });
        const data = await response.json();

        if (response.ok) {
            alert(`Товар (размер ${selectedSize}) успешно добавлен в корзину!`);
            document.getElementById('product-modal').classList.add('hidden'); 
            updateCartBadgeCount(data.current_cart.length);
        } else {
            alert(data.error || 'Ошибка добавления'); 
        }
    } catch (e) { alert('Ошибка связи с сервером корзины'); }
}
function updateCartBadgeCount(count) {
    document.getElementById('cart-count').innerText = count;
}

//изменения количества товара 
async function changeCartItemQuantity(productId, delta, currentQuantity) {
    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    const newQuantity = currentQuantity + delta;

    if (newQuantity < 1) {
        if (confirm('Удалить этот товар из корзины?')) {
            removeCartItem(productId);
        }
        return;
    }

    try {
        const response = await fetch(`${BACKEND_URL}/api/cart/update`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                user_id: user.id, 
                product_id: productId, 
                quantity: newQuantity 
            })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            switchScreen('cart-screen'); 
        } else {
            alert(data.error || 'Ошибка изменения количества');
        }
    } catch (e) {
        console.error('Ошибка сети при обновлении корзины', e);
    }
}

async function removeCartItem(productId) {
    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    
    try {
        const response = await fetch(`${BACKEND_URL}/api/cart/remove/${user.id}/${productId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {

            switchScreen('cart-screen');
            
            
        }
    } catch (e) {
        console.error('Ошибка сети при удалении товара', e);
    }
}

async function loadCartFromServer() {
    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    if (!user) return;

    try {
        const response = await fetch(`${BACKEND_URL}/api/cart/${user.id}`); 
        const cartData = await response.json();
        
        updateCartBadgeCount(cartData.total_items);
        renderCartPage(cartData.items);
    } catch (e) { console.error('Ошибка загрузки корзины', e); }
}

function renderCartPage(items) {

    const container = document.getElementById('cart-items-list');
    const totalSumSpan = document.getElementById('cart-total-sum');

    if (!container || !totalSumSpan) {
        console.warn('Элементы корзины не найдены');
        return;
    }

    container.innerHTML = '';

    if (!items || items.length === 0) {
        container.innerHTML = '<p class="loading">Ваша корзина пуста</p>';
        totalSumSpan.innerText = '0';
        return;
    }

    let totalSum = 0;

    items.forEach(cartItem => {

        const productInfo = catalogCache.find(
            p => Number(p.id_sneakers) === Number(cartItem.product_id)
        );

        if (!productInfo) {
            console.warn('Товар не найден в catalogCache', cartItem);
            return;
        }

        const cost = Number(productInfo.price) * Number(cartItem.quantity);

        totalSum += cost;

        const div = document.createElement('div');

        div.className = 'cart-item';

        div.innerHTML = `
                <img src="${BACKEND_URL}${productInfo.image_url}" alt="" style="width: 80px; height: 80px; object-fit: contain;">
                <div style="flex: 2;">
                    <h4>${productInfo.brand} ${productInfo.name}</h4>
                    <p style="font-size: 0.9rem; color: #666;">Размер: ${cartItem.size || 'Не указан'}</p>
                </div>
                
                <div style="display: flex; align-items: center; gap: 10px;">
                    <button onclick="changeCartItemQuantity(${productInfo.id_sneakers}, -1, ${cartItem.quantity})" style="padding: 5px 10px; cursor: pointer;">-</button>
                    <span><b>${cartItem.quantity}</b> шт.</span>
                    <button onclick="changeCartItemQuantity(${productInfo.id_sneakers}, 1, ${cartItem.quantity})" style="padding: 5px 10px; cursor: pointer;">+</button>
                </div>
                
                <div style="text-align: right; margin-left: auto;">
                    <div style="font-weight:bold; color:#ef233c; margin-bottom: 5px;">${cost} руб.</div>
                    <button onclick="removeCartItem(${productInfo.id_sneakers})" style="background: transparent; border: none; color: #888; text-decoration: underline; cursor: pointer; font-size: 0.85rem;">Удалить</button>
                </div>
            `;

        container.appendChild(div);
    });

    totalSumSpan.innerText = totalSum;
}

//
// 5. ОФОРМЛЕНИЕ И ОПЛАТА ЗАКАЗОВ (Модуль orders.py)
//
async function checkoutOrder() {
    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    const addressSelect = document.getElementById('order-address');
    const selectedAddress = addressSelect.value;
    const payment_method = document.getElementById('order-payment').value; 
    
    if (!selectedAddress || selectedAddress === "") {
        alert("Пожалуйста, выберите адрес доставки из списка!");
        addressSelect.focus();
        return; 
    }

    try {
        const cartRes = await fetch(`${BACKEND_URL}/api/cart/${user.id}`);
        const cartData = await cartRes.json();

        if (!cartData.items || cartData.items.length === 0) {
            return alert('Ваша корзина пуста!');
        }

        const orderItems = cartData.items.map(item => {
            const catalogItem = catalogCache.find(p => p.id_sneakers === item.product_id);
            return {
                sneaker_id: item.product_id,
                quantity: item.quantity,
                price: catalogItem ? catalogItem.price : 0
            };
        });

        const response = await fetch(`${BACKEND_URL}/api/orders/create`, { 
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: user.id, 
                address: selectedAddress, 
                payment_method: payment_method, 
                items: orderItems 
            })
        });
        const data = await response.json();

        if (response.ok) { 
            const orderId = data.order_id || data.id_order || data.id;
            
            if (!orderId) {
                console.error("Сервер не вернул ID заказа! Ответ:", data);
                return alert("Критическая ошибка: сервер не прислал номер заказа.");
            }

            localStorage.setItem('awaiting_payment_order_id', orderId);
            document.getElementById('order-address').value = '';
            
            // Очищаем корзину
            try {
                await fetch(`${BACKEND_URL}/api/cart/clear/${user.id}`, { method: 'DELETE' });
            } catch (err) { 
                console.error('Ошибка очистки корзины:', err); 
            }
            
            const cartCount = document.getElementById('cart-count');
            if (cartCount) cartCount.innerText = '0';

            // ЛОГИКА ОПЛАТЫ И ПЕРЕХОДОВ
            if (payment_method === 'банковская карта') {
                const baseAppUrl = window.location.href.split('#')[0];
                const payUrl = `${baseAppUrl}#cat-pay`;
                
                const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
                const warningEl = document.getElementById('localhost-warning');
                if (warningEl) {
                    warningEl.style.display = isLocalhost ? 'block' : 'none';
                }
                
                const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(payUrl)}`;
                document.getElementById('payment-qr-img').src = qrApiUrl;
                
                document.getElementById('payment-direct-link').onclick = function() {
                    document.getElementById('payment-modal').classList.add('hidden');
                    window.location.hash = '#cat-pay'; 
                };
                document.getElementById('payment-modal').classList.remove('hidden');

            } else {
                // ВЕТКА ДЛЯ НАЛИЧНЫХ
                alert(`Заказ ${orderId ? '№' + orderId : ''} успешно оформлен! Оплата при получении.`); 
                
                // ИСПРАВЛЕНИЕ 1: Убедись, что функция называется именно так. 
                // Если у тебя в коде используется showScreen, замени switchScreen на showScreen.
                if (typeof switchScreen === 'function') {
                    switchScreen('profile-screen'); 
                } else if (typeof
showScreen === 'function') {
                    showScreen('profile-screen');
                } else {
                    console.warn('Не найдена функция переключения экранов. Перенаправляем по хэшу.');
                    window.location.hash = '#profile';
                }
            }

            // ИСПРАВЛЕНИЕ 2: Передаем user.id, чтобы заказы корректно подгрузились
            if (typeof loadUserOrders === 'function') {
                try { 
                    loadUserOrders(user.id); 
                } catch(e) {
                    console.error('Ошибка при обновлении списка заказов:', e);
                }
            }
            
        } else {
            alert(data.error || 'Ошибка при оформлении заказа'); 
        }

    } catch (e) { 
        // ИСПРАВЛЕНИЕ 3: Выводим реальную ошибку в консоль
        console.error('Полный текст критической ошибки:', e);
        alert('Критическая ошибка отправки заказа (см. консоль F12)'); 
    }
}

function closePaymentModal(event) {
    if (event.target.id === 'payment-modal') {
        document.getElementById('payment-modal').classList.add('hidden');
    }
}
// страница открывается с хэшем #cat-pay , экран котика
function handlePaymentRouting() {
    if (window.location.hash === '#cat-pay') {
        switchScreen('cat-screen');
}
}
let lastCreatedOrderId = null; 

async function handleCatButtonClick() {
    // 1. Получаем ID из localStorage
    const targetOrderId = localStorage.getItem('awaiting_payment_order_id');

    if (!targetOrderId) {
        alert("Ошибка: ID заказа не найден в памяти.");
        switchScreen('catalog-screen');
        return; 
    }

    // ИСПРАВЛЕНИЕ ПУТИ: убираем /db/, так как бэкенд ждет /api/orders/pay
    const url = `${BACKEND_URL}/api/orders/pay`; 

    console.log("Отправка запроса котика на БЭКЕНД:", url);

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id_order: parseInt(targetOrderId, 10) }) 
        });

        const result = await response.json();

        if (response.ok) {
            alert("Заказ успешно оплачен через бэкенд!");
            localStorage.removeItem('awaiting_payment_order_id');
            
            // Обновляем историю
            if (typeof loadOrdersHistory === 'function') loadOrdersHistory();
        } else {
            alert("Ошибка оплаты: " + (result.error || "Неизвестная ошибка"));
        }
    } catch (err) {
        console.error("Критическая ошибка сети у котика:", err);
        alert("Не удалось связаться с бэкендом.");
    } finally {
        window.location.hash = ''; 
        switchScreen('catalog-screen');
        loadCatalog();
    }
}

window.addEventListener('hashchange', handlePaymentRouting);
window.addEventListener('DOMContentLoaded', handlePaymentRouting);



async function loadOrdersHistory() {
    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    const listContainer = document.getElementById('orders-history-list');
    if (!listContainer) return;
    
    listContainer.innerHTML = '<p>Загрузка истории...</p>';

    try {
        const response = await fetch(`${BACKEND_URL}/api/orders/user/${user.id}`); 
        const orders = await response.json();

        listContainer.innerHTML = '';
        if (!orders || orders.length === 0 || orders.error) {
            listContainer.innerHTML = '<p>Вы еще не совершали покупок.</p>';
            return;
        }

        orders.forEach(order => {
            const isPaid = order.status === 'оплачен'; 
            const div = document.createElement('div');
            div.className = `order-box ${isPaid ? 'paid' : ''}`;

            const currentStep = String(order.step || 'в сборке').toLowerCase().trim();

            let paymentButtonHtml = '';
            if (!isPaid && order.payment_method !== 'наличные') { 
                paymentButtonHtml = `<button class="btn-success" style="margin-top:10px; margin-right: 10px;" onclick="payOrderSimulate(${order.id_order})">Оплатить онлайн</button>`;
            }
            let cancelButtonHtml = '';
            if (currentStep !== 'завершен') {
                cancelButtonHtml = `<button class="btn-danger" style="margin-top:10px; background-color: #ff4d4d; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer;" onclick="userCancelOrder(${order.id_order})">Отменить заказ</button>`;
            }

            let itemsHtml = (order.items || []).map(i => `<li>${i.brand} ${i.name} (x${i.quantity}) — ${i.price_at_time} руб.</li>`).join('');

            div.innerHTML = `
                <div class="order-header">
                    <span>Заказ № ${order.id_order} от ${order.created_at}</span> 
                    <span class="status-badge ${isPaid ? 'status-paid' : 'status-unpaid'}">${order.status}</span>
                </div>
                <p style="font-size:0.9rem; margin-bottom:5px"><b>Адрес:</b> ${order.address}</p> 
                <p style="font-size:0.9rem; margin-bottom:5px"><b>Способ оплаты:</b> ${order.payment_method}</p> 
                <p style="font-size:0.9rem; margin-bottom:5px"><b>Этап:</b> <span style="color:#007bff; font-weight: bold;">${order.step}</span></p> 
                <ul style="padding-left:20px; font-size:0.85rem; margin:10px 0">${itemsHtml}</ul>
                <div style="text-align:right; font-weight:bold; margin-bottom: 5px;">Сумма: ${order.total_price} руб.</div> 
                
                <div style="text-align: right;">
                    ${paymentButtonHtml}
                    ${cancelButtonHtml}
                </div>
            `;
            listContainer.appendChild(div);
        });

    } catch (e) { 
        console.error("Ошибка внутри loadOrdersHistory:", e);
        listContainer.innerHTML = '<p>Не удалось подгрузить историю заказов</p>'; 
    }
}

async function userCancelOrder(orderId) {
    if (!orderId) return alert("Ошибка: не передан ID заказа");
    
    if (!confirm(`Вы действительно хотите отменить заказ №${orderId}? Все зарезервированные товары вернутся на склад магазина, а заказ удалится.`)) {
        return; 
    }

    try {
        const response = await fetch(`${BACKEND_URL}/api/orders/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id_order: orderId
})
        });

        const data = await response.json();

        if (response.ok) {
            alert('Заказ успешно отменен и удален!');
            await loadOrdersHistory(); 
        } else {
            alert('Ошибка при отмене: ' + (data.error || 'Не удалось выполнить операцию'));
        }
    } catch (e) {
        console.error("Ошибка сети при отмене заказа:", e);
        alert('Критическая ошибка: сервер бэкенда недоступен.');
    }
}
async function payOrderSimulate(orderId) {
    try {
        const response = await fetch(`${BACKEND_URL}/api/orders/pay`, { 
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id_order: orderId })
        });
        const data = await response.json();

        if (response.ok) {
            alert(data.message || 'Оплата прошла успешно!');
            loadOrdersHistory(); 
        } else {
            alert(data.error || 'Ошибка проведения транзакции');
        }
    } catch (e) { 
        alert('Сервер банка недоступен'); 
    }
}
// 
// 6. ЛИЧНЫЙ КАБИНЕТ: ДАННЫЕ ПРОФИЛЯ
// 
function loadProfileData() {

    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    document.getElementById('profile-role').innerText = user.role;
}

async function updateProfile() {
    const user = JSON.parse(localStorage.getItem('rossiki_user'));
    
    const inputName = document.getElementById('profile-name').value.trim();
    const inputSurname = document.getElementById('profile-surname').value.trim();
    const inputPhone = document.getElementById('profile-phone').value.trim();
    const inputEmail = document.getElementById('profile-email').value.trim(); // 

    const payload = { user_id: user.id };
    let hasChanges = false;

    if (inputName && inputName !== user.name) { payload.name = inputName; hasChanges = true; }
    if (inputSurname && inputSurname !== user.surname) { payload.surname = inputSurname; hasChanges = true; }
    if (inputPhone && inputPhone !== user.phone) { payload.phone = inputPhone; hasChanges = true; }
    if (inputEmail && inputEmail !== user.email) { payload.email = inputEmail; hasChanges = true; }

    if (!hasChanges) {
        return alert('Вы не внесли никаких изменений для сохранения.');
    }

    try {
        const response = await fetch(`${BACKEND_URL}/api/auth/profile/update`, { 
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload) 
        });
        const data = await response.json();

        if (response.ok) {
            alert('Данные успешно обновлены!'); 
            
            if (payload.name) user.name = payload.name;
            if (payload.surname) user.surname = payload.surname;
            if (payload.phone) user.phone = payload.phone;
            if (payload.email) user.email = payload.email;
            localStorage.setItem('rossiki_user', JSON.stringify(user));
        } else {
            alert(data.error || 'Ошибка обновления профиля'); 
        }
    } catch (e) { 
        alert('Ошибка сети при обновлении'); 
    }
}


// 
// 7. ПАНЕЛЬ АДМИНИСТРАТОРА (Модуль admin.py)
// 
async function adminLoadUsers() {
    const tbody = document.getElementById('admin-users-tbody');
    tbody.innerHTML = '<tr><td colspan="6">Загрузка данных...</td></tr>';

    try {
        const response = await fetch(`${BACKEND_URL}/api/admin/users/list`); 
        const data = await response.json();

        tbody.innerHTML = '';

        const users = Array.isArray(data) ? data : (data.users || []);

        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6">Пользователи не найдены</td></tr>';
            return;
        }

        users.forEach(u => {
            const tr = document.createElement('tr');
            const currentId = u.id_user || u.id; 

            const role = (u.role || '').toLowerCase().trim();
            const isAdmin = role === 'admin' || role === 'админ';

            const inputStyle = isAdmin ? 'background-color: #f5f5f5; color: #999; cursor: not-allowed; border: 1px solid #ddd;' : 'border: 1px solid #ccc;';
            const lockedBtnStyle = 'background-color: #e0e0e0; color: #888; cursor: not-allowed; border: none; padding: 5px; font-size: 12px; border-radius: 3px; width: 100%;';

            tr.innerHTML = `
                <td><b>${currentId}</b></td> 
                <td>
                    <input type="text" value="${u.name || ''}" id="name-${currentId}" ${isAdmin ? 'disabled' : ''} style="width: 90px; display: block; margin-bottom: 4px; ${inputStyle}">
                    <input type="text" value="${u.surname || ''}" id="surname-${currentId}" ${isAdmin ? 'disabled' : ''} style="width: 110px; display: block; ${inputStyle}">
                </td> 
                <td><input type="email" value="${u.email || ''}" id="email-${currentId}" ${isAdmin ? 'disabled' : ''} style="width: 140px; ${inputStyle}"></td>
                <td><input type="text" value="${u.phone || ''}" id="phone-${currentId}" ${isAdmin ? 'disabled' : ''} style="width: 115px; ${inputStyle}"></td>
                <td><span class="role-badge">${u.role}</span></td> 
                <td>
                    <div style="display: flex; flex-direction: column; gap: 5px; width: 100px; padding: 5px 0;">
                        <button ${isAdmin ? 'disabled' : `onclick="updateUser(${currentId})"`} 
                                style="${isAdmin ? lockedBtnStyle : 'padding: 5px; font-size: 12px; cursor: pointer; width: 100%; border: 1px solid #ccc; border-radius: 3px;'}">
                            Сохранить
                        </button>
                        <button ${isAdmin ? 'disabled' : `onclick="loadUserOrders(${currentId}, '${u.name || ''}')"`} 
                                style="${isAdmin ? lockedBtnStyle : 'background-color: #4a90e2; color: white; padding: 5px; font-size: 12px; border: none; border-radius: 3px; cursor: pointer; width: 100%;'}">
                            Заказы
                        </button>
                        <button ${isAdmin ? 'disabled' : `onclick="deleteUser(${currentId})"`} 
                                style="${isAdmin ? lockedBtnStyle : 'background-color: #ff4d4d; color: white; padding: 5px; font-size: 12px; border: none; border-radius: 3px; cursor: pointer; width: 100%;'}">
                            Удалить
                        </button>
                    </div>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) { 
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="6" style="color:red">Ошибка доступа к списку клиентов</td></tr>'; 
    }
}
async function updateUser(id_user) { 
    try {
        const adminData = JSON.parse(localStorage.getItem('rossiki_user'));
        
        const payload = {
            user_id: Number(id_user), 
            name: document.getElementById(`name-${id_user}`).value,
            surname: document.getElementById(`surname-${id_user}`).value,
            phone: document.getElementById(`phone-${id_user}`).value,
            email: document.getElementById(`email-${id_user}`).value,
            requester_role: adminData.role 
        };

        const res = await fetch(`${BACKEND_URL}/api/admin/users/update`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (res.ok) {
            alert("Пользователь обновлен");
            adminLoadUsers();
        } else {
            alert(data.error);
        }
    } catch (e) {
        alert("Ошибка сети");
    }
}

async function deleteUser(userId) {
    const currentUser = JSON.parse(localStorage.getItem('rossiki_user'));
    
    if (!currentUser) {
        alert("Вы не авторизованы!");
        return;
    }

    if (!confirm("Вы уверены, что хотите удалить этого пользователя?")) return;

    try {
        const res = await fetch(`${BACKEND_URL}/api/admin/users/delete/${userId}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                requester_role: currentUser.role
            })
        });

const data = await res.json();

        if (res.ok) {
            alert("Пользователь успешно удален");
            adminLoadUsers(); 
        } else {
            alert(data.error || "Ошибка при удалении");
        }
    } catch (e) {
        console.error(e);
        alert("Критическая ошибка сети при удалении");
    }
}

async function loadUserOrders(userId, userName) {
    document.getElementById('selected-user-name').innerText = userName;
    const container = document.getElementById('admin-orders-container');
    container.style.display = 'block'; 

    const listDiv = document.getElementById('admin-orders-list');
    listDiv.innerHTML = '<p>Загрузка заказов пользователя...</p>';

    try {
        const response = await fetch(`${BACKEND_URL}/api/orders/user/${userId}`);
        const orders = await response.json();

        if (!response.ok || !orders || orders.length === 0 || orders.error) {
            listDiv.innerHTML = '<p>У этого пользователя пока нет заказов.</p>';
            return;
        }

        listDiv.innerHTML = ''; 

        orders.forEach(order => {
    const currentStep = (order.step || '').toLowerCase().trim();
    
    const isLocked = currentStep === 'завершен';

    const orderHTML = `
        <div id="admin-order-${order.id_order}" style="border-bottom: 1px solid #eee; padding: 10px 0; display: flex; justify-content: space-between; align-items: center; color: #000;">
            <div>
                <strong>Заказ №${order.id_order}</strong> — ${order.total_price} руб. 
                <span style="font-weight: bold; color: ${order.status === 'оплачен' ? 'green' : 'red'};">(${order.status})</span>
            </div>
            <div>
                <label>Этап: </label>
                <select onchange="changeOrderStep(${order.id_order}, this)" 
                        ${isLocked ? 'disabled' : ''} 
                        style="padding: 3px; border-radius: 4px; color: #000; background: ${isLocked ? '#e9ecef' : '#fff'}; cursor: ${isLocked ? 'not-allowed' : 'pointer'};">
                    <option value="в сборке" ${currentStep === 'в сборке' ? 'selected' : ''}>В сборке</option>
                    <option value="в пути" ${currentStep === 'в пути' ? 'selected' : ''}>В пути</option>
                    <option value="доставлен" ${currentStep === 'доставлен' ? 'selected' : ''}>Доставлен</option>
                    <option value="завершён" ${currentStep === 'завершён' ? 'selected' : ''}>Завершен</option>
                </select>
                
                <button onclick="deleteAdminOrder(${order.id_order})" 
                        ${isLocked ? 'disabled' : ''} 
                        style="margin-left: 15px; 
                               background-color: ${isLocked ? '#cccccc' : '#ff4d4d'}; 
                               color: ${isLocked ? '#666666' : 'white'}; 
                               border: none; 
                               padding: 4px 8px; 
                               border-radius: 4px; 
                               cursor: ${isLocked ? 'not-allowed' : 'pointer'};">
                    Удалить
                </button>
            </div>
        </div>
    `;
    listDiv.insertAdjacentHTML('beforeend', orderHTML);
});
    } catch (e) {
        console.error(e);
        listDiv.innerHTML = '<p style="color: red;">Ошибка загрузки заказов</p>';
    }
}

async function changeOrderStep(orderId, selectElement) {
    const newStep = selectElement.value;
    try {
        const response = await fetch(`${BACKEND_URL}/api/admin/orders/step`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id_order: orderId, step: newStep })
        });
        
        if (response.ok) {
            console.log(`Заказ №${orderId} успешно переведен в этап: ${newStep}`);
        } else {
            const errData = await response.json().catch(() => ({}));
            alert(`Не удалось сохранить этап: ${errData.error || 'Ошибка сервера (Код ' + response.status + ')'}`);
        }
    } catch (e) {
        console.error(e);
        alert('Ошибка сети: не удалось достучаться до бэкенда');
    }
}

async function deleteAdminOrder(orderId) {
    if (!confirm(`Удалить заказ №${orderId}?`)) return;
    try {
        const response = await fetch(`${BACKEND_URL}/api/admin/orders/delete/${orderId}`, { 
            method: 'DELETE' 
        });
        
        if (response.ok) {
            const orderEl = document.getElementById(`admin-order-${orderId}`);

if (orderEl) orderEl.remove();
        } else {
            const errData = await response.json();
            alert('Не удалось удалить заказ: ' + (errData.error || 'Ошибка сервера'));
        }
    } catch (e) {
        alert('Ошибка сети при удалении заказа');
    }
}


async function adminLoadProducts() {
    const tbody = document.getElementById('admin-products-tbody');
    if (!tbody) {
        alert("Критическая ошибка: На странице нет элемента с id 'admin-products-tbody'!");
        return;
    }
    
    tbody.innerHTML = '<tr><td colspan="8">Загрузка каталога кроссовок...</td></tr>';
    console.log("Запрос отправлен на адрес:", `${BACKEND_URL}/api/admin/products/list`);

    try {
        const response = await fetch(`${BACKEND_URL}/api/admin/products/list`);
       
        console.log("Статус ответа бэкенда:", response.status);
        
        const data = await response.json();
        console.log("Данные, которые прислал бэкенд:", data);

        if (!response.ok) {
            tbody.innerHTML = `<tr><td colspan="8" style="color:red">Ошибка сервера: ${data.error || response.status}</td></tr>`;
            return;
        }

        tbody.innerHTML = '';
        const products = Array.isArray(data) ? data : (data.products || []);
        

        if (products.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8">В каталоге пока нет товаров. Используйте форму добавления слева.</td></tr>';
            return;
        }

        products.forEach(p => {
            const tr = document.createElement('tr');
            const pId = p.id_sneakers; 
            const fullImgUrl = p.image_url ? `${BACKEND_URL}${p.image_url}` : '';

            tr.innerHTML = `
                <td><b>${pId}</b></td>
                <td>
                    <div style="display: flex; gap: 8px; align-items: center;">
                        ${p.image_url ? `<img src="${fullImgUrl}" style="width: 40px; height: 40px; object-fit: cover; border-radius: 4px; border: 1px solid #ddd;">` : '<div style="width:40px; height:40px; background:#eee; border-radius:4px;"></div>'}
                        <div>
                            <input type="text" value="${p.brand || ''}" id="prod-brand-${pId}" style="width: 90px; padding: 4px; border: 1px solid #ccc; border-radius: 4px; margin-bottom: 4px; display: block;" placeholder="Бренд">
                            <input type="text" value="${p.name || ''}" id="prod-name-${pId}" style="width: 120px; padding: 4px; border: 1px solid #ccc; border-radius: 4px;" placeholder="Модель">
                        </div>
                    </div>
                </td>
                <td>
                    <input type="number" value="${p.price || 0}" id="prod-price-${pId}" style="width: 85px; padding: 4px; border: 1px solid #ccc; border-radius: 4px;">
                </td>
                <td>
                    <input type="text" value="${p.size || ''}" id="prod-size-${pId}" style="width: 80px; padding: 4px; border: 1px solid #ccc; border-radius: 4px;" placeholder="Размеры">
                </td>
                <td>
                    <input type="number" value="${p.stock_count || 0}" id="prod-stock-${pId}" style="width: 60px; padding: 4px; border: 1px solid #ccc; border-radius: 4px;">
                </td>
                <td>
                    <select id="prod-gender-${pId}" style="padding: 4px; border: 1px solid #ccc; border-radius: 4px; background: #fff;">
                        <option value="мужские" ${p.gender === 'мужские' ? 'selected' : ''}>мужские</option>
                        <option value="женские" ${p.gender === 'женские' ? 'selected' : ''}>женские</option>
                        <option value="унисекс" ${p.gender === 'унисекс' ? 'selected' : ''}>унисекс</option>
                    </select>
                </td>
                <td>
                    <textarea id="prod-desc-${pId}" style="width: 100%; min-width: 180px; height: 50px; padding: 4px; border: 1px solid #ccc; border-radius: 4px; resize: vertical; font-size: 12px;">${p.description || ''}</textarea>
                </td>
                <td>
                    <div style="display: flex; flex-direction: column; gap: 5px; width: 100px; padding: 5px 0;">
                        <button onclick="updateProduct(${pId})" style="padding: 5px; font-size: 12px; cursor: pointer; width: 100%;">Сохранить</button>
                        <button onclick="deleteProduct(${pId})" style="background-color: #ff4d4d; color: white; padding: 5px; font-size: 12px; border: none;
border-radius: 3px; cursor: pointer; width: 100%;">Удалить</button>
                    </div>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="8" style="color:red">Ошибка сети при загрузке каталога</td></tr>';
    }
}

// 2. Сохранение изменений товара
async function updateProduct(productId) {
    const brand = document.getElementById(`prod-brand-${productId}`).value;
    const name = document.getElementById(`prod-name-${productId}`).value;
    const price = document.getElementById(`prod-price-${productId}`).value;
    const size = document.getElementById(`prod-size-${productId}`).value;
    const stock = document.getElementById(`prod-stock-${productId}`).value;
    const gender = document.getElementById(`prod-gender-${productId}`).value;
    const description = document.getElementById(`prod-desc-${productId}`).value;

    try {
        const response = await fetch(`${BACKEND_URL}/api/admin/products/update`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id_sneakers: productId, // Ключ из твоей структуры данных
                brand: brand,
                name: name,
                price: parseFloat(price),
                size: size,
                stock_count: parseInt(stock),
                gender: gender,
                description: description
            })
        });

        const data = await response.json();
        if (response.ok) {
            alert('Данные модели успешно обновлены!');
        } else {
            alert('Ошибка изменения: ' + (data.error || 'Не удалось сохранить'));
        }
    } catch (e) {
        alert('Ошибка сети при обновлении товара');
    }
}

async function deleteProduct(productId) {
    if (!confirm(`Вы действительно хотите удалить модель ID ${productId} из каталога?`)) return;

    try {
        // Проверяй этот путь: /api/admin/products/delete/ID
        const response = await fetch(`${BACKEND_URL}/api/admin/products/delete/${productId}`, {
            method: 'DELETE'
        });

        const data = await response.json().catch(() => ({}));
        if (response.ok) {
            alert('Товар успешно удален');
            adminLoadProducts(); // Перезагружаем таблицу, чтобы товар исчез
        } else {
            alert('Ошибка удаления: ' + (data.error || 'Неизвестная ошибка сервера'));
        }
    } catch (e) {
        console.error("Критическая ошибка сети во фронтенде:", e);
        alert('Ошибка сети при удалении товара (Бэкенд недоступен или упал)');
    }
}
async function adminAddProduct(event) {
    event.preventDefault(); 
    
    const form = document.getElementById('add-product-form');

    const formData = new FormData(form); 

    try {
        const response = await fetch(`${BACKEND_URL}/api/admin/products/add`, { 
            method: 'POST',  
            body: formData
        });
        const data = await response.json();

        if (response.ok && data.status === 'success') { 
            alert(`Товар успешно создан! Присвоен ID в БД: ${data.id_sneakers}`);
            form.reset(); 
            loadCatalog();
        } else {
            alert(`Ошибка бэкенда: ${data.error}`); 
        }
    } catch (e) { alert('Критическая ошибка отправки формы на бэкенд'); }
}

document.addEventListener('DOMContentLoaded', () => {
    loadCatalog();
    updateNavigationUI();
    switchScreen('catalog-screen');
});
