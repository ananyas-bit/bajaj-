/* ═══════════════════════════════════════════════════════════════════════════
   BFHL — Frontend Logic (vanilla JS)
   ═══════════════════════════════════════════════════════════════════════════ */

const API_URL = "/bfhl"; // relative – works on same origin & proxied deploys

// ── DOM refs ─────────────────────────────────────────────────────────────────
const $input      = document.getElementById("edge-input");
const $btn        = document.getElementById("submit-btn");
const $btnLabel   = $btn.querySelector(".btn-label");
const $btnSpinner = $btn.querySelector(".btn-spinner");
const $results    = document.getElementById("results");
const $toast      = document.getElementById("toast");

// stat bar
const $statTrees   = document.querySelector("#stat-trees .stat-value");
const $statCycles  = document.querySelector("#stat-cycles .stat-value");
const $statLargest = document.querySelector("#stat-largest .stat-value");

// sections
const $metaGrid   = document.getElementById("meta-grid");
const $hierCont   = document.getElementById("hierarchies-container");
const $invalidList = document.getElementById("invalid-list");
const $dupList     = document.getElementById("duplicate-list");

// ── Toast helper ─────────────────────────────────────────────────────────────
function showToast(msg, durationMs = 3500) {
  $toast.textContent = msg;
  $toast.classList.add("visible");
  setTimeout(() => $toast.classList.remove("visible"), durationMs);
}

// ── Loading state ────────────────────────────────────────────────────────────
function setLoading(on) {
  $btn.disabled = on;
  $btnLabel.textContent = on ? "Analyzing…" : "Analyze";
  $btnSpinner.hidden = !on;
}

// ── Submit handler ───────────────────────────────────────────────────────────
$btn.addEventListener("click", async () => {
  const raw = $input.value.trim();
  if (!raw) { showToast("⚠ Please enter at least one edge."); return; }

  const data = raw.split(",").map(s => s.trim()).filter(Boolean);
  setLoading(true);

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    const json = await res.json();
    render(json);
  } catch (err) {
    showToast(`❌ ${err.message}`);
  } finally {
    setLoading(false);
  }
});

// allow Ctrl+Enter to submit
$input.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.key === "Enter") $btn.click();
});

// ── Render full response ─────────────────────────────────────────────────────
function render(json) {
  $results.hidden = false;
  $results.classList.add("fade-in");

  // summary
  $statTrees.textContent   = json.summary.total_trees;
  $statCycles.textContent  = json.summary.total_cycles;
  $statLargest.textContent = json.summary.largest_tree_root ?? "—";

  // meta
  $metaGrid.innerHTML = metaItem("User ID", json.user_id)
    + metaItem("Email", json.email_id)
    + metaItem("Roll Number", json.college_roll_number);

  // hierarchies
  $hierCont.innerHTML = "";
  if (json.hierarchies.length === 0) {
    $hierCont.innerHTML = `<p style="color:var(--text-muted);font-size:.88rem">No hierarchies found.</p>`;
  } else {
    json.hierarchies.forEach((h, i) => {
      const group = document.createElement("div");
      group.className = "tree-group fade-in";
      group.style.animationDelay = `${i * 80}ms`;

      // header
      const header = document.createElement("div");
      header.className = "tree-group-header";
      header.innerHTML = `<span class="tree-root-badge">⬡ Root: ${h.root}</span>`;
      if (h.has_cycle) {
        header.innerHTML += `<span class="cycle-badge">⟳ Cycle Detected</span>`;
      } else {
        header.innerHTML += `<span class="tree-depth-badge">Depth: ${h.depth}</span>`;
      }
      group.appendChild(header);

      // tree
      if (!h.has_cycle && h.tree && Object.keys(h.tree).length) {
        group.appendChild(buildTreeDOM(h.tree, true));
      }

      $hierCont.appendChild(group);
    });
  }

  // invalid entries
  renderBadges($invalidList, json.invalid_entries, "red");

  // duplicate edges
  renderBadges($dupList, json.duplicate_edges, "amber");
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function metaItem(label, value) {
  return `<div class="meta-item"><div class="label">${label}</div><div class="value">${value}</div></div>`;
}

function renderBadges(container, items, color) {
  if (!items || items.length === 0) {
    container.innerHTML = `<span class="badge badge--none">None</span>`;
    return;
  }
  container.innerHTML = items.map(i => `<span class="badge badge--${color}">${escHtml(i)}</span>`).join("");
}

function escHtml(s) {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

// ── Build nested tree DOM from object ────────────────────────────────────────
function buildTreeDOM(obj, isRoot = false) {
  const frag = document.createDocumentFragment();

  for (const [node, children] of Object.entries(obj)) {
    const wrapper = document.createElement("div");
    wrapper.className = `tree-node${isRoot ? " tree-root" : ""}`;

    const label = document.createElement("span");
    label.className = "tree-node-label";
    label.textContent = node;
    wrapper.appendChild(label);

    if (children && typeof children === "object" && Object.keys(children).length) {
      wrapper.appendChild(buildTreeDOM(children));
    }

    frag.appendChild(wrapper);
  }

  return frag;
}
