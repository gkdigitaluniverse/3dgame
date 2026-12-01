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

    div.innerHTML = `
      <div class="section-header">
        <div>
          <h3>${friendly.title}</h3>
          <div class="muted">${friendly.blurb}</div>
        </div>
        <div class="row">
          ${needsClient ? `<button class="btn secondary" onclick="editOAuthCredentials('${conn.id}', '${conn.display_name}')">OAuth Client</button>` : ""}
          <button class="btn primary" onclick="connectNewAccount('${conn.id}', '${conn.auth_type}', '${conn.slug}')">${friendly.cta}</button>
        </div>
      </div>
      <div>${accountsHtml || '<p class="muted">Not connected yet.</p>'}</div>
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

showOAuthBanner();
initSession();
