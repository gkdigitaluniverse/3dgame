/* ============================================================
   GK Connector Bridge — app.js
   ============================================================ */

const sb = window.supabase.createClient(
  window.APP_CONFIG.SUPABASE_URL,
  window.APP_CONFIG.SUPABASE_ANON_KEY
);

const FN = window.APP_CONFIG.SUPABASE_URL + "/functions/v1";

function _dummyEl() {
  const noop = () => {};
  return {
    value: "", textContent: "", innerHTML: "", className: "", id: "",
    style: {}, dataset: {}, disabled: false, checked: false, files: [],
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute: noop, getAttribute: () => null, removeAttribute: noop,
    appendChild: noop, removeChild: noop, addEventListener: noop,
    insertAdjacentHTML: noop, focus: noop, click: noop, reset: noop,
    querySelectorAll: () => [], querySelector: () => null,
  };
}
const $ = (id) => document.getElementById(id) || _dummyEl();

/* ---------------- banner + view routing ---------------- */
function showOAuthBanner() {
  const params = new URLSearchParams(window.location.search);
  const banner = $("banner");
  if (params.has("oauth_success")) {
    banner.textContent = "Account connected successfully.";
    banner.className = "banner success";
  } else if (params.has("oauth_error")) {
    banner.textContent = "Could not connect: " + params.get("oauth_error");
    banner.className = "banner error";
  } else {
    return;
  }
  window.history.replaceState({}, document.title, window.location.pathname);
}

function switchView(name) {
  document.querySelectorAll("#mainNav .tab").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === name)
  );
  document.querySelectorAll(".view").forEach((v) =>
    v.classList.toggle("active", v.id === "view-" + name)
  );
  if (name === "queue") loadQueue();
  if (name === "voice") loadVoiceQueue();
  window.scrollTo(0, 0);
}

function switchPub(name) {
  document.querySelectorAll("#pubNav .subtab").forEach((b) =>
    b.classList.toggle("active", b.dataset.pub === name)
  );
  document.querySelectorAll(".pub-panel").forEach((p) =>
    p.classList.toggle("active", p.id === "pub-" + name)
  );
}

/* ---------------- auth ---------------- */
async function initSession() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    $("authSection").classList.remove("hidden");
    $("appSection").classList.add("hidden");
    $("logoutBtn").classList.add("hidden");
    $("userEmail").textContent = "";
    return;
  }
  $("authSection").classList.add("hidden");
  $("appSection").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
  $("userEmail").textContent = session.user.email || "";

  if (document.getElementById("connectorsList")) await loadDashboard();
  if (document.getElementById("voice-account")) await loadVoiceAccounts(); // after login only: avoids the 406
  if (document.getElementById("queue-body")) await loadQueue();
  if (document.getElementById("voice-queue-body")) await loadVoiceQueue();
  if (document.getElementById("stat-queue")) await loadDashStats();
}

$("loginBtn").onclick = async () => {
  const msg = $("authMsg");
  msg.textContent = "Logging in...";
  const { error } = await sb.auth.signInWithPassword({
    email: $("emailInput").value.trim(),
    password: $("passwordInput").value,
  });
  msg.textContent = error ? error.message : "";
  if (!error) initSession();
};

$("signupBtn").onclick = async () => {
  const msg = $("authMsg");
  const email = $("emailInput").value.trim();
  const password = $("passwordInput").value;
  msg.textContent = "Creating account...";
  const { data, error } = await sb.auth.signUp({ email, password });
  if (error) { msg.textContent = error.message; return; }
  if (!data.session) {
    const { error: e2 } = await sb.auth.signInWithPassword({ email, password });
    if (e2) { msg.textContent = e2.message; return; }
  }
  msg.textContent = "Account created!";
  initSession();
};

$("logoutBtn").onclick = async () => {
  await sb.auth.signOut();
  initSession();
};

/* ---------------- connectors ---------------- */
const FRIENDLY = {
  youtube: { title: "YouTube", blurb: "Upload and schedule videos on your channel.", cta: "+ Connect YouTube" },
  elevenlabs: { title: "ElevenLabs", blurb: "Generate voiceovers with eleven_v4.", cta: "+ Connect Account" },
  composio: { title: "Composio", blurb: "Buffer, Instagram and Facebook through one key.", cta: "+ Connect Composio" },
  github: { title: "GitHub Releases", blurb: "Host large MP4 files with a public URL.", cta: "+ Add Token" },
  facebook: { title: "Facebook Page", blurb: "Publish videos and posts to your Facebook Page.", cta: "+ Add Facebook Page" },
  instagram: { title: "Instagram", blurb: "Reels, posts and stories on your Instagram Business account.", cta: "+ Add Instagram" },
  threads: { title: "Threads", blurb: "Publish posts to your Threads profile.", cta: "+ Connect Threads" },
  "google-drive": { title: "Google Drive", blurb: "Read, upload and manage your Drive files.", cta: "+ Connect Drive" },
};

window.copyField = (id) => {
  navigator.clipboard.writeText($(id).value);
};

async function loadDashboard() {
  $("gatewayUrl").value = FN + "/mcp-gateway";

  const { data: tokenRow } = await sb.from("gateway_tokens").select("token").maybeSingle();
  $("gatewayToken").value = tokenRow ? "Bearer " + tokenRow.token : "Generating...";

  const { data: connectors } = await sb
    .from("connectors")
    .select("*, connected_accounts(*)")
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  const list = $("connectorsList");
  list.innerHTML = "";

  (connectors || []).forEach((conn) => {
    const f = FRIENDLY[conn.slug] || { title: conn.display_name, blurb: conn.mcp_server_url, cta: "+ Connect Account" };
    const isPreset = !!FRIENDLY[conn.slug];
    const needsClient = !isPreset && (conn.auth_type === "oauth2" || conn.auth_type === "mcp_oauth_2_1");
    const accs = conn.connected_accounts || [];
    const active = accs.some((a) => a.status === "active");

    const accHtml = accs.length
      ? accs.map((a) => {
          const av = (a.extra_config && a.extra_config.avatar) || "";
          return `
        <div class="account-pill">
          <span>
            ${av ? `<img class="acct-avatar" src="${esc(av)}" alt="" loading="lazy" onerror="this.style.display='none'">` : `<span class="acct-avatar ph">${esc((a.account_label || "?").trim().charAt(0).toUpperCase())}</span>`}
            <strong>${esc(a.account_label)}</strong>
            <span class="badge ${a.status === "active" ? "badge-ok" : "badge-off"}">${esc(a.status)}</span>
          </span>
          <button class="btn danger sm" onclick="deleteAccount('${a.id}')">Remove</button>
          ${((a.extra_config && a.extra_config.pages) || []).filter((p) => p.instagram_username).map((p) => `
          <div class="account-pill ig-pill">
            <span>
              ${p.avatar ? `<img class="acct-avatar" src="${esc(p.avatar)}" alt="" loading="lazy" onerror="this.style.display='none'">` : `<span class="acct-avatar ph">I</span>`}
              <strong>@${esc(p.instagram_username)}</strong>
              <span class="badge badge-ok">instagram</span>
            </span>
          </div>`).join("")}
        </div>`;
        }).join("")
      : '<p class="muted">Not connected yet.</p>';

    const div = document.createElement("div");
    div.className = "connector-item";
    div.innerHTML = `
      <div class="connector-head">
        <div class="connector-title">
          <span class="dot ${active ? "dot-on" : "dot-off"}"></span>
          <div>
            <h3>${esc(f.title)}</h3>
            <p class="muted">${esc(f.blurb)}</p>
          </div>
        </div>
        <div class="row">
          <button class="btn ghost sm" data-testid="verify-${conn.slug}" onclick="verifyConnector('${conn.slug}', this)">Verify</button>
          ${needsClient ? `<button class="btn secondary sm" onclick="editOAuthCredentials('${conn.id}', '${esc(conn.display_name)}')">OAuth Client</button>` : ""}
          <button class="btn primary sm" onclick="connectNewAccount('${conn.id}', '${conn.auth_type}', '${conn.slug}')">${esc(f.cta)}</button>
        </div>
      </div>
      <div class="accounts">${accHtml}</div>
      <div class="verify-result" id="verify-${conn.slug}" data-testid="verify-result-${conn.slug}"></div>
    `;
    list.appendChild(div);
  });
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

window.verifyConnector = async (slug, btn) => {
  const box = $("verify-" + slug);
  if (!box) return;
  const label = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  box.innerHTML = '<div class="verify-box">Checking with the provider...</div>';

  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(FN + "/verify-connector", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ slug }),
    });
    const out = await res.json();

    if (!out.ok) {
      box.innerHTML = '<div class="verify-box err"><div class="headline">Not working</div>' + esc(out.error) + "</div>";
    } else {
      const items = (out.details || []).map((d) => "<li>" + esc(d) + "</li>").join("");
      box.innerHTML =
        '<div class="verify-box ok"><div class="headline">&#10003; ' + esc(out.headline || "Connected") + "</div>" +
        '<div class="muted">' + esc(out.provider) + " &middot; " + esc(out.account) + "</div>" +
        (items ? "<ul>" + items + "</ul>" : "") + "</div>";
    }
  } catch (e) {
    box.innerHTML = '<div class="verify-box err"><div class="headline">Check failed</div>' + esc(e.message) + "</div>";
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
};

window.connectNewAccount = async (connectorId, authType, slug) => {
  // one-click providers
  if (slug === "youtube") return startOAuth(connectorId, "YouTube channel");
  if (slug === "elevenlabs") return startOAuth(connectorId, "ElevenLabs account");
  if (slug === "facebook") return startOAuth(connectorId, "Facebook Page");
  if (slug === "instagram") {
    // Instagram comes through the Facebook Page flow — reuse that connector.
    const { data: fb } = await sb.from("connectors").select("id").eq("slug", "facebook").limit(1).maybeSingle();
    if (fb && fb.id) return startOAuth(fb.id, "Instagram via Facebook Page");
    return alert("Connect the Facebook Page first.");
  }
  if (slug === "threads") return startOAuth(connectorId, "Threads");
  if (slug === "google-drive") return startOAuth(connectorId, "Google Drive");

  if (slug === "composio") {
    const label = prompt("Account label (e.g. main-composio):");
    if (!label) return;
    const key = prompt("Composio API key (ck_...):");
    if (!key) return;
    const { data: { user } } = await sb.auth.getUser();
    const { error } = await sb.from("connected_accounts").insert({
      user_id: user.id, connector_id: connectorId, account_label: label,
      api_key_or_header_value: key.trim(),
    });
    if (error) return alert(error.message);
    await initSession();
    verifyConnector("composio", document.querySelector('[data-testid="verify-composio"]'));
    return;
  }

  if (slug === "github") {
    const label = prompt("Token label (e.g. main-github):") || "github";
    const token = prompt("GitHub personal access token (repo scope):");
    if (!token) return;
    const { data: { user } } = await sb.auth.getUser();
    const { error } = await sb.from("connected_accounts").insert({
      user_id: user.id, connector_id: connectorId, account_label: label,
      api_key_or_header_value: token.trim(),
    });
    if (error) return alert(error.message);
    await initSession();
    verifyConnector("github", document.querySelector('[data-testid="verify-github"]'));
    return;
  }

  // generic
  const label = prompt("Label for this account:");
  if (!label) return;

  if (authType === "mcp_oauth_2_1" || authType === "oauth2") {
    return startOAuth(connectorId, label);
  }

  const secret = authType === "no_auth" ? "" : prompt("API key / token / header value:");
  const { data: { user } } = await sb.auth.getUser();
  const { error } = await sb.from("connected_accounts").insert({
    user_id: user.id, connector_id: connectorId, account_label: label,
    api_key_or_header_value: secret,
  });
  if (error) alert(error.message);
  else initSession();
};

async function startOAuth(connectorId, label) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(FN + "/oauth-connect", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify({ connector_id: connectorId, account_label: label }),
  });
  const out = await res.json();
  if (out.authorize_url) { window.location.href = out.authorize_url; return; }
  alert(out.error || "Could not start sign-in.");
}

window.deleteAccount = async (id) => {
  if (!confirm("Remove this account?")) return;
  await sb.from("connected_accounts").delete().eq("id", id);
  initSession();
};

window.editOAuthCredentials = async (connectorId, name) => {
  const cid = prompt("OAuth Client ID for " + name + ":");
  if (cid === null) return;
  const sec = prompt("OAuth Client Secret (blank = keep current):");
  const patch = { oauth_client_id: cid.trim() || null };
  if (sec && sec.trim()) patch.oauth_client_secret = sec.trim();
  const { error } = await sb.from("connectors").update(patch).eq("id", connectorId);
  if (error) alert(error.message);
  else initSession();
};

/* ---------------- custom connector modal ---------------- */
const modal = $("customModal");
$("openCustomModalBtn").onclick = () => modal.classList.remove("hidden");
$("closeCustomModalBtn").onclick = () => modal.classList.add("hidden");

$("cAuthType").onchange = () => {
  const v = $("cAuthType").value;
  $("oauthExtraFields").classList.toggle("hidden", !(v === "mcp_oauth_2_1" || v === "oauth2"));
  $("headerExtraFields").classList.toggle("hidden", v !== "custom_header");
};

$("saveConnectorBtn").onclick = async () => {
  const msg = $("modalMsg");
  msg.textContent = "";
  const { data: { user } } = await sb.auth.getUser();
  const name = $("cName").value.trim();
  const slug = $("cSlug").value.trim().toLowerCase() || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  const payload = {
    user_id: user.id,
    display_name: name,
    slug,
    mcp_server_url: $("cUrl").value.trim(),
    auth_type: $("cAuthType").value,
    oauth_metadata_url: $("cMetaUrl").value.trim() || null,
    oauth_authorize_url: $("cAuthUrl").value.trim() || null,
    oauth_token_url: $("cTokenUrl").value.trim() || null,
    oauth_client_id: $("cClientId").value.trim() || null,
    oauth_client_secret: $("cClientSecret").value.trim() || null,
    oauth_scopes: $("cScopes").value.trim() || null,
    custom_header_name: $("cHeaderName").value.trim() || null,
  };

  if (!payload.display_name || !payload.mcp_server_url) {
    msg.textContent = "Display name and MCP server URL are required.";
    return;
  }
  const { error } = await sb.from("connectors").insert(payload);
  if (error) msg.textContent = error.message;
  else { modal.classList.add("hidden"); initSession(); }
};

/* ---------------- Voice Studio ---------------- */
const EMOTION_TAGS = ["[serious]", "[excited]", "[whispers]", "[laughs]", "[sighs]", "[curious]", "[proud]", "[sarcastic]"];

function renderChips() {
  const box = $("voice-chips");
  if (!box) return;
  box.innerHTML = EMOTION_TAGS.map((t) => `<button class="chip" type="button" data-tag="${t}">${t}</button>`).join("");
  box.querySelectorAll(".chip").forEach((b) => {
    b.onclick = () => {
      const ta = $("voice-script");
      ta.value = (ta.value ? ta.value.replace(/\s*$/, " ") : "") + b.dataset.tag + " ";
      ta.focus();
    };
  });
}

async function loadVoiceAccounts() {
  const sel = $("voice-account");
  if (!sel) return;
  const { data, error } = await sb.from("connectors")
    .select("id, slug, connected_accounts(account_label, status)")
    .eq("slug", "elevenlabs").maybeSingle();

  if (error || !data) {
    sel.innerHTML = '<option value="">No ElevenLabs account</option>';
    return;
  }
  const accs = (data.connected_accounts || []).filter((a) => a.status === "active");
  sel.innerHTML = accs.length
    ? accs.map((a) => `<option value="${esc(a.account_label)}">${esc(a.account_label)}</option>`).join("")
    : '<option value="">No ElevenLabs account</option>';
}

$("btn-generate-voice").onclick = async () => {
  const btn = $("btn-generate-voice");
  const status = $("voice-status");
  const text = $("voice-script").value.trim();
  if (!text) { status.textContent = "Write a script first."; return; }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Generating';
  status.textContent = "";
  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(FN + "/voice-studio", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ text, account_label: $("voice-account").value || undefined }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Generation failed");

    $("voice-audio").src = out.url;
    $("voice-download-btn").href = out.url;
    $("voice-download-btn").setAttribute("download", "voiceover-" + Date.now() + ".mp3");
    $("voice-download-url").value = out.url;
    $("voice-result").classList.remove("hidden");
    status.textContent = "Done — " + out.characters + " chars, " + (out.size_bytes / 1024).toFixed(0) + " KB, voice " + out.voice_id;
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Generate";
  }
};

$("btn-copy-voice").onclick = () => {
  navigator.clipboard.writeText($("voice-download-url").value);
  $("btn-copy-voice").textContent = "Copied";
};

/* ---------------- Video hosting ---------------- */
function setProgress(pct) {
  $("video-progress").value = pct;
  $("video-progress-bar").style.width = pct + "%";
}

$("btn-video-upload").onclick = async () => {
  const file = $("video-file").files[0];
  const status = $("video-upload-status");
  const btn = $("btn-video-upload");
  if (!file) { status.textContent = "Choose an MP4 first."; return; }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Uploading';
  status.textContent = "Creating release...";
  setProgress(0);

  try {
    const { data: { session } } = await sb.auth.getSession();

    const createRes = await fetch(FN + "/github-release", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ action: "create", tag: "video-" + Date.now() }),
    });
    const created = await createRes.json();
    if (!created.ok) throw new Error(created.error);

    const name = file.name.replace(/[^A-Za-z0-9._-]/g, "_");
    const uploadUrl = FN + "/github-release?action=upload&release_id=" +
      encodeURIComponent(created.release_id) + "&name=" + encodeURIComponent(name);

    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", uploadUrl, true);
      xhr.setRequestHeader("Authorization", "Bearer " + session.access_token);
      xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.round((e.loaded / e.total) * 100);
        setProgress(pct);
        status.textContent = "Uploading " + pct + "% (" + (e.loaded / 1048576).toFixed(1) + " MB of " + (e.total / 1048576).toFixed(1) + " MB)";
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.responseText);
        else reject(new Error("Upload failed: " + String(xhr.responseText).slice(0, 200)));
      };
      xhr.onerror = () => reject(new Error("Upload failed (network error or file too large)"));
      xhr.send(file);
    });

    status.textContent = "Fetching public URL...";
    const assetRes = await fetch(FN + "/github-release", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ action: "asset", release_id: created.release_id, name }),
    });
    const asset = await assetRes.json();
    if (!asset.ok) throw new Error(asset.error);

    $("pub-video-url").value = asset.download_url;
    setProgress(100);
    status.textContent = "Ready: " + asset.name + " (" + (asset.size / 1048576).toFixed(1) + " MB)";
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Upload to GitHub Release";
  }
};

$("btn-send-to-publish").onclick = () => {
  const url = $("pub-video-url").value.trim();
  if (!url) return;
  applyVideoToAll(url);
  switchView("publish");
};

function applyVideoToAll(url) {
  ["yt-url", "igreel-url", "igstory-url", "fbreel-url", "fbstory-url"].forEach((id) => {
    if ($(id) && !$(id).value.trim()) $(id).value = url;
  });
}

$("btn-apply-all").onclick = () => {
  const url = $("pub-video-url").value.trim();
  if (!url) return alert("Upload a video first, or paste a URL in the Video Hosting tab.");
  applyVideoToAll(url);
};

/* ---------------- Publish Studio ---------------- */
const IG_CHANNEL = "6afe9396ece6dfde5f19f9c4";
const FB_CHANNEL = "6afe93c6ece6dfde5f19ffb9";
const YT_ACCOUNT = "gk hackter ";

const BUFFER_MUTATION = `mutation CreatePost($input: CreatePostInput!) {
  createPost(input: $input) {
    ... on PostActionSuccess { post { id } }
    ... on MutationError { message }
    ... on InvalidInputError { message }
    ... on UnexpectedError { message }
  }
}`;

function bufferInput(extra) {
  return Object.assign({ schedulingType: "automatic", needsApproval: false, aiAssisted: true }, extra);
}

/** datetime-local (treated as IST) -> UTC ISO */
function istToUtc(raw) {
  if (!raw) return null;
  return new Date(raw + ":00+05:30").toISOString();
}

function nextEightAmIst() {
  const nowMs = Date.now();
  const offset = 5.5 * 3600 * 1000;
  const ist = new Date(nowMs + offset);
  let target = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 8, 0, 0) - offset;
  if (target <= nowMs) target += 24 * 3600 * 1000;
  return new Date(target).toISOString();
}

function dueAtFor(mode, raw) {
  if (raw) return istToUtc(raw);
  return mode === "schedule" ? nextEightAmIst() : null;
}

function addResult(containerId, label, ok, detail) {
  const box = $(containerId);
  const div = document.createElement("div");
  div.className = "result-line " + (ok ? "ok" : "err");
  div.textContent = label + ": " + detail;
  box.appendChild(div);
}

async function withBusy(btn, text, fn) {
  const original = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> ' + text;
  try {
    await fn();
  } catch (e) {
    addResult("res-yt", "Error", false, e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

async function composioProxy(input) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(FN + "/composio-bridge", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify({
      action: "proxy",
      toolkit_slug: "buffer",
      endpoint: "",
      method: "POST",
      body: { query: BUFFER_MUTATION, variables: { input } },
    }),
  });
  return await res.json();
}

/* ----- YouTube ----- */
window.publishYouTube = async (mode, btn) => {
  const container = "res-yt";
  await withBusy(btn, "Working", async () => {
    const url = $("yt-url").value.trim();
    if (!url) return addResult(container, "YouTube", false, "video URL is required");

    const dueAt = dueAtFor(mode, $("yt-publish-at").value);
    const title = $("yt-title").value.trim() || "Untitled";

    const args = {
      video_url: url,
      title,
      description: $("yt-desc").value,
      tags: $("yt-tags").value.split(",").map((t) => t.trim()).filter(Boolean),
      category_id: $("yt-category").value || "28",
      privacy_status: dueAt ? "private" : $("yt-privacy").value,
      made_for_kids: false,
      contains_synthetic_media: true,
      notify_subscribers: true,
      account_label: YT_ACCOUNT,
    };
    if (dueAt) args.publish_at = dueAt;
    if ($("yt-thumb").value.trim()) args.thumbnail_url = $("yt-thumb").value.trim();
    if ($("yt-comment").value.trim()) args.first_comment = $("yt-comment").value.trim();

    const { data: gw } = await sb.from("gateway_tokens").select("token").maybeSingle();
    const res = await fetch(FN + "/mcp-gateway", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + gw.token },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "youtube_schedule_video", arguments: args } }),
    });
    const out = await res.json();
    const text = out?.result?.content?.[0]?.text || JSON.stringify(out);
    addResult(container, dueAt ? "Scheduled" : "Published", !out?.result?.isError, text.slice(0, 400));
  });
};

/* ----- Instagram Reel ----- */
window.publishIGReel = async (mode, btn) => {
  await withBusy(btn, "Working", async () => {
    const url = $("igreel-url").value.trim();
    if (!url) return addResult("res-igreel", "IG Reel", false, "video URL is required");

    const dueAt = dueAtFor(mode, $("igreel-at").value);
    const input = bufferInput({
      channelId: IG_CHANNEL,
      mode: mode === "schedule" ? "customScheduled" : "shareNow",
      text: $("igreel-caption").value.trim(),
      assets: [{ video: { url, metadata: { thumbnailOffset: Number($("igreel-offset").value || 0) } } }],
      metadata: {
        instagram: {
          type: "reel",
          shouldShareToFeed: $("igreel-feed").value === "true",
          isAiGenerated: $("igreel-ai").value === "true",
        },
      },
    });
    if (dueAt) input.dueAt = dueAt;

    const r = await composioProxy(input);
    addResult("res-igreel", "IG Reel", !!r.ok, JSON.stringify(r).slice(0, 400));
  });
};

/* ----- Instagram Story ----- */
window.publishIGStory = async (mode, btn) => {
  await withBusy(btn, "Working", async () => {
    const url = $("igstory-url").value.trim();
    if (!url) return addResult("res-igstory", "IG Story", false, "story video URL is required");

    const dueAt = dueAtFor(mode, $("igstory-at").value);
    const input = bufferInput({
      channelId: IG_CHANNEL,
      mode: mode === "schedule" ? "customScheduled" : "shareNow",
      text: $("igstory-text").value.trim(),
      assets: [{ video: { url } }],
      metadata: {
        instagram: {
          type: "story",
          shouldShareToFeed: false,
          isAiGenerated: $("igstory-ai").value === "true",
        },
      },
    });
    if (dueAt) input.dueAt = dueAt;

    const r = await composioProxy(input);
    addResult("res-igstory", "IG Story", !!r.ok, JSON.stringify(r).slice(0, 400));
  });
};

/* ----- Facebook Reel ----- */
window.publishFBReel = async (mode, btn) => {
  await withBusy(btn, "Working", async () => {
    const url = $("fbreel-url").value.trim();
    if (!url) return addResult("res-fbreel", "FB Reel", false, "video URL is required");

    const dueAt = dueAtFor(mode, $("fbreel-at").value);
    const title = $("fbreel-title").value.trim();
    const input = bufferInput({
      channelId: FB_CHANNEL,
      mode: mode === "schedule" ? "customScheduled" : "shareNow",
      text: $("fbreel-caption").value.trim(),
      assets: [{ video: { url, metadata: title ? { title } : {} } }],
      metadata: { facebook: { type: "reel" } },
    });
    if (dueAt) input.dueAt = dueAt;

    const r = await composioProxy(input);
    addResult("res-fbreel", "FB Reel", !!r.ok, JSON.stringify(r).slice(0, 400));
  });
};

/* ----- Facebook Story ----- */
window.publishFBStory = async (mode, btn) => {
  await withBusy(btn, "Working", async () => {
    const url = $("fbstory-url").value.trim();
    if (!url) return addResult("res-fbstory", "FB Story", false, "story video URL is required");

    const dueAt = dueAtFor(mode, $("fbstory-at").value);
    const input = bufferInput({
      channelId: FB_CHANNEL,
      mode: mode === "schedule" ? "customScheduled" : "shareNow",
      text: $("fbstory-text").value.trim(),
      assets: [{ video: { url } }],
      metadata: { facebook: { type: "story" } },
    });
    if (dueAt) input.dueAt = dueAt;

    const r = await composioProxy(input);
    addResult("res-fbstory", "FB Story", !!r.ok, JSON.stringify(r).slice(0, 400));
  });
};

/* ----- YouTube title counter ----- */
$("yt-title").addEventListener("input", (e) => {
  $("yt-title-count").textContent = e.target.value.length + "/100";
});

/* ---------------- Drive parts → merge → release ---------------- */
let drivePublic = {};   // file_id -> true
let driveUrls = null;   // { master, reel, story, thumb }
let pollTimer = null;

function extractDriveId(line) {
  const s = String(line || "").trim();
  if (!s) return "";
  let m = s.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{10,}$/.test(s)) return s;
  return "";
}

function drivePartIds() {
  return $("drive-parts").value.split("\n").map(extractDriveId).filter(Boolean);
}

function renderDrivePreview() {
  const box = $("drive-parts-preview");
  const ids = drivePartIds();
  if (!ids.length) { box.innerHTML = ""; return; }
  box.innerHTML = ids.map((id, i) =>
    '<div class="preview-item"><span>Part ' + (i + 1) + ': <code>' + esc(id) + "</code></span>" +
    '<span class="badge ' + (drivePublic[id] ? "badge-ok" : "badge-off") + '" id="drive-badge-' + i + '">' +
    (drivePublic[id] ? "Public ✓" : "Not public") + "</span></div>"
  ).join("");
}

$("drive-parts").addEventListener("input", renderDrivePreview);

async function makeDrivePublic(ids) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(FN + "/drive-merge", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify({ action: "make_public", file_ids: ids }),
  });
  return await res.json();
}

$("btn-make-public").onclick = async () => {
  const btn = $("btn-make-public");
  const status = $("drive-status");
  const ids = drivePartIds();
  const thumb = extractDriveId($("drive-thumb").value);
  const all = thumb ? ids.concat([thumb]) : ids;

  if (!all.length) { status.textContent = "Paste at least one Drive link or ID."; return; }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Sharing';
  status.textContent = "Making " + all.length + " file(s) public...";

  try {
    const out = await makeDrivePublic(all);
    if (!out.ok && !out.results) throw new Error(out.error || "Failed");

    (out.results || []).forEach((r) => { drivePublic[r.file_id] = r.ok; });
    renderDrivePreview();

    const failed = (out.results || []).filter((r) => !r.ok);
    status.textContent = failed.length
      ? failed.length + " file(s) could not be shared: " + (failed[0].error || "unknown error")
      : "All " + (out.results || []).length + " file(s) are public.";
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Make Files Public on Drive";
  }
};

$("btn-merge-upload").onclick = async () => {
  const btn = $("btn-merge-upload");
  const status = $("drive-status");
  const ids = drivePartIds();
  const tag = $("drive-tag").value.trim();
  const output = $("drive-output").value.trim() || tag;
  const thumb = extractDriveId($("drive-thumb").value);

  if (!ids.length) { status.textContent = "Paste the ordered Drive parts first."; return; }
  if (!tag) { status.textContent = "Release tag is required."; return; }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Working';
  $("drive-results").innerHTML = "";

  try {
    // 1) make sure everything is public
    const need = ids.concat(thumb ? [thumb] : []).filter((id) => !drivePublic[id]);
    if (need.length) {
      status.textContent = "Sharing " + need.length + " file(s) first...";
      const pub = await makeDrivePublic(need);
      (pub.results || []).forEach((r) => { drivePublic[r.file_id] = r.ok; });
      renderDrivePreview();
      const failed = (pub.results || []).filter((r) => !r.ok);
      if (failed.length) throw new Error("Could not share " + failed[0].file_id + ": " + (failed[0].error || ""));
    }

    // 2) trigger the workflow
    status.textContent = "Triggering GitHub Actions...";
    const { data: { session } } = await sb.auth.getSession();
    const trig = await fetch(FN + "/drive-merge", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({
        action: "trigger",
        release_tag: tag,
        output_name: output,
        part_file_ids: ids,
        thumbnail_file_id: thumb || "",
        generate_variants: $("drive-variants").checked,
      }),
    });
    const t = await trig.json();
    if (!t.ok) throw new Error(t.error || "Could not start the workflow");

    addResult("drive-results", "Queued", true, "Workflow started for tag " + tag);
    await pollDriveStatus(tag, output);
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Merge & Upload to GitHub Release";
  }
};

async function pollDriveStatus(tag, output) {
  const status = $("drive-status");
  if (pollTimer) clearInterval(pollTimer);

  let ticks = 0;
  return new Promise((resolve) => {
    const check = async () => {
      ticks++;
      try {
        const { data: { session } } = await sb.auth.getSession();
        const res = await fetch(FN + "/drive-merge", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
          body: JSON.stringify({ action: "status", release_tag: tag }),
        });
        const out = await res.json();

        const wf = out.workflow || {};
        status.textContent = "Workflow: " + (wf.status || "queued") +
          (wf.conclusion ? " / " + wf.conclusion : "") +
          " — assets: " + ((out.assets || []).length);

        const done = wf.status === "completed";
        const hasAssets = (out.assets || []).length > 0;

        if (hasAssets && (done || ticks > 6)) {
          clearInterval(pollTimer);
          pollTimer = null;
          showDriveUrls(tag, output, out.assets || [], wf);
          resolve();
          return;
        }
        if (done && !hasAssets) {
          clearInterval(pollTimer);
          pollTimer = null;
          addResult("drive-results", "Workflow", false, "Finished as " + (wf.conclusion || "unknown") + " without assets. Open " + (wf.html_url || "Actions"));
          resolve();
          return;
        }
        if (ticks > 120) {
          clearInterval(pollTimer);
          pollTimer = null;
          status.textContent = "Still running — check the Actions tab for " + tag;
          resolve();
        }
      } catch (e) {
        status.textContent = "Polling error: " + e.message;
      }
    };
    check();
    pollTimer = setInterval(check, 5000);
  });
}

function showDriveUrls(tag, output, assets, wf) {
  const find = (name) => (assets.find((a) => a.name === name) || {}).url || null;
  driveUrls = {
    master: find(output + ".mp4"),
    reel: find(output + "-ig-reel.mp4"),
    story: find(output + "-story-55s.mp4"),
    thumb: find("thumbnail.jpg"),
  };

  const rows = [
    ["Master Video", driveUrls.master],
    ["IG/FB Reel", driveUrls.reel],
    ["55s Story", driveUrls.story],
    ["Thumbnail", driveUrls.thumb],
  ].filter((r) => r[1]);

  const box = $("drive-urls");
  if (!rows.length) {
    addResult("drive-results", "Release", false, "No matching assets found for " + tag);
    return;
  }

  box.innerHTML = rows.map(([label, url], i) =>
    '<div class="url-item"><div><strong>' + label + '</strong><div class="url-text" id="drive-url-' + i + '">' + esc(url) + '</div></div>' +
    '<button class="btn secondary sm" onclick="copyDriveUrl(' + i + ')">Copy</button></div>'
  ).join("");
  box.classList.remove("hidden");
  $("btn-send-urls").classList.remove("hidden");

  window.__driveRows = rows;
  addResult("drive-results", "Release ready", true, "https://github.com/gkdigitaluniverse/gk-video-engine/releases/tag/" + tag);
  $("drive-status").textContent = "Done — " + rows.length + " asset(s) uploaded.";
}

window.copyDriveUrl = (i) => {
  const rows = window.__driveRows || [];
  if (rows[i]) navigator.clipboard.writeText(rows[i][1]);
};

$("btn-send-urls").onclick = () => {
  if (!driveUrls) return;
  const set = (id, val) => { if (val && $(id)) $(id).value = val; };
  set("yt-url", driveUrls.master);
  set("igreel-url", driveUrls.reel || driveUrls.master);
  set("igstory-url", driveUrls.story || driveUrls.master);
  set("fbreel-url", driveUrls.reel || driveUrls.master);
  set("fbstory-url", driveUrls.story || driveUrls.master);
  if (driveUrls.thumb && $("yt-thumb")) $("yt-thumb").value = driveUrls.thumb;
  switchView("publish");
};

/* ---------------- Publish Queue ---------------- */
let queueTimer = null;

function queuePartIds() {
  return $("queue-parts").value.split("\n").map(extractDriveId).filter(Boolean);
}

function renderQueuePreview() {
  const box = $("queue-parts-preview");
  const ids = queuePartIds();
  if (!ids.length) { box.innerHTML = ""; return; }
  box.innerHTML = ids.map((id, i) =>
    '<div class="preview-item"><span>Part ' + (i + 1) + ': <code>' + esc(id) + "</code></span></div>"
  ).join("");
}

$("queue-parts").addEventListener("input", renderQueuePreview);

$("btn-save-queue").onclick = async () => {
  const btn = $("btn-save-queue");
  const status = $("queue-form-status");
  const slug = $("queue-slug").value.trim();
  const ids = queuePartIds();

  if (!slug) { status.textContent = "Slug is required."; return; }
  if (!ids.length) { status.textContent = "Add at least one Drive part."; return; }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Saving';
  status.textContent = "";

  try {
    const { data: { user } } = await sb.auth.getUser();
    const raw = $("queue-schedule").value;
    const scheduleUtc = raw ? new Date(raw + ":00+05:30").toISOString() : null;

    const { error } = await sb.from("publish_queue").insert({
      user_id: user.id,
      slug,
      part_file_ids: ids,
      thumbnail_file_id: extractDriveId($("queue-thumb").value) || null,
      generate_variants: $("queue-variants").checked,
      schedule_ist: scheduleUtc,
      youtube_title: $("queue-yt-title").value.trim() || slug,
      youtube_description: $("queue-yt-desc").value,
      youtube_tags: $("queue-tags").value.trim(),
      youtube_category_id: $("queue-category").value || "28",
      social_caption: $("queue-caption").value.trim() || $("queue-yt-title").value.trim() || slug,
      status: "queued",
    });

    if (error) {
      const msg = String(error.message || "");

      if (error.code === "23505" && msg.includes("one_per_day")) {
        const day = (slug.match(/day-[0-9]+/i) || [slug])[0];
        throw new Error(
          day + " ka ek video pehle se queue mein hai. Ek din mein sirf ek video allowed hai — " +
          "pehle purana entry Remove karein, phir naya save karein."
        );
      }

      if (error.code === "23505" && msg.includes("slug_active")) {
        throw new Error(
          "Is slug ka ek active entry pehle se hai. Purana entry Remove karein ya doosra slug use karein."
        );
      }

      throw new Error(msg);
    }

    status.textContent = "Saved — the pipeline has started.";
    $("queue-slug").value = "";
    $("queue-parts").value = "";
    renderQueuePreview();
    await loadQueue();
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Entry";
  }
};

const STATUS_COLOR = {
  queued: "badge-off", sharing: "badge-warn", merging: "badge-warn",
  scheduling: "badge-warn", scheduled: "badge-ok", partial: "badge-warn",
  failed: "badge-bad", removed: "badge-off",
};

async function loadQueue() {
  const { data: rows, error } = await sb.from("publish_queue")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  const body = $("queue-body");
  if (error) { body.innerHTML = '<tr><td colspan="7">' + esc(error.message) + "</td></tr>"; return; }

  if (!rows || !rows.length) {
    body.innerHTML = '<tr><td colspan="7" class="muted">No entries yet.</td></tr>';
  } else {
    body.innerHTML = rows.map((r) => {
      const yt = (r.publish_results || {}).youtube || {};
      const ytLink = yt.url && !yt.removed
        ? '<a href="' + esc(yt.url) + '" target="_blank" rel="noopener">Watch</a>'
        : "—";
      const when = r.schedule_ist
        ? new Date(r.schedule_ist).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false })
        : "—";
      const detail = r.error_message
        ? '<span class="err-text">' + esc(r.error_message) + "</span>"
        : (r.release_urls && r.release_urls.master ? "Assets ready" : "—");
      const canRetry = r.status === "failed" || r.status === "partial";
      const canRemove = ["scheduled", "partial", "scheduling", "merging", "failed"].includes(r.status);

      return '<tr>' +
        '<td class="slug-cell">' + esc(r.day_key || "—") + "</td>" +
        '<td class="slug-cell">' + esc(r.slug) + "</td>" +
        '<td><span class="badge ' + (STATUS_COLOR[r.status] || "badge-off") + '">' + esc(r.status) + "</span></td>" +
        "<td>" + esc(when) + "</td>" +
        "<td>" + ytLink + "</td>" +
        '<td class="detail-cell">' + detail + "</td>" +
        "<td>" + (canRetry
          ? '<button class="btn secondary sm" onclick="retryQueue(\'' + r.id + '\', this)">Retry</button> '
          : "") + (canRemove
          ? '<button class="btn ghost sm" onclick="removeQueue(\'' + r.slug + '\', this)">Remove</button>'
          : "") + "</td>" +
        "</tr>";
    }).join("");
  }

  const running = (rows || []).some((r) =>
    ["queued", "sharing", "merging", "scheduling"].includes(r.status)
  );
  if (running && !queueTimer) {
    queueTimer = setInterval(loadQueue, 8000);
  } else if (!running && queueTimer) {
    clearInterval(queueTimer);
    queueTimer = null;
  }
}

window.retryQueue = async (id, btn) => {
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(FN + "/queue-worker?action=retry", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ id }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Retry failed");
    await loadQueue();
  } catch (e) {
    alert("Retry failed: " + e.message);
    btn.disabled = false;
    btn.textContent = "Retry";
  }
};

$("btn-refresh-queue").onclick = () => loadQueue();

window.removeQueue = async (slug, btn) => {
  const ok = confirm(
    "Remove " + slug + "?\n\nThis deletes the video from YouTube and marks the row removed. " +
    "It cannot be undone."
  );
  if (!ok) return;

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(FN + "/queue-worker?action=remove", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ slug }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Remove failed");
    await loadQueue();
  } catch (e) {
    alert("Remove failed: " + e.message);
    btn.disabled = false;
    btn.textContent = "Remove";
  }
};

$("btn-scan-drive").onclick = async () => {
  const btn = $("btn-scan-drive");
  const status = $("queue-scan-status");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Checking Drive';
  status.textContent = "Looking inside gkhackter/queue ...";

  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(FN + "/queue-worker?action=scan", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ action: "scan" }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error((out.results && out.results[0] && out.results[0].error) || out.error || "Scan failed");

    if (!out.found) {
      status.textContent = "Drive queue is empty — nothing to import.";
    } else {
      status.textContent =
        "Found " + out.found + " file(s) in Drive queue → " + out.imported + " queued" +
        (out.results && out.results[0] && out.results[0].skipped ? ", " + out.results[0].skipped + " duplicate(s) skipped" : "");
    }
    await loadQueue();
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Check Drive Queue Now";
  }
};

/* ---------------- Voice Queue (Drive) ---------------- */
const VOICE_STATUS_COLOR = {
  pending: "badge-off", generating: "badge-warn", uploading: "badge-warn",
  done: "badge-ok", failed: "badge-bad",
};

async function loadVoiceQueue() {
  const body = $("voice-queue-body");
  if (!body) return;

  const { data: rows, error } = await sb.from("voice_queue")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) { body.innerHTML = '<tr><td colspan="5">' + esc(error.message) + "</td></tr>"; return; }

  if (!rows || !rows.length) {
    body.innerHTML = '<tr><td colspan="5" class="muted">No voice jobs yet.</td></tr>';
    return;
  }

  body.innerHTML = rows.map((r) => {
    const driveLink = r.drive_url || (r.audio_file_id ? "https://drive.google.com/uc?export=download&id=" + r.audio_file_id : null);
    const viewLink = r.audio_file_id ? "https://drive.google.com/file/d/" + r.audio_file_id + "/view" : null;

    const detail = r.error_message
      ? '<span class="err-text">' + esc(r.error_message) + "</span>"
      : (driveLink
          ? '<a href="' + esc(viewLink || driveLink) + '" target="_blank" rel="noopener">Open in Drive</a>' +
            ' &middot; <a href="' + esc(driveLink) + '" target="_blank" rel="noopener">Direct MP3</a>'
          : "—");
    const canRetry = r.status === "failed";

    return "<tr>" +
      '<td class="slug-cell">' + esc(r.slug) + "</td>" +
      '<td><span class="badge ' + (VOICE_STATUS_COLOR[r.status] || "badge-off") + '">' + esc(r.status) + "</span></td>" +
      "<td>" + esc(r.account_used || "—") + "</td>" +
      '<td class="detail-cell">' + detail + "</td>" +
      "<td>" + (canRetry
        ? '<button class="btn secondary sm" onclick="retryVoiceQueue(\'' + r.id + '\', this)">Retry</button>'
        : "") + "</td>" +
      "</tr>";
  }).join("");
}

$("btn-refresh-voice").onclick = () => loadVoiceQueue();

$("btn-scan-voice").onclick = async () => {
  const btn = $("btn-scan-voice");
  const status = $("voice-scan-status");

  if (window.APP_CONFIG.FEATURES && window.APP_CONFIG.FEATURES.voiceQueue === false) {
    status.textContent = "Paused — this pipeline is switched off, nothing will run.";
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Checking Drive';
  status.textContent = "Looking inside gkhackter/voice-queue ...";

  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(FN + "/voice-queue-worker?action=scan", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ action: "scan" }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error((out.results && out.results[0] && out.results[0].error) || out.error || "Scan failed");

    if (!out.found) {
      status.textContent = "Voice queue is empty — nothing to import.";
    } else {
      status.textContent = "Found " + out.found + " file(s) → " + out.imported + " imported, " + out.processed + " processed";
    }
    await loadVoiceQueue();
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Check Voice Queue Now";
  }
};

window.retryVoiceQueue = async (id, btn) => {
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(FN + "/voice-queue-worker?action=retry", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ id }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Retry failed");
    await loadVoiceQueue();
  } catch (e) {
    alert("Retry failed: " + e.message);
    btn.disabled = false;
    btn.textContent = "Retry";
  }
};

/* ---------------- dashboard ---------------- */
async function loadDashStats() {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  try {
    const { data: connectors } = await sb.from("connectors").select("id, slug");
    const { data: accounts } = await sb.from("connected_accounts").select("status");
    const { data: queue } = await sb.from("publish_queue").select("status");

    const active = (accounts || []).filter((a) => a.status === "active").length;
    const rows = queue || [];
    const pending = rows.filter((r) => ["queued", "batch_pending", "sharing", "merging", "scheduling"].includes(r.status)).length;
    const done = rows.filter((r) => ["scheduled", "partial"].includes(r.status)).length;

    set("stat-connectors", (connectors || []).length);
    set("stat-accounts", active);
    set("stat-queue", pending);
    set("stat-scheduled", done);
  } catch (e) {
    set("stat-connectors", "—");
  }
}

/* ---------------- boot ---------------- */
function applyFeatureFlags() {
  const features = window.APP_CONFIG.FEATURES || {};

  if (features.voiceQueue === false) {
    const btn = $("btn-scan-voice");
    const status = $("voice-scan-status");
    const card = $("voiceQueueCard");

    if (btn) {
      btn.disabled = true;
      btn.textContent = "Paused";
      btn.title = "Voice queue is paused. Nothing will run.";
    }
    if (status) status.textContent = "Paused — this pipeline is switched off. Existing jobs stay in the list below.";
    if (card) card.classList.add("is-paused");
  }
}

applyFeatureFlags();
document.querySelectorAll("#pubNav .subtab").forEach((b) => {
  b.onclick = () => switchPub(b.dataset.pub);
});

renderChips();
showOAuthBanner();
initSession();
