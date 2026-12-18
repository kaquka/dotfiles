// Buscador de repos: escribe parte del nombre, alias o rama y Enter te lleva a su space, o lo crea.
// Cmd+Enter lo abre con el agente que toca según la carpeta (~/.config/harness/map.conf).
// Si el repo ya tiene space, debajo sale "＋ Nuevo space en <repo>" para abrir otro aparte.
// props: { q } texto inicial.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { appHome, checking, closeOverlay, exec, home, props, run, spaces, theme } from "herdr";

const ROWS = 12;
const recents = () => JSON.parse(localStorage.getItem("recents") ?? "{}");
const clean = (p) => (p ?? "").replace(/\/+$/, "");

export default class Repos extends View {
  init(_props, cx) {
    this.repos = JSON.parse(localStorage.getItem("repos") ?? "null"); // lo último visto, mientras se relee el disco
    this.error = null;
    this.q = props()?.q ?? "";
    this.at = 0;
    this.input = InputState.new({ placeholder: "Repo, alias o rama…" });
    if (this.q) this.input.set_value(this.q);
    this.input.on("change", (_e, cx) => { this.q = this.input.value(); this.at = 0; cx.notify(); });
    this.input.on("submit", (e) => this.go(this.rows()[this.at], !!e?.secondary));
    this.handle = cx.focus_handle();
    if (checking()) return;
    this.input.focus();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("/usr/bin/python3", [`${appHome()}/mods/repos/list.py`], { timeout: 15000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `código ${r.code}`);
        this.repos = JSON.parse(r.stdout);
        localStorage.setItem("repos", r.stdout.trim());
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  close() { if (props()?.overlay) closeOverlay(props().overlay); }

  // Sin texto: abiertos, recientes, repos con alias, los demás y al final worktrees. Con texto: mejor coincidencia primero.
  rows() {
    const open = spaces().filter((s) => !s.machine), seen = recents();
    const words = this.q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = (this.repos ?? []).map((r) => ({ ...r, space: open.find((s) => clean(s.folder) === r.path) ?? open.find((s) => s.named && s.name === r.name) ?? null }));
    const score = (r) => {
      const names = [r.name, r.dir, ...r.aliases].map((x) => x.toLowerCase());
      let total = 0;
      for (const w of words) {
        if (names.includes(w)) continue;
        if (names.some((n) => n.startsWith(w))) total += 1;
        else if (names.some((n) => n.includes(w))) total += 2;
        else if (`${r.branch} ${r.worktree ?? ""}`.toLowerCase().includes(w)) total += 4;
        else return -1;
      }
      return total;
    };
    return list.map((r) => ({ ...r, score: score(r) })).filter((r) => r.score >= 0).sort((a, b) =>
      a.score - b.score || !!b.space - !!a.space || (seen[b.path] ?? 0) - (seen[a.path] ?? 0) ||
      !!a.worktree - !!b.worktree || !!b.aliases.length - !!a.aliases.length || (a.space && b.space ? a.space.index - b.space.index : 0))
      .flatMap((r) => r.space ? [r, { ...r, fresh: true }] : [r]);
  }

  go(r, agent) {
    if (!r) return;
    localStorage.setItem("recents", JSON.stringify({ ...recents(), [r.path]: Date.now() }));
    this.close();
    const argv = agent ? { argv: [`${home()}/.config/harness/agent`] } : {};
    if (r.fresh) {
      // Otro space del mismo repo, con nombre distinto para no confundirlos en la barra lateral.
      const taken = new Set(spaces().map((s) => s.name));
      let n = 2;
      while (taken.has(`${r.name} ${n}`)) n++;
      run("space.new", { name: `${r.name} ${n}`, folder: r.path, machine: "", ...argv });
    } else if (!r.space) run("space.new", { name: r.name, folder: r.path, machine: "", ...argv });
    else {
      // Si el repo ya tiene space, abre otra pestaña ahí (fish, o el agente con shift).
      run("space.select", { id: r.space.id });
      run("tab.new", { space: r.space.id, folder: r.path, ...argv });
    }
  }

  row(r, on, t) {
    if (r.fresh) return h_flex().id(`n-${r.path}`).w_full().h(28).pl(27).pr(10).gap(8).items_center().rounded(7).cursor_pointer()
      .when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(on ? t.selected : t.hover))
      .on_click((e) => this.go(r, e.modifiers?.platform))
      .child(div().flex_none().text_size(13).text_color(on ? t.accent : t.dim).child("＋"))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(on ? t.foreground : t.muted).child(`Nuevo space en ${r.name}`));
    const sub = [r.worktree ? `worktree de ${r.worktree}` : r.where, r.branch].filter(Boolean).join(" · ");
    return h_flex().id(`r-${r.path}`).w_full().h(38).px(10).gap(10).items_center().rounded(7).cursor_pointer()
      .when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(on ? t.selected : t.hover))
      .on_click((e) => this.go(r, e.modifiers?.platform))
      .child(div().flex_none().size(7).rounded(4).bg(r.space ? t.ansi2 : t.border))
      .child(v_flex().flex_1().min_w(0).line_height(1.35)
        .child(h_flex().w_full().gap(7).items_center()
          .child(div().min_w(0).truncate().text_size(13).text_color(t.foreground).when(!!r.space, (e) => e.font_semibold()).child(r.name))
          .children(r.aliases.filter((a) => a !== r.name).map((a) => div().flex_none().px(5).rounded(4).bg(t.raised).text_size(10).text_color(t.muted).child(a))))
        .child(div().w_full().truncate().text_size(11).text_color(t.dim).child(sub)))
      .children(r.space ? [div().flex_none().text_size(11).text_color(t.muted).child(r.space.active ? "aquí" : r.space.index < 10 ? `⌃${r.space.index}` : "abierto")] : []);
  }

  render(_cx) {
    const t = theme(), rows = this.rows();
    this.at = Math.max(0, Math.min(this.at, rows.length - 1));
    const from = Math.max(0, Math.min(this.at - Math.floor(ROWS / 2), rows.length - ROWS));
    const move = (n, cx) => { this.at = (this.at + n + rows.length) % Math.max(1, rows.length); cx.notify(); };
    const sel = rows[this.at];
    return v_flex().id("repos").track_focus(this.handle).w_full().p(12).gap(8).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        const k = e.key, ctrl = e.modifiers.control;
        if (k === "escape") this.close();
        else if (k === "down" || (ctrl && k === "n")) move(1, cx);
        else if (k === "up" || (ctrl && k === "p")) move(-1, cx);
        else return;
        cx.stop_propagation();
      })
      .child(h_flex().flex_none().h(36).px(10).gap(8).items_center().rounded(8).border(1).border_color(t.accent).bg(t.background)
        .child(svg("mods/workspace-chrome/search.svg").size(15).text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground)))
      .child(v_flex().id("rows").w_full().gap(1)
        .on_scroll_wheel((e, cx) => { if (e.delta.y && rows.length) { this.at = Math.max(0, Math.min(rows.length - 1, this.at - Math.sign(e.delta.y))); cx.notify(); } })
        .children(rows.length ? rows.slice(from, from + ROWS).map((r, i) => this.row(r, from + i === this.at, t))
          : [div().p(10).text_color(t.dim).child(this.error ? `No pude leer los repos: ${this.error}` : this.repos ? "Ningún repo coincide." : "Leyendo repos…")]))
      .child(h_flex().flex_none().px(10).gap(14).text_size(11).text_color(t.dim)
        .child(sel?.fresh || !sel?.space ? "↵ nuevo space" : "↵ pestaña en su space").child("⌘↵ con su agente").child(div().flex_1())
        .child(`${rows.filter((r) => !r.fresh).length} repos`));
  }
}
