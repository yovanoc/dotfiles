# Linux-only clipboard support: prefer Wayland, fall back to X11.
alias -s html=xdg-open

if [[ -n "$WAYLAND_DISPLAY" ]] && (( $+commands[wl-copy] )); then
    alias -g C='| wl-copy'
    function copy-buffer-to-clipboard() {
        print -rn -- "$BUFFER" | wl-copy && zle -M "Copied to clipboard"
    }
elif [[ -n "$DISPLAY" ]] && (( $+commands[xclip] )); then
    alias -g C='| xclip -selection clipboard'
    function copy-buffer-to-clipboard() {
        print -rn -- "$BUFFER" | xclip -selection clipboard && zle -M "Copied to clipboard"
    }
fi
if (( $+functions[copy-buffer-to-clipboard] )); then
    zle -N copy-buffer-to-clipboard
    bindkey '^X^C' copy-buffer-to-clipboard
fi
