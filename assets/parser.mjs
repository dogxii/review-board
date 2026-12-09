/**
 * Shared zero-dependency parser for Review Board Markdown sections.
 * Runs identically in Node.js, Bun, and modern browsers (ES Module).
 *
 * Supported extensions:
 *   - Semantic anchors: <!-- #anchor-id --> above any block
 *   - ```metrics  ... ```  -> Evidence / measurement strip
 *   - ```callout  ... ```  -> Keep / Note / Warn / Risk callout card
 *   - ```proposal ... ```  -> Structured A/B/C decision card (single/multi select)
 *   - Raw HTML / inline <svg> pass-through
 */

export function escapeHtml(str = "") {
	return String(str)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export function slugify(text = "") {
	const cleaned = String(text)
		.toLowerCase()
		.trim()
		.replace(/[^\p{L}\p{N}\s_-]+/gu, "")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.slice(0, 48);
	return cleaned || "block";
}

function stableHash(str) {
	let h = 2166136261;
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return (h >>> 0).toString(36).slice(0, 6);
}

/**
 * Render inline Markdown (code, links, bold, italic, strikethrough, kbd).
 */
export function renderInline(raw = "") {
	const tokens = [];
	let s = String(raw);

	// Protect inline code spans first
	s = s.replace(/`([^`]+)`/g, (_, code) => {
		const idx = tokens.push(`<code>${escapeHtml(code)}</code>`) - 1;
		return `\u0000T${idx}\u0000`;
	});

	// Escape remaining HTML except explicit <kbd> / <br>
	s = escapeHtml(s);

	// Links [label](url) - allow safe schemes only
	s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
		const safe = /^(https?:|mailto:|\/|#|\.)/i.test(href) ? href : "#";
		const ext = /^https?:/i.test(safe) ? ' target="_blank" rel="noopener noreferrer"' : "";
		return `<a href="${safe}"${ext}>${label}</a>`;
	});

	// Bold, italic, strikethrough
	s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
	s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
	s = s.replace(/(^|[^\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>");
	s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");

	// Restore inline code tokens
	s = s.replace(/\u0000T(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
	return s;
}

/**
 * Parse simple YAML-like structured blocks used by ```metrics, ```callout, ```proposal.
 */
export function parseMetricsBlock(raw) {
	const items = [];
	let current = null;
	for (const rawLine of raw.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line) continue;
		if (line.startsWith("- ")) {
			if (current) items.push(current);
			current = {};
			const rest = line.slice(2).trim();
			const sep = rest.indexOf(":");
			if (sep > 0) {
				current[rest.slice(0, sep).trim()] = stripQuotes(rest.slice(sep + 1).trim());
			}
			continue;
		}
		const sep = line.indexOf(":");
		if (sep > 0) {
			if (!current) current = {};
			current[line.slice(0, sep).trim()] = stripQuotes(line.slice(sep + 1).trim());
		}
	}
	if (current) items.push(current);
	return items.filter((it) => it.label || it.value);
}

export function parseCalloutBlock(raw) {
	const lines = raw.split(/\r?\n/);
	let tone = "note";
	let title = "";
	const bodyLines = [];
	let inHeader = true;

	for (const line of lines) {
		if (inHeader) {
			const m = line.match(/^(tone|title)\s*:\s*(.*)$/i);
			if (m) {
				const k = m[1].toLowerCase();
				const v = stripQuotes(m[2].trim());
				if (k === "tone") tone = v.toLowerCase();
				if (k === "title") title = v;
				continue;
			}
			if (line.trim() === "" && (title || tone !== "note")) {
				inHeader = false;
				continue;
			}
			inHeader = false;
		}
		bodyLines.push(line);
	}

	return {
		tone: ["keep", "note", "warn", "risk"].includes(tone) ? tone : "note",
		title,
		body: bodyLines.join("\n").trim(),
	};
}

export function parseProposalBlock(raw, fallbackIndex = 1) {
	const lines = raw.split(/\r?\n/);
	const prop = {
		id: "",
		title: "",
		select: "single",
		current: "",
		problem: "",
		recommended: [],
		options: [],
	};

	let inOptions = false;
	let currentOpt = null;
	let lastField = null;

	for (const rawLine of lines) {
		const trimmed = rawLine.trim();
		if (!trimmed) continue;

		if (/^options\s*:\s*$/i.test(trimmed)) {
			inOptions = true;
			lastField = null;
			continue;
		}

		if (!inOptions) {
			const m = rawLine.match(/^([a-zA-Z_-]+)\s*:\s*(.*)$/);
			if (m) {
				const key = m[1].toLowerCase();
				const val = stripQuotes(m[2].trim());
				lastField = key;
				if (key === "id") prop.id = val;
				else if (key === "title") prop.title = val;
				else if (key === "select") prop.select = val.toLowerCase() === "multi" ? "multi" : "single";
				else if (key === "current") prop.current = val;
				else if (key === "problem") prop.problem = val;
				else if (key === "recommended") {
					prop.recommended = val
						.replace(/^\[|\]$/g, "")
						.split(/[,，\s]+/)
						.map((x) => stripQuotes(x).trim())
						.filter(Boolean);
				}
			} else if (lastField && (lastField === "current" || lastField === "problem")) {
				prop[lastField] = `${prop[lastField]} ${trimmed}`.trim();
			}
			continue;
		}

		// Inside options:
		const itemStart = rawLine.match(/^\s*-\s+(.*)$/);
		if (itemStart) {
			if (currentOpt) prop.options.push(currentOpt);
			currentOpt = { key: "", title: "", summary: "", pros: "", cons: "" };
			const rest = itemStart[1].trim();
			const knownFields = new Set(["key", "title", "summary", "pros", "cons"]);
			const kv = rest.match(/^([a-zA-Z_-]+)\s*:\s*(.*)$/);
			const shortOpt = rest.match(/^([A-Z0-9]{1,2})\s*[:：]\s*(.+)$/);
			if (kv && knownFields.has(kv[1].toLowerCase())) {
				const k = kv[1].toLowerCase();
				currentOpt[k] = stripQuotes(kv[2].trim());
				lastField = k;
			} else if (shortOpt) {
				currentOpt.key = shortOpt[1];
				currentOpt.title = stripQuotes(shortOpt[2].trim());
				lastField = "title";
			} else {
				currentOpt.title = stripQuotes(rest);
				lastField = "title";
			}
			continue;
		}

		if (currentOpt) {
			const kv = trimmed.match(/^([a-zA-Z_-]+)\s*:\s*(.*)$/);
			if (kv) {
				const k = kv[1].toLowerCase();
				currentOpt[k] = stripQuotes(kv[2].trim());
				lastField = k;
			} else if (lastField && typeof currentOpt[lastField] === "string") {
				currentOpt[lastField] = `${currentOpt[lastField]} ${trimmed}`.trim();
			}
		}
	}

	if (currentOpt) prop.options.push(currentOpt);

	// Ensure option keys (A, B, C...)
	const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
	prop.options.forEach((opt, i) => {
		if (!opt.key) opt.key = letters[i] || String(i + 1);
	});

	if (!prop.id) {
		prop.id = prop.title ? `p-${slugify(prop.title)}` : `p-${fallbackIndex}`;
	}
	return prop;
}

function stripQuotes(s) {
	if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
		return s.slice(1, -1);
	}
	return s;
}

/**
 * Parse declarative ```layers architecture diagrams:
 *   [Layer Name]
 *   - Component Name (optional meta) !hot | !accent | !good
 *   --> wire label
 */
export function parseLayersBlock(raw) {
	const entries = [];
	let currentLayer = null;

	for (const rawLine of raw.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line) continue;

		// Connector / wire: --> label | <-> label | ↓ label | ↑ label
		const wireMatch = line.match(/^(-->|<->|<--|↓|↑|↕)\s*(.*)$/);
		if (wireMatch) {
			currentLayer = null;
			entries.push({
				kind: "wire",
				arrow: wireMatch[1] === "-->" ? "↓" : wireMatch[1] === "<->" ? "↕" : wireMatch[1] === "<--" ? "↑" : wireMatch[1],
				label: wireMatch[2].trim(),
			});
			continue;
		}

		// Layer header: [Layer Name]
		const headerMatch = line.match(/^\[(.+)\]$/);
		if (headerMatch) {
			currentLayer = { kind: "layer", name: headerMatch[1].trim(), boxes: [] };
			entries.push(currentLayer);
			continue;
		}

		// Box item: - Name (meta) !hot
		const itemMatch = line.match(/^-\s+(.+)$/);
		if (itemMatch) {
			if (!currentLayer) {
				currentLayer = { kind: "layer", name: "", boxes: [] };
				entries.push(currentLayer);
			}
			let text = itemMatch[1].trim();
			let tone = "neutral";
			const toneMatch = text.match(/\s+!(hot|warn|accent|good|keep)\s*$/i);
			if (toneMatch) {
				const t = toneMatch[1].toLowerCase();
				tone = t === "warn" ? "hot" : t === "keep" ? "good" : t;
				text = text.slice(0, toneMatch.index).trim();
			}
			let meta = "";
			const metaMatch = text.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
			if (metaMatch && metaMatch[1].trim()) {
				text = metaMatch[1].trim();
				meta = metaMatch[2].trim();
			}
			currentLayer.boxes.push({ label: text, meta, tone });
		}
	}

	return entries;
}

/**
 * Parse a full Markdown section into structured blocks + metadata.
 * Returns:
 *   {
 *     title: string,
 *     headings: Array<{ level, text, id }>,
 *     proposals: Array<Proposal>,
 *     blocks: Array<Block>
 *   }
 */
export function parseSectionMarkdown(markdown = "") {
	const lines = String(markdown).replace(/\r\n/g, "\n").split("\n");
	const blocks = [];
	const headings = [];
	const proposals = [];
	const usedIds = new Set();

	let title = "";
	let pendingAnchor = null;
	let proposalSeq = 0;
	let i = 0;

	const claimId = (preferred, seedText = "") => {
		let base = preferred || `b-${stableHash(seedText || String(blocks.length))}`;
		if (!usedIds.has(base)) {
			usedIds.add(base);
			return base;
		}
		let n = 2;
		while (usedIds.has(`${base}-${n}`)) n++;
		const next = `${base}-${n}`;
		usedIds.add(next);
		return next;
	};

	const consumeAnchor = (fallbackSeed, preferred = null) => {
		const id = claimId(pendingAnchor || preferred, fallbackSeed);
		pendingAnchor = null;
		return id;
	};

	while (i < lines.length) {
		const line = lines[i];
		const trimmed = line.trim();

		// Blank line
		if (!trimmed) {
			i++;
			continue;
		}

		// Explicit semantic anchor comment: <!-- #my-anchor --> or <!-- c:my-anchor -->
		const anchorMatch = trimmed.match(/^<!--\s*(?:#|c:)([a-zA-Z0-9_-]+)\s*-->$/);
		if (anchorMatch) {
			pendingAnchor = anchorMatch[1];
			i++;
			continue;
		}

		// Fenced block: ```lang
		const fenceMatch = trimmed.match(/^(`{3,}|~{3,})\s*([a-zA-Z0-9_-]*)\s*$/);
		if (fenceMatch) {
			const fence = fenceMatch[1];
			const fenceChar = fence[0];
			const lang = (fenceMatch[2] || "").toLowerCase();
			const contentLines = [];
			i++;
			while (i < lines.length) {
				const l = lines[i];
				if (l.trim().startsWith(fenceChar.repeat(fence.length)) && l.trim().replace(new RegExp(`\\${fenceChar}`, "g"), "") === "") {
					i++;
					break;
				}
				contentLines.push(l);
				i++;
			}
			const rawContent = contentLines.join("\n");

			if (lang === "metrics") {
				const items = parseMetricsBlock(rawContent);
				blocks.push({
					type: "metrics",
					id: consumeAnchor(rawContent, "metrics"),
					label: "Metrics",
					items,
				});
			} else if (lang === "callout") {
				const callout = parseCalloutBlock(rawContent);
				blocks.push({
					type: "callout",
					id: consumeAnchor(callout.title || callout.body),
					label: callout.title || `Callout (${callout.tone})`,
					...callout,
				});
			} else if (lang === "layers") {
				const entries = parseLayersBlock(rawContent);
				blocks.push({
					type: "layers",
					id: consumeAnchor(rawContent, "layers"),
					label: "Architecture Layers",
					entries,
				});
			} else if (lang === "tree") {
				blocks.push({
					type: "tree",
					id: consumeAnchor(rawContent, "tree"),
					label: "File Tree",
					text: rawContent,
				});
			} else if (lang === "proposal") {
				proposalSeq++;
				const prop = parseProposalBlock(rawContent, proposalSeq);
				const id = claimId(pendingAnchor || prop.id, prop.title);
				pendingAnchor = null;
				prop.id = id;
				proposals.push(prop);
				blocks.push({
					type: "proposal",
					id,
					label: `Proposal: ${prop.title || id}`,
					proposal: prop,
				});
			} else {
				blocks.push({
					type: "code",
					id: consumeAnchor(rawContent),
					label: lang ? `Code (${lang})` : "Code block",
					lang,
					code: rawContent,
				});
			}
			continue;
		}

		// Raw HTML / SVG block pass-through (e.g., <svg ...>...</svg>, <figure>...</figure>, <div ...>...</div>)
		const htmlTagMatch = trimmed.match(/^<(svg|figure|div|section|details|table)\b/i);
		if (htmlTagMatch) {
			const tag = htmlTagMatch[1].toLowerCase();
			const htmlLines = [line];
			const closeRe = new RegExp(`</${tag}\\s*>`, "i");
			const openRe = new RegExp(`<${tag}\\b`, "gi");
			let depth = (line.match(openRe) || []).length - (line.match(new RegExp(`</${tag}\\s*>`, "gi")) || []).length;
			i++;
			while (i < lines.length && depth > 0) {
				const l = lines[i];
				htmlLines.push(l);
				depth += (l.match(openRe) || []).length;
				depth -= (l.match(new RegExp(`</${tag}\\s*>`, "gi")) || []).length;
				i++;
				if (depth <= 0 && closeRe.test(l)) break;
			}
			const html = htmlLines.join("\n");
			blocks.push({
				type: "html",
				id: consumeAnchor(html, tag === "svg" ? "diagram" : null),
				label: tag === "svg" ? "Architecture Diagram" : "Visual Block",
				tag,
				html,
			});
			continue;
		}

		// Standalone Markdown image block: ![caption](img/shot.png)
		const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/);
		if (imgMatch) {
			const alt = imgMatch[1].trim();
			const src = imgMatch[2].trim();
			blocks.push({
				type: "image",
				id: consumeAnchor(src, "shot"),
				label: alt || "Screenshot",
				alt,
				src,
			});
			i++;
			continue;
		}

		// Heading (#, ##, ###, ####)
		const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
		if (headingMatch) {
			const level = headingMatch[1].length;
			const text = headingMatch[2].replace(/\s+#+\s*$/, "").trim();
			if (level === 1 && !title) {
				title = text;
				pendingAnchor = null;
				blocks.push({ type: "title", level: 1, text });
			} else {
				const id = consumeAnchor(text, `h-${slugify(text)}`);
				headings.push({ level, text, id });
				blocks.push({ type: "heading", level, text, id, label: text });
			}
			i++;
			continue;
		}

		// Horizontal rule
		if (/^([-*_])\1{2,}\s*$/.test(trimmed)) {
			blocks.push({ type: "hr" });
			pendingAnchor = null;
			i++;
			continue;
		}

		// Markdown table (header + separator row)
		if (trimmed.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
			const parseRow = (r) =>
				r
					.trim()
					.replace(/^\||\|$/g, "")
					.split("|")
					.map((c) => c.trim());
			const headers = parseRow(line);
			i += 2;
			const rows = [];
			while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
				rows.push(parseRow(lines[i]));
				i++;
			}
			blocks.push({
				type: "table",
				id: consumeAnchor(headers.join("|")),
				label: `Table: ${headers[0] || "Comparison"}`,
				headers,
				rows,
			});
			continue;
		}

		// Blockquote
		if (trimmed.startsWith(">")) {
			const qLines = [];
			while (i < lines.length && lines[i].trim().startsWith(">")) {
				qLines.push(lines[i].trim().replace(/^>\s?/, ""));
				i++;
			}
			const text = qLines.join("\n").trim();
			blocks.push({
				type: "blockquote",
				id: consumeAnchor(text),
				label: text.slice(0, 44),
				text,
			});
			continue;
		}

		// Unordered / Ordered List
		const listMatch = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
		if (listMatch) {
			const ordered = /^\d+\./.test(listMatch[2]);
			const items = [];
			while (i < lines.length) {
				const m = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
				if (!m) break;
				items.push(m[3].trim());
				i++;
			}
			blocks.push({
				type: "list",
				ordered,
				id: consumeAnchor(items.join("\n")),
				label: items[0].replace(/[*_`]/g, "").slice(0, 48),
				items,
			});
			continue;
		}

		// Paragraph (collect until blank line or next block start)
		const pLines = [];
		while (i < lines.length) {
			const l = lines[i];
			const t = l.trim();
			if (!t) break;
			if (/^(#{1,4}\s|```|~~~|<!--\s*(?:#|c:)|>\s?|([-*+]|\d+\.)\s|<(svg|figure|div|section|details|table)\b)/i.test(t)) {
				break;
			}
			pLines.push(t);
			i++;
		}
		const text = pLines.join(" ").trim();
		if (text) {
			blocks.push({
				type: "paragraph",
				id: consumeAnchor(text),
				label: text.replace(/[*_`[\]()]/g, "").slice(0, 52),
				text,
			});
		}
	}

	return {
		title,
		headings,
		proposals,
		blocks,
	};
}
