const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const dotenv = require("dotenv");
const multer = require("multer");
const { createClient } = require("@supabase/supabase-js");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5500;

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    cb(null, `upload-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});

const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const cleanText = (v) => String(v || "").trim();
const emailOk = (v) => /^\S+@\S+\.\S+$/.test(v);

function detectCategory(topics) {
  if (!topics) return "Programming";
  if (topics.includes("CSS") || topics.includes("UI Design")) return "Design";
  if (topics.includes("HTML") || topics.includes("Presentation")) return "Communication";
  return "Programming";
}

async function getCurrentEmail(req) {
  const header = req && req.headers && req.headers["x-user-email"];
  if (header && header !== "Not set") return header;
  const { data } = await supabase.from("app_state").select("current_user_email").eq("id", 1).maybeSingle();
  return data?.current_user_email || "Not set";
}

async function pushNotification(userEmail, content, type) {
  await supabase.from("notifications").insert({ user_email: userEmail, content, type: type || "general" });
}

async function getNameByEmail(email) {
  const { data } = await supabase.from("user_profiles").select("name").eq("email", email).maybeSingle();
  if (data?.name) return data.name;
  const { data: u } = await supabase.from("users").select("name").eq("email", email).maybeSingle();
  return u?.name || "A user";
}

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/auth/register", async (req, res) => {
  const email = cleanText(req.body.email);
  const password = cleanText(req.body.password);
  if (!emailOk(email)) return res.status(400).json({ message: "Enter a valid email." });
  if (password.length < 4) return res.status(400).json({ message: "Password must be at least 4 characters." });

  let hasVerifyCols = true;
  const { data: exists, error: selErr } = await supabase.from("users").select("id, email_verified").eq("email", email).maybeSingle();
  if (selErr && selErr.message && selErr.message.includes("does not exist")) {
    hasVerifyCols = false;
  }

  if (hasVerifyCols && exists && exists.email_verified) {
    return res.status(409).json({ message: "Account already exists. Please login." });
  }

  if (!hasVerifyCols) {
    const { data: plainExists } = await supabase.from("users").select("id").eq("email", email).maybeSingle();
    if (plainExists) return res.status(409).json({ message: "Account already exists. Please login." });
  }

  const code = generateCode();

  if (hasVerifyCols && exists && !exists.email_verified) {
    await supabase.from("users").update({ password, verify_code: code }).eq("email", email);
    return res.status(201).json({ message: "Verification code sent.", needsVerification: true, verifyCode: code });
  }

  const name = email.split("@")[0] || "Student";

  if (hasVerifyCols) {
    const { error } = await supabase.from("users").insert({ name, email, password, verify_code: code, email_verified: false });
    if (error) return res.status(500).json({ message: "Could not register user." });
    return res.status(201).json({ message: "Verification code sent.", needsVerification: true, verifyCode: code });
  }

  const { error: fallbackErr } = await supabase.from("users").insert({ name, email, password });
  if (fallbackErr) return res.status(500).json({ message: "Could not register user." });
  await supabase.from("app_state").upsert({ id: 1, current_user_email: email }, { onConflict: "id" });
  res.status(201).json({ message: "Registration successful.", needsVerification: false, firstTime: true });
});

app.post("/api/auth/verify", async (req, res) => {
  const email = cleanText(req.body.email);
  const code = cleanText(req.body.code);
  if (!email || !code) return res.status(400).json({ message: "Email and code required." });

  const { data: user, error } = await supabase.from("users").select("id, verify_code, email_verified").eq("email", email).maybeSingle();
  if (error && error.message && error.message.includes("does not exist")) {
    await supabase.from("app_state").upsert({ id: 1, current_user_email: email }, { onConflict: "id" });
    return res.json({ message: "Email verified (columns pending).", verified: true, firstTime: true });
  }
  if (!user) return res.status(404).json({ message: "Account not found." });
  if (user.email_verified) return res.json({ message: "Email already verified.", verified: true });
  if (user.verify_code !== code) return res.status(400).json({ message: "Incorrect verification code. Please try again." });

  await supabase.from("users").update({ email_verified: true, verify_code: "" }).eq("email", email);
  await supabase.from("app_state").upsert({ id: 1, current_user_email: email }, { onConflict: "id" });

  const { data: profile } = await supabase.from("user_profiles").select("email").eq("email", email).maybeSingle();
  res.json({ message: "Email verified successfully!", verified: true, firstTime: !profile });
});

app.post("/api/auth/login", async (req, res) => {
  const email = cleanText(req.body.email);
  const password = cleanText(req.body.password);
  if (!emailOk(email)) return res.status(400).json({ message: "Enter a valid email." });

  let user, dbError;
  const full = await supabase.from("users").select("id, name, email, password, email_verified").eq("email", email).maybeSingle();
  if (full.error && full.error.message && full.error.message.includes("does not exist")) {
    const fallback = await supabase.from("users").select("id, name, email, password").eq("email", email).maybeSingle();
    user = fallback.data;
    dbError = fallback.error;
  } else {
    user = full.data;
    dbError = full.error;
  }
  if (dbError) return res.status(500).json({ message: "Database error." });
  if (!user) return res.status(404).json({ message: "Account not found. Please register." });
  if (user.password !== password) return res.status(401).json({ message: "Invalid password." });

  if (user.email_verified === false) {
    const code = generateCode();
    await supabase.from("users").update({ verify_code: code }).eq("email", email).then(() => {}).catch(() => {});
    return res.status(403).json({ message: "Email not verified.", needsVerification: true, verifyCode: code });
  }

  await supabase.from("app_state").upsert({ id: 1, current_user_email: email }, { onConflict: "id" });
  const { data: profile } = await supabase.from("user_profiles").select("email").eq("email", email).maybeSingle();
  res.json({ message: "Login successful", user: { id: user.id, name: user.name, email: user.email }, firstTime: !profile });
});

app.post("/api/auth/logout", async (_req, res) => {
  await supabase.from("app_state").upsert({ id: 1, current_user_email: "Not set" }, { onConflict: "id" });
  res.json({ message: "Logged out successfully." });
});

app.get("/api/profile/preferences", async (req, res) => {
  const email = await getCurrentEmail(req);
  if (email === "Not set") return res.json({ name: "Student", institute: "Not set", year: "Not set", favoriteTopics: [] });

  const { data } = await supabase.from("user_profiles").select("name, institute, year, favorite_topics").eq("email", email).maybeSingle();
  if (!data) return res.json({ name: "Student", institute: "Not set", year: "Not set", favoriteTopics: [] });
  res.json({ name: data.name, institute: data.institute, year: data.year, favoriteTopics: data.favorite_topics || [] });
});

app.post("/api/profile/preferences", async (req, res) => {
  const email = await getCurrentEmail(req);
  if (email === "Not set") return res.status(400).json({ message: "No active user session." });

  const name = cleanText(req.body.name);
  const institute = cleanText(req.body.institute);
  const year = cleanText(req.body.year);
  const favoriteTopics = Array.isArray(req.body.favoriteTopics) ? req.body.favoriteTopics : [];

  if (!name || !institute || !year) return res.status(400).json({ message: "Please fill all profile details." });

  const { error } = await supabase.from("user_profiles").upsert({
    email, name, institute, year,
    favorite_topics: favoriteTopics,
    updated_at: new Date().toISOString()
  }, { onConflict: "email" });

  if (error) return res.status(500).json({ message: "Could not save profile details." });
  await supabase.from("users").update({ name }).eq("email", email);
  res.json({ message: "Profile details saved.", profile: { name, institute, year, favoriteTopics } });
});

app.post("/api/posts", upload.fields([
  { name: "resourceFile", maxCount: 1 },
  { name: "videoFile", maxCount: 1 }
]), async (req, res) => {
  const fullName = cleanText(req.body.fullName);
  const emailAddress = cleanText(req.body.emailAddress);
  const skillTitle = cleanText(req.body.skillTitle);
  const postType = cleanText(req.body.postType);
  const mode = cleanText(req.body.modeSelect);
  const rawTopics = req.body.topics;
  const topics = Array.isArray(rawTopics) ? rawTopics : rawTopics ? [rawTopics] : [];
  const deliveryType = cleanText(req.body.deliveryType) || "none";
  const meetLink = cleanText(req.body.meetLink);
  const meetDate = cleanText(req.body.meetDate);
  const meetTime = cleanText(req.body.meetTime);

  if (!fullName || !emailAddress || !skillTitle || !postType || !mode) {
    return res.status(400).json({ message: "Please fill all required fields." });
  }
  if (!emailOk(emailAddress)) {
    return res.status(400).json({ message: "Enter a valid email with @ and domain." });
  }

  let resourceUrl = "";
  if (req.files?.resourceFile?.[0]) resourceUrl = `/uploads/${req.files.resourceFile[0].filename}`;
  if (req.files?.videoFile?.[0]) resourceUrl = `/uploads/${req.files.videoFile[0].filename}`;

  let data, error;
  const full = await supabase
    .from("skill_posts")
    .insert({
      full_name: fullName, email_address: emailAddress, skill_title: skillTitle,
      post_type: postType, mode, topics, category: detectCategory(topics),
      status: "Active", delivery_type: deliveryType, resource_url: resourceUrl,
      meet_link: meetLink, meet_date: meetDate, meet_time: meetTime
    })
    .select("*")
    .single();

  data = full.data;
  error = full.error;

  if (error) {
    const basic = await supabase
      .from("skill_posts")
      .insert({
        full_name: fullName, email_address: emailAddress, skill_title: skillTitle,
        post_type: postType, mode, topics, category: detectCategory(topics), status: "Active"
      })
      .select("*")
      .single();
    data = basic.data;
    error = basic.error;
  }

  if (error) return res.status(500).json({ message: "Could not save post." });

  res.status(201).json({
    message: "Post saved successfully.",
    item: {
      id: data.id, fullName: data.full_name, emailAddress: data.email_address,
      skillTitle: data.skill_title, postType: data.post_type, modeSelect: data.mode,
      topics: data.topics || [], category: data.category, status: data.status,
      deliveryType: data.delivery_type, resourceUrl: data.resource_url,
      meetLink: data.meet_link, meetDate: data.meet_date, meetTime: data.meet_time
    }
  });
});

app.get("/api/marketplace", async (_req, res) => {
  let { data, error } = await supabase
    .from("skill_posts")
    .select("id, skill_title, post_type, full_name, email_address, mode, category, delivery_type, resource_url, meet_link, meet_date, meet_time")
    .order("id", { ascending: false });

  if (error) {
    const fallback = await supabase
      .from("skill_posts")
      .select("*")
      .order("id", { ascending: false });
    if (fallback.error) return res.status(500).json({ message: "Could not load marketplace." });
    data = fallback.data;
  }

  res.json((data || []).map((r) => ({
    id: r.id, skillTitle: r.skill_title, postType: r.post_type, fullName: r.full_name,
    email: r.email_address, modeSelect: r.mode, category: r.category,
    deliveryType: r.delivery_type || "none"
  })));
});

app.get("/api/messages", async (req, res) => {
  const email = await getCurrentEmail(req);
  if (email === "Not set") return res.json([]);

  const { data } = await supabase
    .from("messages")
    .select("id, from_email, to_email, content, skill_post_id, created_at")
    .or(`from_email.eq.${email},to_email.eq.${email}`)
    .order("created_at", { ascending: false })
    .limit(50);

  const msgs = data || [];
  const emailSet = new Set();
  for (const m of msgs) { emailSet.add(m.from_email); emailSet.add(m.to_email); }
  const nameCache = {};
  for (const e of emailSet) { nameCache[e] = await getNameByEmail(e); }

  res.json(msgs.map((m) => ({
    ...m,
    from_name: nameCache[m.from_email] || "A user",
    to_name: nameCache[m.to_email] || "A user"
  })));
});

app.post("/api/messages", async (req, res) => {
  const fromEmail = await getCurrentEmail(req);
  if (fromEmail === "Not set") return res.status(401).json({ message: "Login required." });

  const toEmail = cleanText(req.body.toEmail);
  const content = cleanText(req.body.content);
  const skillPostId = req.body.skillPostId ? Number(req.body.skillPostId) : null;

  if (!toEmail || !content) return res.status(400).json({ message: "Recipient and message required." });

  const { error } = await supabase.from("messages").insert({ from_email: fromEmail, to_email: toEmail, content, skill_post_id: skillPostId });
  if (error) return res.status(500).json({ message: "Run updated schema.sql first (messages table needed)." });

  const senderName = await getNameByEmail(fromEmail);
  const preview = content.length > 50 ? content.substring(0, 50) + "..." : content;
  await pushNotification(toEmail, `New message from ${senderName}: "${preview}"`, "dm").catch(() => {});

  res.status(201).json({ message: "Message sent." });
});

app.get("/api/notifications", async (req, res) => {
  const email = await getCurrentEmail(req);
  if (email === "Not set") return res.json([]);

  const { data } = await supabase
    .from("notifications")
    .select("id, content, type, is_read, created_at")
    .eq("user_email", email)
    .order("created_at", { ascending: false })
    .limit(30);

  res.json(data || []);
});

app.post("/api/notifications/read", async (req, res) => {
  const email = await getCurrentEmail(req);
  if (email !== "Not set") {
    await supabase.from("notifications").update({ is_read: true }).eq("user_email", email).eq("is_read", false);
  }
  res.json({ message: "Done." });
});

app.post("/api/session-requests", async (req, res) => {
  const email = await getCurrentEmail(req);
  if (email === "Not set") return res.status(401).json({ message: "Login required." });

  const skillPostId = Number(req.body.skillPostId);
  if (!skillPostId) return res.status(400).json({ message: "Skill post ID required." });

  const { data: postOwner } = await supabase.from("skill_posts").select("email_address").eq("id", skillPostId).maybeSingle();
  if (postOwner && postOwner.email_address === email) {
    return res.status(400).json({ message: "You cannot join your own session." });
  }

  const { data: existing } = await supabase
    .from("session_requests")
    .select("id, status")
    .eq("skill_post_id", skillPostId)
    .eq("requester_email", email)
    .maybeSingle();

  if (existing) return res.json({ message: `Request already ${existing.status}.`, status: existing.status });

  const { error } = await supabase.from("session_requests").insert({ skill_post_id: skillPostId, requester_email: email, status: "pending" });
  if (error) return res.status(500).json({ message: "Run updated schema.sql first (session_requests table needed)." });

  const requesterName = await getNameByEmail(email);
  const { data: post } = await supabase.from("skill_posts").select("email_address, skill_title").eq("id", skillPostId).maybeSingle();
  if (post) {
    await pushNotification(post.email_address, `${requesterName} requested to join "${post.skill_title}"`, "session_request");
  }

  res.status(201).json({ message: "Join request sent. Waiting for confirmation.", status: "pending" });
});

app.get("/api/session-requests", async (req, res) => {
  const email = await getCurrentEmail(req);
  if (email === "Not set") return res.json([]);

  const { data: myPosts } = await supabase.from("skill_posts").select("id").eq("email_address", email);
  const postIds = (myPosts || []).map((p) => p.id);
  if (!postIds.length) return res.json([]);

  const { data } = await supabase
    .from("session_requests")
    .select("id, skill_post_id, requester_email, status, created_at")
    .in("skill_post_id", postIds)
    .order("created_at", { ascending: false });

  const reqs = data || [];
  const nameCache = {};
  for (const r of reqs) {
    if (!nameCache[r.requester_email]) nameCache[r.requester_email] = await getNameByEmail(r.requester_email);
  }
  res.json(reqs.map((r) => ({ ...r, requester_name: nameCache[r.requester_email] || "A user" })));
});

app.post("/api/session-requests/:id/respond", async (req, res) => {
  const id = Number(req.params.id);
  const action = cleanText(req.body.action);
  const email = await getCurrentEmail(req);

  if (!["confirm", "reject"].includes(action)) return res.status(400).json({ message: "Invalid action." });

  const { data: request } = await supabase
    .from("session_requests")
    .select("id, skill_post_id, requester_email, status")
    .eq("id", id)
    .maybeSingle();

  if (!request) return res.status(404).json({ message: "Request not found." });

  let post = null;
  const postFull = await supabase
    .from("skill_posts")
    .select("email_address, skill_title, meet_link, meet_date, meet_time, delivery_type, resource_url, mode")
    .eq("id", request.skill_post_id)
    .maybeSingle();

  if (postFull.error) {
    const postBasic = await supabase
      .from("skill_posts")
      .select("*")
      .eq("id", request.skill_post_id)
      .maybeSingle();
    post = postBasic.data;
  } else {
    post = postFull.data;
  }

  if (!post || post.email_address !== email) return res.status(403).json({ message: "Not authorized." });

  const newStatus = action === "confirm" ? "confirmed" : "rejected";
  await supabase.from("session_requests").update({ status: newStatus }).eq("id", id);

  if (action === "confirm") {
    let notif = `Your request to join "${post.skill_title}" was confirmed!`;
    if (post.delivery_type === "session_meet" && post.meet_link) {
      notif += ` Meet: ${post.meet_link} on ${post.meet_date} at ${post.meet_time}`;
    } else if (post.mode === "Offline") {
      notif += " Check Sessions page for details.";
    }

    await pushNotification(request.requester_email, notif, "session_request");
  } else {
    await pushNotification(request.requester_email, `Your request to join "${post.skill_title}" was declined.`, "session_request");
  }

  res.json({ message: `Request ${newStatus}.` });
});

app.get("/api/sessions", async (req, res) => {
  const email = await getCurrentEmail(req);
  if (email === "Not set") return res.json([]);

  const { data: myConfirmed, error } = await supabase
    .from("session_requests")
    .select("skill_post_id")
    .eq("requester_email", email)
    .eq("status", "confirmed");

  if (error || !myConfirmed || !myConfirmed.length) return res.json([]);

  const postIds = myConfirmed.map((r) => r.skill_post_id);

  let posts = [];
  const fullQ = await supabase
    .from("skill_posts")
    .select("id, skill_title, mode, delivery_type, resource_url, meet_link, meet_date, meet_time")
    .in("id", postIds);

  if (fullQ.error) {
    const fallQ = await supabase.from("skill_posts").select("*").in("id", postIds);
    posts = fallQ.data || [];
  } else {
    posts = fullQ.data || [];
  }

  res.json(posts.map((p) => ({
    title: p.skill_title,
    mode: p.mode || "Offline",
    deliveryType: p.delivery_type || "none",
    resourceUrl: p.resource_url || "",
    meetLink: p.meet_link || "",
    meetDate: p.meet_date || "",
    meetTime: p.meet_time || ""
  })));
});

app.post("/api/sessions/toggle", async (req, res) => {
  const title = cleanText(req.body.title);
  const email = await getCurrentEmail(req);
  if (!title) return res.status(400).json({ message: "Session title is required." });
  if (email === "Not set") return res.status(401).json({ message: "Login required." });

  const { data: post } = await supabase.from("skill_posts").select("id").eq("skill_title", title).maybeSingle();
  if (!post) return res.status(404).json({ message: "Session not found." });

  const { data: req_ } = await supabase.from("session_requests")
    .select("id").eq("skill_post_id", post.id).eq("requester_email", email).maybeSingle();

  if (req_) {
    await supabase.from("session_requests").delete().eq("id", req_.id);
  }

  res.json({ message: "Left session." });
});

app.get("/api/profile", async (req, res) => {
  const email = await getCurrentEmail(req);
  let user = { name: "Student", email: "Not set", institute: "Not set", year: "Not set", favoriteTopics: [] };

  if (email !== "Not set") {
    const { data: u } = await supabase.from("users").select("name, email").eq("email", email).maybeSingle();
    const { data: profile } = await supabase.from("user_profiles").select("institute, year, favorite_topics").eq("email", email).maybeSingle();
    if (u) {
      user = {
        name: u.name, email: u.email,
        institute: profile?.institute || "Not set",
        year: profile?.year || "Not set",
        favoriteTopics: profile?.favorite_topics || []
      };
    }
  }

  const { data: posts } = await supabase
    .from("skill_posts")
    .select("skill_title, post_type, status")
    .eq("email_address", user.email)
    .order("id", { ascending: false });

  res.json({ user, posts: (posts || []).map((p) => ({ skillTitle: p.skill_title, postType: p.post_type, status: p.status })) });
});

app.get("/api/social", async (_req, res) => {
  const { data, error } = await supabase
    .from("social_posts")
    .select("id, social_name, completed_course, social_caption, photo_url, likes, celebrates")
    .order("id", { ascending: false });

  if (error) return res.status(500).json({ message: "Could not load social feed." });

  res.json((data || []).map((p) => ({
    id: p.id, socialName: p.social_name, completedCourse: p.completed_course,
    socialCaption: p.social_caption, photoUrl: p.photo_url, likes: p.likes, celebrates: p.celebrates
  })));
});

app.post("/api/social", upload.single("photoFile"), async (req, res) => {
  const socialName = cleanText(req.body.socialName);
  const completedCourse = cleanText(req.body.completedCourse);
  const socialCaption = cleanText(req.body.socialCaption);
  let photoUrl = cleanText(req.body.photoUrl);
  if (req.file) photoUrl = `/uploads/${req.file.filename}`;

  if (!socialName || !completedCourse) return res.status(400).json({ message: "Please fill required fields." });

  const { data, error } = await supabase
    .from("social_posts")
    .insert({ social_name: socialName, completed_course: completedCourse, social_caption: socialCaption, photo_url: photoUrl, likes: 0, celebrates: 0 })
    .select("id")
    .single();

  if (error) return res.status(500).json({ message: "Could not save social post." });
  res.status(201).json({ message: "Post added to social feed.", id: data.id });
});

app.post("/api/social/:id/react", async (req, res) => {
  const id = Number(req.params.id);
  const kind = cleanText(req.body.kind);
  if (!id || !["likes", "celebrates"].includes(kind)) return res.status(400).json({ message: "Invalid reaction." });

  const userEmail = await getCurrentEmail(req);
  if (userEmail === "Not set") return res.status(401).json({ message: "Login required." });

  const { data: already } = await supabase
    .from("social_reactions")
    .select("id")
    .eq("post_id", id)
    .eq("user_email", userEmail)
    .eq("kind", kind)
    .maybeSingle();

  if (already) return res.status(409).json({ message: `You already ${kind === "likes" ? "liked" : "celebrated"} this post.` });

  const { data: post } = await supabase.from("social_posts").select("id, likes, celebrates").eq("id", id).maybeSingle();
  if (!post) return res.status(404).json({ message: "Post not found." });

  await supabase.from("social_reactions").insert({ post_id: id, user_email: userEmail, kind });
  await supabase.from("social_posts").update({ [kind]: (post[kind] || 0) + 1 }).eq("id", id);

  res.json({ message: "Reaction saved." });
});

app.get("/api/top-mentors", async (_req, res) => {
  try {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data: offers } = await supabase
      .from("skill_posts")
      .select("full_name, email_address, skill_title, created_at")
      .eq("post_type", "Offer")
      .order("created_at", { ascending: false });

    if (!offers || !offers.length) return res.json([]);

    const recentOffers = offers.filter((o) => o.created_at >= weekAgo);
    const pool = recentOffers.length >= 3 ? recentOffers : offers;

    const mentorMap = {};
    for (const o of pool) {
      const key = o.email_address;
      if (!mentorMap[key]) {
        mentorMap[key] = { name: o.full_name, email: key, count: 0, titles: [] };
      }
      mentorMap[key].count += 1;
      if (!mentorMap[key].titles.includes(o.skill_title)) {
        mentorMap[key].titles.push(o.skill_title);
      }
    }

    const sorted = Object.values(mentorMap)
      .map((m) => ({
        name: m.name,
        topic: m.titles.join(", "),
        sessions: m.count
      }))
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 5);

    res.json(sorted);
  } catch {
    res.json([]);
  }
});

app.get("/api/community-feed", async (_req, res) => {
  try {
    const { data: social } = await supabase
      .from("social_posts")
      .select("social_name, completed_course, social_caption")
      .order("id", { ascending: false })
      .limit(5);

    const items = (social || []).map((p) => {
      if (p.social_caption) return p.social_name + ": " + p.social_caption;
      return p.social_name + " completed " + p.completed_course;
    });

    if (!items.length) {
      items.push("No community activity yet. Be the first to post!");
    }
    res.json(items);
  } catch {
    res.json(["Community feed will appear here once members start posting."]);
  }
});

app.post("/api/ai/chat", async (req, res) => {
  const question = cleanText(req.body.question);
  if (!question) return res.status(400).json({ reply: "Please type a question." });

  const hfKey = process.env.HF_API_KEY;
  if (!hfKey) {
    return res.json({ reply: "AI is not configured yet. Add your free Hugging Face API key as HF_API_KEY in the .env file. Get one at huggingface.co/settings/tokens" });
  }

  const systemPrompt = "You are a friendly coding tutor on SkillSwap. Answer only basic HTML, CSS, and JavaScript questions in 2-4 short sentences. If the question is not about web development, politely say you can only help with HTML, CSS and JS basics and suggest they join a session on SkillSwap for deeper topics.";

  try {
    const hfRes = await fetch("https://router.huggingface.co/together/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${hfKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "deepseek-ai/DeepSeek-R1-0528",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: question }
        ],
        max_tokens: 250
      })
    });

    if (!hfRes.ok) {
      const errText = await hfRes.text();
      if (errText.includes("permissions")) {
        return res.json({ reply: "Your HF token needs the 'Make calls to Inference Providers' permission. Go to huggingface.co/settings/tokens, create a new token, and enable that permission." });
      }
      if (hfRes.status === 503) return res.json({ reply: "AI model is loading, please try again in a few seconds." });
      return res.json({ reply: "AI service error. Try again shortly." });
    }

    const data = await hfRes.json();
    let reply = "";
    if (data.choices && data.choices[0]?.message?.content) {
      reply = data.choices[0].message.content.trim();
    }

    if (!reply) reply = "Sorry, I could not generate an answer. Try rephrasing your question.";

    res.json({ reply });
  } catch {
    res.json({ reply: "Could not reach AI service. Check your internet connection." });
  }
});

app.use("/uploads", express.static(uploadsDir));
app.use(express.static(path.join(__dirname)));

app.listen(PORT, () => {
  console.log(`SkillSwap backend running on http://localhost:${PORT}`);
});
