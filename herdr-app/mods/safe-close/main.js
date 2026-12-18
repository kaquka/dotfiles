// cmd-x: cierra la pestaña enfocada. Si en ella hay un agente, primero pregunta;
// si no, la cierra directo. (Cerrar una pestaña termina sus programas.)
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, closeOverlay, focused, props, run, theme } from "herdr";

const NAMES = { "claude-code": "Claude", pi: "pi", codex: "Codex", opencode: "OpenCode" };
const STATES = { working: "trabajando", blocked: "esperándote", done: "terminó", idle: "inactivo" };

export default class SafeClose extends View {
  init(_props, cx) {
    this.overlay = props()?.overlay ?? null;
    if (!this.overlay) return; // solo actúa abierto desde cmd-x (no en `herdr-app check`)
    // props().close: la pestaña a cerrar (desde la ✕ o el menú); si no, la enfocada (cmd-x).
    this.tab = props()?.close ?? focused()?.tab ?? null;
    this.list = this.tab ? agents().filter((a) => a.tab === this.tab) : [];
    if (!this.tab || this.list.length === 0) {
      closeOverlay(this.overlay);
      if (this.tab) run("tab.close", { id: this.tab });
      return;
    }
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  yes() {
    closeOverlay(this.overlay);
    run("tab.close", { id: this.tab, confirmed: true });
  }

  render() {
    const t = theme();
    if (!this.list?.length) return div();
    const tabName = this.list[0].tab_name;
    const lines = this.list.map((a) => `${NAMES[a.app] ?? a.program?.name ?? "agente"} (${STATES[a.status] ?? a.status})${a.title ? " · " + a.title : ""}`);
    const button = (id, label, bg, fg, onClick) =>
      h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1().border_color(id === "no" ? t.input : bg)
        .bg(bg).text_color(fg).cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick).child(label);
    return v_flex().id("safe-close").track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.yes();
        else if (e.key === "escape") closeOverlay(this.overlay);
        else return;
        cx.stop_propagation();
      })
      .size_full().min_h(0).p(18).gap(10).rounded(8).bg(t.popover).text_size(13)
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child(`¿Cerrar la pestaña ${tabName}?`))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(div().text_color(t.muted).child(this.list.length > 1 ? "Tiene agentes corriendo; se van a cerrar:" : "Tiene un agente corriendo; se va a cerrar:"))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().gap(2).children(lines.map((l) => div().truncate().text_color(t.foreground).child("• " + l))))
      .child(h_flex().justify_end().gap(8).text_size(12)
        .child(button("no", "Cancelar", t.raised, t.foreground, () => closeOverlay(this.overlay)))
        .child(button("yes", "Cerrar (Enter)", t.solid, t.solid_foreground, () => this.yes())));
  }
}
