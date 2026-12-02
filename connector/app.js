const sb = window.supabase.createClient(
  window.APP_CONFIG.SUPABASE_URL,
  window.APP_CONFIG.SUPABASE_ANON_KEY
);

const authSection = document.getElementById("authSection");
const dashboardSection = document.getElementById("dashboardSection");
const logoutBtn = document.getElementById("logoutBtn");
const authMsg = document.getElementById("authMsg");

function copyField(id) {
  const el = document.getElementById(id);
  navigator.clipboard.writeText(el.value);
  alert("Copied!");
}

function showOAuthBanner() {
  const params = new URLSearchParams(window.location.search);
  const banner = document.getElementById("banner");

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
  window.scrollTo(0, 0);
}

async function initSession() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    authSection.classList.add("hidden");
    dashboardSection.classList.remove("hidden");
    logoutBtn.classList.remove("hidden");
    await loadDashboard(session);
    await loadVoiceAccounts();
  } else {
    authSection.classList.remove("hidden");
    dashboardSection.classList.add("hidden");
    logoutBtn.classList.add("hidden");
  }
}

document.getElementById("loginBtn").onclick = async () => {
  authMsg.textContent = "Logging in...";
  const { error } = await sb.auth.signInWithPassword({
    email: document.getElementById("emailInput").value.trim(),
    password: document.getElementById("passwordInput").value,
  });
  authMsg.textContent = error ? error.message : "";
  if (!error) initSession();
};

document.getElementById("signupBtn").onclick = async () => {
  authMsg.textContent = "Creating account...";
  const email = document.getElementById("emailInput").value.trim();
  const password = document.getElementById("passwordInput").value;
  const { data, error } = await sb.auth.signUp({ email, password });
  if (error) {
    authMsg.textContent = error.message;
    return;
  }
  // No email verification: if signup did not hand back a session, sign in immediately.
  if (!data.session) {
    const { error: loginError } = await sb.auth.signInWithPassword({ email, password });
    if (loginError) {
      authMsg.textContent = loginError.message;
      return;
    }
  }
  authMsg.textContent = "Account created!";
  initSession();
};

logoutBtn.onclick = async () => {
  await sb.auth.signOut();
  initSession();
};

async function loadDashboard(session) {
  document.getElementById("gatewayUrl").value =
    `${window.APP_CONFIG.SUPABASE_URL}/functions/v1/mcp-gateway`;

  const { data: tokenRow, error: tokenErr } = await sb
    .from("gateway_tokens")
    .select("token")
    .single();
  document.getElementById("gatewayToken").value = tokenRow
    ? `Bearer ${tokenRow.token}`
    : (tokenErr ? "Token unavailable: " + tokenErr.message : "Generating...");

  const { data: connectors } = await sb
    .from("connectors")
    .select("*, connected_accounts(*)")
    .order("created_at", { ascending: true });

  const container = document.getElementById("connectorsList");
  container.innerHTML = "";

  (connectors || []).forEach((conn) => {
    const div = document.createElement("div");
    div.className = "connector-item";

    const accountsHtml = (conn.connected_accounts || [])
      .map(
        (acc) => `
        <div class="account-pill">
          <span><strong>${acc.account_label}</strong> (${acc.status} &middot; priority ${acc.priority})</span>
          <button class="btn danger" onclick="deleteAccount('${acc.id}')">Remove</button>
        </div>`
      )
      .join("");

    const FRIENDLY = {
      youtube: {
        title: "YouTube",
        blurb: "Upload and schedule Shorts and videos straight to your channel.",
        cta: "+ Connect YouTube",
      },
      elevenlabs: {
        title: "ElevenLabs",
        blurb: "Generate voiceovers with your ElevenLabs account.",
        cta: "+ Connect Account",
      },
    };
    const friendly = FRIENDLY[conn.slug] || {
      title: conn.display_name,
      blurb: conn.mcp_server_url,
      cta: "+ Connect Account",
    };

    const isPreset = conn.slug === "youtube" || conn.slug === "elevenlabs";
    const needsClient =
      !isPreset && (conn.auth_type === "oauth2" || conn.auth_type === "mcp_oauth_2_1");

    const hasActive = (conn.connected_accounts || []).some((a) => a.status === "active");

    div.innerHTML = `
      <div class="connector-head">
        <div class="connector-title">
          <span class="connector-dot ${hasActive ? "on" : "off"}"></span>
          <div>
            <h3>${friendly.title}</h3>
            <p class="muted">${friendly.blurb}</p>
          </div>
        </div>
        <div class="row">
          <button class="btn ghost" data-testid="verify-${conn.slug}" onclick="verifyConnector('${conn.slug}', this)">Verify</button>
          ${needsClient ? `<button class="btn secondary" onclick="editOAuthCredentials('${conn.id}', '${conn.display_name}')">OAuth Client</button>` : ""}
          <button class="btn primary" onclick="connectNewAccount('${conn.id}', '${conn.auth_type}', '${conn.slug}')">${friendly.cta}</button>
        </div>
      </div>
      <div class="accounts">${accountsHtml || '<p class="muted">Not connected yet.</p>'}</div>
      <div class="verify-result" id="verify-${conn.slug}" data-testid="verify-result-${conn.slug}"></div>
    `;
    container.appendChild(div);
  });
}

// Save / replace the OAuth client credentials on a connector row.
// These live in the user's own RLS-protected Supabase row, never in the page code.
window.editOAuthCredentials = async (connectorId, displayName) => {
  const clientId = prompt(`OAuth Client ID for ${displayName}:`);
  if (clientId === null) return;
  const clientSecret = prompt(`OAuth Client Secret for ${displayName} (leave blank to keep the current one):`);

  const patch = { oauth_client_id: clientId.trim() || null };
  if (clientSecret !== null && clientSecret.trim()) {
    patch.oauth_client_secret = clientSecret.trim();
  }

  const { error } = await sb.from("connectors").update(patch).eq("id", connectorId);
  if (error) alert(error.message);
  else initSession();
};

// Some providers (e.g. ElevenLabs) publish no registration_endpoint, so the
// OAuth 2.1 dynamic-client-registration flow cannot start. Fall back to an API key.
async function saveApiKeyFallback(connectorId, slug) {
  const headerName = slug === "elevenlabs" ? "xi-api-key" : "Authorization";
  const key = prompt(
    slug === "elevenlabs"
      ? "Paste your ElevenLabs API key (Profile -> API Keys):"
      : "Paste your API key / bearer token:"
  );
  if (!key) return;
  const { error: connErr } = await sb
    .from("connectors")
    .update(
      headerName === "Authorization"
        ? { auth_type: "bearer_token" }
        : { auth_type: "custom_header", custom_header_name: headerName }
    )
    .eq("id", connectorId);
  if (connErr) {
    alert(connErr.message);
    return;
  }
  const label = prompt("Label for this account (e.g. Account 1):") || "Account 1";
  const voiceId = prompt("Optional default Voice ID (leave blank if not TTS):") || null;
  const { data: { user } } = await sb.auth.getUser();
  const { error } = await sb.from("connected_accounts").insert({
    user_id: user.id,
    connector_id: connectorId,
    account_label: label,
    api_key_or_header_value: key,
    default_voice_id: voiceId,
  });
  if (error) alert(error.message);
  else initSession();
}

window.connectNewAccount = async (connectorId, authType, slug) => {
  // One click, zero questions: YouTube goes straight to Google's consent page.
  // The client id/secret live in the Edge Function secrets, not in this page.
  if (slug === "youtube") {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return;
    const res = await fetch(`${window.APP_CONFIG.SUPABASE_URL}/functions/v1/oauth-connect`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ connector_id: connectorId, account_label: "YouTube channel" }),
    });
    const out = await res.json();
    if (out.authorize_url) {
      window.location.href = out.authorize_url;
      return;
    }
    alert(out.error || "Could not start the Google sign-in.");
    return;
  }

  const label = prompt("Enter a label for this account (e.g. Account 1, Free Acc 2):");
  if (!label) return;

  if (authType === "mcp_oauth_2_1" || authType === "oauth2") {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(`${window.APP_CONFIG.SUPABASE_URL}/functions/v1/oauth-connect`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ connector_id: connectorId, account_label: label }),
    });
    const out = await res.json();
    if (out.authorize_url) {
      window.location.href = out.authorize_url;
      return;
    }
    const useKey = confirm(
      (out.error || "OAuth start failed") +
        "\n\nYou can retry the browser sign-in, or (advanced) save an API key for this connector instead."
    );
    if (useKey) await saveApiKeyFallback(connectorId, slug);
  } else {
    const secret = authType === "no_auth" ? "" : prompt("Paste your API Key / Bearer Token / Header Value:");
    const voiceId = prompt("Optional default Voice ID (leave blank if not TTS):") || null;
    const { data: { user } } = await sb.auth.getUser();
    const { error } = await sb.from("connected_accounts").insert({
      user_id: user.id,
      connector_id: connectorId,
      account_label: label,
      api_key_or_header_value: secret,
      default_voice_id: voiceId,
    });
    if (error) alert(error.message);
    else initSession();
  }
};

window.deleteAccount = async (accountId) => {
  if (!confirm("Remove this connected account?")) return;
  await sb.from("connected_accounts").delete().eq("id", accountId);
  initSession();
};

// Custom Connector Modal Logic
const modal = document.getElementById("customModal");
const authSelect = document.getElementById("cAuthType");
document.getElementById("openCustomModalBtn").onclick = () => modal.classList.remove("hidden");
document.getElementById("closeCustomModalBtn").onclick = () => modal.classList.add("hidden");

authSelect.onchange = () => {
  const v = authSelect.value;
  document.getElementById("oauthExtraFields").classList.toggle("hidden", !(v === "mcp_oauth_2_1" || v === "oauth2"));
  document.getElementById("headerExtraFields").classList.toggle("hidden", v !== "custom_header");
};

document.getElementById("saveConnectorBtn").onclick = async () => {
  const modalMsg = document.getElementById("modalMsg");
  modalMsg.textContent = "";
  const { data: { user } } = await sb.auth.getUser();
  const slugInput = document.getElementById("cSlug").value.trim().toLowerCase();
  const payload = {
    user_id: user.id,
    display_name: document.getElementById("cName").value.trim(),
    slug: slugInput || document.getElementById("cName").value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    mcp_server_url: document.getElementById("cUrl").value.trim(),
    auth_type: authSelect.value,
    oauth_metadata_url: document.getElementById("cMetaUrl").value.trim() || null,
    oauth_authorize_url: document.getElementById("cAuthUrl").value.trim() || null,
    oauth_token_url: document.getElementById("cTokenUrl").value.trim() || null,
    oauth_client_id: document.getElementById("cClientId").value.trim() || null,
    oauth_client_secret: document.getElementById("cClientSecret").value.trim() || null,
    oauth_scopes: document.getElementById("cScopes").value.trim() || null,
    custom_header_name: document.getElementById("cHeaderName").value.trim() || null,
  };
  if (!payload.display_name || !payload.slug || !payload.mcp_server_url) {
    modalMsg.textContent = "Display name, MCP server URL are required (slug is auto-generated).";
    return;
  }
  const { error } = await sb.from("connectors").insert(payload);
  if (error) {
    modalMsg.textContent = error.message;
  } else {
    modal.classList.add("hidden");
    initSession();
  }
};

/* ===================== Verify a connection ===================== */
function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

window.verifyConnector = async (slug, btn) => {
  const box = document.getElementById("verify-" + slug);
  if (!box) return;

  const originalLabel = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "Checking..."; }
  box.innerHTML = '<div class="verify-box">Checking with the provider...</div>';

  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(`${window.APP_CONFIG.SUPABASE_URL}/functions/v1/verify-connector`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ slug }),
    });
    const out = await res.json();

    if (!out.ok) {
      box.innerHTML =
        '<div class="verify-box err"><div class="headline">Not working</div>' +
        escapeHtml(out.error || "Unknown error") + "</div>";
    } else {
      const items = (out.details || []).map((d) => "<li>" + escapeHtml(d) + "</li>").join("");
      box.innerHTML =
        '<div class="verify-box ok"><div class="headline">&#10003; ' + escapeHtml(out.headline || "Connected") + "</div>" +
        '<div class="muted">' + escapeHtml(out.provider) + " &middot; " + escapeHtml(out.account) + "</div>" +
        (items ? "<ul>" + items + "</ul>" : "") +
        "</div>";
    }
  } catch (e) {
    box.innerHTML =
      '<div class="verify-box err"><div class="headline">Check failed</div>' + escapeHtml(e.message) + "</div>";
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = originalLabel; }
  }
};

/* ===================== Voice Studio ===================== */
const EMOTION_TAGS = ["[serious]", "[excited]", "[whispers]", "[laughs]", "[sighs]", "[curious]", "[proud]", "[sarcastic]"];

function renderChips() {
  const box = document.getElementById("voice-chips");
  if (!box) return;
  box.innerHTML = EMOTION_TAGS.map((t) => `<button class="chip" type="button" data-tag="${t}">${t}</button>`).join("");
  box.querySelectorAll(".chip").forEach((b) => {
    b.onclick = () => {
      const ta = document.getElementById("voice-script");
      ta.value = (ta.value ? ta.value.replace(/\s*$/, " ") : "") + b.dataset.tag + " ";
      ta.focus();
    };
  });
}

async function loadVoiceAccounts() {
  const sel = document.getElementById("voice-account");
  if (!sel) return;
  const { data, error } = await sb.from("connectors")
    .select("id, slug, connected_accounts(account_label, status)")
    .eq("slug", "elevenlabs").maybeSingle();
  if (error || !data) {
    sel.innerHTML = `<option value="">No ElevenLabs account</option>`;
    return;
  }
  const accs = (data.connected_accounts || []).filter((a) => a.status === "active");
  sel.innerHTML = accs.length
    ? accs.map((a) => `<option value="${a.account_label}">${a.account_label}</option>`).join("")
    : `<option value="">No ElevenLabs account</option>`;
}

window.generateVoice = async () => {
  const btn = document.getElementById("btn-generate-voice");
  const status = document.getElementById("voice-status");
  const text = document.getElementById("voice-script").value.trim();
  if (!text) { status.textContent = "Write a script first."; return; }
  btn.disabled = true;
  status.textContent = "Generating...";
  try {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(`${window.APP_CONFIG.SUPABASE_URL}/functions/v1/voice-studio`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({
        text,
        account_label: document.getElementById("voice-account").value || undefined,
      }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Generation failed");

    document.getElementById("voice-audio").src = out.url;
    const dl = document.getElementById("voice-download-btn");
    dl.href = out.url;
    dl.setAttribute("download", `voiceover-${Date.now()}.mp3`);
    document.getElementById("voice-download-url").value = out.url;
    document.getElementById("voice-result").classList.remove("hidden");
    status.textContent = `Done - ${out.characters} chars, ${(out.size_bytes / 1024).toFixed(0)} KB, voice ${out.voice_id}`;
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
  }
};

/* ===================== GitHub release upload ===================== */
async function getStoredKey(slug) {
  const { data } = await sb.from("connectors")
    .select("id, connected_accounts(api_key_or_header_value, status)")
    .eq("slug", slug).single();
  const acc = (data?.connected_accounts || []).find((a) => a.status === "active" && a.api_key_or_header_value);
  return acc?.api_key_or_header_value || null;
}

window.uploadVideoToGithub = async () => {
  const fileEl = document.getElementById("video-file");
  const status = document.getElementById("video-upload-status");
  const bar = document.getElementById("video-progress");
  const file = fileEl.files[0];
  if (!file) { status.textContent = "Choose an MP4 first."; return; }

  status.textContent = "Creating release...";
  bar.value = 0;

  try {
    const { data: { session } } = await sb.auth.getSession();
    const fnUrl = `${window.APP_CONFIG.SUPABASE_URL}/functions/v1/github-release`;

    const res = await fetch(fnUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ action: "create", tag: `video-${Date.now()}` }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error);

    const name = file.name.replace(/[^A-Za-z0-9._-]/g, "_");
    // Upload goes through our own Edge Function: no CORS problem with
    // uploads.github.com, and the GitHub PAT never reaches the browser.
    const uploadUrl =
      `${fnUrl}?action=upload&release_id=${encodeURIComponent(out.release_id)}` +
      `&name=${encodeURIComponent(name)}`;

    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", uploadUrl, true);
      xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
      xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.round((e.loaded / e.total) * 100);
        bar.value = pct;
        status.textContent = `Uploading ${pct}% (${(e.loaded / 1048576).toFixed(1)} MB of ${(e.total / 1048576).toFixed(1)} MB)`;
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.responseText);
        else reject(new Error(`GitHub ${xhr.status}: ${String(xhr.responseText).slice(0, 200)}`));
      };
      xhr.onerror = () => reject(new Error("Upload failed (network error or file too large)"));
      xhr.send(file);
    });

    status.textContent = "Upload complete, fetching public URL...";
    const r2 = await fetch(fnUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ action: "asset", release_id: out.release_id, name }),
    });
    const a = await r2.json();
    if (!a.ok) throw new Error(a.error);

    document.getElementById("pub-video-url").value = a.download_url;
    bar.value = 100;
    status.textContent = `Ready: ${a.name} (${(a.size / 1048576).toFixed(1)} MB)`;
  } catch (e) {
    status.textContent = "Error: " + e.message;
  }
};

/* ===================== Publish & Schedule ===================== */
const IG_CHANNEL = "6afe9396ece6dfde5f19f9c4";
const FB_CHANNEL = "6afe93c6ece6dfde5f19ffb9";

const BUFFER_MUTATION = `mutation CreatePost($input: CreatePostInput!) {
  createPost(input: $input) {
    ... on PostActionSuccess { post { id } }
    ... on MutationError { message }
    ... on InvalidInputError { message }
    ... on UnexpectedError { message }
  }
}`;

function bufferInput(extra) {
  return Object.assign(
    { schedulingType: "automatic", needsApproval: false, aiAssisted: true },
    extra
  );
}

async function callComposioProxy(body) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${window.APP_CONFIG.SUPABASE_URL}/functions/v1/composio-bridge`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({
      action: "proxy",
      toolkit_slug: "buffer",
      endpoint: "",
      method: "POST",
      body: { query: BUFFER_MUTATION, variables: { input: body } },
    }),
  });
  return await res.json();
}

function nextEightAmIst() {
  const nowMs = Date.now();
  const offsetMs = 5.5 * 3600 * 1000; // IST = UTC+05:30
  const istNow = new Date(nowMs + offsetMs);
  let target =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), 8, 0, 0) - offsetMs;
  if (target <= nowMs) target += 24 * 3600 * 1000;
  return new Date(target).toISOString();
}

function addResult(label, ok, detail) {
  const box = document.getElementById("pub-results");
  const div = document.createElement("div");
  div.className = "result-line " + (ok ? "ok" : "err");
  div.textContent = `${label}: ${detail}`;
  box.appendChild(div);
}

window.publishPosts = async (mode) => {
  const box = document.getElementById("pub-results");
  box.innerHTML = "";

  const videoUrl = document.getElementById("pub-video-url").value.trim();
  if (!videoUrl) { addResult("Setup", false, "public MP4 URL is required"); return; }

  const title = document.getElementById("pub-title").value.trim();
  const description = document.getElementById("pub-description").value;
  const tags = document.getElementById("pub-tags").value.split(",").map((t) => t.trim()).filter(Boolean);
  const category = document.getElementById("pub-category").value || "28";
  const privacy = document.getElementById("pub-privacy").value;
  const thumbnail = document.getElementById("pub-thumbnail").value.trim();
  const firstComment = document.getElementById("pub-first-comment").value.trim();
  const socialText = document.getElementById("pub-social-text").value.trim() || title;
  const storyUrl = document.getElementById("pub-story-url").value.trim() || videoUrl;
  const storyText = document.getElementById("pub-story-text").value.trim() || socialText;

  let dueAt = null;
  const raw = document.getElementById("pub-publish-at").value;
  if (raw) dueAt = new Date(raw + ":00+05:30").toISOString();
  else if (mode === "schedule") dueAt = nextEightAmIst();

  const bufferMode = mode === "schedule" ? "customScheduled" : "shareNow";

  // ---- YouTube via our own gateway tool
  if (document.getElementById("chk-youtube").checked) {
    try {
      const { data: gw } = await sb.from("gateway_tokens").select("token").single();
      const args = {
        video_url: videoUrl,
        title: title || "Untitled",
        description,
        tags,
        category_id: category,
        privacy_status: dueAt ? "private" : privacy,
        made_for_kids: false,
        contains_synthetic_media: true,
        notify_subscribers: true,
        account_label: "gk hackter ",
      };
      if (dueAt) args.publish_at = dueAt;
      if (thumbnail) args.thumbnail_url = thumbnail;
      if (firstComment) args.first_comment = firstComment;

      const res = await fetch(`${window.APP_CONFIG.SUPABASE_URL}/functions/v1/mcp-gateway`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${gw.token}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
          params: { name: "youtube_schedule_video", arguments: args } }),
      });
      const out = await res.json();
      const text = out?.result?.content?.[0]?.text || JSON.stringify(out);
      addResult("YouTube", !out?.result?.isError, text.slice(0, 300));
    } catch (e) {
      addResult("YouTube", false, e.message);
    }
  }

  // ---- Instagram Reel
  if (document.getElementById("chk-ig-reel").checked) {
    const input = bufferInput({
      channelId: IG_CHANNEL,
      mode: bufferMode,
      text: socialText,
      assets: [{ video: { url: videoUrl, metadata: { thumbnailOffset: 0 } } }],
      metadata: { instagram: { type: "reel", shouldShareToFeed: true, isAiGenerated: true } },
    });
    if (dueAt) input.dueAt = dueAt;
    const r = await callComposioProxy(input);
    addResult("Instagram Reel", !!r.ok, JSON.stringify(r).slice(0, 300));
  }

  // ---- Instagram Story
  if (document.getElementById("chk-ig-story").checked) {
    const input = bufferInput({
      channelId: IG_CHANNEL,
      mode: bufferMode,
      text: storyText,
      assets: [{ video: { url: storyUrl } }],
      metadata: { instagram: { type: "story", shouldShareToFeed: false, isAiGenerated: true } },
    });
    if (dueAt) input.dueAt = dueAt;
    const r = await callComposioProxy(input);
    addResult("Instagram Story", !!r.ok, JSON.stringify(r).slice(0, 300));
  }

  // ---- Facebook Reel
  if (document.getElementById("chk-fb-reel").checked) {
    const input = bufferInput({
      channelId: FB_CHANNEL,
      mode: bufferMode,
      text: socialText,
      assets: [{ video: { url: videoUrl, metadata: { title: title } } }],
      metadata: { facebook: { type: "reel" } },
    });
    if (dueAt) input.dueAt = dueAt;
    const r = await callComposioProxy(input);
    addResult("Facebook Reel", !!r.ok, JSON.stringify(r).slice(0, 300));
  }

  // ---- Facebook Story
  if (document.getElementById("chk-fb-story").checked) {
    const input = bufferInput({
      channelId: FB_CHANNEL,
      mode: bufferMode,
      text: storyText,
      assets: [{ video: { url: storyUrl } }],
      metadata: { facebook: { type: "story" } },
    });
    if (dueAt) input.dueAt = dueAt;
    const r = await callComposioProxy(input);
    addResult("Facebook Story", !!r.ok, JSON.stringify(r).slice(0, 300));
  }
};

function initStudio() {
  renderChips();
  const g = document.getElementById("btn-generate-voice");
  if (g) g.onclick = generateVoice;
  const u = document.getElementById("btn-video-upload");
  if (u) u.onclick = uploadVideoToGithub;
  const s = document.getElementById("btn-schedule");
  if (s) s.onclick = () => publishPosts("schedule");
  const p = document.getElementById("btn-publish-now");
  if (p) p.onclick = () => publishPosts("now");
  const c = document.getElementById("btn-copy-voice");
  if (c) c.onclick = () => {
    navigator.clipboard.writeText(document.getElementById("voice-download-url").value);
    c.textContent = "Copied";
  };
}

showOAuthBanner();
initStudio();
initSession();
