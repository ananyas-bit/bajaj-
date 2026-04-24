const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ─── Constants ───────────────────────────────────────────────────────────────
const USER_ID = "johndoe_17091999";
const EMAIL_ID = "john.doe@college.edu";
const COLLEGE_ROLL = "21CS1001";
const EDGE_REGEX = /^[A-Z]->[A-Z]$/;

// ─── POST /bfhl ──────────────────────────────────────────────────────────────
app.post("/bfhl", (req, res) => {
  try {
    const { data } = req.body;
    if (!Array.isArray(data)) {
      return res.status(400).json({ error: "data must be an array of strings" });
    }

    const invalidEntries = [];
    const edgeCount = {};      // "A->B" → count
    const duplicateEdgesSet = new Set();
    const validEdges = [];     // [{from, to}, …]  (first‑seen only)

    // ── Step 1: validate & de-dup ──────────────────────────────────────────
    for (const raw of data) {
      const entry = typeof raw === "string" ? raw.trim() : String(raw).trim();

      // regex check
      if (!EDGE_REGEX.test(entry)) {
        invalidEntries.push(entry);
        continue;
      }

      // self-loop check
      const [from, to] = entry.split("->");
      if (from === to) {
        invalidEntries.push(entry);
        continue;
      }

      // duplicate tracking
      if (edgeCount[entry]) {
        edgeCount[entry]++;
        duplicateEdgesSet.add(entry);
      } else {
        edgeCount[entry] = 1;
        validEdges.push({ from, to });
      }
    }

    const duplicateEdges = [...duplicateEdgesSet];

    // ── Step 2: build adjacency & find connected components ────────────────
    // adjacency: parent → [children]
    const adjacency = {};
    const childSet = new Set();   // nodes that appear as a child
    const allNodes = new Set();

    for (const { from, to } of validEdges) {
      if (!adjacency[from]) adjacency[from] = [];
      adjacency[from].push(to);
      allNodes.add(from);
      allNodes.add(to);
      childSet.add(to);
    }

    // ── Step 3: find connected components (undirected) ─────────────────────
    const undirected = {};
    for (const { from, to } of validEdges) {
      if (!undirected[from]) undirected[from] = new Set();
      if (!undirected[to]) undirected[to] = new Set();
      undirected[from].add(to);
      undirected[to].add(from);
    }

    const visited = new Set();
    const components = [];

    for (const node of allNodes) {
      if (visited.has(node)) continue;
      const comp = [];
      const queue = [node];
      visited.add(node);
      while (queue.length) {
        const n = queue.shift();
        comp.push(n);
        for (const nb of (undirected[n] || [])) {
          if (!visited.has(nb)) {
            visited.add(nb);
            queue.push(nb);
          }
        }
      }
      components.push(comp);
    }

    // ── Step 4: per‑component — pick root, detect cycle, build tree ────────
    const hierarchies = [];
    let totalCycles = 0;
    let largestDepth = 0;
    let largestRoot = null;

    for (const comp of components) {
      // root = node that never appears as a child within this component
      let roots = comp.filter(n => !childSet.has(n));

      let root;
      let forcedRoot = false;
      if (roots.length === 0) {
        // pure cycle – pick lexicographically smallest as root
        root = comp.slice().sort()[0];
        forcedRoot = true;
      } else {
        root = roots.sort()[0]; // pick lex-smallest if multiple roots
      }

      // ── cycle detection (DFS on directed graph restricted to component) ──
      const WHITE = 0, GRAY = 1, BLACK = 2;
      const color = {};
      comp.forEach(n => (color[n] = WHITE));
      let hasCycle = false;

      function dfs(u) {
        color[u] = GRAY;
        for (const v of (adjacency[u] || [])) {
          if (!comp.includes(v)) continue; // stay in component
          if (color[v] === GRAY) { hasCycle = true; return; }
          if (color[v] === WHITE) dfs(v);
          if (hasCycle) return;
        }
        color[u] = BLACK;
      }

      for (const n of comp) {
        if (color[n] === WHITE) dfs(n);
        if (hasCycle) break;
      }

      if (hasCycle) {
        totalCycles++;
        hierarchies.push({
          root,
          tree: {},
          has_cycle: true,
        });
        continue;
      }

      // ── build tree (first-seen parent wins for diamond cases) ────────────
      const parentOf = {};  // child → parent (first-seen wins)
      const treeAdj = {};   // parent → [children kept in tree]

      function buildTree(node) {
        treeAdj[node] = [];
        for (const child of (adjacency[node] || [])) {
          if (!comp.includes(child)) continue;
          if (parentOf[child] !== undefined) continue; // already claimed
          parentOf[child] = node;
          treeAdj[node].push(child);
          buildTree(child);
        }
      }

      // BFS order from root to ensure "first-seen parent" is level‑order
      const bfsOrder = [];
      const bfsVisited = new Set([root]);
      const bfsQ = [root];
      while (bfsQ.length) {
        const n = bfsQ.shift();
        bfsOrder.push(n);
        for (const child of (adjacency[n] || [])) {
          if (!comp.includes(child)) continue;
          if (!bfsVisited.has(child)) {
            bfsVisited.add(child);
            bfsQ.push(child);
          }
        }
      }

      // assign parents level-order
      for (const node of bfsOrder) {
        treeAdj[node] = treeAdj[node] || [];
        for (const child of (adjacency[node] || [])) {
          if (!comp.includes(child)) continue;
          if (child === root) continue;
          if (parentOf[child] !== undefined) continue;
          parentOf[child] = node;
          treeAdj[node].push(child);
        }
      }

      // ── convert to nested object ─────────────────────────────────────────
      function toTree(node) {
        const children = treeAdj[node] || [];
        if (children.length === 0) return { [node]: {} };
        const subtree = {};
        for (const c of children) {
          Object.assign(subtree, toTree(c));
        }
        return { [node]: subtree };
      }

      const tree = toTree(root);

      // ── depth = longest root-to-leaf node count ──────────────────────────
      function maxDepth(node) {
        const children = treeAdj[node] || [];
        if (children.length === 0) return 1;
        return 1 + Math.max(...children.map(maxDepth));
      }

      const depth = maxDepth(root);

      if (depth > largestDepth) {
        largestDepth = depth;
        largestRoot = root;
      }

      hierarchies.push({ root, tree, depth });
    }

    // ── Step 5: response ───────────────────────────────────────────────────
    res.json({
      user_id: USER_ID,
      email_id: EMAIL_ID,
      college_roll_number: COLLEGE_ROLL,
      hierarchies,
      invalid_entries: invalidEntries,
      duplicate_edges: duplicateEdges,
      summary: {
        total_trees: hierarchies.filter(h => !h.has_cycle).length,
        total_cycles: totalCycles,
        largest_tree_root: largestRoot,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ─── GET /bfhl (health) ──────────────────────────────────────────────────────
app.get("/bfhl", (_req, res) => {
  res.json({ operation_code: 1 });
});

// ─── Start ───────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running → http://localhost:${PORT}`));
