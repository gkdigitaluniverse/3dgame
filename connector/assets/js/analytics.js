/* ============================================================
   Analytics page — reads analytics_weekly from Supabase
   ============================================================ */

const sbAnalytics = window.supabase.createClient(
  window.APP_CONFIG.SUPABASE_URL,
  window.APP_CONFIG.SUPABASE_ANON_KEY
);

const el = (id) => document.getElementById(id);

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function fmt(v) {
  if (v == null || v === "") return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString("en-IN");
}

function statCard(label, value, sub) {
  return `<div class="stat">
    <div class="k">${esc(label)}</div>
    <div class="v">${fmt(value)}</div>
    ${sub ? `<div class="s">${esc(sub)}</div>` : ""}
  </div>`;
}

function table(headers, rows) {
  if (!rows || !rows.length) return '<p class="muted">No data for this period.</p>';
  const head = headers.map((h) => `<th>${esc(h)}</th>`).join("");
  const body = rows.map((r) => "<tr>" + r.map((c) => `<td>${c}</td>`).join("") + "</tr>").join("");
  return `<div class="table-wrap"><table class="qtable"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function commentList(items) {
  if (!items || !items.length) return '<p class="muted">No comments in this period.</p>';
  return '<div class="preview-list">' + items.map((c) =>
    `<div class="preview-item" style="align-items:flex-start">
       <span>${esc(c.text)}</span>
       <span class="muted" style="white-space:nowrap">${esc(c.author || "")} · ${fmt(c.likes)} ❤</span>
     </div>`).join("") + "</div>";
}

function render(p) {
  const yt = p.youtube || {};
  const ig = p.instagram || {};
  const fb = p.facebook || {};

  /* ---- headline stats ---- */
  el("statRow").innerHTML = [
    statCard("YouTube views", yt.views, `${fmt(yt.watchMinutes)} min watched`),
    statCard("Instagram reach", (ig.account || []).find((m) => m.name === "reach")?.value, "last 7 days"),
    statCard("Facebook followers", fb.totals?.followers, `${fmt(fb.totals?.reelViews)} reel views`),
    statCard("Avg view %", yt.avgViewPct != null ? Number(yt.avgViewPct).toFixed(1) + "%" : null, "YouTube retention"),
  ].join("");

  /* ---- YouTube ---- */
  el("ytTotals").innerHTML = [
    statCard("Views", yt.views),
    statCard("Likes", yt.likes),
    statCard("Comments", yt.comments),
    statCard("Shares", yt.shares),
    statCard("Watch time (min)", yt.watchMinutes),
    statCard("Avg view %", yt.avgViewPct != null ? Number(yt.avgViewPct).toFixed(1) + "%" : null),
  ].join("");

  el("ytTraffic").innerHTML = table(
    ["Source", "Views"],
    (yt.traffic || []).map((t) => [esc(t.source), fmt(t.views)])
  );

  el("ytVideos").innerHTML = table(
    ["Video", "Views", "Likes", "Comments"],
    (yt.perVideo || []).map((v) => [
      `<a href="https://www.youtube.com/watch?v=${esc(v.video)}" target="_blank" rel="noopener">${esc(v.video)}</a>`,
      fmt(v.views), fmt(v.likes), fmt(v.comments),
    ])
  );

  el("ytComments").innerHTML = commentList(yt.topComments);

  /* ---- Instagram ---- */
  el("igAccount").innerHTML = (ig.account || []).length
    ? table(["Metric", "Value"], ig.account.map((m) => [esc(m.name), fmt(m.value)]))
    : '<p class="muted">No account insights for this period.</p>';

  el("igReels").innerHTML = table(
    ["Caption", "Reach", "Views", "Likes", "Comments", "Saves", "Shares", "Avg watch"],
    (ig.reels || []).map((r) => [
      esc(r.caption), fmt(r.reach), fmt(r.views), fmt(r.likes),
      fmt(r.comments), fmt(r.saves), fmt(r.shares),
      r.avgWatchMs ? (Number(r.avgWatchMs) / 1000).toFixed(1) + "s" : "—",
    ])
  );

  el("igComments").innerHTML = commentList(ig.topComments);

  /* ---- All-time top / bottom reels ---- */
  const at = p.allTime || {};
  el("allTimeNote").textContent = at.total
    ? "Scanned " + at.total + " reels across the whole account."
    : "No all-time data in this report.";

  const reelTable = (items) => table(
    ["Caption", "Date", "Views", "Reach", "Likes", "Comments", "Saves", "Shares", "Avg watch"],
    (items || []).map((r) => [
      r.permalink ? `<a href="${esc(r.permalink)}" target="_blank" rel="noopener">${esc(r.caption || r.id)}</a>` : esc(r.caption || r.id),
      esc(r.timestamp || "—"),
      fmt(r.views), fmt(r.reach), fmt(r.likes), fmt(r.comments), fmt(r.saves), fmt(r.shares),
      r.avgWatchMs ? (Number(r.avgWatchMs) / 1000).toFixed(1) + "s" : "—",
    ])
  );

  el("allTimeTop").innerHTML = reelTable(at.top);
  el("allTimeBottom").innerHTML = reelTable(at.bottom);

  /* ---- Facebook ---- */
  el("fbTotals").innerHTML = [
    statCard("Followers", fb.totals?.followers),
    statCard("Interactions", fb.totals?.interactions),
    statCard("Reactions", fb.totals?.reactions),
    statCard("Comments", fb.totals?.comments),
    statCard("Shares", fb.totals?.shares),
    statCard("Reel views", fb.totals?.reelViews),
  ].join("");

  el("fbDaily").innerHTML = table(
    ["Date", "Followers", "Reel views", "Interactions"],
    (fb.daily || []).slice().reverse().map((d) => [
      esc(d.date), fmt(d.followers), fmt(d.reelViews), fmt(d.interactions),
    ])
  );

  /* ---- notes ---- */
  const notes = p.notes || [];
  el("notesBox").innerHTML = notes.length
    ? '<ul class="muted" style="margin:0;padding-left:18px">' + notes.map((n) => `<li>${esc(n)}</li>`).join("") + "</ul>"
    : '<p class="muted">No issues reported in this run.</p>';
}

async function loadWeeks() {
  const { data, error } = await sbAnalytics
    .from("analytics_weekly")
    .select("week_ending, payload, drive_url, markdown")
    .order("week_ending", { ascending: false })
    .limit(12);

  if (error) {
    el("weekStatus").textContent = "Could not load reports: " + error.message;
    return;
  }

  if (!data || !data.length) {
    el("weekStatus").textContent = "No weekly reports yet. The first one is generated every Sunday at 9:00 AM IST.";
    return;
  }

  const picker = el("weekPicker");
  picker.innerHTML = data.map((w, i) =>
    `<option value="${i}">Week ending ${esc(w.week_ending)}</option>`).join("");

  picker.onchange = () => showWeek(data[Number(picker.value)]);
  showWeek(data[0]);
}

function showWeek(week) {
  el("weekStatus").textContent = "Week ending " + week.week_ending;
  el("reportBody").classList.remove("hidden");

  if (week.drive_url) {
    el("driveLink").href = week.drive_url;
    el("driveLink").classList.remove("hidden");
  } else {
    el("driveLink").classList.add("hidden");
  }

  try {
    render(week.payload || {});
  } catch (e) {
    el("weekStatus").textContent = "Report found but could not render: " + e.message;
  }
}

/* ---- generate now ---- */
el("btnGenerate").onclick = async () => {
  const btn = el("btnGenerate");
  const status = el("weekStatus");

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Generating';

  try {
    const { data: { session } } = await sbAnalytics.auth.getSession();
    if (!session) throw new Error("Please sign in first");

    status.textContent = "Pulling last 7 days from YouTube, Instagram and Facebook…";

    const res = await fetch(
      window.APP_CONFIG.SUPABASE_URL + "/functions/v1/analytics-worker?action=run",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({ action: "run" }),
      }
    );

    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Report generation failed");

    status.textContent = "Report ready for week ending " + out.weekEnding +
      (out.driveUrl ? " — saved to Drive." : " — Drive save failed.");

    await loadWeeks();
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Generate now";
  }
};

/* ---- auth gate ---- */
(async () => {
  const { data: { session } } = await sbAnalytics.auth.getSession();
  if (!session) {
    el("authNote").classList.remove("hidden");
    return;
  }
  el("authNote").classList.add("hidden");
  await loadWeeks();
})();
