import { CustomEditor, type KeybindingsManager } from "@mariozechner/pi-coding-agent";
import type { EditorTheme, TUI } from "@mariozechner/pi-tui";
import { truncateToWidth } from "@mariozechner/pi-tui";

type ButtonState = "idle" | "recording" | "transcribing";

type MouseEvent = {
  button: number;
  col: number;
  row: number;
  kind: "press" | "release";
};

type SpeechToTextEditorOptions = {
  initialState: ButtonState;
  onToggle: () => Promise<void> | void;
  onDebug?: (message: string) => void;
};

const BUTTON_WIDTH = 7;
const BUTTON_HEIGHT = 3;
const ENABLE_MOUSE = "\x1b[?1000h\x1b[?1006h";
const DISABLE_MOUSE = "\x1b[?1000l\x1b[?1006l";

export class SpeechToTextEditor extends CustomEditor {
  private buttonState: ButtonState;
  private readonly onToggle: () => Promise<void> | void;
  private readonly onDebug?: (message: string) => void;
  private inputCleanup: (() => void) | null = null;
  private lastRenderedWidth = 0;
  private lastRenderedHeight = 0;

  constructor(
    tui: TUI,
    theme: EditorTheme,
    keybindings: KeybindingsManager,
    options: SpeechToTextEditorOptions,
  ) {
    super(tui, theme, keybindings, { paddingX: 1 });
    this.buttonState = options.initialState;
    this.onToggle = options.onToggle;
    this.onDebug = options.onDebug;
    this.inputCleanup = tui.addInputListener((data: string) => this.handleGlobalInput(data));
    this.tui.terminal.write(ENABLE_MOUSE);
  }

  override render(width: number): string[] {
    const lines = super.render(width);
    this.lastRenderedWidth = width;
    this.lastRenderedHeight = lines.length;
    return this.decorate(lines, width);
  }

  override invalidate(): void {
    super.invalidate();
  }

  setState(state: ButtonState): void {
    this.buttonState = state;
    this.invalidate();
    this.tui.requestRender();
  }

  dispose(): void {
    this.inputCleanup?.();
    this.inputCleanup = null;
    this.tui.terminal.write(DISABLE_MOUSE);
  }

  private decorate(lines: string[], width: number): string[] {
    if (width < BUTTON_WIDTH || lines.length < BUTTON_HEIGHT) return lines;
    const buttonLines = this.getButtonLines();

    for (let i = 0; i < BUTTON_HEIGHT; i++) {
      const base = lines[i] ?? "";
      lines[i] = truncateToWidth(base, Math.max(0, width - BUTTON_WIDTH), "") + buttonLines[i]!;
    }

    return lines;
  }

  private getButtonLines(): string[] {
    const label =
      this.buttonState === "recording"
        ? " REC "
        : this.buttonState === "transcribing"
          ? " ... "
          : " MIC ";
    const color = this.getColor(this.buttonState);
    return [color("┌─────┐"), color(`│${label}│`), color("└─────┘")];
  }

  private getColor(state: ButtonState): (text: string) => string {
    switch (state) {
      case "recording":
        return (text) => `\x1b[38;5;196m${text}\x1b[0m`;
      case "transcribing":
        return (text) => `\x1b[38;5;178m${text}\x1b[0m`;
      default:
        return (text) => `\x1b[38;5;75m${text}\x1b[0m`;
    }
  }

  private handleGlobalInput(data: string): { consume?: boolean } | undefined {
    const mouse = parseMouse(data);
    if (!mouse) return undefined;
    const inside = this.contains(mouse.col, mouse.row);
    const primary = isPrimaryMouseButton(mouse.button);
    this.onDebug?.(
      `editor mouse kind=${mouse.kind} col=${mouse.col} row=${mouse.row} button=${mouse.button} primary=${primary} inside=${inside}`,
    );
    if (!primary || mouse.kind !== "press") return undefined;
    if (!inside) return undefined;
    if (this.buttonState === "transcribing") return { consume: true };
    void this.onToggle();
    return { consume: true };
  }

  private contains(mouseCol: number, mouseRow: number): boolean {
    if (this.lastRenderedWidth <= 0 || this.lastRenderedHeight <= 0) return false;
    const top = Math.max(1, this.tui.terminal.rows - this.lastRenderedHeight + 1);
    const left = Math.max(1, this.lastRenderedWidth - BUTTON_WIDTH + 1);
    const right = left + BUTTON_WIDTH - 1;
    const bottom = Math.min(this.tui.terminal.rows, top + BUTTON_HEIGHT - 1);
    return mouseCol >= left && mouseCol <= right && mouseRow >= top && mouseRow <= bottom;
  }
}

function parseMouse(data: string): MouseEvent | null {
  return parseSgrMouse(data) ?? parseLooseMouse(data) ?? parseX10Mouse(data);
}

function parseSgrMouse(data: string): MouseEvent | null {
  const match = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/.exec(data);
  if (!match) return null;
  return {
    button: Number(match[1]),
    col: Number(match[2]),
    row: Number(match[3]),
    kind: match[4] === "m" ? "release" : "press",
  };
}

function parseLooseMouse(data: string): MouseEvent | null {
  const match = /^\x1b\[(\d+);(\d+);(\d+)([Mm])$/.exec(data);
  if (!match) return null;
  return {
    button: Number(match[1]),
    col: Number(match[2]),
    row: Number(match[3]),
    kind: match[4] === "m" ? "release" : "press",
  };
}

function parseX10Mouse(data: string): MouseEvent | null {
  const match = /^\x1b\[M(.)(.)(.)$/s.exec(data);
  if (!match) return null;
  const button = match[1]!.charCodeAt(0) - 32;
  const col = match[2]!.charCodeAt(0) - 32;
  const row = match[3]!.charCodeAt(0) - 32;
  return {
    button,
    col,
    row,
    kind: (button & 0b11) === 3 ? "release" : "press",
  };
}

function isPrimaryMouseButton(button: number): boolean {
  if (button >= 64) return false;
  return (button & 0b11) === 0;
}
