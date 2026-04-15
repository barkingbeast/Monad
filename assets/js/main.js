const byId = (id) => document.getElementById(id);

function getSessionEmail() {
  return localStorage.getItem("skillswap_email") || "";
}

function setSessionEmail(email) {
  localStorage.setItem("skillswap_email", email);
}

function clearSession() {
  localStorage.removeItem("skillswap_email");
}

function authHeaders() {
  const email = getSessionEmail();
  const h = {};
  if (email) h["X-User-Email"] = email;
  return h;
}

const API = {
  async get(url) {
    const res = await fetch(url, { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Request failed");
    return data;
  },
  async post(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Request failed");
    return data;
  },
  async postForm(url, formData) {
    const res = await fetch(url, { method: "POST", headers: authHeaders(), body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Request failed");
    return data;
  }
};

const emailOk = (v) => /^\S+@\S+\.\S+$/.test(v);

async function loadCurrentUser() {
  try {
    const p = await API.get("/api/profile");
    return p.user || { name: "", email: "" };
  } catch {
    return { name: "", email: "" };
  }
}

function checkedValues(name, root) {
  const nodes = root.querySelectorAll(`input[name='${name}']`);
  const values = [];
  for (let i = 0; i < nodes.length; i += 1) {
    if (nodes[i].checked) values.push(nodes[i].value);
  }
  return values;
}

async function setupBell() {
  const bellBtn = byId("bellBtn");
  const bellBadge = byId("bellBadge");
  const bellDropdown = byId("bellDropdown");
  const bellContent = byId("bellContent");
  if (!bellBtn || !bellDropdown || !bellContent) return;

  let activeTab = "notifs";
  let myEmail = "";
  loadCurrentUser().then((u) => { myEmail = u.email || ""; });

  const loadBell = async () => {
    let notifs = [];
    let msgs = [];
    let requests = [];

    try {
      const results = await Promise.all([
        API.get("/api/notifications"),
        API.get("/api/messages"),
        API.get("/api/session-requests")
      ]);
      notifs = results[0] || [];
      msgs = results[1] || [];
      requests = results[2] || [];
    } catch {
      notifs = [];
      msgs = [];
      requests = [];
    }

    const pending = requests.filter((r) => r.status === "pending");
    const unread = notifs.filter((n) => !n.is_read).length + pending.length;

    if (bellBadge) {
      bellBadge.textContent = unread > 0 ? String(unread) : "";
      bellBadge.style.display = unread > 0 ? "flex" : "none";
    }

    if (activeTab === "notifs") {
      let html = "";

      for (let i = 0; i < pending.length; i += 1) {
        const reqName = pending[i].requester_name || "Someone";
        html += '<div class="bell-item bell-unread">';
        html += '<p><strong>' + reqName + '</strong> wants to join your session</p>';
        html += '<div class="confirm-row">';
        html += '<button class="button sm-btn" data-req-id="' + pending[i].id + '" data-action="confirm">Confirm</button>';
        html += '<button class="button ghost-btn sm-btn" data-req-id="' + pending[i].id + '" data-action="reject">Reject</button>';
        html += '</div></div>';
      }

      for (let i = 0; i < notifs.length; i += 1) {
        const cls = notifs[i].is_read ? "bell-item" : "bell-item bell-unread";
        const time = new Date(notifs[i].created_at).toLocaleString();
        html += '<div class="' + cls + '">';
        html += '<p>' + notifs[i].content + '</p>';
        html += '<small>' + time + '</small>';
        html += '</div>';
      }

      bellContent.innerHTML = html || '<p class="bell-empty">No notifications yet.</p>';

      const actionBtns = bellContent.querySelectorAll("[data-req-id]");
      for (let i = 0; i < actionBtns.length; i += 1) {
        actionBtns[i].addEventListener("click", async () => {
          const reqId = actionBtns[i].dataset.reqId;
          const action = actionBtns[i].dataset.action;
          try {
            await API.post("/api/session-requests/" + reqId + "/respond", { action });
            await loadBell();
          } catch { /* silent */ }
        });
      }
    } else {
      let html = "";
      for (let i = 0; i < msgs.length; i += 1) {
        const time = new Date(msgs[i].created_at).toLocaleString();
        const isMine = msgs[i].from_email === myEmail;
        const displayName = isMine ? ("You → " + (msgs[i].to_name || "Someone")) : (msgs[i].from_name || "Someone");
        html += '<div class="bell-item' + (isMine ? ' msg-sent' : '') + '">';
        html += '<p class="msg-from"><strong>' + displayName + '</strong></p>';
        html += '<p>' + msgs[i].content + '</p>';
        html += '<small>' + time + '</small>';
        if (!isMine) {
          html += '<button class="button sm-btn reply-btn" data-name="' + (msgs[i].from_name || "Someone") + '" data-email="' + msgs[i].from_email + '">Reply</button>';
        }
        html += '</div>';
      }
      bellContent.innerHTML = html || '<p class="bell-empty">No messages yet.</p>';

      const replyBtns = bellContent.querySelectorAll(".reply-btn");
      for (let i = 0; i < replyBtns.length; i += 1) {
        replyBtns[i].addEventListener("click", (e) => {
          e.stopPropagation();
          bellDropdown.style.display = "none";
          openDmModal(replyBtns[i].dataset.name, replyBtns[i].dataset.email, "");
        });
      }
    }
  };

  bellBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = bellDropdown.style.display === "block";
    bellDropdown.style.display = isOpen ? "none" : "block";
    if (!isOpen) {
      API.post("/api/notifications/read", {}).catch(() => {});
      loadBell();
    }
  });

  document.addEventListener("click", () => {
    bellDropdown.style.display = "none";
  });

  bellDropdown.addEventListener("click", (e) => {
    e.stopPropagation();
    const tab = e.target.closest(".bell-tab");
    if (tab) {
      activeTab = tab.dataset.tab;
      const allTabs = bellDropdown.querySelectorAll(".bell-tab");
      for (let i = 0; i < allTabs.length; i += 1) allTabs[i].classList.remove("active");
      tab.classList.add("active");
      loadBell();
    }
  });

  await loadBell();
  setInterval(loadBell, 15000);
}

function setupDmModal() {
  if (!byId("dmModal")) {
    var wrap = document.createElement("section");
    wrap.className = "modal-backdrop";
    wrap.id = "dmModal";
    wrap.innerHTML =
      '<article class="modal-card">'
      + '<h3>Send Message</h3>'
      + '<form id="dmForm" class="form-grid">'
      + '<p id="dmRecipient" style="margin:0;font-weight:600"></p>'
      + '<input type="hidden" id="dmToEmail" />'
      + '<input type="hidden" id="dmSkillId" />'
      + '<label for="dmMessage">Message</label>'
      + '<textarea id="dmMessage" name="dmMessage" rows="3" required placeholder="Type your message..."></textarea>'
      + '<div class="inline-options">'
      + '<button class="button" type="submit">Send</button>'
      + '<button class="button ghost-btn" type="button" id="dmCloseBtn">Cancel</button>'
      + '</div>'
      + '<p id="dmStatus" class="status-line"></p>'
      + '</form></article>';
    document.body.appendChild(wrap);
  }

  const modal = byId("dmModal");
  const form = byId("dmForm");
  const closeBtn = byId("dmCloseBtn");
  const status = byId("dmStatus");
  if (!modal || !form) return;

  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      modal.style.display = "none";
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const toEmail = byId("dmToEmail").value;
    const content = byId("dmMessage").value.trim();
    const skillPostId = byId("dmSkillId").value || null;

    if (!content) {
      if (status) status.textContent = "Please type a message.";
      return;
    }

    try {
      await API.post("/api/messages", { toEmail, content, skillPostId });
      if (status) status.textContent = "Message sent!";
      byId("dmMessage").value = "";
      setTimeout(() => {
        modal.style.display = "none";
        if (status) status.textContent = "";
      }, 800);
    } catch (err) {
      if (status) status.textContent = err.message;
    }
  });
}

function openDmModal(name, email, postId) {
  const modal = byId("dmModal");
  if (!modal) return;
  byId("dmRecipient").textContent = "To: " + name;
  byId("dmToEmail").value = email;
  byId("dmSkillId").value = postId || "";
  byId("dmMessage").value = "";
  const s = byId("dmStatus");
  if (s) s.textContent = "";
  modal.style.display = "grid";
}

function setupLogin() {
  const form = byId("loginForm");
  const message = byId("loginMessage");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = byId("loginEmail").value.trim();
    const password = byId("loginPassword").value.trim();

    if (!emailOk(email)) {
      if (message) message.textContent = "Enter valid email.";
      return;
    }

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();

      if (res.status === 403 && data.needsVerification) {
        if (message) message.textContent = "Email not verified. Enter the code sent to your email.";
        setupVerifyModal(email, data.verifyCode);
        return;
      }

      if (!res.ok) {
        if (message) message.textContent = data.message;
        return;
      }

      setSessionEmail(email);
      window.location.href = data.firstTime ? "register.html?onboarding=1" : "index.html";
    } catch (err) {
      if (message) message.textContent = err.message || "Login failed.";
    }
  });
}

function setupVerifyModal(email, code) {
  const verifyModal = byId("verifyModal");
  const verifyForm = byId("verifyForm");
  const verifyMsg = byId("verifyMessage");
  const verifyHint = byId("verifyHint");
  if (!verifyModal || !verifyForm) return;

  verifyModal.style.display = "grid";
  if (verifyHint && code) {
    verifyHint.textContent = "Demo code: " + code;
  }

  verifyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const inputCode = byId("verifyCode").value.trim();
    if (!inputCode) { if (verifyMsg) verifyMsg.textContent = "Enter the code."; return; }

    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: inputCode })
      });
      const data = await res.json();
      if (!res.ok) { if (verifyMsg) verifyMsg.textContent = data.message; return; }

      if (verifyMsg) verifyMsg.textContent = "Email verified!";
      setSessionEmail(email);
      verifyModal.style.display = "none";

      if (data.firstTime) {
        const onboardingModal = byId("onboardingModal");
        if (onboardingModal) {
          byId("prefName").value = email.split("@")[0];
          onboardingModal.style.display = "grid";
        } else {
          window.location.href = "register.html?onboarding=1";
        }
      } else {
        window.location.href = "index.html";
      }
    } catch {
      if (verifyMsg) verifyMsg.textContent = "Verification failed. Try again.";
    }
  });
}

function setupRegister() {
  const form = byId("registerForm");
  const msg = byId("registerMessage");
  const modal = byId("onboardingModal");
  const onboardingForm = byId("onboardingForm");
  const onboardingMsg = byId("onboardingMessage");
  if (!form || !msg) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = byId("registerEmail").value.trim();
    const password = byId("registerPassword").value.trim();

    if (!emailOk(email)) { msg.textContent = "Enter valid email."; return; }
    if (password.length < 4) { msg.textContent = "Password must be at least 4 characters."; return; }

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) { msg.textContent = data.message; return; }

      if (data.needsVerification) {
        msg.textContent = "Verification code sent to your email.";
        setupVerifyModal(email, data.verifyCode);
      } else {
        msg.textContent = "Registered successfully. Complete onboarding.";
        setSessionEmail(email);
        if (modal) {
          byId("prefName").value = email.split("@")[0];
          modal.style.display = "grid";
        }
      }
    } catch (err) {
      msg.textContent = err.message || "Registration failed.";
    }
  });

  if (onboardingForm && onboardingMsg) {
    onboardingForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        name: byId("prefName").value.trim(),
        institute: byId("prefInstitute").value.trim(),
        year: byId("prefYear").value.trim(),
        favoriteTopics: checkedValues("favTopics", onboardingForm)
      };

      if (!payload.name || !payload.institute || !payload.year) {
        onboardingMsg.textContent = "Fill all profile fields.";
        return;
      }

      try {
        await API.post("/api/profile/preferences", payload);
        onboardingMsg.textContent = "Preferences saved. Redirecting...";
        setTimeout(() => { window.location.href = "profile.html"; }, 700);
      } catch (err) {
        onboardingMsg.textContent = err.message;
      }
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get("onboarding") === "1") {
      if (modal) modal.style.display = "grid";
    }
  }
}

function setupPostForm() {
  const form = byId("postForm");
  const msg = byId("postMessage");
  if (!form || !msg) return;

  loadCurrentUser().then((user) => {
    const fn = byId("fullName");
    const em = byId("emailAddress");
    if (fn && user.name) { fn.value = user.name; fn.readOnly = true; }
    if (em && user.email && user.email !== "Not set") { em.value = user.email; em.readOnly = true; }
  });

  const params = new URLSearchParams(window.location.search);
  const preType = params.get("type");
  const preTitle = params.get("title");
  const preMode = params.get("mode");
  const postTypeNode = form.querySelector("input[name='postType'][value='" + (preType || "") + "']");
  const titleNode = byId("skillTitle");
  const modeNode = byId("modeSelect");
  if (postTypeNode) postTypeNode.checked = true;
  if (titleNode && preTitle) titleNode.value = preTitle;
  if (modeNode && preMode) modeNode.value = preMode;

  const deliveryFieldset = byId("deliveryFieldset");
  const pdfWrap = byId("pdfUploadWrap");
  const sessionTypeWrap = byId("sessionTypeWrap");
  const videoWrap = byId("videoUploadWrap");
  const meetWrap = byId("meetWrap");

  const postTypeRadios = form.querySelectorAll("input[name='postType']");
  const deliveryRadios = form.querySelectorAll("input[name='deliveryType']");
  const sessionTypeRadios = form.querySelectorAll("input[name='sessionType']");

  const meetDateInput = byId("meetDate");
  const meetTimeInput = byId("meetTime");
  const meetLinkInput = byId("meetLink");
  if (meetDateInput) {
    const today = new Date().toISOString().split("T")[0];
    meetDateInput.setAttribute("min", today);
  }

  function setMeetRequired(on) {
    [meetLinkInput, meetDateInput, meetTimeInput].forEach((el) => {
      if (!el) return;
      if (on) el.setAttribute("required", "");
      else el.removeAttribute("required");
    });
  }

  function updateVisibility() {
    const isOffer = (form.querySelector("input[name='postType']:checked") || {}).value === "Offer";
    if (deliveryFieldset) deliveryFieldset.style.display = isOffer ? "grid" : "none";
    if (!isOffer) { setMeetRequired(false); return; }

    const dt = (form.querySelector("input[name='deliveryType']:checked") || {}).value;
    if (pdfWrap) pdfWrap.style.display = dt === "pdf" ? "block" : "none";
    if (sessionTypeWrap) sessionTypeWrap.style.display = dt === "session" ? "block" : "none";

    let meetVisible = false;
    if (dt === "session") {
      const st = (form.querySelector("input[name='sessionType']:checked") || {}).value;
      if (videoWrap) videoWrap.style.display = st === "video" ? "block" : "none";
      meetVisible = st === "meet";
      if (meetWrap) meetWrap.style.display = meetVisible ? "block" : "none";
    } else {
      if (meetWrap) meetWrap.style.display = "none";
    }
    setMeetRequired(meetVisible);
  }

  for (let i = 0; i < postTypeRadios.length; i += 1) postTypeRadios[i].addEventListener("change", updateVisibility);
  for (let i = 0; i < deliveryRadios.length; i += 1) deliveryRadios[i].addEventListener("change", updateVisibility);
  for (let i = 0; i < sessionTypeRadios.length; i += 1) sessionTypeRadios[i].addEventListener("change", updateVisibility);
  updateVisibility();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);

    const postType = fd.get("postType") || "";
    let deliveryType = "none";
    if (postType === "Offer") {
      const dt = fd.get("deliveryType");
      if (dt === "pdf") deliveryType = "pdf";
      else if (dt === "session") {
        const st = fd.get("sessionType");
        deliveryType = st === "video" ? "session_video" : "session_meet";
      }
    }
    fd.set("deliveryType", deliveryType);

    const fullName = (fd.get("fullName") || "").trim();
    const emailAddress = (fd.get("emailAddress") || "").trim();
    const skillTitle = (fd.get("skillTitle") || "").trim();
    const modeSelect = (fd.get("modeSelect") || "").trim();

    if (!fullName || !emailAddress || !skillTitle || !postType || !modeSelect) {
      msg.textContent = "Please fill all required fields.";
      return;
    }
    if (!emailOk(emailAddress)) {
      msg.textContent = "Enter a valid email with @ and domain.";
      return;
    }

    if (deliveryType === "session_meet") {
      const ml = (fd.get("meetLink") || "").trim();
      const md = (fd.get("meetDate") || "").trim();
      const mt = (fd.get("meetTime") || "").trim();
      if (!ml || !md || !mt) {
        msg.textContent = "Please fill the Google Meet link, date, and time.";
        return;
      }
      const today = new Date().toISOString().split("T")[0];
      if (md < today) {
        msg.textContent = "Meeting date cannot be in the past.";
        return;
      }
    }

    try {
      const result = await API.postForm("/api/posts", fd);
      msg.textContent = result.message;
      form.reset();
      if (deliveryFieldset) deliveryFieldset.style.display = "none";
    } catch (err) {
      msg.textContent = err.message;
    }
  });
}

function offerCard(item) {
  let delivery = "";
  if (item.deliveryType === "pdf") delivery = "<p class='delivery-tag'>PDF Resource</p>";
  else if (item.deliveryType === "session_video") delivery = "<p class='delivery-tag'>Video Session</p>";
  else if (item.deliveryType === "session_meet") delivery = "<p class='delivery-tag'>Google Meet Session</p>";

  return '<article class="card skill-card" data-category="' + item.category + '">'
    + '<h3>' + item.skillTitle + '</h3>'
    + '<p>Mentor: ' + item.fullName + '</p>'
    + '<p>Mode: ' + item.modeSelect + '</p>'
    + delivery
    + '<div class="card-actions">'
    + '<button class="button join-btn" data-id="' + item.id + '" data-title="' + item.skillTitle + '">Request to Join</button>'
    + '<button class="button ghost-btn dm-btn" data-name="' + item.fullName + '" data-email="' + item.email + '" data-id="' + item.id + '">Message</button>'
    + '</div></article>';
}

function requestCard(item) {
  var respondUrl = "post.html?type=Offer&title=" + encodeURIComponent(item.skillTitle) + "&mode=" + encodeURIComponent(item.modeSelect);
  return '<article class="card skill-card" data-category="' + item.category + '">'
    + '<h3>' + item.skillTitle + '</h3>'
    + '<p>Student: ' + item.fullName + '</p>'
    + '<p>Mode: ' + item.modeSelect + '</p>'
    + '<div class="card-actions">'
    + '<button class="button ghost-btn dm-btn" data-name="' + item.fullName + '" data-email="' + item.email + '" data-id="' + item.id + '">Contact</button>'
    + '<a class="button" href="' + respondUrl + '">Respond</a>'
    + '</div></article>';
}

async function setupMarketplace() {
  const offerGrid = byId("offerGrid");
  const requestGrid = byId("requestGrid");
  const search = byId("searchSkill");
  const category = byId("categorySelect");
  const favoritesFilter = byId("favoritesFilter");
  const marketMessage = byId("marketMessage");
  const favList = byId("favoriteTopicsList");
  if (!offerGrid || !requestGrid) return;

  let items = [];
  let favoriteTopics = [];

  try {
    items = await API.get("/api/marketplace");
    const pref = await API.get("/api/profile/preferences");
    favoriteTopics = pref.favoriteTopics || [];
  } catch {
    items = [];
    favoriteTopics = [];
  }

  if (favList) {
    favList.innerHTML = favoriteTopics.length
      ? favoriteTopics.map((t) => '<span class="topic-chip">' + t + '</span>').join("")
      : '<span class="topic-empty">No favorite topics selected yet.</span>';
  }

  const render = () => {
    const q = (search ? search.value : "").toLowerCase().trim();
    const c = category ? category.value : "All Categories";
    const favOnly = favoritesFilter ? favoritesFilter.value === "favorites" : false;

    const filtered = items.filter((item) => {
      const mQ = item.skillTitle.toLowerCase().includes(q);
      const mC = c === "All Categories" || item.category === c;
      const mF = !favOnly || favoriteTopics.includes(item.category) || favoriteTopics.some((t) => item.skillTitle.toLowerCase().includes(t.toLowerCase()));
      return mQ && mC && mF;
    });

    const offers = filtered.filter((item) => item.postType === "Offer");
    const requests = filtered.filter((item) => item.postType === "Request");

    offerGrid.innerHTML = offers.length
      ? offers.map(offerCard).join("")
      : '<p class="empty-col">No skills offered yet.</p>';

    requestGrid.innerHTML = requests.length
      ? requests.map(requestCard).join("")
      : '<p class="empty-col">No skill requests yet.</p>';

    const joinBtns = document.querySelectorAll(".join-btn");
    for (let i = 0; i < joinBtns.length; i += 1) {
      joinBtns[i].addEventListener("click", async function () {
        const btn = this;
        const skillPostId = btn.dataset.id;
        btn.disabled = true;
        btn.textContent = "Sending...";
        try {
          const result = await API.post("/api/session-requests", { skillPostId: Number(skillPostId) });
          btn.textContent = result.status === "pending" ? "Request Sent" : (result.status === "confirmed" ? "Already Confirmed" : result.message);
          btn.classList.add("btn-success");
          if (marketMessage) marketMessage.textContent = result.message;
        } catch (err) {
          btn.textContent = "Request to Join";
          btn.disabled = false;
          if (marketMessage) marketMessage.textContent = err.message;
        }
      });
    }

    const dmBtns = document.querySelectorAll(".dm-btn");
    for (let i = 0; i < dmBtns.length; i += 1) {
      dmBtns[i].addEventListener("click", () => {
        openDmModal(dmBtns[i].dataset.name, dmBtns[i].dataset.email, dmBtns[i].dataset.id);
      });
    }
  };

  if (search) search.addEventListener("input", render);
  if (category) category.addEventListener("change", render);
  if (favoritesFilter) favoritesFilter.addEventListener("change", render);
  render();
}

async function setupHomeStats() {
  const offersNode = byId("statOffers");
  const requestsNode = byId("statRequests");
  const sessionsNode = byId("statSessions");
  const activityList = byId("homeActivityList");
  if (!offersNode || !requestsNode || !sessionsNode) return;

  try {
    const [profile, sessions, notifs] = await Promise.all([
      API.get("/api/profile"),
      API.get("/api/sessions"),
      API.get("/api/notifications")
    ]);

    const myPosts = profile.posts || [];
    offersNode.textContent = String(myPosts.filter((p) => p.postType === "Offer").length);
    requestsNode.textContent = String(myPosts.filter((p) => p.postType === "Request").length);
    sessionsNode.textContent = String(sessions.length);

    if (activityList && notifs.length) {
      let html = "";
      const show = notifs.slice(0, 4);
      for (let i = 0; i < show.length; i += 1) {
        html += "<li>" + show[i].content + "</li>";
      }
      activityList.innerHTML = html;
    } else if (activityList) {
      activityList.innerHTML = "<li>No recent activity yet.</li>";
    }
  } catch {
    offersNode.textContent = "0";
    requestsNode.textContent = "0";
    sessionsNode.textContent = "0";
  }
}

async function setupSessions() {
  const grid = byId("joinedSessionGrid");
  if (!grid) return;

  let sessions = [];
  try {
    sessions = await API.get("/api/sessions");
  } catch {
    sessions = [];
  }

  if (!sessions.length) {
    grid.innerHTML = '<article class="card"><h3>No joined sessions yet</h3><p>Request to join from the Marketplace, then wait for the owner to confirm.</p></article>';
    return;
  }

  let html = "";
  for (let i = 0; i < sessions.length; i += 1) {
    const s = sessions[i];
    let resources = "";

    if (s.deliveryType === "pdf" && s.resourceUrl) {
      resources += '<a class="button ghost-btn" href="' + s.resourceUrl + '" target="_blank" rel="noopener noreferrer">Download PDF / Document</a>';
    } else if (s.deliveryType === "session_video" && s.resourceUrl) {
      resources += '<a class="button ghost-btn" href="' + s.resourceUrl + '" target="_blank" rel="noopener noreferrer">Watch Video</a>';
    } else if (s.deliveryType === "session_meet" && s.meetLink) {
      resources += '<div class="session-meet-info">'
        + '<a class="button" href="' + s.meetLink + '" target="_blank" rel="noopener noreferrer">Join Google Meet</a>'
        + (s.meetDate ? '<p class="meet-schedule">Scheduled: ' + s.meetDate + (s.meetTime ? ' at ' + s.meetTime : '') + '</p>' : '')
        + '</div>';
    } else if (s.resourceUrl) {
      const label = s.resourceUrl.includes("meet.google.com") ? "Join Google Meet" : "Open Resource";
      resources += '<a class="button ghost-btn" href="' + s.resourceUrl + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    }

    if (s.mode === "Offline") {
      resources += '<p class="session-offline-note">This is an offline session. Contact the mentor for meetup location details.</p>';
    } else if (s.mode === "Hybrid") {
      resources += '<p class="session-offline-note">Hybrid session: both online resources above and in-person meetup.</p>';
    }

    html += '<article class="card skill-card">'
      + '<h3>' + s.title + '</h3>'
      + '<p class="delivery-tag">Mode: ' + s.mode + '</p>'
      + resources
      + '<button class="button ghost-btn session-leave-btn" data-title="' + s.title + '" data-mode="' + s.mode + '">Leave Session</button>'
      + '</article>';
  }
  grid.innerHTML = html;

  const leaveButtons = grid.querySelectorAll(".session-leave-btn");
  for (let i = 0; i < leaveButtons.length; i += 1) {
    leaveButtons[i].addEventListener("click", async () => {
      await API.post("/api/sessions/toggle", { title: leaveButtons[i].dataset.title, mode: leaveButtons[i].dataset.mode });
      setupSessions();
    });
  }
}

async function setupProfile() {
  const tableBody = byId("profileActivityBody");
  const summary = byId("profileSummaryList");
  const detailsForm = byId("profileDetailsForm");
  const saveMsg = byId("profileSaveMessage");
  const logoutBtn = byId("logoutBtn");
  if (!tableBody || !summary) return;

  let user = { name: "Student", email: "Not set", institute: "Not set", year: "Not set", favoriteTopics: [] };
  let posts = [];

  try {
    const result = await API.get("/api/profile");
    user = result.user || user;
    posts = result.posts || [];
  } catch {
    user = { name: "Student", email: "Not set" };
    posts = [];
  }

  const items = [
    "Name: " + (user.name || "Student"),
    "Email: " + (user.email || "Not set"),
    "Institute: " + (user.institute || "Not set"),
    "Year: " + (user.year || "Not set"),
    "Favorite Topics: " + ((user.favoriteTopics || []).join(", ") || "Not set"),
    "Primary Skill: " + (posts[0] ? posts[0].skillTitle : "Not set")
  ];
  summary.innerHTML = items.map((s) => "<li>" + s + "</li>").join("");

  tableBody.innerHTML = posts.length
    ? posts.map((p) => "<tr><td>" + p.skillTitle + "</td><td>" + p.postType + "</td><td>" + p.status + "</td></tr>").join("")
    : "<tr><td>No skills posted yet</td><td>-</td><td>-</td></tr>";

  if (!detailsForm || !saveMsg) return;

  try {
    const pref = await API.get("/api/profile/preferences");
    byId("profileName").value = pref.name || "";
    byId("profileInstitute").value = pref.institute || "";
    byId("profileYear").value = pref.year || "";

    const favs = new Set(pref.favoriteTopics || []);
    const nodes = detailsForm.querySelectorAll("input[name='profileFavTopics']");
    for (let i = 0; i < nodes.length; i += 1) nodes[i].checked = favs.has(nodes[i].value);
  } catch { /* defaults stay */ }

  detailsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      name: byId("profileName").value.trim(),
      institute: byId("profileInstitute").value.trim(),
      year: byId("profileYear").value.trim(),
      favoriteTopics: checkedValues("profileFavTopics", detailsForm)
    };

    if (!payload.name || !payload.institute || !payload.year) {
      saveMsg.textContent = "Please fill all profile details.";
      return;
    }

    try {
      const result = await API.post("/api/profile/preferences", payload);
      saveMsg.textContent = result.message;
    } catch (err) {
      saveMsg.textContent = err.message;
    }
  });

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      clearSession();
      await API.post("/api/auth/logout", {});
      window.location.href = "login.html";
    });
  }
}

function socialCard(post) {
  const image = post.photoUrl
    ? '<img class="social-image lightbox-trigger" src="' + post.photoUrl + '" alt="Student post image" data-full="' + post.photoUrl + '" />'
    : "";
  return '<article class="social-post">'
    + '<div class="social-head"><div><h4>' + post.socialName + '</h4>'
    + '<p class="social-meta">Completed: ' + post.completedCourse + '</p></div></div>'
    + '<p class="social-caption">' + (post.socialCaption || "Shared a new course completion update.") + '</p>'
    + image
    + '<div class="react-row">'
    + '<button class="react-btn" data-kind="likes" data-id="' + post.id + '" type="button">Like (' + post.likes + ')</button>'
    + '<button class="react-btn" data-kind="celebrates" data-id="' + post.id + '" type="button">Celebrate (' + post.celebrates + ')</button>'
    + '</div></article>';
}

async function setupSocial() {
  const form = byId("socialForm");
  const feed = byId("socialFeed");
  const msg = byId("socialMessage");
  if (!form || !feed || !msg) return;

  loadCurrentUser().then((user) => {
    const sn = byId("socialName");
    if (sn && user.name) { sn.value = user.name; sn.readOnly = true; }
  });

  var lightbox = document.createElement("div");
  lightbox.className = "lightbox-overlay";
  lightbox.innerHTML = '<img class="lightbox-img" alt="Full size image" />';
  document.body.appendChild(lightbox);
  var lightboxImg = lightbox.querySelector(".lightbox-img");

  lightbox.addEventListener("click", () => { lightbox.classList.remove("lightbox-open"); });

  const loadFeed = async () => {
    const posts = await API.get("/api/social");
    feed.innerHTML = posts.map(socialCard).join("");

    const buttons = feed.querySelectorAll(".react-btn");
    for (let i = 0; i < buttons.length; i += 1) {
      buttons[i].addEventListener("click", async () => {
        try {
          await API.post("/api/social/" + buttons[i].dataset.id + "/react", { kind: buttons[i].dataset.kind });
          await loadFeed();
        } catch (err) {
          msg.textContent = err.message;
        }
      });
    }

    const thumbs = feed.querySelectorAll(".lightbox-trigger");
    for (let i = 0; i < thumbs.length; i += 1) {
      thumbs[i].addEventListener("click", () => {
        lightboxImg.src = thumbs[i].dataset.full;
        lightbox.classList.add("lightbox-open");
      });
    }
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);

    const socialName = (fd.get("socialName") || "").trim();
    const completedCourse = (fd.get("completedCourse") || "").trim();

    if (!socialName || !completedCourse) {
      msg.textContent = "Please fill required fields.";
      return;
    }

    try {
      const result = await API.postForm("/api/social", fd);
      msg.textContent = result.message;
      form.reset();
      loadCurrentUser().then((u) => {
        const sn = byId("socialName");
        if (sn && u.name) { sn.value = u.name; sn.readOnly = true; }
      });
      await loadFeed();
    } catch (err) {
      msg.textContent = err.message;
    }
  });

  try { await loadFeed(); } catch { feed.innerHTML = "<p>Unable to load social feed.</p>"; }
}

function setupAiChat() {
  var bubble = document.createElement("button");
  bubble.className = "ai-bubble";
  bubble.id = "aiBubble";
  bubble.type = "button";
  bubble.innerHTML = "&#128172;";
  bubble.title = "Ask the AI Helper";
  document.body.appendChild(bubble);

  var panel = document.createElement("div");
  panel.className = "ai-panel";
  panel.id = "aiPanel";
  panel.innerHTML =
    '<div class="ai-panel-header">'
    + '<span>SkillSwap AI</span>'
    + '<button class="ai-panel-close" id="aiPanelClose" type="button">&times;</button>'
    + '</div>'
    + '<p class="ai-panel-note">Ask basic HTML, CSS & JS questions here. For in depth learning, join sessions or offer your skills!</p>'
    + '<div class="ai-panel-messages" id="aiMessages"></div>'
    + '<form class="ai-panel-form" id="aiForm">'
    + '<input type="text" id="aiInput" placeholder="e.g. What is flexbox?" required autocomplete="off" />'
    + '<button class="button" type="submit">Send</button>'
    + '</form>';
  document.body.appendChild(panel);

  var messagesDiv = panel.querySelector("#aiMessages");
  var form = panel.querySelector("#aiForm");
  var input = panel.querySelector("#aiInput");
  var closeBtn = panel.querySelector("#aiPanelClose");

  bubble.addEventListener("click", () => {
    var open = panel.classList.toggle("ai-panel-open");
    bubble.classList.toggle("ai-bubble-hidden", open);
    if (open && !messagesDiv.hasChildNodes()) {
      addMsg("ai", "Hi! I can help with basic HTML, CSS and JavaScript questions. What would you like to know?");
    }
  });

  closeBtn.addEventListener("click", () => {
    panel.classList.remove("ai-panel-open");
    bubble.classList.remove("ai-bubble-hidden");
  });

  function addMsg(role, text) {
    var div = document.createElement("div");
    div.className = role === "user" ? "ai-msg ai-msg-user" : "ai-msg ai-msg-ai";
    div.textContent = text;
    messagesDiv.appendChild(div);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    var q = input.value.trim();
    if (!q) return;
    addMsg("user", q);
    input.value = "";

    var thinking = document.createElement("div");
    thinking.className = "ai-msg ai-msg-ai ai-thinking";
    thinking.textContent = "Thinking...";
    messagesDiv.appendChild(thinking);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;

    try {
      var result = await API.post("/api/ai/chat", { question: q });
      thinking.textContent = result.reply || "No response.";
    } catch (err) {
      thinking.textContent = err.message || "Something went wrong.";
    }
    thinking.classList.remove("ai-thinking");
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  });
}

async function setupTopMentors() {
  const tbody = byId("topMentorsBody");
  if (!tbody) return;

  try {
    const mentors = await API.get("/api/top-mentors");
    if (!mentors.length) {
      tbody.innerHTML = '<tr><td colspan="3">No mentors yet. Offer a skill to appear here!</td></tr>';
      return;
    }
    let html = "";
    for (let i = 0; i < mentors.length; i += 1) {
      const m = mentors[i];
      html += "<tr><td>" + m.name + "</td><td>" + m.topic + "</td><td>" + m.sessions + "</td></tr>";
    }
    tbody.innerHTML = html;
  } catch {
    tbody.innerHTML = '<tr><td colspan="3">Could not load mentors.</td></tr>';
  }
}

async function setupCommunityFeed() {
  const list = byId("communityFeedList");
  if (!list) return;

  try {
    const items = await API.get("/api/community-feed");
    if (!items.length) {
      list.innerHTML = "<li>No activity yet.</li>";
      return;
    }
    let html = "";
    for (let i = 0; i < items.length; i += 1) {
      html += "<li>" + items[i] + "</li>";
    }
    list.innerHTML = html;
  } catch {
    list.innerHTML = "<li>Could not load community feed.</li>";
  }
}

setupBell();
setupDmModal();
setupLogin();
setupRegister();
setupPostForm();
setupMarketplace();
setupHomeStats();
setupTopMentors();
setupCommunityFeed();
setupSessions();
setupProfile();
setupSocial();
setupAiChat();
