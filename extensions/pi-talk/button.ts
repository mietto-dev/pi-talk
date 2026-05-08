import { visibleWidth, type Component, type TUI } from "@mariozechner/pi-tui";

type ButtonState = "idle" | "recording" | "transcribing";

type ButtonCallbacks = {
  onPressStart: () => Promise<void> | void;
  onPressStop: () => Promise<void> | void;
  onDebug?: (message: string) => void;
};

type MouseEvent = {
  button: number;
  col: number;
  row: number;
  kind: "press" | "release";
};

const BUTTON_HEIGHT = 3;
const ENABLE_MOUSE = "\x1b[?1000h\x1b[?1006h";
const DISABLE_MOUSE = "\x1b[?1000l\x1b[?1006l";

export class SpeechToTextOverlayButton implements Component {
  private state: ButtonState = "idle";
  private inputCleanup: (() => void) | null = null;
  private pointerActive = false;
  private lastWidth = 7;

  constructor(
    private readonly tui: TUI,
    private readonly callbacks: ButtonCallbacks,
    private readonly margin = { right: 1, bottom: 4 },
  ) {
    this.inputCleanup = this.tui.addInputListener((data: string) => this.handleGlobalInput(data));
    this.tui.terminal.write(ENABLE_MOUSE);
  }

  setState(state: ButtonState): void {
    this.state = state;
    if (state !== "recording") this.pointerActive = false;
    this.tui.requestRender();
  }

  render(width: number): string[] {
    this.lastWidth = width;
    const label = this.getLabel();
    const color = this.getColor();
    return [
      color("┌─────┐"),
      color(`│${label}│`),
      color("└─────┘"),
    ];
  }

  invalidate(): void {}

  dispose(): void {
    this.pointerActive = false;
    this.inputCleanup?.();
    this.inputCleanup = null;
    this.tui.terminal.write(DISABLE_MOUSE);
  }

  private handleGlobalInput(data: string): { consume?: boolean } | undefined {
    const mouse = parseMouse(data);
    if (!mouse) return undefined;
    const inside = this.contains(mouse.col, mouse.row);
    const primary = isPrimaryMouseButton(mouse.button);
    this.callbacks.onDebug?.(
      `overlay mouse kind=${mouse.kind} col=${mouse.col} row=${mouse.row} button=${mouse.button} primary=${primary} inside=${inside}`,
    );

    if (
      mouse.kind === "press" &&
      primary &&
      inside
    ) {
      if (this.state === "idle") {
        this.pointerActive = true;
        void this.callbacks.onPressStart();
      }
      return { consume: true };
    }

    if (mouse.kind === "release" && this.pointerActive) {
      this.pointerActive = false;
      if (this.state === "recording") {
        void this.callbacks.onPressStop();
      }
      return { consume: true };
    }

    return undefined;
  }

  private contains(mouseCol: number, mouseRow: number): boolean {
    const width = this.lastWidth;
    const height = BUTTON_HEIGHT;
    const col = Math.max(0, this.tui.terminal.columns - this.margin.right - width);
    const row = Math.max(0, this.tui.terminal.rows - this.margin.bottom - height);
    return (
      mouseCol >= col + 1 &&
      mouseCol <= col + width &&
      mouseRow >= row + 1 &&
      mouseRow <= row + height
    );
  }

  private center(text: string, width: number): string {
    const textWidth = visibleWidth(text);
    const pad = Math.max(0, width - textWidth);
    const left = Math.floor(pad / 2);
    const right = pad - left;
    return " ".repeat(left) + text + " ".repeat(right);
  }

  private getLabel(): string {
    switch (this.state) {
      case "recording":
        return " REC ";
      case "transcribing":
        return " ... ";
      default:
        return " MIC ";
    }
  }

  private getColor(): (text: string) => string {
    switch (this.state) {
      case "recording":
        return (text) => `\x1b[38;5;196m${text}\x1b[0m`;
      case "transcribing":
        return (text) => `\x1b[38;5;178m${text}\x1b[0m`;
      default:
        return (text) => `\x1b[38;5;75m${text}\x1b[0m`;
    }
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
