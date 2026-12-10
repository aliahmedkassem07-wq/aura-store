// ===== إدارة السلة والمفضلة (Store) =====
const Store = {
    cart: JSON.parse(localStorage.getItem("aura_cart")) || [],
    wishlist: JSON.parse(localStorage.getItem("aura_wishlist")) || [],

    save() {
        try {
            localStorage.setItem("aura_cart", JSON.stringify(this.cart));
            localStorage.setItem("aura_wishlist", JSON.stringify(this.wishlist));
        } catch {
            // Fallback without embedded data: images if localStorage quota is tight
            try {
                const slimCart = this.cart.map(c => ({
                    ...c,
                    image: c.image && c.image.startsWith("data:") ? "" : c.image
                }));
                localStorage.setItem("aura_cart", JSON.stringify(slimCart));
                localStorage.setItem("aura_wishlist", JSON.stringify(this.wishlist));
            } catch {
                // Keep in memory if storage is blocked
            }
        }
    },

    addToCart(product, size, color) {
        const existing = this.cart.find(
            item => item.id === product.id && item.size === size && item.color === color
        );
        if (existing) {
            existing.qty += 1;
        } else {
            this.cart.push({
                id: product.id,
                name: product.name,
                price: product.price,
                image: product.image,
                size,
                color,
                qty: 1
            });
        }
        this.save();
    },

    updateQty(index, delta) {
        this.cart[index].qty += delta;
        if (this.cart[index].qty <= 0) this.cart.splice(index, 1);
        this.save();
    },

    removeFromCart(index) {
        this.cart.splice(index, 1);
        this.save();
    },

    clearCart() {
        this.cart = [];
        this.save();
    },

    toggleWishlist(productId) {
        const idx = this.wishlist.indexOf(productId);
        if (idx > -1) {
            this.wishlist.splice(idx, 1);
            this.save();
            return false;
        } else {
            this.wishlist.push(productId);
            this.save();
            return true;
        }
    },

    isWishlisted(productId) {
        return this.wishlist.includes(productId);
    },

    getTotals(discountRate = 0) {
        const subtotal = this.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
        const discount = Math.round(subtotal * discountRate);
        const shipping = subtotal === 0 ? 0 : subtotal >= 1500 ? 0 : 60;
        const total = subtotal - discount + shipping;
        const count = this.cart.reduce((sum, item) => sum + item.qty, 0);
        return { subtotal, discount, shipping, total, count };
    }
};

// ===== حالة المتجر وعناصر الـ DOM =====
let allProducts = [];
let currentCategory = "all";
let currentSort = "default";
let searchQuery = "";
let onlyWishlist = false;
let activePromo = { code: "", rate: 0, label: "" };
let quickViewProduct = null;

const els = {
    offerBanner: document.getElementById("offerBanner"),
    categoryButtons: document.getElementById("categoryButtons"),
    grid: document.getElementById("productsGrid"),
    authBtn: document.getElementById("authBtn"),
    adminLink: document.getElementById("adminLink"),
    cartCount: document.getElementById("cartCount"),
    wishCount: document.getElementById("wishCount"),
    cartItems: document.getElementById("cartItems"),
    subtotal: document.getElementById("subtotalPrice"),
    shipping: document.getElementById("shippingPrice"),
    discountRow: document.getElementById("discountRow"),
    discountLabel: document.getElementById("discountLabel"),
    discountAmt: document.getElementById("discountAmount"),
    total: document.getElementById("totalPrice"),
    cartDrawer: document.getElementById("cartDrawer"),
    overlay: document.getElementById("overlay"),
    checkoutModal: document.getElementById("checkoutModal"),
    quickViewModal: document.getElementById("quickViewModal"),
    quickViewBody: document.getElementById("quickViewBody"),
    loginModal: document.getElementById("loginModal"),
    toast: document.getElementById("toast"),
    trackOrderModal: document.getElementById("trackOrderModal"),
    trackResult: document.getElementById("trackResult"),
    complaintModal: document.getElementById("complaintModal")
};

async function init() {
    const [products, categories, banner, settings] = await Promise.all([
        API.getProducts(),
        API.getCategories(),
        API.getOfferBanner(),
        API.getSettings()
    ]);

    allProducts = products;
    renderBanner(banner);
    renderCategories(categories);
    renderSupportAndSocial(settings);
    updateAuthUI();
    initShowcase(categories);
    renderProducts();
    renderCart();
    updateWishBadge();
}

function renderBanner(banner) {
    if (banner && banner.active && banner.text.trim()) {
        els.offerBanner.textContent = banner.text;
        els.offerBanner.style.display = "block";
    } else {
        els.offerBanner.style.display = "none";
    }
}

function renderCategories(categories) {
    els.categoryButtons.innerHTML = `
    <button class="cat-btn active" data-category="all">الكل</button>
    ${categories.map(c => `<button class="cat-btn" data-category="${c.slug}">${c.label}</button>`).join("")}
  `;
}

function updateAuthUI() {
    const user = API.getCurrentUser();
    if (user) {
        els.authBtn.textContent = `خروج (${user.name})`;
        els.adminLink.style.display = user.role === "admin" ? "flex" : "none";
    } else {
        els.authBtn.textContent = "تسجيل الدخول";
        els.adminLink.style.display = "none";
    }
}

function normalizeSearchText(str) {
    return String(str || "")
        .toLowerCase()
        .replace(/[أإآ]/g, "ا")
        .replace(/ة/g, "ه")
        .replace(/ى/g, "ي")
        .replace(/[\u064B-\u065F]/g, "")
        .trim();
}

function matchesProductQuery(product, rawQuery) {
    const q = normalizeSearchText(rawQuery);
    if (!q) return true;
    const haystack = normalizeSearchText(
        `${product.name} ${product.categoryLabel || ""} ${product.description || ""}`
    );
    return haystack.includes(q);
}

function renderProducts() {
    let list = allProducts.filter(p => {
        const matchCat = currentCategory === "all" || p.category === currentCategory;
        const matchSearch = matchesProductQuery(p, searchQuery);
        const matchWish = !onlyWishlist || Store.isWishlisted(p.id);
        return matchCat && matchSearch && matchWish;
    });

    if (currentSort === "low") list.sort((a, b) => a.price - b.price);
    if (currentSort === "high") list.sort((a, b) => b.price - a.price);

    if (list.length === 0) {
        els.grid.innerHTML = `<p class="status-msg">مفيش منتجات مطابقة للفلتر الحالي.</p>`;
        return;
    }

    els.grid.innerHTML = list.map(p => {
        const wished = Store.isWishlisted(p.id);
        const sizes = p.sizes && p.sizes.length ? p.sizes : ["M", "L"];
        return `
      <div class="product-card" data-id="${p.id}">
        <div class="img-wrap">
          <img src="${p.image}" alt="${p.name}" class="product-img" onclick="openQuickView(${p.id})" />
          ${p.oldPrice ? `<span class="sale-badge">خصم</span>` : ""}
          <button class="wish-btn ${wished ? "active" : ""}" onclick="handleWishlist(${p.id})">
            ${wished ? "♥" : "♡"}
          </button>
        </div>
        <div class="product-info">
          <span class="product-cat">${p.categoryLabel}</span>
          <h3 class="product-title" onclick="openQuickView(${p.id})">${p.name}</h3>
          <div class="price-box">
            <span class="product-price">${p.price} ج.م</span>
            ${p.oldPrice ? `<span class="old-price">${p.oldPrice} ج.م</span>` : ""}
          </div>
          <div class="sizes">
            ${sizes.map((s, i) => `
              <button class="size-btn ${i === 0 ? "selected" : ""}" onclick="pickOption(this, '.size-btn')">${s}</button>
            `).join("")}
          </div>
          <button class="add-btn" onclick="handleCardAdd(${p.id}, this)">إضافة للسلة</button>
        </div>
      </div>
    `;
    }).join("");
}

window.pickOption = (btn, selector) => {
    btn.parentElement.querySelectorAll(selector).forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
};

window.handleWishlist = (id) => {
    const added = Store.toggleWishlist(id);
    updateWishBadge();
    renderProducts();
    showToast(added ? "تمت الإضافة للمفضلة ♥" : "تمت الإزالة من المفضلة");
};

function updateWishBadge() {
    els.wishCount.textContent = Store.wishlist.length;
}

window.handleCardAdd = (id, btn) => {
    const card = btn.closest(".product-card");
    const size = card.querySelector(".size-btn.selected")?.textContent || "M";
    const product = allProducts.find(p => p.id === id);
    const defaultColor = (product.colors && product.colors[0]) || "#111111";
    Store.addToCart(product, size, defaultColor);
    renderCart();
    showToast(`تم إضافة "${product.name}" (${size})`);
};

window.openQuickView = async (id) => {
    quickViewProduct = await API.getProductById(id);
    if (!quickViewProduct) return;

    const colors = quickViewProduct.colors && quickViewProduct.colors.length ? quickViewProduct.colors : ["#111111"];
    const sizes = quickViewProduct.sizes && quickViewProduct.sizes.length ? quickViewProduct.sizes : ["M", "L"];

    els.quickViewBody.innerHTML = `
    <div class="qv-layout">
      <img src="${quickViewProduct.image}" alt="${quickViewProduct.name}" class="qv-img" />
      <div class="qv-details">
        <span class="product-cat">${quickViewProduct.categoryLabel}</span>
        <h2>${quickViewProduct.name}</h2>
        <div class="product-price">${quickViewProduct.price} ج.م</div>
        <p class="qv-desc">${quickViewProduct.description || ""}</p>

        <label class="qv-label">اللون:</label>
        <div class="colors-row">
          ${colors.map((c, i) => `
            <button class="color-dot ${i === 0 ? "selected" : ""}" style="background:${c}" data-color="${c}" onclick="pickOption(this, '.color-dot')"></button>
          `).join("")}
        </div>

        <label class="qv-label">المقاس:</label>
        <div class="sizes">
          ${sizes.map((s, i) => `
            <button class="size-btn ${i === 0 ? "selected" : ""}" onclick="pickOption(this, '.size-btn')">${s}</button>
          `).join("")}
        </div>

        <button class="btn-primary full-width" onclick="handleQuickViewAdd()">إضافة للسلة</button>
      </div>
    </div>
  `;
    els.overlay.classList.add("active");
    els.quickViewModal.classList.add("open");
};

window.handleQuickViewAdd = () => {
    const size = els.quickViewBody.querySelector(".size-btn.selected")?.textContent || "M";
    const color = els.quickViewBody.querySelector(".color-dot.selected")?.dataset.color || "#111111";
    Store.addToCart(quickViewProduct, size, color);
    renderCart();
    closeAllModals();
    showToast(`تم إضافة "${quickViewProduct.name}" (${size})`);
};

function renderCart() {
    const totals = Store.getTotals(activePromo.rate);
    els.cartCount.textContent = totals.count;

    if (Store.cart.length === 0) {
        els.cartItems.innerHTML = `<p class="status-msg">السلة فاضية حالياً.</p>`;
    } else {
        els.cartItems.innerHTML = Store.cart.map((item, idx) => {
            const imgSrc = item.image || allProducts.find(p => p.id === item.id)?.image || "";
            return `
      <div class="cart-item">
        <img src="${imgSrc}" alt="${item.name}" />
        <div class="cart-item-info">
          <div class="cart-item-title">${item.name}</div>
          <div class="cart-item-meta">
            المقاس: ${item.size}
            <span class="mini-color" style="background:${item.color}"></span>
            | ${item.price} ج.م
          </div>
          <div class="qty-controls">
            <button class="qty-btn" onclick="changeQty(${idx}, -1)">-</button>
            <span>${item.qty}</span>
            <button class="qty-btn" onclick="changeQty(${idx}, 1)">+</button>
            <button class="remove-btn" onclick="removeItem(${idx})">حذف</button>
          </div>
        </div>
      </div>
    `;
        }).join("");
    }

    els.subtotal.textContent = `${totals.subtotal} ج.م`;
    els.shipping.textContent = totals.shipping === 0 ? "مجاني" : `${totals.shipping} ج.م`;
    els.discountRow.style.display = totals.discount > 0 ? "flex" : "none";
    els.discountLabel.textContent = activePromo.label || "0%";
    els.discountAmt.textContent = `-${totals.discount} ج.م`;
    els.total.textContent = `${totals.total} ج.م`;
}

window.changeQty = (idx, delta) => {
    Store.updateQty(idx, delta);
    renderCart();
};

window.removeItem = (idx) => {
    Store.removeFromCart(idx);
    renderCart();
};

function closeAllModals() {
    els.cartDrawer.classList.remove("open");
    els.checkoutModal.classList.remove("open");
    els.quickViewModal.classList.remove("open");
    els.loginModal.classList.remove("open");
    els.overlay.classList.remove("active");
    els.trackOrderModal.classList.remove("open");
    els.complaintModal?.classList.remove("open");
}

function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    setTimeout(() => els.toast.classList.remove("show"), 2300);
}

// ===== الأحداث =====
els.categoryButtons.addEventListener("click", (e) => {
    if (!e.target.classList.contains("cat-btn")) return;
    els.categoryButtons.querySelectorAll(".cat-btn").forEach(b => b.classList.remove("active"));
    e.target.classList.add("active");
    onlyWishlist = false;
    document.getElementById("wishlistFilterBtn").classList.remove("active");
    currentCategory = e.target.dataset.category;
    renderProducts();
});

document.getElementById("wishlistFilterBtn").addEventListener("click", (e) => {
    onlyWishlist = !onlyWishlist;
    e.currentTarget.classList.toggle("active", onlyWishlist);
    renderProducts();
});

document.getElementById("sortSelect").addEventListener("change", (e) => {
    currentSort = e.target.value;
    renderProducts();
});

const searchInputEl = document.getElementById("searchInput");
const searchDropdownEl = document.getElementById("searchDropdown");

function renderSearchDropdown() {
    if (!searchDropdownEl) return;
    const q = searchQuery.trim();
    if (!q) {
        searchDropdownEl.classList.remove("open");
        searchDropdownEl.innerHTML = "";
        return;
    }

    const matches = allProducts.filter(p => matchesProductQuery(p, q));
    if (matches.length === 0) {
        searchDropdownEl.innerHTML = `<div class="search-empty">مفيش منتجات مطابقة لـ "${q}"</div>`;
    } else {
        searchDropdownEl.innerHTML = `
          ${matches.slice(0, 5).map(p => `
            <div class="search-result-item" onclick="selectSearchResult(${p.id})">
              <img src="${p.image}" alt="${p.name}" />
              <div class="search-result-info">
                <strong>${p.name}</strong>
                <small>${p.categoryLabel}</small>
              </div>
              <span class="search-result-price">${p.price} ج.م</span>
            </div>
          `).join("")}
          <button type="button" class="search-view-all" onclick="scrollToSearchResults()">عرض كل النتائج (${matches.length}) ↓</button>
        `;
    }
    searchDropdownEl.classList.add("open");
}

window.selectSearchResult = (id) => {
    searchDropdownEl?.classList.remove("open");
    openQuickView(id);
};

window.scrollToSearchResults = () => {
    searchDropdownEl?.classList.remove("open");
    document.getElementById("products")?.scrollIntoView({ behavior: "smooth" });
};

searchInputEl.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderProducts();
    renderSearchDropdown();
});

searchInputEl.addEventListener("focus", () => {
    if (searchQuery.trim()) renderSearchDropdown();
});

searchInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        scrollToSearchResults();
    }
});

document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-box")) {
        searchDropdownEl?.classList.remove("open");
    }
});

document.getElementById("openCartBtn").addEventListener("click", () => {
    els.cartDrawer.classList.add("open");
    els.overlay.classList.add("active");
});

document.getElementById("closeCartBtn").addEventListener("click", closeAllModals);
document.getElementById("closeModalBtn").addEventListener("click", closeAllModals);
document.getElementById("closeQuickViewBtn").addEventListener("click", closeAllModals);
document.getElementById("closeLoginBtn").addEventListener("click", closeAllModals);
els.overlay.addEventListener("click", closeAllModals);

els.authBtn.addEventListener("click", () => {
    if (API.getCurrentUser()) {
        API.logout();
        updateAuthUI();
        showToast("تم تسجيل الخروج");
    } else {
        els.overlay.classList.add("active");
        els.loginModal.classList.add("open");
    }
});

document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value;
    const pass = document.getElementById("loginPassword").value;
    const res = await API.login(email, pass);

    if (res.success) {
        updateAuthUI();
        closeAllModals();
        e.target.reset();
        showToast(`أهلاً بك يا ${res.user.name}`);
    } else {
        showToast(res.message);
    }
});

document.getElementById("applyPromoBtn").addEventListener("click", async () => {
    const code = document.getElementById("promoInput").value;
    const res = await API.validatePromo(code);
    if (res.valid) {
        activePromo = { code: res.code, rate: res.rate, label: res.label };
        showToast(`تم تطبيق خصم ${res.label} بنجاح!`);
    } else {
        activePromo = { code: "", rate: 0, label: "" };
        showToast("كود الخصم غير صحيح");
    }
    renderCart();
});

document.getElementById("checkoutBtn").addEventListener("click", () => {
    if (Store.cart.length === 0) return showToast("السلة فاضية!");
    els.cartDrawer.classList.remove("open");
    els.checkoutModal.classList.add("open");
    els.overlay.classList.add("active");
});

document.getElementById("checkoutForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
        customer: {
            name: document.getElementById("customerName").value,
            phone: document.getElementById("customerPhone").value,
            address: document.getElementById("customerAddress").value
        },
        items: Store.cart,
        promoCode: activePromo.code,
        totals: Store.getTotals(activePromo.rate)
    };

    const res = await API.createOrder(payload);
    if (res.success) {
        localStorage.setItem("aura_last_order", String(res.orderNumber));
        Store.clearCart();
        activePromo = { code: "", rate: 0, label: "" };
        renderCart();
        closeAllModals();
        e.target.reset();
        openTrackingModalWithOrder(res.order, true);
        showToast(`تم تأكيد طلبك بنجاح! رقم الطلب #${res.orderNumber}`);
    } else {
        showToast(res.message || "حدث خطأ أثناء تأكيد الطلب");
    }
});
const SOCIAL_ICONS = {
    whatsapp: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.46 0 .1 5.36.1 11.96c0 2.11.55 4.17 1.6 5.98L0 24l6.23-1.63a11.9 11.9 0 0 0 5.83 1.49h.01c6.6 0 11.96-5.36 11.96-11.96 0-3.19-1.24-6.19-3.51-8.42ZM12.07 21.84h-.01a9.9 9.9 0 0 1-5.05-1.38l-.36-.21-3.7.97.99-3.6-.24-.37a9.87 9.87 0 0 1-1.52-5.29c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.13 1.03 7 2.9a9.82 9.82 0 0 1 2.9 7c0 5.46-4.44 9.9-9.91 9.9Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z"/></svg>`,
    facebook: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116C23.407 24 24 23.407 24 22.675V1.325C24 .593 23.407 0 22.675 0z"/></svg>`,
    instagram: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z"/></svg>`,
    tiktok: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.16 8.16 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.3z"/></svg>`
};

function renderSupportAndSocial(s) {
    const contactEl = document.getElementById("contactInfoList");
    const socialEl = document.getElementById("socialLinks");
    const waBtn = document.getElementById("floatingWa");

    if (contactEl) {
        contactEl.innerHTML = `
      ${s.phone ? `
        <li class="contact-item">
          <span class="contact-icon">📞</span>
          <div class="contact-meta">
            <small>رقم خدمة العملاء</small>
            <a href="tel:${s.phone}" dir="ltr">${s.phone}</a>
          </div>
        </li>` : ""}
      ${s.email ? `
        <li class="contact-item">
          <span class="contact-icon">✉️</span>
          <div class="contact-meta">
            <small>البريد الإلكتروني</small>
            <a href="mailto:${s.email}" dir="ltr">${s.email}</a>
          </div>
        </li>` : ""}
      ${s.hours ? `
        <li class="contact-item">
          <span class="contact-icon">🕒</span>
          <div class="contact-meta">
            <small>مواعيد العمل</small>
            <span>${s.hours}</span>
          </div>
        </li>` : ""}
    `;
    }

    const waUrl = s.whatsapp ? `https://wa.me/${s.whatsapp.replace(/\D/g, "")}` : "";
    if (waBtn) {
        waBtn.style.display = waUrl ? "flex" : "none";
        if (waUrl) waBtn.href = waUrl;
    }

    if (socialEl) {
        const links = [
            { key: "whatsapp", label: "واتساب", url: waUrl },
            { key: "facebook", label: "فيسبوك", url: s.facebook },
            { key: "instagram", label: "إنستجرام", url: s.instagram },
            { key: "tiktok", label: "تيك توك", url: s.tiktok }
        ].filter(item => item.url && item.url.trim());

        socialEl.innerHTML = links
            .map(item => `
              <a href="${item.url}" target="_blank" rel="noopener" class="social-icon-btn social-${item.key}" title="${item.label}" aria-label="${item.label}">
                ${SOCIAL_ICONS[item.key]}
              </a>`)
            .join("");
    }
}

document.getElementById("openComplaintBtn")?.addEventListener("click", () => {
    els.overlay.classList.add("active");
    els.complaintModal?.classList.add("open");
});

document.getElementById("closeComplaintBtn")?.addEventListener("click", closeAllModals);

document.getElementById("complaintForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await API.addComplaint({
        name: document.getElementById("compName").value.trim(),
        phone: document.getElementById("compPhone").value.trim(),
        subject: document.getElementById("compSubject").value.trim(),
        message: document.getElementById("compMessage").value.trim()
    });
    e.target.reset();
    closeAllModals();
    showToast("تم إرسال شكوتك بنجاح، سنتواصل معك قريباً");
});
// ===== تتبع الطلب =====
function renderOrderTracking(order, isNewOrder = false) {
    if (!order) {
        els.trackResult.innerHTML = `<p class="track-error">لم يتم العثور على طلب بهذا الرقم، تأكد من الرقم وحاول مرة أخرى.</p>`;
        return;
    }

    const steps = ["قيد المراجعة", "جاري التجهيز", "تم الشحن", "تم التسليم"];
    const currentIdx = steps.indexOf(order.status);

    const progressHtml = order.status === "ملغي"
        ? `<div class="track-cancelled">هذا الطلب تم إلغاؤه</div>`
        : `<div class="track-steps">
        ${steps.map((st, idx) => `
          <div class="track-step ${idx <= currentIdx ? "done" : ""}">
            <div class="step-dot">${idx <= currentIdx ? "✓" : idx + 1}</div>
            <span>${st}</span>
          </div>
        `).join("")}
      </div>`;

    const successBanner = isNewOrder
        ? `<div class="order-success-box">
            <div>
              <strong>تم تأكيد طلبك بنجاح!</strong>
              <p>احتفظ برقم الطلب لمتابعته لاحقاً: <span>#${order.orderNumber}</span></p>
            </div>
            <button type="button" class="copy-order-btn" onclick="copyOrderNumber('${order.orderNumber}')">نسخ الرقم</button>
          </div>`
        : "";

    els.trackResult.innerHTML = `
    ${successBanner}
    <div class="track-card">
      <div class="track-head">
        <strong>طلب #${order.orderNumber}</strong>
        <span>${order.createdAt}</span>
      </div>
      ${progressHtml}
      <div class="track-items">
        ${order.items.map(i => `
          <div class="track-item-row">
            <span>${i.name} (${i.size}) × ${i.qty}</span>
            <span>${i.price * i.qty} ج.م</span>
          </div>
        `).join("")}
      </div>
      <div class="track-total">
        <span>الإجمالي:</span>
        <strong>${order.totals.total} ج.م</strong>
      </div>
    </div>
  `;
}

function openTrackingModalWithOrder(order, isNewOrder = false) {
    document.getElementById("trackOrderInput").value = order ? order.orderNumber : "";
    renderOrderTracking(order, isNewOrder);
    els.overlay.classList.add("active");
    els.trackOrderModal.classList.add("open");
}

window.copyOrderNumber = async (orderNumber) => {
    try {
        await navigator.clipboard.writeText(String(orderNumber));
        showToast(`تم نسخ رقم الطلب #${orderNumber}`);
    } catch {
        showToast(`رقم الطلب: #${orderNumber}`);
    }
};

document.getElementById("openTrackBtn")?.addEventListener("click", () => {
    els.trackResult.innerHTML = "";
    document.getElementById("trackOrderForm").reset();
    const lastOrder = localStorage.getItem("aura_last_order");
    if (lastOrder) {
        document.getElementById("trackOrderInput").value = lastOrder;
    }
    els.overlay.classList.add("active");
    els.trackOrderModal.classList.add("open");
});

document.getElementById("closeTrackBtn")?.addEventListener("click", closeAllModals);

document.getElementById("trackOrderForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const num = document.getElementById("trackOrderInput").value;
    const order = await API.getOrderByNumber(num);
    renderOrderTracking(order, false);
});

// ===== Showcase Hero التفاعلي (مرتبط بمنتجات لوحة التحكم) =====
const showcaseState = {
    type: "all",
    index: 0,
    size: "M",
    activeLayer: "A",
    isAnimating: false
};

function getShowcaseList() {
    const featured = allProducts.filter(p => p.inShowcase !== false);
    const pool = featured.length ? featured : allProducts;
    if (showcaseState.type === "all") return pool;
    const byCat = pool.filter(p => p.category === showcaseState.type);
    return byCat.length ? byCat : pool;
}

function adjustHexColor(hex, amount) {
    const clean = String(hex || "").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
    const num = parseInt(clean, 16);
    const clamp = v => Math.max(0, Math.min(255, v));
    const r = clamp((num >> 16) + amount);
    const g = clamp(((num >> 8) & 0xff) + amount);
    const b = clamp((num & 0xff) + amount);
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function buildShowcaseTheme(hexColor) {
    const base = /^#[0-9a-fA-F]{6}$/.test(String(hexColor || "")) ? hexColor : "#1f2937";
    const light = adjustHexColor(base, 48);
    const dark = adjustHexColor(base, -54);

    const num = parseInt(base.slice(1), 16);
    const r = num >> 16;
    const g = (num >> 8) & 0xff;
    const b = num & 0xff;
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;

    return {
        bg: `radial-gradient(ellipse 68% 72% at 50% 62%, ${light} 0%, ${base} 52%, ${dark} 100%)`,
        lightTheme: luminance > 165
    };
}

function renderShowcaseImage(item) {
    return `<img src="${item.image}" alt="${item.name}" class="showcase-garment-img" />`;
}

function renderShowcaseContent(item, nextItem) {
    const heroEl = document.getElementById("heroUniverse") || document.getElementById("heroShowcase");
    if (!heroEl || !item) return;

    const theme = buildShowcaseTheme(item.showcaseColor || item.colors?.[0] || "#1f2937");
    heroEl.style.background = theme.bg;
    heroEl.classList.toggle("light-theme", theme.lightTheme);

    document.getElementById("showcaseBadge").textContent = item.categoryLabel || "تشكيلة AURA";
    document.getElementById("showcaseHeadline").textContent = item.name;
    document.getElementById("showcaseSub").textContent = item.description || "قطعة مميزة من تشكيلة AURA بخامات عالية الجودة وتصميم عصري.";
    document.getElementById("showcasePrice").textContent = `${item.price} ج.م`;

    const oldEl = document.getElementById("showcaseOldPrice");
    oldEl.textContent = item.oldPrice ? `${item.oldPrice} ج.م` : "";
    oldEl.style.display = item.oldPrice ? "block" : "none";

    const sizes = item.sizes?.length ? item.sizes : ["M", "L", "XL"];
    if (!sizes.includes(showcaseState.size)) showcaseState.size = sizes[0];
    document.getElementById("showcaseSizes").innerHTML = sizes
        .map(s => `<button type="button" class="sc-size-pill ${s === showcaseState.size ? "selected" : ""}" onclick="pickShowcaseSize('${s}')">${s}</button>`)
        .join("");

    const previewBtn = document.getElementById("showcaseNextPreview");
    const previewThumb = document.getElementById("nextPreviewThumb");
    if (nextItem && nextItem.id !== item.id) {
        previewBtn.style.display = "inline-block";
        previewThumb.innerHTML = `<img src="${nextItem.image}" alt="${nextItem.name}" class="next-preview-img" />`;
    } else {
        previewBtn.style.display = "none";
        previewThumb.innerHTML = "";
    }
}

window.pickShowcaseSize = (size) => {
    showcaseState.size = size;
    document.querySelectorAll(".sc-size-pill").forEach(btn => {
        btn.classList.toggle("selected", btn.textContent === size);
    });
};

function navigateShowcase(delta) {
    if (showcaseState.isAnimating) return;
    const list = getShowcaseList();
    if (list.length <= 1) return;

    const direction = delta > 0 ? "next" : "prev";
    showcaseState.index = (showcaseState.index + delta + list.length) % list.length;
    const nextIdx = (showcaseState.index + 1) % list.length;
    const currentItem = list[showcaseState.index];
    const nextItem = list[nextIdx];

    const layerA = document.getElementById("garmentLayerA");
    const layerB = document.getElementById("garmentLayerB");
    const outLayer = showcaseState.activeLayer === "A" ? layerA : layerB;
    const inLayer = showcaseState.activeLayer === "A" ? layerB : layerA;

    showcaseState.isAnimating = true;
    inLayer.innerHTML = renderShowcaseImage(currentItem);

    outLayer.className = `garment-layer fly-out-${direction}`;
    inLayer.className = `garment-layer fly-in-${direction}`;
    renderShowcaseContent(currentItem, nextItem);

    setTimeout(() => {
        outLayer.className = "garment-layer";
        inLayer.className = "garment-layer active";
        showcaseState.activeLayer = showcaseState.activeLayer === "A" ? "B" : "A";
        showcaseState.isAnimating = false;
    }, 660);
}

function renderShowcaseInitial() {
    const list = getShowcaseList();
    const layerA = document.getElementById("garmentLayerA");
    const layerB = document.getElementById("garmentLayerB");
    if (!list.length) {
        layerA.innerHTML = "";
        layerB.innerHTML = "";
        return;
    }

    showcaseState.index = 0;
    const item = list[0];
    const nextItem = list[1 % list.length];

    layerA.innerHTML = renderShowcaseImage(item);
    layerA.className = "garment-layer active";
    layerB.className = "garment-layer";
    showcaseState.activeLayer = "A";
    renderShowcaseContent(item, nextItem);
}

function renderShowcaseTabs(categories) {
    const tabsEl = document.getElementById("showcaseTabs");
    if (!tabsEl) return;
    const featured = allProducts.filter(p => p.inShowcase !== false);
    const pool = featured.length ? featured : allProducts;
    const visibleCats = (categories || []).filter(c => pool.some(p => p.category === c.slug));

    tabsEl.innerHTML = `
      <button type="button" class="showcase-tab active" data-type="all">الكل</button>
      ${visibleCats.map(c => `<button type="button" class="showcase-tab" data-type="${c.slug}">${c.label}</button>`).join("")}
    `;
}

function initShowcase(categories) {
    if (!document.getElementById("heroShowcase")) return;
    renderShowcaseTabs(categories);
    renderShowcaseInitial();

    document.getElementById("showcaseNextBtn")?.addEventListener("click", () => navigateShowcase(1));
    document.getElementById("showcasePrevBtn")?.addEventListener("click", () => navigateShowcase(-1));
    document.getElementById("showcaseNextPreview")?.addEventListener("click", () => navigateShowcase(1));

    document.getElementById("showcaseTabs")?.addEventListener("click", (e) => {
        const btn = e.target.closest(".showcase-tab");
        if (!btn) return;
        document.querySelectorAll(".showcase-tab").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        showcaseState.type = btn.dataset.type;
        renderShowcaseInitial();
    });

    document.getElementById("showcaseAddBtn")?.addEventListener("click", () => {
        const list = getShowcaseList();
        const item = list[showcaseState.index];
        if (!item) return;
        const color = item.colors?.[0] || item.showcaseColor || "#111111";
        Store.addToCart(item, showcaseState.size, color);
        renderCart();
        showToast(`تم إضافة "${item.name}" (${showcaseState.size})`);
    });

    // دعم السحب يمين وشمال بالماوس أو الإصبع على الصورة
    const area = document.getElementById("showcaseGarmentArea");
    if (area) {
        let startX = 0;
        let dragging = false;
        area.addEventListener("pointerdown", (e) => {
            dragging = true;
            startX = e.clientX;
        });
        area.addEventListener("pointerup", (e) => {
            if (!dragging) return;
            dragging = false;
            const dx = e.clientX - startX;
            if (Math.abs(dx) >= 35) {
                navigateShowcase(dx < 0 ? 1 : -1);
            }
        });
        area.addEventListener("pointercancel", () => { dragging = false; });
    }
}

init();