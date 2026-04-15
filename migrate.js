const { createClient } = require("@supabase/supabase-js");
require("dotenv").config();

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const migrations = [
  { col: "delivery_type", table: "skill_posts", default: "none" },
  { col: "resource_url", table: "skill_posts", default: "" },
  { col: "meet_link", table: "skill_posts", default: "" },
  { col: "meet_date", table: "skill_posts", default: "" },
  { col: "meet_time", table: "skill_posts", default: "" },
  { col: "email_verified", table: "users", default: false },
  { col: "verify_code", table: "users", default: "" },
  { col: "user_email", table: "joined_sessions", default: "" }
];

async function check() {
  const missing = [];

  for (const m of migrations) {
    const { error } = await supabase.from(m.table).select(m.col).limit(1);
    if (error && error.message.includes("does not exist")) {
      missing.push(m);
    }
  }

  if (!missing.length) {
    console.log("All columns exist. No migration needed.");
    return;
  }

  console.log("\n--- MISSING COLUMNS ---");
  console.log("Run this SQL in your Supabase SQL Editor:");
  console.log("https://supabase.com/dashboard/project/" + process.env.SUPABASE_URL.split("//")[1].split(".")[0] + "/sql\n");

  for (const m of missing) {
    const type = typeof m.default === "boolean" ? "boolean" : "text";
    const def = typeof m.default === "boolean" ? String(m.default) : "'" + m.default + "'";
    console.log(`ALTER TABLE ${m.table} ADD COLUMN IF NOT EXISTS ${m.col} ${type} NOT NULL DEFAULT ${def};`);
  }
  console.log("");
}

check();
