#!/usr/bin/env bash
set -euo pipefail

# Crea symlinks desde el repo de dotfiles hacia ~/.config y ~ para cada
# herramienta tracked en el repo. Si ya existe un archivo/dir distinto se
# respalda con sufijo .backup.<timestamp> antes de crear el link.

link_file() {
  local source="$1"
  local target="$2"

  mkdir -p "$(dirname "${target}")"

  if [ -L "${target}" ] || [ -e "${target}" ]; then
    if [ "$(readlink "${target}" 2>/dev/null || true)" = "${source}" ]; then
      return
    fi
    mv "${target}" "${target}.backup.$(date +%Y%m%d%H%M%S)"
  fi

  ln -s "${source}" "${target}"
  echo "  linked $(basename "${target}") -> ${source}"
}

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG_DIR="${XDG_CONFIG_HOME:-${HOME}/.config}"

mkdir -p "${CONFIG_DIR}"

echo "Linking config directories into ${CONFIG_DIR}..."

# Directorios completos de configuración
for dir in fish gh ghostty git harness mise nvim opencode sesh tmux; do
  if [ -d "${ROOT}/${dir}" ]; then
    link_file "${ROOT}/${dir}" "${CONFIG_DIR}/${dir}"
  fi
done

# Archivos sueltos
if [ -f "${ROOT}/starship.toml" ]; then
  link_file "${ROOT}/starship.toml" "${CONFIG_DIR}/starship.toml"
fi

# Compatibilidad: muchas herramientas siguen leyendo ~/.tmux.conf y ~/.gitconfig
link_file "${ROOT}/tmux/tmux.conf" "${HOME}/.tmux.conf"
link_file "${ROOT}/git/config" "${HOME}/.gitconfig"

# herdr (app y TUI): solo lo versionado; el resto de esas carpetas es estado de la app
for f in keys.json layouts/work.json themes/atom-one-dark.json; do
  link_file "${ROOT}/herdr-app/${f}" "${CONFIG_DIR}/herdr-app/${f}"
done
for m in "${ROOT}"/herdr-app/mods/*/; do
  m="$(basename "${m}")"
  link_file "${ROOT}/herdr-app/mods/${m}" "${CONFIG_DIR}/herdr-app/mods/${m}"
done
link_file "${ROOT}/herdr/plugins/prs" "${CONFIG_DIR}/herdr/local-plugins/prs"
link_file "${ROOT}/herdr-core/config.toml" "${CONFIG_DIR}/herdr-core/config.toml"
for h in herdr-agent-state.sh herdr-app-resume.sh; do
  link_file "${ROOT}/herdr/hooks/${h}" "${HOME}/.claude/hooks/${h}"
done
link_file "${ROOT}/herdr/pi/herdr-sleep-session.ts" "${HOME}/.pi/agent/extensions/herdr-sleep-session.ts"

echo "Home links installed."
