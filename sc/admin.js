const currentUser = API.getCurrentUser();
if (!currentUser || currentUser.role !== "admin") {
    window.location.href = "index.html";
}

let cachedOrders = [];
let cachedProducts = [];
let cachedCategories = [];
let editingOldImage = "";
let originalProductImage = "";
let processedProductImage = "";
let currentOrderFilter = "all";

const toast = document.getElementById("toast");
function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2200);
}

document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn, .tab-panel").forEach(el => el.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(btn.dataset.tab).classList.add("active");
    });
});

document.getElementById("adminLogoutBtn").addEventListener("click", () => {
    API.logout();
    window.location.href = "index.html";
});

function encodeCanvasTransparent(canvas) {
    const webp = canvas.toDataURL("image/webp", 0.86);
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async () => {
            try {
                const img = await loadImageElement(reader.result);
                const maxDim = 720;
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                const w = Math.max(1, Math.round(img.width * scale));
                const h = Math.max(1, Math.round(img.height * scale));
                const canvas = document.createElement("canvas");
                canvas.width = w;
                canvas.height = h;
                canvas.getContext("2d").drawImage(img, 0, 0, w, h);
                resolve(encodeCanvasTransparent(canvas));
            } catch {
                resolve(reader.result);
            }
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function loadAll() {
    const [products, categories, promos, banner, settings, complaints, orders] = await Promise.all([
        API.getProducts(),
        API.getCategories(),
        API.getPromos(),
        API.getOfferBanner(),
        API.getSettings(),
        API.getComplaints(),
        API.getOrders()
    ]);
    cachedProducts = products;
    cachedCategories = categories;
    document.getElementById("productsCount").textContent = products.length;
    document.getElementById("adminProductsList").innerHTML = products.map(p => `
    <div class="admin-item">
      <div class="admin-item-left">
        <img src="${p.image}" alt="${p.name}" />
        <div>
          <strong>${p.name}</strong>
          <div style="font-size:0.82rem;color:#9ca3af;">
            ${p.categoryLabel} | ${p.price} ج.م ${p.oldPrice ? `(قبل الخصم: ${p.oldPrice})` : ""} ${p.inShowcase !== false ? "• في الواجهة" : ""}
          </div>
        </div>
      </div>
      <div class="item-actions">
        <button class="edit-btn" onclick="startEditProd(${p.id})">تعديل</button>
        <button class="delete-btn" onclick="deleteProd(${p.id})">حذف</button>
      </div>
    </div>
  `).join("");

    document.getElementById("pCategory").innerHTML = categories
        .map(c => `<option value="${c.slug}">${c.label}</option>`)
        .join("");

    document.getElementById("categoriesCount").textContent = categories.length;
    document.getElementById("adminCategoriesList").innerHTML = categories.map(c => {
        const prodCount = products.filter(p => p.category === c.slug).length;
        return `
    <div class="admin-item">
      <div>
        <strong>${c.label}</strong>
        <small style="color:#9ca3af;">(${c.slug}) • ${prodCount} منتج</small>
      </div>
      <div class="item-actions">
        <button class="edit-btn" onclick="startEditCat('${c.slug}')">تعديل</button>
        <button class="delete-btn" onclick="deleteCat('${c.slug}')">حذف</button>
      </div>
    </div>
  `;
    }).join("");

    document.getElementById("bannerActive").checked = banner.active;
    document.getElementById("bannerText").value = banner.text;

    document.getElementById("adminPromosList").innerHTML = promos.map(pr => `
    <div class="admin-item">
      <div><strong>${pr.code}</strong> — خصم ${pr.percent}%</div>
      <button class="delete-btn" onclick="deletePr('${pr.code}')">حذف</button>
    </div>
  `).join("");
    // تعبئة بيانات السوشيال وخدمة العملاء
    document.getElementById("sWhatsapp").value = settings.whatsapp || "";
    document.getElementById("sPhone").value = settings.phone || "";
    document.getElementById("sEmail").value = settings.email || "";
    document.getElementById("sHours").value = settings.hours || "";
    document.getElementById("sFacebook").value = settings.facebook || "";
    document.getElementById("sInstagram").value = settings.instagram || "";
    document.getElementById("sTiktok").value = settings.tiktok || "";

    // عرض الشكاوى
    const openCount = complaints.filter(c => c.status === "جديدة").length;
    document.getElementById("complaintsCount").textContent = openCount;

    const compList = document.getElementById("adminComplaintsList");
    if (complaints.length === 0) {
        compList.innerHTML = `<p style="color:#9ca3af;text-align:center;padding:20px;">مفيش شكاوى حالياً.</p>`;
    } else {
        compList.innerHTML = complaints.map(c => `
      <div class="complaint-card">
        <div class="complaint-top">
          <strong>${c.subject}</strong>
          <span class="status-pill ${c.status === "تم الحل" ? "done" : ""}">${c.status}</span>
        </div>
        <div class="complaint-meta">${c.name} | ${c.phone} — ${c.createdAt}</div>
        <p class="complaint-msg">${c.message}</p>
        <div class="complaint-actions">
          <button class="resolve-btn" onclick="toggleComp(${c.id})">
            ${c.status === "جديدة" ? "تحديد كـ تم الحل" : "إعادة فتح"}
          </button>
          <button class="delete-btn" onclick="deleteComp(${c.id})">حذف</button>
        </div>
      </div>
    `).join("");
    }
    cachedOrders = orders;
    renderOrders();
}

function setProductPreview(origSrc, currentSrc = origSrc) {
    const box = document.getElementById("bgRemoverBox");
    const img = document.getElementById("pImagePreview");
    const restoreBtn = document.getElementById("restoreBgBtn");
    if (!currentSrc) {
        box.style.display = "none";
        img.removeAttribute("src");
        restoreBtn.style.display = "none";
        return;
    }
    box.style.display = "flex";
    img.src = currentSrc;
    restoreBtn.style.display = origSrc && currentSrc !== origSrc ? "inline-block" : "none";
}

function loadImageElement(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        if (!src.startsWith("data:") && !src.startsWith("blob:")) {
            img.crossOrigin = "anonymous";
        }
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("LOAD_FAILED"));
        img.src = src;
    });
}

function colorDist(r1, g1, b1, r2, g2, b2) {
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return Math.sqrt(dr * dr + dg * dg + db * db);
}

async function removeImageBackground(src, tolerance = 38) {
    const img = await loadImageElement(src);
    const maxDim = 480;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);

    // Will throw SecurityError if external URL lacks CORS headers
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Sample corners to estimate dominant backdrop color
    const corners = [
        0,
        (w - 1) * 4,
        (h - 1) * w * 4,
        ((h - 1) * w + (w - 1)) * 4
    ];
    let bgR = 0, bgG = 0, bgB = 0, count = 0;
    for (const idx of corners) {
        if (data[idx + 3] > 20) {
            bgR += data[idx];
            bgG += data[idx + 1];
            bgB += data[idx + 2];
            count++;
        }
    }
    if (count === 0) return src;
    bgR = Math.round(bgR / count);
    bgG = Math.round(bgG / count);
    bgB = Math.round(bgB / count);

    const visited = new Uint8Array(w * h);
    const removed = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x, y) => {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const p = y * w + x;
        if (visited[p]) return;
        const i = p * 4;
        if (data[i + 3] <= 15) {
            visited[p] = 1;
            removed[p] = 1;
            queue[tail++] = p;
            return;
        }
        const dBg = colorDist(data[i], data[i + 1], data[i + 2], bgR, bgG, bgB);
        if (dBg <= tolerance * 1.45) {
            visited[p] = 1;
            removed[p] = 1;
            queue[tail++] = p;
        }
    };

    for (let x = 0; x < w; x++) {
        tryEnqueue(x, 0);
        tryEnqueue(x, h - 1);
    }
    for (let y = 1; y < h - 1; y++) {
        tryEnqueue(0, y);
        tryEnqueue(w - 1, y);
    }

    const neighborTol = tolerance * 0.52;
    const maxBgTol = tolerance * 1.85;
    while (head < tail) {
        const p = queue[head++];
        const x = p % w;
        const y = (p - x) / w;
        const pi = p * 4;
        const pr = data[pi], pg = data[pi + 1], pb = data[pi + 2];

        const neighbors = [p - 1, p + 1, p - w, p + w];
        const valid = [x > 0, x < w - 1, y > 0, y < h - 1];
        for (let k = 0; k < 4; k++) {
            if (!valid[k]) continue;
            const np = neighbors[k];
            if (visited[np]) continue;
            const ni = np * 4;
            if (data[ni + 3] <= 15) {
                visited[np] = 1;
                removed[np] = 1;
                queue[tail++] = np;
                continue;
            }
            const dBg = colorDist(data[ni], data[ni + 1], data[ni + 2], bgR, bgG, bgB);
            const dNbr = colorDist(data[ni], data[ni + 1], data[ni + 2], pr, pg, pb);
            if (dBg <= tolerance || (dNbr <= neighborTol && dBg <= maxBgTol)) {
                visited[np] = 1;
                removed[np] = 1;
                queue[tail++] = np;
            }
        }
    }

    // Apply transparency + 1px anti-aliased edge feathering
    for (let p = 0; p < w * h; p++) {
        const i = p * 4;
        if (removed[p]) {
            data[i + 3] = 0;
            continue;
        }
        const x = p % w;
        const y = (p - x) / w;
        const touchesBg =
            (x > 0 && removed[p - 1]) ||
            (x < w - 1 && removed[p + 1]) ||
            (y > 0 && removed[p - w]) ||
            (y < h - 1 && removed[p + w]);
        if (touchesBg) {
            const dBg = colorDist(data[i], data[i + 1], data[i + 2], bgR, bgG, bgB);
            if (dBg < tolerance * 1.7) {
                const factor = Math.max(0.25, Math.min(1, (dBg - tolerance * 0.6) / (tolerance * 1.1)));
                data[i + 3] = Math.round(data[i + 3] * factor);
            }
        }
    }
    ctx.putImageData(imgData, 0, 0);

    // Trim transparent margins for a clean centered product cutout
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] > 12) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }
    if (maxX < minX || maxY < minY) return encodeCanvasTransparent(canvas);

    const pad = 6;
    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
    const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);

    const out = document.createElement("canvas");
    out.width = cw;
    out.height = ch;
    out.getContext("2d").drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
    return encodeCanvasTransparent(out);
}

function resetProductForm() {
    document.getElementById("addProductForm").reset();
    document.getElementById("editProductId").value = "";
    document.getElementById("pShowcase").checked = true;
    document.getElementById("pShowcaseColor").value = "#1f2937";
    document.getElementById("bgTolerance").value = 38;
    document.getElementById("bgToleranceVal").textContent = "38";
    editingOldImage = "";
    originalProductImage = "";
    processedProductImage = "";
    setProductPreview("");
    document.getElementById("productFormTitle").textContent = "إضافة منتج جديد";
    document.getElementById("saveProductBtn").textContent = "حفظ المنتج";
    document.getElementById("cancelEditBtn").style.display = "none";
}

window.startEditProd = (id) => {
    const product = cachedProducts.find(p => p.id === Number(id));
    if (!product) return;

    document.getElementById("editProductId").value = product.id;
    document.getElementById("pName").value = product.name;
    document.getElementById("pCategory").value = product.category;
    document.getElementById("pPrice").value = product.price;
    document.getElementById("pOldPrice").value = product.oldPrice || "";
    document.getElementById("pSizes").value = (product.sizes || []).join(",");
    document.getElementById("pColors").value = (product.colors || []).join(",");
    document.getElementById("pImageUrl").value = product.image.startsWith("data:") ? "" : product.image;
    document.getElementById("pImageFile").value = "";
    document.getElementById("pDesc").value = product.description || "";
    document.getElementById("pShowcase").checked = product.inShowcase !== false;
    document.getElementById("pShowcaseColor").value = product.showcaseColor || product.colors?.[0] || "#1f2937";
    editingOldImage = product.image;
    originalProductImage = product.image;
    processedProductImage = product.image;
    setProductPreview(product.image);

    document.getElementById("productFormTitle").textContent = "تعديل المنتج";
    document.getElementById("saveProductBtn").textContent = "حفظ التعديلات";
    document.getElementById("cancelEditBtn").style.display = "inline-block";
    document.getElementById("addProductForm").scrollIntoView({ behavior: "smooth" });
};

document.getElementById("pImageFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const b64 = await fileToBase64(file);
    originalProductImage = b64;
    processedProductImage = b64;
    setProductPreview(b64);
});

document.getElementById("pImageUrl").addEventListener("input", (e) => {
    const url = e.target.value.trim();
    if (!url) {
        if (!document.getElementById("pImageFile").files[0] && !editingOldImage) {
            originalProductImage = "";
            processedProductImage = "";
            setProductPreview("");
        }
        return;
    }
    originalProductImage = url;
    processedProductImage = url;
    setProductPreview(url);
});

document.getElementById("bgTolerance").addEventListener("input", (e) => {
    document.getElementById("bgToleranceVal").textContent = e.target.value;
});

document.getElementById("removeBgBtn").addEventListener("click", async () => {
    const source = originalProductImage || processedProductImage;
    if (!source) return showToast("اختر صورة أولاً");

    const btn = document.getElementById("removeBgBtn");
    const tol = Number(document.getElementById("bgTolerance").value) || 38;
    btn.disabled = true;
    btn.textContent = "جاري الإزالة...";

    try {
        const cutout = await removeImageBackground(source, tol);
        processedProductImage = cutout;
        setProductPreview(originalProductImage, cutout);
        showToast("تمت إزالة الخلفية بنجاح ✨");
    } catch (err) {
        if (err?.name === "SecurityError") {
            showToast("هذا الرابط يمنع التعديل المباشر، نزّل الصورة وارفعها من جهازك");
        } else {
            showToast("تعذر تحميل الصورة لإزالة الخلفية");
        }
    } finally {
        btn.disabled = false;
        btn.textContent = "✨ إزالة الخلفية";
    }
});

document.getElementById("restoreBgBtn").addEventListener("click", () => {
    if (!originalProductImage) return;
    processedProductImage = originalProductImage;
    setProductPreview(originalProductImage);
    showToast("تم استرجاع الصورة الأصلية");
});

document.getElementById("cancelEditBtn").addEventListener("click", resetProductForm);

document.getElementById("addProductForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("editProductId").value;
    const catSelect = document.getElementById("pCategory");
    const fileInput = document.getElementById("pImageFile");
    let image = processedProductImage || document.getElementById("pImageUrl").value.trim();

    if (!image && fileInput.files[0]) {
        image = await fileToBase64(fileInput.files[0]);
    } else if (!image && editId) {
        image = editingOldImage;
    }

    if (!image) {
        return showToast("حط رابط صورة أو ارفع صورة من جهازك");
    }

    const oldPriceVal = document.getElementById("pOldPrice").value;
    const productData = {
        name: document.getElementById("pName").value.trim(),
        category: catSelect.value,
        categoryLabel: catSelect.options[catSelect.selectedIndex].text,
        price: Number(document.getElementById("pPrice").value),
        oldPrice: oldPriceVal ? Number(oldPriceVal) : null,
        sizes: document.getElementById("pSizes").value.split(",").map(s => s.trim()).filter(Boolean),
        colors: document.getElementById("pColors").value.split(",").map(c => c.trim()).filter(Boolean),
        image,
        description: document.getElementById("pDesc").value.trim(),
        inShowcase: document.getElementById("pShowcase").checked,
        showcaseColor: document.getElementById("pShowcaseColor").value
    };

    try {
        if (editId) {
            await API.updateProduct(editId, productData);
            showToast("تم تعديل المنتج بنجاح");
        } else {
            await API.addProduct(productData);
            showToast("تمت إضافة المنتج بنجاح");
        }

        resetProductForm();
        loadAll();
    } catch (err) {
        showToast("تعذر حفظ المنتج: " + (err?.message || "المساحة ممتلئة"));
    }
});

window.deleteProd = async (id) => {
    await API.deleteProduct(id);
    showToast("تم حذف المنتج");
    loadAll();
};

function resetCategoryForm() {
    document.getElementById("addCategoryForm").reset();
    document.getElementById("editCategorySlug").value = "";
    document.getElementById("categoryFormTitle").textContent = "إضافة قسم جديد";
    document.getElementById("saveCategoryBtn").textContent = "إضافة القسم";
    document.getElementById("cancelCatEditBtn").style.display = "none";
}

window.startEditCat = (slug) => {
    const cat = cachedCategories.find(c => c.slug === slug);
    if (!cat) return;
    document.getElementById("editCategorySlug").value = cat.slug;
    document.getElementById("cLabel").value = cat.label;
    document.getElementById("cSlug").value = cat.slug;
    document.getElementById("categoryFormTitle").textContent = "تعديل القسم";
    document.getElementById("saveCategoryBtn").textContent = "حفظ التعديلات";
    document.getElementById("cancelCatEditBtn").style.display = "inline-block";
    document.getElementById("addCategoryForm").scrollIntoView({ behavior: "smooth" });
};

document.getElementById("cancelCatEditBtn").addEventListener("click", resetCategoryForm);

document.getElementById("addCategoryForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editSlug = document.getElementById("editCategorySlug").value;
    const label = document.getElementById("cLabel").value;
    const slug = document.getElementById("cSlug").value;

    const res = editSlug
        ? await API.updateCategory(editSlug, label, slug)
        : await API.addCategory(label, slug);

    if (!res.success) return showToast(res.message);
    resetCategoryForm();
    showToast(editSlug ? "تم تعديل القسم بنجاح" : "تمت إضافة القسم بنجاح");
    loadAll();
});

window.deleteCat = async (slug) => {
    await API.deleteCategory(slug);
    showToast("تم حذف القسم");
    loadAll();
};

document.getElementById("bannerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await API.updateOfferBanner({
        active: document.getElementById("bannerActive").checked,
        text: document.getElementById("bannerText").value.trim()
    });
    showToast("تم تحديث شريط العروض");
});

document.getElementById("addPromoForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await API.addPromo(
        document.getElementById("promoCode").value,
        document.getElementById("promoPercent").value
    );
    e.target.reset();
    showToast("تمت إضافة كود الخصم");
    loadAll();
});

window.deletePr = async (code) => {
    await API.deletePromo(code);
    showToast("تم حذف الكود");
    loadAll();
};
document.getElementById("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await API.updateSettings({
        whatsapp: document.getElementById("sWhatsapp").value.trim(),
        phone: document.getElementById("sPhone").value.trim(),
        email: document.getElementById("sEmail").value.trim(),
        hours: document.getElementById("sHours").value.trim(),
        facebook: document.getElementById("sFacebook").value.trim(),
        instagram: document.getElementById("sInstagram").value.trim(),
        tiktok: document.getElementById("sTiktok").value.trim()
    });
    showToast("تم حفظ بيانات التواصل والسوشيال");
});

window.toggleComp = async (id) => {
    await API.toggleComplaintStatus(id);
    loadAll();
};

window.deleteComp = async (id) => {
    await API.deleteComplaint(id);
    showToast("تم حذف الشكوى");
    loadAll();
};
function getStatusClass(status) {
    if (status === "تم التسليم") return "delivered";
    if (status === "تم الشحن") return "shipped";
    if (status === "جاري التجهيز") return "preparing";
    if (status === "ملغي") return "cancelled";
    return "pending";
}

function renderOrders() {
    const pendingCount = cachedOrders.filter(o => o.status === "قيد المراجعة").length;
    const totalRevenue = cachedOrders
        .filter(o => o.status !== "ملغي")
        .reduce((sum, o) => sum + (o.totals?.total || 0), 0);

    document.getElementById("pendingOrdersCount").textContent = pendingCount;
    document.getElementById("statTotalOrders").textContent = cachedOrders.length;
    document.getElementById("statPendingOrders").textContent = pendingCount;
    document.getElementById("statTotalRevenue").textContent = `${totalRevenue} ج.م`;

    const filtered = currentOrderFilter === "all"
        ? cachedOrders
        : cachedOrders.filter(o => o.status === currentOrderFilter);

    const listEl = document.getElementById("adminOrdersList");
    if (filtered.length === 0) {
        listEl.innerHTML = `<p style="color:#9ca3af;text-align:center;padding:30px;">مفيش طلبات في الحالة دي حالياً.</p>`;
        return;
    }

    const statuses = ["قيد المراجعة", "جاري التجهيز", "تم الشحن", "تم التسليم", "ملغي"];

    listEl.innerHTML = filtered.map(o => `
    <div class="order-card">
      <div class="order-top">
        <div>
          <strong>طلب #${o.orderNumber}</strong>
          <span class="order-date">${o.createdAt}</span>
        </div>
        <span class="order-badge ${getStatusClass(o.status)}">${o.status}</span>
      </div>

      <div class="order-customer">
        <div><strong>العميل:</strong> ${o.customer.name}</div>
        <div><strong>الموبايل:</strong> <a href="tel:${o.customer.phone}">${o.customer.phone}</a></div>
        <div><strong>العنوان:</strong> ${o.customer.address}</div>
      </div>

      <div class="order-items-box">
        ${o.items.map(item => `
          <div class="order-item-row">
            <span>${item.name} — مقاس (${item.size}) × ${item.qty}</span>
            <span>${item.price * item.qty} ج.م</span>
          </div>
        `).join("")}
      </div>

      <div class="order-footer">
        <div class="order-totals">
          الإجمالي: <strong>${o.totals.total} ج.م</strong>
          <small>(شحن: ${o.totals.shipping === 0 ? "مجاني" : o.totals.shipping + " ج.م"}${o.totals.discount > 0 ? " | خصم: -" + o.totals.discount + " ج.م" : ""})</small>
        </div>

        <div class="order-controls">
          ${buildOrderWhatsAppUrl(o)
                ? `<a href="${buildOrderWhatsAppUrl(o)}" target="_blank" rel="noopener" class="wa-send-btn">إرسال واتساب ↗</a>`
                : ""}
          <select class="status-select" onchange="changeOrderStatus(${o.id}, this.value)">
            ${statuses.map(st => `<option value="${st}" ${o.status === st ? "selected" : ""}>${st}</option>`).join("")}
          </select>
          <button class="delete-btn" onclick="deleteOrd(${o.id})">حذف</button>
        </div>
      </div>
    </div>
  `).join("");
}

document.getElementById("orderStatusFilter").addEventListener("change", (e) => {
    currentOrderFilter = e.target.value;
    renderOrders();
});

window.changeOrderStatus = async (id, status) => {
    await API.updateOrderStatus(id, status);
    showToast(`تم تحديث حالة الطلب إلى "${status}"`);
    loadAll();
};

window.deleteOrd = async (id) => {
    await API.deleteOrder(id);
    showToast("تم حذف الطلب");
    loadAll();
};

function buildWhatsAppPhone(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    if (!digits) return "";
    // Convert Egyptian local 01xxxxxxxxx to international 201xxxxxxxxx
    if (digits.startsWith("0")) return `2${digits}`;
    return digits;
}

function buildOrderWhatsAppUrl(order) {
    const waPhone = buildWhatsAppPhone(order.customer?.phone);
    if (!waPhone) return "";

    const itemsSummary = order.items
        .map(i => `• ${i.name} (${i.size}) × ${i.qty}`)
        .join("\n");

    const msg = [
        `أهلاً بك يا ${order.customer.name} 👋`,
        `بخصوص طلبك رقم #${order.orderNumber} من متجر AURA (${order.status}):`,
        itemsSummary,
        `الإجمالي: ${order.totals.total} ج.م`,
        `شكراً لتسوقك معنا! ✨`
    ].join("\n");

    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
}

loadAll();