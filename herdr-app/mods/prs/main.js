// PRs por feature: Mis PRs · Reviewer · Releases. Los datos salen de export.py (reutiliza prt.py del radar).
// props: { summary: true } resumen de una línea, abre y cierra el panel · { tab, sel } vista inicial.
// El detalle del PR elegido va abajo, con scroll propio y los botones siempre a la vista.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { appHome, checking, exec, home, props, run, settings, theme, watchFolder } from "herdr";

const WIDE = 820;
const SHARE = 0.42;
const TABS = [["mine", "Mis PRs"], ["review", "Reviewer"], ["release", "Releases"]];
// estado: [icono, color del tema, nombre para el filtro]
const ST = {
  changes: ["changes", "ansi1", "Piden cambios"], foreign: ["commits", "ansi3", "Commits ajenos"],
  dismissed: ["undo", "ansi5", "Re-aprobar"], conflict: ["alert", "ansi1", "Conflicto"],
  approved: ["check", "ansi2", "Aprobados"], waiting: ["clock", "muted", "Esperan review"],
  draft: ["draft", "dim", "Drafts"], new: ["star", "ansi4", "Nuevos"], merged: ["merge", "ansi5", "Mergeados"],
  closed: ["closed", "ansi1", "Cerrados"], rv_pending: ["eye", "ansi3", "Te piden review"],
  rv_new: ["commits", "ansi3", "Cambió desde tu review"], rv_changes: ["changes", "muted", "Pediste cambios"],
  rv_commented: ["changes", "muted", "Comentaste"], rv_approved: ["check", "ansi2", "Ya aprobaste"],
  rel_other: ["up", "muted", "De otros"],
};
const REVIEW = {
  APPROVED: ["check", "ansi2", "aprobó"], CHANGES_REQUESTED: ["changes", "ansi1", "pidió cambios"],
  COMMENTED: ["changes", "dim", "comentó"], DISMISSED: ["undo", "ansi5", "descartada"], PENDING: ["clock", "muted", "pendiente"],
};
const ago = (s) => s < 60 ? "ahora" : s < 3600 ? `hace ${Math.floor(s / 60)} min` : `hace ${Math.floor(s / 3600)} h`;
const icon = (name, size, color) => svg(`mods/prs/icons/${name}.svg`).size(size).flex_none().text_color(color);
// En la tarjeta sobra "feat(scope):"; el título completo va en el detalle
const short = (title) => { const s = title.replace(/^\s*[a-z]+(\([^)]*\))?!?:\s*/i, ""); return s.charAt(0).toUpperCase() + s.slice(1); };
const matches = (p, f) => !f || p.status === f || p.flags.includes(f);

export default class Prs extends View {
  init(_props, cx) {
    const p = props();
    this.data = null;
    this.error = null;
    this.busy = false;
    this.width = 0;
    this.height = 0;
    this.share = Number(localStorage.getItem("detail")) || SHARE; // parte del alto que ocupa el detalle
    this.drag = null;
    this.filter = null;
    this.tab = p?.tab ?? localStorage.getItem("tab") ?? "mine";
    this.sel = p?.sel ?? null;
    this.open = JSON.parse(localStorage.getItem("open") ?? "{}");
    this.load(cx);
    if (checking()) return;
    // Cada minuto: refresca "hace N min" y deja que export.py pida datos nuevos si ya son viejos
    cx.timer.every(60000, (cx) => this.load(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        try {
          await watchFolder(`${home()}/.cache/prt`);
          await cx.sleep(300);
        } catch {
          await cx.sleep(60000);
        }
        this.load(cx);
      }
    });
  }

  load(cx, args = []) {
    const manual = args.length > 0;
    if (manual) { this.busy = true; cx.notify(); }
    cx.spawn(async (cx) => {
      try {
        const r = await exec("/usr/bin/python3", [`${appHome()}/mods/prs/export.py`, ...args], { timeout: 100000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `código ${r.code}`);
        this.data = JSON.parse(r.stdout);
        this.error = this.data.error;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      if (manual) this.busy = false;
      cx.notify();
    });
  }

  // ── estado de la vista ──
  isOpen(id, fallback) { return this.filter ? true : this.open[`${this.tab}/${id}`] ?? fallback; }
  toggle(id, now, cx) {
    this.open[`${this.tab}/${id}`] = !now;
    localStorage.setItem("open", JSON.stringify(this.open));
    cx.notify();
  }
  pickTab(tab, cx) {
    this.tab = tab;
    this.filter = this.sel = null;
    localStorage.setItem("tab", tab);
    cx.notify();
  }
  wide() { return this.width >= WIDE; }
  all(d) {
    const flat = (g) => [...g.prs, ...g.merged, ...(g.ddd ? flat(g.ddd) : [])];
    return [...d.active.flatMap(flat), ...d.done.flatMap(flat), ...d.hidden];
  }

  // ── piezas ──
  iconButton(id, name, tip, t, fn) {
    return div().id(id).flex_none().size(26).flex().items_center().justify_center().rounded(6).cursor_pointer()
      .accessibility_label(tip).tooltip(tip).hover((s) => s.bg(t.hover)).on_click(fn).child(icon(name, 14, t.muted));
  }

  button(id, label, t, fn, primary) {
    return div().id(id).px(10).py(4).rounded(6).text_size(12).cursor_pointer().on_click(fn)
      .when(primary, (e) => e.bg(t.solid).text_color(t.solid_foreground).hover((s) => s.opacity(0.85)))
      .when(!primary, (e) => e.border(1).border_color(t.border).text_color(t.foreground).hover((s) => s.bg(t.hover)))
      .child(label);
  }

  counts(list, t) {
    return h_flex().flex_none().gap(8).items_center().children(list.map((c) => {
      const [name, color, label] = ST[c.s];
      return h_flex().id(`c-${c.s}`).gap(3).items_center().text_size(11).text_color(t[color]).tooltip(`${label}: ${c.n}`)
        .child(icon(name, 12, t[color])).child(String(c.n));
    }));
  }

  header(d, t) {
    const age = d?.fetched_at ? ago(Date.now() / 1000 - d.fetched_at) : "";
    const busy = this.busy || d?.busy;
    const tabs = TABS.map(([key, label]) => {
      const on = key === this.tab, n = d?.tabs[key].todo ?? 0;
      return h_flex().id(`tab-${key}`).h(26).px(9).gap(6).items_center().rounded(6).cursor_pointer().text_size(12)
        .text_color(on ? t.foreground : t.muted).when(on, (e) => e.bg(t.selected).font_semibold())
        .hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => this.pickTab(key, cx)).child(label)
        .children(n ? [div().px(5).rounded(8).bg(`${t.ansi3}2e`).text_size(10).font_semibold().text_color(t.ansi3).child(String(n))] : []);
    });
    return h_flex().flex_none().h(44).px(8).gap(2).items_center().border_b(1).border_color(t.border)
      .child(h_flex().flex_1().min_w(0).gap(2).children(tabs))
      .children(this.wide() || busy ? [div().flex_none().pr(4).text_size(11).text_color(t.dim).child(busy ? "…" : age)] : [])
      .child(this.iconButton("refresh", "refresh", `Actualizar desde GitHub${age ? ` (datos de ${age})` : ""}`, t, (_e, cx) => { if (!this.busy) this.load(cx, ["refresh"]); }))
      .children(this.wide() ? [] : [this.iconButton("expand", "expand", "Abrir en pestaña grande", t, () => {
        run("tab.new", { name: "PRs", mod: "prs", props: { tab: this.tab, sel: this.sel } });
        run("layout.hide", { id: "prs" });   // la columna sobraría; cmd-shift-g la regresa
      })]);
  }

  filters(v, t) {
    return h_flex().flex_none().flex_wrap().px(12).py(9).gap(6).children(v.totals.map((c) => {
      const [name, color, label] = ST[c.s], on = this.filter === c.s;
      return h_flex().id(`f-${c.s}`).h(24).px(8).gap(5).items_center().rounded(12).border(1).cursor_pointer().text_size(11)
        .border_color(on ? t[color] : t.border).bg(on ? `${t[color]}24` : t.raised).text_color(on ? t.foreground : t.muted)
        .hover((s) => s.border_color(t[color])).on_click((_e, cx) => { this.filter = on ? null : c.s; cx.notify(); })
        .child(icon(name, 12, t[color])).child(label).child(div().font_semibold().text_color(t.foreground).child(String(c.n)));
    }));
  }

  // Avance de la feature: mergeados contra el total
  progress(g, t) {
    const done = g.merged.length + (g.ddd?.merged.length ?? 0);
    const total = done + g.prs.length + (g.ddd?.prs.length ?? 0);
    if (total < 2) return null;
    const w = 40;
    return h_flex().id(`bar-${g.name}`).flex_none().gap(6).items_center().tooltip(`${done} de ${total} PRs ya entraron`)
      .when(this.wide(), (e) => e.child(div().w(w).h(4).rounded(2).bg(t.border).child(div().h(4).rounded(2).w(Math.round(w * done / total)).bg(t.ansi5))))
      .child(div().text_size(11).text_color(t.muted).child(`${done}/${total}`));
  }

  // Encabezado de la feature: lo más visible de la lista. El color es el de su estado más urgente.
  featureHead(g, id, isOpen, t) {
    const color = t[ST[g.totals[0]?.s]?.[1] ?? "ansi5"];
    const bar = this.tab === "release" ? null : this.progress(g, t);
    const sub = g.totals.length ? this.counts(g.totals, t)
      : div().text_size(11).text_color(t.dim).child(this.tab === "release" ? "Todo liberado" : "Todo mergeado");
    return h_flex().id(`feat-${id}`).w_full().h(32).px(8).gap(8).items_center().cursor_pointer().bg(t.raised)
      .when(isOpen, (e) => e.rounded_t(7)).when(!isOpen, (e) => e.rounded(7))
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.toggle(id, isOpen, cx))
      .child(div().flex_none().w(3).h(16).rounded(2).bg(color))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(g.name))
      .child(sub).children(bar ? [bar] : [])
      .child(icon(isOpen ? "down" : "right", 12, t.muted));
  }

  fold(id, label, isOpen, right, t, { strong = false, depth = 0 } = {}) {
    return h_flex().id(`fold-${id}`).w_full().h(24).pl(6 + depth * 12).pr(8).gap(6).items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.toggle(id, isOpen, cx))
      .child(icon(isOpen ? "down" : "right", 12, t.dim))
      .child(div().flex_1().min_w(0).truncate().text_size(strong ? 13 : 12).text_color(strong ? t.foreground : t.muted)
        .when(strong, (e) => e.font_semibold()).child(label))
      .children(right);
  }

  // Fila de un PR: discreta, sin caja propia; la caja es la de la feature
  row(p, t) {
    const [name, color] = ST[p.status], on = this.sel === p.key, live = p.kind === "open", one = this.wide(), c = p.checks;
    const marks = [];
    if (p.flags.includes("conflict") && p.status !== "conflict") marks.push(h_flex().id(`cf-${p.key}`).tooltip("Conflicto con la rama base").child(icon("alert", 12, t.ansi1)));
    if (p.flags.includes("new")) marks.push(h_flex().id(`nw-${p.key}`).tooltip("Nuevo").child(icon("star", 12, t.ansi4)));
    if (c?.total) marks.push(div().text_size(11).text_color(t[c.failed.length ? "ansi1" : c.ok === c.total ? "ansi2" : "muted"]).child(`CI ${c.ok}/${c.total}`));
    return h_flex().id(`pr-${p.key}`).w_full().px(9).py(live ? 4 : 3).gap(8).items_center().cursor_pointer()
      .border_t(1).border_color(t.border).when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(on ? t.selected : t.hover))
      .on_click((e, cx) => {
        if (e.click_count === 2) cx.open_url(p.url);
        this.sel = on && e.click_count !== 2 ? null : p.key;
        cx.notify();
      })
      .child(icon(name, 13, t[color]))
      .child((one ? h_flex().gap(12).items_center() : v_flex()).flex_1().min_w(0).line_height(1.35)
        .child(div().when(one, (e) => e.flex_1().min_w(0)).when(!one, (e) => e.w_full()).truncate().text_size(12).text_color(on ? t.foreground : t.muted).child(short(p.title)))
        .child(h_flex().when(one, (e) => e.flex_none()).when(!one, (e) => e.w_full()).gap(6).text_size(11)
          .child(div().flex_none().text_color(t.dim).child(p.short))
          .child(div().min_w(0).truncate().text_color(live ? t[color] : t.dim).child(p.reason))))
      .child(h_flex().flex_none().gap(7).items_center().children(marks));
  }

  // PRs abiertos, mergeados plegados y, adentro, DDD Planning
  rows(g, id, t) {
    const line = (el) => div().w_full().px(3).border_t(1).border_color(t.border).child(el);
    const out = g.prs.filter((p) => matches(p, this.filter)).map((p) => this.row(p, t));
    if (g.merged.length && !this.filter) {
      const mid = `${id}/m`, mo = this.isOpen(mid, false), n = g.merged.length;
      out.push(line(this.fold(mid, `${n} ${this.tab === "release" ? "liberado" : "mergeado"}${n === 1 ? "" : "s"}`, mo, [], t)));
      if (mo) out.push(...g.merged.map((p) => this.row(p, t)));
    }
    if (g.ddd) {
      const did = `${id}/ddd`, o = this.isOpen(did, g.ddd.prs.length > 0), inner = this.rows(g.ddd, did, t);
      if (inner.length) out.push(line(this.fold(did, g.ddd.name, o, o ? [] : [this.counts(g.ddd.totals, t)], t)), ...(o ? inner : []));
    }
    return out;
  }

  feature(g, id, fallback, t) {
    const inner = this.rows(g, id, t);
    if (this.filter && !inner.length) return [];
    const isOpen = this.isOpen(id, fallback);
    return [v_flex().w_full().flex_none().rounded(8).border(1).border_color(t.border).when(isOpen, (e) => e.pb(3))
      .child(this.featureHead(g, id, isOpen, t)).children(isOpen ? inner : [])];
  }

  list(v, t) {
    const rows = v.active.flatMap((g) => this.feature(g, `g:${g.name}`, g.acts || this.tab === "release", t));
    if (!this.filter) {
      const section = (id, label, items) => {
        if (!items.length) return;
        const o = this.isOpen(id, false);
        rows.push(this.fold(id, `${label} (${items.length})`, o, [], t));
        if (o) rows.push(v_flex().w_full().gap(5).children(id === "hidden" ? items.map((p) => this.row(p, t))
          : items.flatMap((g) => this.feature(g, `g:${g.name}`, false, t))));
      };
      section("done", this.tab === "release" ? "Solo liberados" : "Terminadas", v.done);
      section("hidden", "Ocultos", v.hidden);
    }
    return rows.length ? rows : [div().p(12).text_size(12).text_color(t.dim).child("Nada por aquí.")];
  }

  // ── detalle ──
  field(label, value, t) {
    return h_flex().w_full().gap(10).items_start()
      .child(div().flex_none().w(62).text_color(t.dim).child(label)).child(div().flex_1().min_w(0).text_color(t.muted).child(value));
  }

  detailHeight() {
    return Math.round(Math.min(Math.max(150, this.height * this.share), Math.max(150, this.height - 190)));
  }

  // Borde superior del detalle: se arrastra para cambiar el alto; doble clic lo restablece
  handle(t) {
    const end = (cx) => { this.drag = null; localStorage.setItem("detail", String(this.share)); cx.notify(); };
    return div().id("handle").flex_none().w_full().h(9).flex().items_center().justify_center().cursor_row_resize()
      .border_t(1).border_color(this.drag ? t.accent : t.border).hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (e, cx) => {
        if (e.click_count === 2) { this.share = SHARE; return end(cx); }
        this.drag = { y: e.position.y, h: this.detailHeight() };
        cx.notify();
      })
      .on_window_mouse_move((e, cx) => {
        if (!this.drag) return;
        if (e.pressed_button !== "left") return end(cx);
        const h = this.drag.h + (this.drag.y - e.position.y) / (settings().zoom || 1);
        this.share = Math.min(0.9, Math.max(0.1, h / Math.max(1, this.height)));
        cx.notify();
      })
      .on_window_mouse_up("left", (_e, cx) => { if (this.drag) end(cx); })
      .child(div().w(34).h(3).rounded(2).bg(this.drag ? t.accent : t.dim));
  }

  detail(p, t) {
    const [name, color] = ST[p.status], c = p.checks, rows = [];
    if (p.flags.includes("conflict")) rows.push(h_flex().w_full().px(10).py(7).gap(8).items_center().rounded(6).bg(`${t.ansi1}1a`)
      .text_color(t.ansi1).child(icon("alert", 14, t.ansi1)).child(`Conflicto con ${p.base || "la rama base"}`));
    if (p.author) rows.push(this.field("Autor", p.author, t));
    if (p.mine.length) rows.push(this.field("Tuyos", p.mine.join("  "), t));
    if (p.reviews) rows.push(this.field("Reviews", p.reviews.length ? v_flex().gap(4).children(p.reviews.map((r) => {
      const [i, col, word] = REVIEW[r.state] ?? ["clock", "dim", r.state.toLowerCase()];
      return h_flex().gap(6).items_center().child(icon(i, 13, t[col])).child(div().text_color(t.foreground).child(r.who)).child(div().text_color(t.dim).child(word));
    })) : div().text_color(t.ansi1).child("Sin reviewer"), t));
    if (c) {
      const tone = c.failed.length ? t.ansi1 : c.ok === c.total ? t.ansi2 : t.muted, w = 110;
      rows.push(this.field("Checks", c.total ? v_flex().gap(4)
        .child(h_flex().gap(8).items_center()
          .child(div().w(w).h(5).rounded(3).bg(t.border).child(div().h(5).rounded(3).w(Math.round(w * c.ok / c.total)).bg(tone)))
          .child(div().text_color(tone).child(`${c.ok}/${c.total}`)))
        .children(c.failed.map((f) => div().text_color(t.ansi1).child(`Falló ${f}`))) : "Sin checks", t));
    }
    if (p.commits?.length) rows.push(this.field(p.foreign ? "Ajenos" : "Commits", v_flex().w_full().gap(4).children(p.commits.map((k) =>
      h_flex().w_full().gap(6).child(div().flex_none().text_color(p.foreign ? t.ansi3 : t.dim).child(k.who === "@me" || k.who === this.data.me ? "tú" : k.who))
        .child(div().flex_1().min_w(0).truncate().child(k.msg)))), t));
    rows.push(this.field("Rama", h_flex().w_full().gap(6).items_center().child(icon("branch", 12, t.dim))
      .child(div().flex_1().min_w(0).truncate().child(this.tab === "release" ? `${p.branch} → ${p.base}` : p.branch)), t));
    const actions = [this.button(`o-${p.key}`, "Abrir PR", t, (_e, cx) => cx.open_url(p.url), true)];
    if (p.diff) actions.push(this.button(`d-${p.key}`, p.foreign ? "Ver lo nuevo" : "Ver diff", t, (_e, cx) => cx.open_url(p.diff)));
    if (p.kind === "open" && this.tab !== "release") actions.push(this.button(`v-${p.key}`, "Marcar visto", t, (_e, cx) => this.load(cx, ["seen", p.key])));
    for (const l of p.linear) if (l.url) actions.push(this.button(`l-${p.key}-${l.id}`, l.id, t, (_e, cx) => cx.open_url(l.url)));
    // Encabezado y botones fijos; solo el centro tiene scroll. El id por PR reinicia el scroll al cambiar.
    return v_flex().id("detail").flex_none().w_full().h(this.detailHeight()).bg(t.surface).text_size(12)
      .child(this.handle(t))
      .child(h_flex().flex_none().w_full().pl(14).pr(8).pb(4).gap(8).items_center()
        .child(h_flex().min_w(0).px(8).py(3).gap(5).items_center().rounded(10).bg(`${t[color]}1f`).text_size(11).text_color(t[color])
          .child(icon(name, 12, t[color])).child(div().min_w(0).truncate().child(p.reason)))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(p.short))
        .child(this.iconButton("close", "x", "Cerrar detalle", t, (_e, cx) => { this.sel = null; cx.notify(); })))
      .child(div().flex_1().min_h(0).w_full().child(v_flex().id(`scroll-${p.key}`).size_full().px(14).pb(12).gap(10).overflow_y_scrollbar()
        .child(div().w_full().text_size(15).font_semibold().text_color(t.foreground).child(p.title)).children(rows)))
      .child(h_flex().flex_none().w_full().flex_wrap().gap(6).px(14).py(10).border_t(1).border_color(t.border).children(actions));
  }

  render(_cx) {
    const t = theme(), d = this.data, v = d?.tabs[this.tab];
    if (props()?.summary) {
      const todo = d ? TABS.map(([k, label]) => [k, label, d.tabs[k].todo]).filter((x) => x[2]) : [];
      return h_flex().id("summary").size_full().px(14).gap(10).items_center().text_size(12).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_click(() => run("layout.toggle", { id: "prs" }))
        .child(icon("merge", 13, todo.length ? t.ansi3 : t.dim))
        .children(!d ? [div().text_color(t.dim).child(this.error ? "PRs sin datos" : "PRs…")]
          : !todo.length ? [div().text_color(t.dim).child("PRs al día")]
          : todo.map(([, label, n]) => h_flex().gap(4).child(div().text_color(t.muted).child(label)).child(div().font_semibold().text_color(t.ansi3).child(String(n)))));
    }
    const list = v_flex().id("list").size_full().px(8).pb(8).gap(5).overflow_y_scrollbar()
      .children(v ? this.list(v, t) : [div().p(12).text_color(t.dim).child("Cargando PRs…")]);
    const picked = v && this.sel ? this.all(v).find((x) => x.key === this.sel) : null;
    return v_flex().id("root").size_full().bg(t.background).text_size(13)
      .on_size_change((s, cx) => { const z = settings().zoom || 1; this.width = s.width / z; this.height = s.height / z; cx.notify(); })
      .child(this.header(d, t))
      .children(this.error ? [div().px(14).py(6).text_size(12).text_color(t.ansi1).child(`Sin actualizar: ${this.error}`)] : [])
      .children(v?.totals.length ? [this.filters(v, t)] : [])
      .child(div().flex_1().min_h(0).w_full().child(list))
      .children(picked ? [this.detail(picked, t)] : []);
  }
}
