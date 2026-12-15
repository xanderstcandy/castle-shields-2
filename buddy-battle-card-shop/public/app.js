let currentUser = null;
let savedSessionUser = null;
let lastAdminPending = 0;
let meRequestGen = 0;

const els = {
  authScreen: document.getElementById("auth-screen"),
  shopScreen: document.getElementById("shop-screen"),
  authResume: document.getElementById("auth-resume"),
  authGuest: document.getElementById("auth-guest"),
  resumeUsername: document.getElementById("resume-username"),
  enterShopBtn: document.getElementById("enter-shop-btn"),
  resumeLogoutBtn: document.getElementById("resume-logout-btn"),
  coinBalance: document.getElementById("coin-balance"),
  authUsername: document.getElementById("auth-username"),
  signupForm: document.getElementById("signup-form"),
  loginForm: document.getElementById("login-form"),
  logoutBtn: document.getElementById("logout-btn"),
  myChecklist: document.getElementById("my-checklist"),
  myChecklistList: document.getElementById("my-checklist-list"),
  adminPanel: document.getElementById("admin-panel"),
  adminAlert: document.getElementById("admin-alert"),
  adminList: document.getElementById("admin-list"),
  adminUsersList: document.getElementById("admin-users-list"),
  adminCoinsForm: document.getElementById("admin-coins-form"),
  authMessage: document.getElementById("auth-message"),
  shopMessage: document.getElementById("shop-message")
};

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      res.status === 503 && data.error === "Database not configured."
        ? "Server database isn’t connected. In Render → buddy-battle-card-shop → Environment, paste DATABASE_URL from your Neon pooled URL (same as local .env), save, and redeploy."
        : data.error || "Request failed";
    throw new Error(msg);
  }
  return data;
}

function showAuthMessage(text) {
  els.authMessage.textContent = text || "";
}

function showShopMessage(text) {
  els.shopMessage.textContent = text || "";
}

function updateAuthGate(sessionUser) {
  savedSessionUser = sessionUser;
  if (currentUser) return;
  if (sessionUser?.username) {
    els.authResume.hidden = false;
    els.authGuest.hidden = true;
    els.resumeUsername.textContent = sessionUser.username;
  } else {
    els.authResume.hidden = true;
    els.authGuest.hidden = false;
  }
}

function setUser(user) {
  currentUser = user;
  if (user) {
    els.authScreen.hidden = true;
    els.shopScreen.hidden = false;
    els.authUsername.textContent = user.username;
    els.coinBalance.textContent = String(user.coins);
    els.myChecklist.hidden = false;
    els.adminPanel.hidden = !user.isAdmin;
    showAuthMessage("");
    if (user.isAdmin) {
      refreshAdmin();
      refreshAdminUsers();
    }
    refreshMyPurchases();
  } else {
    els.authScreen.hidden = false;
    els.shopScreen.hidden = true;
    updateAuthGate(savedSessionUser);
    els.coinBalance.textContent = "0";
    els.myChecklist.hidden = true;
    els.adminPanel.hidden = true;
    els.myChecklistList.innerHTML = "";
    els.adminList.innerHTML = "";
    showShopMessage("");
  }
  updateBuyButtons();
}

function updateBuyButtons() {
  document.querySelectorAll(".price-btn[data-card-id]").forEach((btn) => {
    const price = Number(btn.dataset.price);
    const canBuy = currentUser && currentUser.coins >= price;
    btn.disabled = !canBuy;
    btn.title = !currentUser
      ? "Sign in to buy"
      : !canBuy
        ? "Not enough coin"
        : "";
  });
}

async function refreshMe() {
  const gen = ++meRequestGen;
  try {
    const data = await api("/api/me");
    if (gen !== meRequestGen) return;
    if (currentUser) return;
    updateAuthGate(data.user?.username ? data.user : null);
    if (!data.user?.username) showAuthMessage("");
  } catch (err) {
    if (gen !== meRequestGen) return;
    if (!currentUser) {
      updateAuthGate(null);
      setUser(null);
    }
    showAuthMessage(err.message);
  }
}

async function signOut() {
  await api("/api/logout", { method: "POST" });
  savedSessionUser = null;
  setUser(null);
  updateAuthGate(null);
  showAuthMessage("");
}

async function refreshCoinsFromServer() {
  if (!currentUser) return;
  const data = await api("/api/me");
  if (!data.user || data.user.username !== currentUser.username) return;
  currentUser.coins = data.user.coins;
  els.coinBalance.textContent = String(data.user.coins);
  updateBuyButtons();
}

async function refreshAdminUsers() {
  if (!currentUser?.isAdmin) return;
  const data = await api("/api/admin/users");
  els.adminUsersList.innerHTML = "";
  for (const u of data.users) {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = u.username + (u.isAdmin ? " (admin)" : "");
    const coins = document.createElement("span");
    coins.textContent = `${u.coins} coin`;
    li.append(name, coins);
    els.adminUsersList.append(li);
  }
}

async function refreshMyPurchases() {
  if (!currentUser) return;
  const data = await api("/api/my-purchases");
  els.myChecklistList.innerHTML = "";
  if (!data.purchases.length) {
    const li = document.createElement("li");
    li.className = "checklist__empty";
    li.textContent = "No cards waiting — buys show here until Xander checks them off.";
    els.myChecklistList.append(li);
    return;
  }
  for (const p of data.purchases) {
    const li = document.createElement("li");
    li.textContent = `${p.cardName} → ${p.pickupName} (${p.price} coin)`;
    els.myChecklistList.append(li);
  }
}

function renderAdminItem(p) {
  const li = document.createElement("li");
  li.className = "admin-item admin-item--pending";

  const label = document.createElement("label");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.addEventListener("change", async () => {
    try {
      await api(`/api/admin/purchases/${p.id}/fulfill`, { method: "POST" });
      await refreshAdmin();
    } catch (err) {
      showShopMessage(err.message);
      cb.checked = false;
    }
  });

  const text = document.createElement("span");
  text.textContent = `${p.cardName} → ${p.pickupName} · ${p.buyerUsername} · ${p.price} coin`;

  label.append(cb, text);
  li.append(label);
  return li;
}

async function refreshAdmin() {
  if (!currentUser?.isAdmin) return;
  const data = await api("/api/admin/purchases");
  const pending = data.purchases.length;
  if (pending > lastAdminPending) {
    els.adminAlert.hidden = false;
    els.adminAlert.textContent = `New order${pending > 1 ? "s" : ""} to fulfill!`;
  }
  if (pending === 0) {
    els.adminAlert.hidden = true;
  }
  lastAdminPending = pending;

  els.adminList.innerHTML = "";
  if (!data.purchases.length) {
    const li = document.createElement("li");
    li.className = "checklist__empty";
    li.textContent = "No open orders.";
    els.adminList.append(li);
    return;
  }
  for (const p of data.purchases) {
    els.adminList.append(renderAdminItem(p));
  }
}

els.signupForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  showAuthMessage("");
  const fd = new FormData(e.target);
  try {
    const data = await api("/api/signup", {
      method: "POST",
      body: JSON.stringify({
        username: fd.get("username"),
        password: fd.get("password")
      })
    });
    savedSessionUser = data.user;
    setUser(data.user);
    e.target.reset();
  } catch (err) {
    showAuthMessage(err.message);
  }
});

els.loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  showAuthMessage("");
  const fd = new FormData(e.target);
  try {
    const data = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({
        username: fd.get("username"),
        password: fd.get("password")
      })
    });
    savedSessionUser = data.user;
    setUser(data.user);
    e.target.reset();
  } catch (err) {
    showAuthMessage(err.message);
  }
});

els.enterShopBtn?.addEventListener("click", () => {
  if (savedSessionUser) setUser(savedSessionUser);
});

els.adminCoinsForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const username = String(fd.get("username") || "").trim();
  const coins = Number(fd.get("coins"));
  try {
    await api(`/api/admin/users/${encodeURIComponent(username)}/coins`, {
      method: "POST",
      body: JSON.stringify({ coins })
    });
    await refreshAdminUsers();
    if (currentUser?.username === username) await refreshCoinsFromServer();
    showShopMessage(`Saved ${username} → ${coins} coin in Neon.`);
    e.target.reset();
  } catch (err) {
    showShopMessage(err.message);
  }
});

els.resumeLogoutBtn?.addEventListener("click", () => {
  signOut().catch((err) => showAuthMessage(err.message));
});

els.logoutBtn?.addEventListener("click", () => {
  signOut().catch((err) => showShopMessage(err.message));
});

setUser(null);
updateAuthGate(null);

document.querySelectorAll(".price-btn[data-card-id]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    if (!currentUser || btn.disabled) return;
    const cardId = btn.dataset.cardId;
    const pickupName = window.prompt("What name should we give the card to?");
    if (pickupName === null) return;
    if (!pickupName.trim()) {
      showShopMessage("Enter a name for pickup.");
      return;
    }
    showShopMessage("");
    try {
      const data = await api("/api/purchase", {
        method: "POST",
        body: JSON.stringify({ cardId, pickupName: pickupName.trim() })
      });
      currentUser.coins = data.coins;
      els.coinBalance.textContent = String(data.coins);
      updateBuyButtons();
      await refreshMyPurchases();
      if (currentUser.isAdmin) await refreshAdmin();
    } catch (err) {
      showShopMessage(err.message);
    }
  });
});

refreshMe();

setInterval(() => {
  if (!currentUser) return;
  refreshCoinsFromServer().catch(() => {});
  refreshMyPurchases().catch(() => {});
  if (currentUser.isAdmin) {
    refreshAdmin().catch(() => {});
    refreshAdminUsers().catch(() => {});
  }
}, 5000);