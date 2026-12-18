# sheet-side-local

Copia del mod `sheet-side` que trae Herdr (Apache 2.0), hecha con `herdr-app do mod.clone`.
Único cambio, marcado `[local]` en `agents.js`: el estado de cada agente se ve como en
workmux y el radar de tmux (● trabajando ámbar, ◆ te necesita rojo, ◉ terminó verde,
○ inactivo), con etiqueta en la lista. Al actualizar Herdr, vuelve a clonar `sheet-side`
y reaplica ese cambio.
