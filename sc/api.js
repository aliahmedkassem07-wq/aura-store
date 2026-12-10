// طبقة البيانات المحلية (LocalStorage)
const DB_KEYS = {
    ORDERS: "aura_db_orders",
    SETTINGS: "aura_db_settings",
    COMPLAINTS: "aura_db_complaints",
    PRODUCTS: "aura_db_products",
    CATEGORIES: "aura_db_categories",
    PROMOS: "aura_db_promos",
    BANNER: "aura_db_banner",
    USER: "aura_auth_user"
};

const DEFAULT_CATEGORIES = [
    { slug: "hoodies", label: "هوديز" },
    { slug: "tshirts", label: "تيشيرتات" },
    { slug: "jackets", label: "جاكيتات" },
    { slug: "pants", label: "بناطيل" }
];

const DEFAULT_PRODUCTS = [
    {
        id: 1,
        name: "هودي أوفرسايز أسود ملكي",
        category: "hoodies",
        categoryLabel: "هوديز",
        price: 950,
        oldPrice: 1200,
        image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=600&q=80",
        sizes: ["M", "L", "XL"],
        colors: ["#111111", "#2c3e50", "#4a4a4a"],
        inShowcase: true,
        showcaseColor: "#27272a",
        description: "هودي قطن 100% مبطن تقيل بقصة أوفرسايز مريحة ومناسبة للشتاء."
    },
    {
        id: 2,
        name: "تيشيرت قطن ثقيل - أبيض",
        category: "tshirts",
        categoryLabel: "تيشيرتات",
        price: 480,
        oldPrice: null,
        image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80",
        sizes: ["S", "M", "L", "XL"],
        colors: ["#ffffff", "#000000", "#d4af37"],
        inShowcase: true,
        showcaseColor: "#e5e7eb",
        description: "تيشيرت بيزك بخامة قطن معالج ضد الانكماش والوبرة."
    },
    {
        id: 3,
        name: "جاكيت بامبر شتوي فخم",
        category: "jackets",
        categoryLabel: "جاكيتات",
        price: 1650,
        oldPrice: 1950,
        image: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=600&q=80",
        sizes: ["M", "L", "XL"],
        colors: ["#1f2937", "#3f4e4f"],
        inShowcase: true,
        showcaseColor: "#7c6250",
        description: "جاكيت مقاوم للماء والرياح ببطانة داخلية دافئة وجيوب بسوستة."
    },
    {
        id: 4,
        name: "بنطلون كارجو ستريت وير",
        category: "pants",
        categoryLabel: "بناطيل",
        price: 820,
        oldPrice: null,
        image: "https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?auto=format&fit=crop&w=600&q=80",
        sizes: ["M", "L", "XL"],
        colors: ["#2b2d42", "#4a5d4e"],
        inShowcase: true,
        showcaseColor: "#9b0b38",
        description: "بنطلون كارجو بـ 6 جيوب عملية وخامة جباردين مرنة."
    }
];

const DEFAULT_PROMOS = [
    { code: "AURA20", percent: 20 },
    { code: "WELCOME10", percent: 10 }
];

const DEFAULT_BANNER = {
    active: true,
    text: "🔥 عرض الشتاء: خصم إضافي 20% باستخدام كود AURA20 + شحن مجاني فوق 1500 ج.م"
};

const DEFAULT_SETTINGS = {
    whatsapp: "201000000000",
    phone: "01000000000",
    email: "support@aura.com",
    hours: "يومياً من 10 صباحاً حتى 10 مساءً",
    facebook: "https://facebook.com",
    instagram: "https://instagram.com",
    tiktok: "https://tiktok.com"
};

function readDB(key, fallback) {
    const raw = localStorage.getItem(key);
    if (!raw) {
        localStorage.setItem(key, JSON.stringify(fallback));
        return JSON.parse(JSON.stringify(fallback));
    }
    return JSON.parse(raw);
}

function writeDB(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
}

// مخزن IndexedDB للمنتجات والطلبات لتفادي حد 5MB في localStorage
let idbPromise = null;
function openStoreIDB() {
    if (typeof indexedDB === "undefined") return Promise.reject(new Error("NO_IDB"));
    if (!idbPromise) {
        idbPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open("aura_store_idb", 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains("kv")) {
                    db.createObjectStore("kv");
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => {
                idbPromise = null;
                reject(req.error);
            };
        });
    }
    return idbPromise;
}

async function idbGet(key) {
    const db = await openStoreIDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("kv", "readonly");
        const req = tx.objectStore("kv").get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function idbSet(key, value) {
    const db = await openStoreIDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("kv", "readwrite");
        const req = tx.objectStore("kv").put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
}

async function readLargeDB(key, fallback) {
    try {
        const existing = await idbGet(key);
        if (existing !== undefined) return existing;

        // Migrate any existing data from localStorage once and free up localStorage quota
        const legacyRaw = localStorage.getItem(key);
        const seed = legacyRaw ? JSON.parse(legacyRaw) : JSON.parse(JSON.stringify(fallback));
        await idbSet(key, seed);
        if (legacyRaw) localStorage.removeItem(key);
        return seed;
    } catch {
        return readDB(key, fallback);
    }
}

async function writeLargeDB(key, data) {
    try {
        await idbSet(key, data);
    } catch {
        writeDB(key, data);
    }
}

const API = {
    // ===== Auth =====
    async login(email, password) {
        const cleanEmail = email.trim().toLowerCase();
        if (cleanEmail === "admin@aura.com" && password === "admin123") {
            const adminUser = { name: "الأدمن", email: cleanEmail, role: "admin" };
            writeDB(DB_KEYS.USER, adminUser);
            return { success: true, user: adminUser };
        }
        if (cleanEmail && password.length >= 4) {
            const customer = { name: cleanEmail.split("@")[0], email: cleanEmail, role: "customer" };
            writeDB(DB_KEYS.USER, customer);
            return { success: true, user: customer };
        }
        return { success: false, message: "بيانات الدخول غير صحيحة" };
    },

    logout() {
        localStorage.removeItem(DB_KEYS.USER);
        localStorage.removeItem("aura_auth_session");
    },

    getCurrentUser() {
        const raw = localStorage.getItem(DB_KEYS.USER);
        return raw ? JSON.parse(raw) : null;
    },

    // ===== Products =====
    async getProducts() {
        return readLargeDB(DB_KEYS.PRODUCTS, DEFAULT_PRODUCTS);
    },

    async getProductById(id) {
        const list = await this.getProducts();
        return list.find(p => p.id === Number(id)) || null;
    },

    async addProduct(productData) {
        const list = await this.getProducts();
        const newProduct = { ...productData, id: Date.now() };
        list.unshift(newProduct);
        await writeLargeDB(DB_KEYS.PRODUCTS, list);
        return newProduct;
    },

    async updateProduct(id, updatedData) {
        const list = await this.getProducts();
        const index = list.findIndex(p => p.id === Number(id));
        if (index !== -1) {
            list[index] = { ...list[index], ...updatedData, id: Number(id) };
            await writeLargeDB(DB_KEYS.PRODUCTS, list);
            return list[index];
        }
        return null;
    },

    async deleteProduct(id) {
        const list = (await this.getProducts()).filter(p => p.id !== Number(id));
        await writeLargeDB(DB_KEYS.PRODUCTS, list);
    },

    // ===== Categories =====
    async getCategories() {
        return readDB(DB_KEYS.CATEGORIES, DEFAULT_CATEGORIES);
    },

    async addCategory(label, slug) {
        const list = await this.getCategories();
        const rawSlug = String(slug || "").trim().toLowerCase().replace(/[^a-z0-9-\s]/g, "").replace(/\s+/g, "-");
        const cleanSlug = rawSlug || `cat-${Date.now()}`;
        if (list.some(c => c.slug === cleanSlug)) {
            return { success: false, message: "القسم موجود بالفعل" };
        }
        list.push({ slug: cleanSlug, label: label.trim() });
        writeDB(DB_KEYS.CATEGORIES, list);
        return { success: true };
    },

    async updateCategory(oldSlug, newLabel, newSlug) {
        const list = await this.getCategories();
        const idx = list.findIndex(c => c.slug === oldSlug);
        if (idx === -1) return { success: false, message: "القسم غير موجود" };

        const cleanLabel = String(newLabel || "").trim();
        if (!cleanLabel) return { success: false, message: "اسم القسم مطلوب" };

        const rawSlug = String(newSlug || "").trim().toLowerCase().replace(/[^a-z0-9-\s]/g, "").replace(/\s+/g, "-");
        const cleanSlug = rawSlug || oldSlug;
        if (cleanSlug !== oldSlug && list.some(c => c.slug === cleanSlug)) {
            return { success: false, message: "هذا المعرّف مستخدم لقسم آخر" };
        }

        list[idx] = { slug: cleanSlug, label: cleanLabel };
        writeDB(DB_KEYS.CATEGORIES, list);

        // Update linked products so their category label/slug stay in sync
        const products = await this.getProducts();
        let changed = false;
        for (const p of products) {
            if (p.category === oldSlug) {
                p.category = cleanSlug;
                p.categoryLabel = cleanLabel;
                changed = true;
            }
        }
        if (changed) {
            await writeLargeDB(DB_KEYS.PRODUCTS, products);
        }

        return { success: true };
    },

    async deleteCategory(slug) {
        const list = (await this.getCategories()).filter(c => c.slug !== slug);
        writeDB(DB_KEYS.CATEGORIES, list);
    },

    // ===== Promos & Offers =====
    async getPromos() {
        return readDB(DB_KEYS.PROMOS, DEFAULT_PROMOS);
    },

    async addPromo(code, percent) {
        const list = await this.getPromos();
        const cleanCode = code.trim().toUpperCase();
        const filtered = list.filter(p => p.code !== cleanCode);
        filtered.push({ code: cleanCode, percent: Number(percent) });
        writeDB(DB_KEYS.PROMOS, filtered);
    },

    async deletePromo(code) {
        const list = (await this.getPromos()).filter(p => p.code !== code);
        writeDB(DB_KEYS.PROMOS, list);
    },

    async validatePromo(code) {
        const list = await this.getPromos();
        const found = list.find(p => p.code === code.trim().toUpperCase());
        if (found) return { valid: true, rate: found.percent / 100, label: `${found.percent}%`, code: found.code };
        return { valid: false, rate: 0, label: "", code: "" };
    },

    async getOfferBanner() {
        return readDB(DB_KEYS.BANNER, DEFAULT_BANNER);
    },

    async updateOfferBanner(bannerData) {
        writeDB(DB_KEYS.BANNER, bannerData);
    },

    // ===== Orders =====
    async getOrders() {
        return readLargeDB(DB_KEYS.ORDERS, []);
    },

    async getOrderByNumber(orderNumber) {
        const cleanNum = String(orderNumber).replace("#", "").trim();
        const list = await this.getOrders();
        return list.find(o => String(o.orderNumber) === cleanNum) || null;
    },

    async createOrder(orderPayload) {
        const list = await this.getOrders();
        const orderNumber = Math.floor(100000 + Math.random() * 900000);
        const newOrder = {
            id: Date.now(),
            orderNumber,
            ...orderPayload,
            status: "قيد المراجعة",
            createdAt: new Date().toLocaleString("ar-EG")
        };
        list.unshift(newOrder);
        await writeLargeDB(DB_KEYS.ORDERS, list);
        return { success: true, orderNumber, order: newOrder };
    },

    async updateOrderStatus(id, newStatus) {
        const list = await this.getOrders();
        const target = list.find(o => o.id === Number(id));
        if (target) {
            target.status = newStatus;
            await writeLargeDB(DB_KEYS.ORDERS, list);
        }
    },

    async deleteOrder(id) {
        const list = (await this.getOrders()).filter(o => o.id !== Number(id));
        await writeLargeDB(DB_KEYS.ORDERS, list);
    },

    // ===== Support & Social Settings =====
    async getSettings() {
        return readDB(DB_KEYS.SETTINGS, DEFAULT_SETTINGS);
    },

    async updateSettings(newSettings) {
        writeDB(DB_KEYS.SETTINGS, newSettings);
    },

    // ===== Complaints =====
    async getComplaints() {
        return readDB(DB_KEYS.COMPLAINTS, []);
    },

    async addComplaint(data) {
        const list = await this.getComplaints();
        const item = {
            ...data,
            id: Date.now(),
            status: "جديدة",
            createdAt: new Date().toLocaleString("ar-EG")
        };
        list.unshift(item);
        writeDB(DB_KEYS.COMPLAINTS, list);
        return item;
    },

    async toggleComplaintStatus(id) {
        const list = await this.getComplaints();
        const target = list.find(c => c.id === Number(id));
        if (target) {
            target.status = target.status === "جديدة" ? "تم الحل" : "جديدة";
            writeDB(DB_KEYS.COMPLAINTS, list);
        }
    },

    async deleteComplaint(id) {
        const list = (await this.getComplaints()).filter(c => c.id !== Number(id));
        writeDB(DB_KEYS.COMPLAINTS, list);
    }
};
