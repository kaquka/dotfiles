function claude-full --description 'Claude con MCP extra de ~/.claude/mcp-extra.json (playwright): todos o solo los que pidas'
    # Los MCP de BD (postgres-*, mysql-*) ya se cargan en TODAS las sesiones desde
    # ~/.claude.json detrás de mcp-lazy: el server real arranca con la primera consulta
    # y se apaga tras 10 min sin uso. Aquí solo quedan los MCP extra pesados.
    # Un MCP no se puede cargar a media sesión: sal y reabre con `claude-full <grupos> -c`.
    #
    #   claude-full                    todos los extra
    #   claude-full playwright -c      solo playwright, retomando la conversación
    #
    # Grupos: playwright · all
    # Los grupos viejos (postgres, prod, promotions, local, postman) se aceptan y se ignoran.
    set -l known playwright all
    set -l legacy postgres prod promotions local postman
    set -l groups
    set -l legacy_seen 0
    set -l rest
    set -l parsing 1
    for a in $argv
        if test $parsing = 1; and contains -- $a $known
            set -a groups $a
        else if test $parsing = 1; and contains -- $a $legacy
            set legacy_seen 1
            echo "claude-full: '$a' ya se carga siempre (mcp-lazy en ~/.claude.json); se ignora" >&2
        else
            set parsing 0
            set -a rest $a
        end
    end

    set -l src ~/.claude/mcp-extra.json
    if not test -f $src
        echo "claude-full: no existe $src" >&2
        return 1
    end
    if test (count $groups) -eq 0
        if test $legacy_seen = 1
            # Solo se pidieron grupos viejos: ya están cargados, no hace falta config extra.
            claude $rest
        else
            claude --mcp-config $src $rest
        end
        return
    end
    if contains -- all $groups
        claude --mcp-config $src $rest
        return
    end

    # El filtrado puede llevar credenciales: archivo privado en ~/.cache, nunca como argumento visible en ps.
    set -l dir ~/.cache/claude-mcp
    mkdir -p $dir
    chmod 700 $dir
    set -l out $dir/(string join - $groups).json
    set -l keep (printf '%s\n' $groups | jq -R . | jq -sc .)
    touch $out
    chmod 600 $out
    jq --argjson keep $keep '{mcpServers: (.mcpServers | with_entries(select(.key as $k | $keep | index($k))))}' $src >$out
    or return 1
    claude --mcp-config $out $rest
end
