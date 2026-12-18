# agent-sleep

Copia de [plopoyop/herdr-agent-sleep](https://github.com/plopoyop/herdr-agent-sleep)
(commit `056075e`, licencia MIT en `LICENSE`), con cambios locales marcados `[local]`:

- `adapters.js`: herdr reporta como nombre del proceso la versión de Claude, así que se
  detecta por `argv`; adaptador para `pi` (`/quit`, `pi --session <id>`), que necesita
  `herdr/pi/herdr-sleep-session.ts`.
- `main.js`: al despertar compara solo la parte izquierda del prompt (el prompt derecho
  de starship cambia con el ancho del panel).

Al actualizar desde upstream hay que reaplicar esos cambios.
