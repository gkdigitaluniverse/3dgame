/* ============================================================
   GK Connector Bridge — app.js
   ============================================================ */

const sb = window.supabase.createClient(
  window.APP_CONFIG.SUPABASE_URL,
  window.APP_CONFIG.SUPABASE_ANON_KEY
);

const FN = window.APP_CONFIG.SUPABASE_URL + "/functions/v1";

const $ = (id) => document.getElementById(id);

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

  await loadDashboard();
  await loadVoiceAccounts(); // after login only: avoids the 406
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
      ? accs.map((a) => `
        <div class="account-pill">
          <span><strong>${esc(a.account_label)}</strong><span class="badge ${a.status === "active" ? "badge-ok" : "badge-off"}">${esc(a.status)}</span></span>
          <button class="btn danger sm" onclick="deleteAccount('${a.id}')">Remove</button>
        </div>`).join("")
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

/* ---------------- boot ---------------- */
document.querySelectorAll("#mainNav .tab").forEach((b) => {
  b.onclick = () => switchView(b.dataset.view);
});
document.querySelectorAll("#pubNav .subtab").forEach((b) => {
  b.onclick = () => switchPub(b.dataset.pub);
});

renderChips();
showOAuthBanner();
initSession();
